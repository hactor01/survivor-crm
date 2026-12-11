/** Yetki anahtarları. Roller bu anahtarlarla veritabanında tanımlanır, ekrandan değiştirilebilir. */
export const PERMISSIONS = {
  "customers.read.all": "Tüm müşterileri görme",
  "customers.read.own": "Yalnızca sorumlu olduğu müşterileri görme",
  "customers.write": "Müşteri ekleme ve düzenleme",
  "customers.archive": "Müşteri arşivleme",
  "customers.finance.read": "Müşterinin Paraşüt bakiyesini görme",
  "kvkk.manage": "KVKK silme taleplerini yönetme",
  "products.read": "Ürün listesini görme",
  "products.cost.read": "Ürün alış fiyatını görme",
  "parasut.connect": "Paraşüt bağlantısını kurma",
  "parasut.sync": "Paraşüt senkronunu başlatma",
  "sync_errors.manage": "Senkron hatalarını görme ve yeniden deneme",
  "users.manage": "Kullanıcı ve rol yönetimi",
  "audit.read": "Değişiklik kayıtlarını görme",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** İlk kurulumda oluşturulan roller. Sonradan ekrandan değiştirilebilir. */
export const DEFAULT_ROLES: { key: string; name: string; permissions: Permission[] }[] = [
  { key: "yonetici", name: "Yönetici", permissions: ALL_PERMISSIONS },
  {
    key: "satis",
    name: "Satış",
    permissions: ["customers.read.own", "customers.write", "products.read"],
  },
  {
    key: "finans",
    name: "Finans",
    permissions: ["customers.read.all", "customers.finance.read", "products.read", "products.cost.read"],
  },
  {
    key: "muhasebe",
    name: "Muhasebe",
    permissions: [
      "customers.read.all",
      "customers.write",
      "customers.finance.read",
      "products.read",
      "products.cost.read",
      "parasut.sync",
      "sync_errors.manage",
    ],
  },
  { key: "personel", name: "Personel", permissions: ["customers.read.all", "products.read"] },
];

export function hasPermission(perms: readonly string[], p: Permission): boolean {
  return perms.includes(p);
}
