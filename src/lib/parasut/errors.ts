export class ParasutError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown,
    /** Kuyruk bu hatada işi yeniden denemeli mi? */
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "ParasutError";
  }
}

export class ParasutNotConnectedError extends ParasutError {
  constructor() {
    super("Paraşüt bağlantısı kurulmamış. Ayarlar > Paraşüt sayfasından bağlayın.");
    this.name = "ParasutNotConnectedError";
  }
}

/** Kuralı çiğneyecek bir istek kod tarafından engellendi. Asla yeniden denenmez. */
export class ParasutGuardError extends ParasutError {
  constructor(message: string) {
    super(message);
    this.name = "ParasutGuardError";
  }
}

/** Paraşüt JSON:API hata gövdesinden okunur bir mesaj çıkarır. */
export function describeParasutError(body: unknown): string | undefined {
  if (body && typeof body === "object" && "errors" in body) {
    const errors = (body as { errors?: { title?: string; detail?: string }[] }).errors;
    if (Array.isArray(errors) && errors.length) {
      return errors.map((e) => e.detail || e.title).filter(Boolean).join("; ");
    }
  }
  return undefined;
}
