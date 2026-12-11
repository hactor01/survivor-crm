import { randomToken, sha256Base64Url } from "@/lib/crypto";
import { env } from "@/lib/env";
import { ParasutError } from "./errors";

/**
 * Paraşüt OAuth 2.0 Authorization Code + PKCE akışı.
 * Kaynak: https://devhub.parasut.com/oauth-rehberi
 */

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in?: number;
  token_type: string;
  scope?: string;
};

type FetchFn = typeof fetch;

function realmUrl(path: "auth" | "token") {
  return `${env().PARASUT_AUTH_BASE}/realms/parasut/protocol/openid-connect/${path}`;
}

export function createPkcePair() {
  const codeVerifier = randomToken(48); // 64 karakter, RFC 7636 kümesinde
  return { codeVerifier, codeChallenge: sha256Base64Url(codeVerifier) };
}

export function buildAuthorizeUrl(state: string, codeChallenge: string): string {
  const e = env();
  const url = new URL(realmUrl("auth"));
  url.searchParams.set("client_id", e.PARASUT_CLIENT_ID);
  url.searchParams.set("redirect_uri", e.PARASUT_REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  // offline_access: kullanıcının Paraşüt oturumundan bağımsız, kalıcı refresh token
  url.searchParams.set("scope", "openid offline_access");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("kc_idp_hint", "parasut");
  return url.toString();
}

async function tokenRequest(params: Record<string, string>, fetchFn: FetchFn): Promise<TokenResponse> {
  const e = env();
  const body = new URLSearchParams({
    ...params,
    client_id: e.PARASUT_CLIENT_ID,
    client_secret: e.PARASUT_CLIENT_SECRET,
  });
  const res = await fetchFn(realmUrl("token"), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const desc = (json.error_description || json.error || res.statusText) as string;
    throw new ParasutError(`Paraşüt token isteği başarısız: ${desc}`, res.status, undefined, res.status >= 500);
  }
  if (typeof json.access_token !== "string" || typeof json.refresh_token !== "string") {
    throw new ParasutError("Paraşüt token yanıtı beklenen alanları içermiyor");
  }
  return json as unknown as TokenResponse;
}

export function exchangeCode(code: string, codeVerifier: string, fetchFn: FetchFn = fetch) {
  return tokenRequest(
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: env().PARASUT_REDIRECT_URI,
      code_verifier: codeVerifier,
    },
    fetchFn,
  );
}

export function refreshAccessToken(refreshToken: string, fetchFn: FetchFn = fetch) {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken }, fetchFn);
}
