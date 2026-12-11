-- Başlangıç sözleşme türleri (yeni türler ekrandan eklenir)
INSERT INTO "contract_types" ("id", "key", "name", "counterparty", "is_hr", "active") VALUES
  ('ct_veri_merkezi', 'veri-merkezi', 'Veri merkezi hizmet sözleşmesi', 'CUSTOMER', false, true),
  ('ct_kvkk', 'kvkk', 'KVKK / veri işleme sözleşmesi', 'CUSTOMER', false, true),
  ('ct_nda', 'gizlilik', 'Gizlilik sözleşmesi (NDA)', 'CUSTOMER', false, true),
  ('ct_personel', 'personel', 'Personel sözleşmesi', 'EMPLOYEE', true, true),
  ('ct_sistem_destek', 'sistem-destek', 'Sistem destek anlaşması', 'CUSTOMER', false, true)
ON CONFLICT ("key") DO NOTHING;

-- Var olan sistem rollerine sözleşme yetkileri
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r."id", p.perm
FROM "roles" r
JOIN (VALUES
  ('yonetici', 'contracts.read.all'), ('yonetici', 'contracts.read.own'), ('yonetici', 'contracts.write'),
  ('yonetici', 'contracts.templates'), ('yonetici', 'contracts.hr'),
  ('satis', 'contracts.read.own'), ('satis', 'contracts.write'),
  ('finans', 'contracts.read.all'),
  ('muhasebe', 'contracts.read.all'), ('muhasebe', 'contracts.write')
) AS p(role_key, perm) ON p.role_key = r."key"
ON CONFLICT DO NOTHING;
