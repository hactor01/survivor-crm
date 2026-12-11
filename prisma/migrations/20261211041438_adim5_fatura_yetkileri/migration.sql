-- Faturala: Yönetici, Satış, Muhasebe. Gönder: Yönetici, Muhasebe.
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r."id", p.perm
FROM "roles" r
JOIN (VALUES
  ('yonetici', 'invoices.create'), ('yonetici', 'invoices.send'),
  ('satis', 'invoices.create'),
  ('muhasebe', 'invoices.create'), ('muhasebe', 'invoices.send')
) AS p(role_key, perm) ON p.role_key = r."key"
ON CONFLICT DO NOTHING;
