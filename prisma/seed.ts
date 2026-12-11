/**
 * Örnek veri: roller, kullanıcılar, müşteriler.
 * Çalıştırma: npm run db:seed
 * Paraşüt'e hiçbir istek atmaz. Tekrar çalıştırılabilir (var olan kayıtlara dokunmaz).
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { hashPassword } from "../src/lib/auth/password";
import { DEFAULT_ROLES } from "../src/lib/auth/permissions";
import { db } from "../src/lib/db";

function generatePassword() {
  return randomBytes(12).toString("base64url");
}

async function main() {
  // 1) Roller ve varsayılan yetkiler (yalnızca rol yoksa yetkileri yazar; ekrandan yapılan değişiklikler korunur)
  const roles: Record<string, string> = {};
  for (const r of DEFAULT_ROLES) {
    const existing = await db.role.findUnique({ where: { key: r.key } });
    if (existing) {
      roles[r.key] = existing.id;
      continue;
    }
    const role = await db.role.create({
      data: { key: r.key, name: r.name, isSystem: true, permissions: { create: r.permissions.map((permission) => ({ permission })) } },
    });
    roles[r.key] = role.id;
  }

  // 2) Yönetici kullanıcısı
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@survivor.local").toLowerCase();
  const created: { email: string; password: string; role: string }[] = [];
  if (!(await db.user.findUnique({ where: { email: adminEmail } }))) {
    const password = process.env.SEED_ADMIN_PASSWORD ?? generatePassword();
    await db.user.create({ data: { name: "Sistem Yöneticisi", email: adminEmail, roleId: roles.yonetici, passwordHash: await hashPassword(password) } });
    created.push({ email: adminEmail, password: process.env.SEED_ADMIN_PASSWORD ? "(SEED_ADMIN_PASSWORD)" : password, role: "Yönetici" });
  }

  // 2b) Sözleşme şablon iskeletleri (hukuki metin içermez; metin eklenene kadar imzaya gönderilemez)
  const types = await db.contractType.findMany({ include: { _count: { select: { templates: true } } } });
  for (const t of types) {
    if (t._count.templates > 0) continue;
    const party = t.counterparty === "EMPLOYEE"
      ? "{{calisan_ad}} (bundan sonra \"Çalışan\" olarak anılacaktır)"
      : "{{musteri_unvan}}, {{musteri_adres}}, {{musteri_vergi_dairesi}} V.D. {{musteri_vkn}} (bundan sonra \"Müşteri\" olarak anılacaktır)";
    await db.contractTemplate.create({
      data: {
        typeId: t.id,
        name: `${t.name} (iskelet)`,
        body: [
          "# Taraflar",
          "{{sirket_unvan}}, {{sirket_adres}}, {{sirket_vergi_dairesi}} V.D. {{sirket_vkn}} (bundan sonra \"Şirket\" olarak anılacaktır) ile",
          party,
          "arasında aşağıdaki şartlarla {{bugun}} tarihinde imzalanmıştır.",
          "",
          "# Süre",
          "Sözleşme {{baslangic_tarihi}} tarihinde başlar, {{bitis_tarihi}} tarihinde sona erer.",
          "",
          "# Sözleşme metni",
          "{{metin_eklenecek}}",
          "",
          "# İmzalar",
          "Şirket: {{sirket_unvan}}",
          t.counterparty === "EMPLOYEE" ? "Çalışan: {{calisan_ad}}" : "Müşteri: {{musteri_unvan}} – Yetkili: {{musteri_yetkili}}",
        ].join("\n"),
      },
    });
  }

  // 3) Örnek kullanıcılar (yalnızca geliştirme için; SEED_SAMPLE_DATA=false ile kapatılır)
  const sample = process.env.SEED_SAMPLE_DATA !== "false";
  if (!sample) return printResult(created);

  const sampleUsers = [
    { name: "Örnek Satış 1", email: "satis1@survivor.local", role: "satis" },
    { name: "Örnek Satış 2", email: "satis2@survivor.local", role: "satis" },
    { name: "Örnek Finans", email: "finans@survivor.local", role: "finans" },
    { name: "Örnek Muhasebe", email: "muhasebe@survivor.local", role: "muhasebe" },
    { name: "Örnek NOC Personeli", email: "noc@survivor.local", role: "personel" },
  ];
  const ids: Record<string, string> = {};
  for (const u of sampleUsers) {
    const existing = await db.user.findUnique({ where: { email: u.email } });
    if (existing) {
      ids[u.email] = existing.id;
      continue;
    }
    const password = generatePassword();
    const user = await db.user.create({ data: { name: u.name, email: u.email, roleId: roles[u.role], passwordHash: await hashPassword(password) } });
    ids[u.email] = user.id;
    created.push({ email: u.email, password, role: u.role });
  }

  // 4) Örnek müşteriler (hayali firmalar; VKN'ler algoritmaya uygun ama gerçek değil)
  const customers = [
    {
      type: "COMPANY" as const, title: "Örnek Lojistik A.Ş.", shortName: "Örnek Lojistik", taxNumber: "1234567890", taxOffice: "Kozyatağı",
      city: "İstanbul", district: "Ataşehir", address: "Örnek Mah. Deneme Sok. No:1", email: "bilgi@ornek-lojistik.test", phone: "0216 000 00 01",
      owner: "satis1@survivor.local", persons: [{ name: "Ayşe Deneme", title: "BT Müdürü", email: "ayse@ornek-lojistik.test", phone: "0532 000 00 01", isPrimary: true }],
    },
    {
      type: "COMPANY" as const, title: "Deneme Sağlık Hizmetleri Ltd. Şti.", shortName: "Deneme Sağlık", taxNumber: "2345678909", taxOffice: "Çankaya",
      city: "Ankara", district: "Çankaya", address: "Test Cad. No:22", email: "it@deneme-saglik.test", phone: "0312 000 00 02",
      owner: "satis2@survivor.local", persons: [
        { name: "Mert Örnek", title: "Bilgi İşlem Sorumlusu", email: "mert@deneme-saglik.test", phone: "0533 000 00 02", isPrimary: true },
        { name: "Elif Test", title: "Satın Alma", email: "elif@deneme-saglik.test", phone: null, isPrimary: false },
      ],
    },
    {
      type: "COMPANY" as const, title: "Test Üretim Sanayi A.Ş.", shortName: "Test Üretim", taxNumber: "3456789014", taxOffice: "Nilüfer",
      city: "Bursa", district: "Nilüfer", address: "OSB 3. Cad. No:5", email: "muhasebe@test-uretim.test", phone: "0224 000 00 03",
      owner: "satis1@survivor.local", persons: [{ name: "Can Deneme", title: "Fabrika Müdürü", email: null, phone: "0534 000 00 03", isPrimary: true }],
    },
    {
      type: "PERSON" as const, title: "Zeynep Örnekoğlu", shortName: null, taxNumber: "10000000146", taxOffice: null,
      city: "İzmir", district: "Konak", address: "Deneme Sok. 7/3", email: "zeynep@ornek.test", phone: "0535 000 00 04",
      owner: "satis2@survivor.local", persons: [],
    },
  ];
  for (const c of customers) {
    if (await db.customer.findUnique({ where: { taxNumber: c.taxNumber } })) continue;
    const { owner, persons, ...data } = c;
    await db.customer.create({
      data: {
        ...data,
        ownerId: ids[owner],
        kvkkConsent: true,
        kvkkConsentAt: new Date(),
        kvkkConsentText: "Örnek veri: açık rıza alındı.",
        contactPersons: { create: persons },
      },
    });
  }

  // 5) Örnek ürünler. Gerçekte ürünler Paraşüt'ten gelir; bunlar yalnızca Paraşüt bağlantısı
  // kurulmadan denemek için. İlk gerçek senkrondan sonra "Paraşüt'te bulunamadı" olarak işaretlenirler.
  const products = [
    { code: "HZM-DESTEK", name: "Aylık sistem destek hizmeti", unit: "Ay", vatRate: "20", listPrice: "15000", currency: "TRL" },
    { code: "HZM-NOC", name: "7/24 NOC izleme hizmeti", unit: "Ay", vatRate: "20", listPrice: "750", currency: "USD" },
    { code: "LIS-FW", name: "Güvenlik duvarı lisansı (1 yıl)", unit: "Adet", vatRate: "20", listPrice: "1200", currency: "USD" },
    { code: "DON-SW24", name: "24 port yönetilebilir switch", unit: "Adet", vatRate: "20", listPrice: "42000", currency: "TRL" },
    { code: "HZM-KURULUM", name: "Kurulum ve devreye alma", unit: "Saat", vatRate: "20", listPrice: "2500", currency: "TRL" },
  ];
  for (const [i, p] of products.entries()) {
    const parasutProductId = `ornek-${i + 1}`;
    if (await db.product.findUnique({ where: { parasutProductId } })) continue;
    await db.product.create({ data: { ...p, parasutProductId, lastSyncedAt: new Date() } });
  }

  printResult(created);
}

function printResult(created: { email: string; password: string; role: string }[]) {
  if (!created.length) {
    console.log("Seed: yeni kullanıcı oluşturulmadı (hepsi zaten var).");
    return;
  }
  console.log("\nOluşturulan kullanıcılar (şifreleri bir yere not edin, tekrar gösterilmez):");
  for (const c of created) console.log(`  ${c.role.padEnd(10)} ${c.email.padEnd(28)} ${c.password}`);
  console.log("");
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await db.$disconnect();
    process.exit(1);
  });
