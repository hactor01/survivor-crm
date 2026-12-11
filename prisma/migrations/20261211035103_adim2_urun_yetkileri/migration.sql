-- Var olan sistem rollerine ürün yetkilerini ekler (ekrandan yapılmış değişikliklere dokunmaz).
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r."id", p.perm
FROM "roles" r
JOIN (VALUES
  ('yonetici', 'products.read'), ('yonetici', 'products.cost.read'),
  ('satis', 'products.read'),
  ('finans', 'products.read'), ('finans', 'products.cost.read'),
  ('muhasebe', 'products.read'), ('muhasebe', 'products.cost.read'),
  ('personel', 'products.read')
) AS p(role_key, perm) ON p.role_key = r."key"
ON CONFLICT DO NOTHING;
