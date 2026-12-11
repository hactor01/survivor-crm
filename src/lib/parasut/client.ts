import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ParasutError, describeParasutError } from "./errors";
import { assertRequestAllowed } from "./guard";
import { maskForLog } from "./mask";
import { SlidingWindowLimiter } from "./rate-limit";
import { getAccessToken } from "./tokens";

/** JSON:API kaynak nesnesi */
export type Resource<A = Record<string, unknown>> = {
  id: string;
  type: string;
  attributes: A;
  relationships?: Record<string, { data?: { id: string; type: string } | { id: string; type: string }[] | null }>;
};

export type Document<A = Record<string, unknown>> = {
  data: Resource<A> | Resource<A>[];
  included?: Resource[];
  meta?: { current_page?: number; total_pages?: number; total_count?: number; per_page?: number };
};

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

type RequestOptions = {
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  jobId?: string;
  /** false: firma numarası olmadan /v4/... (yalnızca /me) */
  companyScoped?: boolean;
};

type InternalOptions = RequestOptions & { allowSalesOfferDelete?: boolean };

let limiter: SlidingWindowLimiter | undefined;
function getLimiter() {
  limiter ??= new SlidingWindowLimiter(env().PARASUT_RATE_LIMIT_PER_10S, 10_000);
  return limiter;
}

const MAX_429_RETRIES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function retryAfterMs(res: Response): number {
  const h = res.headers.get("retry-after");
  const s = h ? Number(h) : NaN;
  return Number.isFinite(s) && s > 0 ? s * 1000 : 10_000;
}

/**
 * Paraşüt API v4 istemcisi.
 *
 * - Bilerek DELETE yöntemi sunmaz: CRM Paraşüt'ten veri silmez (bkz. guard.ts).
 * - PARASUT_WRITES_ENABLED=false iken yalnızca GET çalışır.
 * - 10 saniyelik istek limitine uyar, 429'da bekleyip yeniden dener.
 * - 401'de token'ı bir kez yenileyip yeniden dener.
 * - Her isteği api_logs tablosuna kişisel veriler maskeli olarak yazar.
 */
export class ParasutClient {
  constructor(private readonly fetchFn: typeof fetch = fetch) {}

  get<A = Record<string, unknown>>(path: string, opts: Omit<RequestOptions, "body"> = {}) {
    return this.request<Document<A>>("GET", path, opts);
  }

  post<A = Record<string, unknown>>(path: string, body: unknown, opts: Omit<RequestOptions, "body"> = {}) {
    return this.request<Document<A>>("POST", path, { ...opts, body });
  }

  put<A = Record<string, unknown>>(path: string, body: unknown, opts: Omit<RequestOptions, "body"> = {}) {
    return this.request<Document<A>>("PUT", path, { ...opts, body });
  }

  patch<A = Record<string, unknown>>(path: string, body: unknown, opts: Omit<RequestOptions, "body"> = {}) {
    return this.request<Document<A>>("PATCH", path, { ...opts, body });
  }

  /**
   * TEK SİLME İSTİSNASI: kullanıcının onay penceresinde onayladığı, faturalanmamış bir teklifin
   * Paraşüt kopyasını siler. Yalnızca src/lib/quotes/service.ts içindeki deleteQuote çağırır.
   * Guard, bu yöntem dışında ve sales_offers/{id} dışındaki her silmeyi engeller.
   */
  destroySalesOffer(salesOfferId: string, opts: { jobId?: string } = {}) {
    if (!/^\d+$/.test(salesOfferId)) throw new ParasutError(`Geçersiz teklif numarası: ${salesOfferId}`);
    return this.request<Document | undefined>("DELETE", `sales_offers/${salesOfferId}`, { ...opts, allowSalesOfferDelete: true });
  }

  /** Firma dışı uç: /v4/me (bağlanan kullanıcı ve firmaları) */
  me() {
    return this.request<Document>("GET", "me", { companyScoped: false, query: { include: "user_roles,companies" } });
  }

  private buildUrl(path: string, query: RequestOptions["query"], companyScoped: boolean) {
    const e = env();
    const clean = path.replace(/^\/+/, "");
    const base = companyScoped
      ? `${e.PARASUT_API_BASE}/v4/${encodeURIComponent(e.PARASUT_COMPANY_ID)}/${clean}`
      : `${e.PARASUT_API_BASE}/v4/${clean}`;
    const url = new URL(base);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    }
    return url;
  }

  private async request<T>(method: Method, path: string, opts: InternalOptions): Promise<T> {
    assertRequestAllowed(method, path, {
      writesEnabled: env().PARASUT_WRITES_ENABLED,
      allowSalesOfferDelete: method === "DELETE" && opts.allowSalesOfferDelete === true,
    });
    if (opts.companyScoped !== false && !env().PARASUT_COMPANY_ID) {
      throw new ParasutError("PARASUT_COMPANY_ID tanımlı değil");
    }
    const url = this.buildUrl(path, opts.query, opts.companyScoped !== false);

    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      await getLimiter().acquire();
      const token = await getAccessToken({ forceRefresh: refreshed });
      const started = Date.now();
      let res: Response;
      try {
        res = await this.fetchFn(url, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/vnd.api+json",
            ...(opts.body !== undefined ? { "Content-Type": "application/vnd.api+json" } : {}),
          },
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        });
      } catch (err) {
        await this.log(method, url, opts, undefined, undefined, Date.now() - started, String(err));
        throw new ParasutError(`Paraşüt'e ulaşılamadı: ${String(err)}`, undefined, undefined, true);
      }
      const text = await res.text();
      let json: unknown = undefined;
      try {
        json = text ? JSON.parse(text) : undefined;
      } catch {
        json = { raw: text.slice(0, 2000) };
      }
      await this.log(method, url, opts, res.status, json, Date.now() - started);

      if (res.status === 401 && !refreshed) {
        refreshed = true;
        continue;
      }
      if (res.status === 429 && attempt < MAX_429_RETRIES) {
        const wait = retryAfterMs(res);
        getLimiter().pause(wait);
        await sleep(wait);
        continue;
      }
      if (!res.ok) {
        const detail = describeParasutError(json) ?? res.statusText;
        const hint =
          res.status === 403
            ? " (Paraşüt'te bağlanan kullanıcıda 'Uygulama Entegrasyonları' yetkisi açık mı?)"
            : "";
        throw new ParasutError(
          `Paraşüt ${method} ${path} → ${res.status}: ${detail}${hint}`,
          res.status,
          json,
          res.status === 429 || res.status >= 500,
        );
      }
      return json as T;
    }
  }

  private async log(
    method: string,
    url: URL,
    opts: RequestOptions,
    status: number | undefined,
    response: unknown,
    durationMs: number,
    error?: string,
  ) {
    try {
      await db.apiLog.create({
        data: {
          method,
          path: url.pathname + url.search,
          requestBody: maskForLog(opts.body) as Prisma.InputJsonValue | undefined,
          status: status ?? null,
          responseBody: maskForLog(response) as Prisma.InputJsonValue | undefined,
          error: error ?? null,
          durationMs,
          jobId: opts.jobId ?? null,
        },
      });
    } catch (e) {
      console.error("api_logs yazılamadı", e);
    }
  }
}

export const parasut = new ParasutClient();

/** JSON:API listesini sayfa sayfa dolaşır (Paraşüt sayfa boyutu en fazla 25). */
export async function* paginate<A>(
  client: ParasutClient,
  path: string,
  query: Record<string, string | number | undefined> = {},
  jobId?: string,
): AsyncGenerator<{ items: Resource<A>[]; included: Resource[]; page: number; totalPages: number }> {
  let page = 1;
  for (;;) {
    const doc = await client.get<A>(path, { query: { ...query, "page[number]": page, "page[size]": 25 }, jobId });
    const items = Array.isArray(doc.data) ? doc.data : [doc.data];
    const totalPages = doc.meta?.total_pages ?? 1;
    yield { items, included: doc.included ?? [], page, totalPages };
    if (page >= totalPages || items.length === 0) return;
    page++;
  }
}
