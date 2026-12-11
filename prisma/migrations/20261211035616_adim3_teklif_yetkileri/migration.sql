-- Var olan sistem rollerine teklif ve ayar yetkilerini ekler.
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r."id", p.perm
FROM "roles" r
JOIN (VALUES
  ('yonetici', 'quotes.read.all'), ('yonetici', 'quotes.read.own'), ('yonetici', 'quotes.write'), ('yonetici', 'quotes.delete'), ('yonetici', 'settings.manage'),
  ('satis', 'quotes.read.own'), ('satis', 'quotes.write'), ('satis', 'quotes.delete'),
  ('finans', 'quotes.read.all'),
  ('muhasebe', 'quotes.read.all'), ('muhasebe', 'quotes.write'), ('muhasebe', 'quotes.delete')
) AS p(role_key, perm) ON p.role_key = r."key"
ON CONFLICT DO NOTHING;
