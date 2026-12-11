# Survivor CRM

Survivor Bilişim için web tabanlı CRM. Müşteri, satış, teklif, sözleşme, envanter ve destek
süreçleri CRM'de yönetilir. Fatura, tahsilat ve muhasebe kayıtları **Paraşüt**'te kalır.
CRM, Paraşüt API v4 ile konuşur: fatura kesmez, yalnızca Paraşüt'te tetikler ve durumu geri okur.

## Değişmez kurallar

- **CRM, Paraşüt'ten asla veri silmez.** İstemcide silme metodu yoktur; `src/lib/parasut/guard.ts`
  her isteği kontrol eder ve DELETE isteklerini durdurur. CRM'de bir kayıt silinir ya da arşivlenirse
  bu Paraşüt'e yansımaz.
- **Tek istisna:** CRM'de bir teklif silinirse, kullanıcı onay penceresinde onaylarsa ve teklif
  henüz faturalanmamışsa, Paraşüt'teki kopyası (`sales_offers/{id}`) da silinir.
  Faturalanmış bir teklif silinemez, yalnızca arşivlenir. Bu işlem adım 3'te (Teklifler) gelecek.
- **Yazma kilidi:** `PARASUT_WRITES_ENABLED="false"` iken CRM Paraşüt'e hiçbir şey yazmaz, yalnızca okur.
  Gerçek firmada `true` yapılmadan önce test firmasında deneme yapılmalı ve onay alınmalıdır.
- Müşteri şifreleri CRM'de tutulmaz.

## Teknoloji

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- PostgreSQL 16 + Prisma 7
- pg-boss: Paraşüt işleri için kuyruk ve yeniden deneme (ayrı bir worker süreci)
- Vitest

## Kolay kurulum (kendi bilgisayarınızda, yazılım bilgisi gerekmez)

1. [Docker Desktop](https://www.docker.com/products/docker-desktop/)'ı kurun ve açın (üst menüde balina simgesi görünmeli).
2. GitHub'da bu sayfada **Code > Download ZIP** ile indirin, İndirilenler klasöründe çift tıklayıp açın.
3. **Terminal**'i açın (Cmd+Boşluk, "Terminal" yazın) ve şunu yapıştırın:
   ```
   cd ~/Downloads/survivor-crm-main && bash kurulum.sh
   ```
4. Sorulara cevap verin: Paraşüt Client ID, Client Secret (yazarken görünmez), firma numarası, giriş e-postanız ve
   Paraşüt'e yazma izni (yalnızca demo/test firmasında "evet"). İlk kurulum 5-10 dakika sürer.
5. Bitince tarayıcıda `http://localhost:3000` açılır; ekranda yazan e-posta ve şifreyle girin.
6. **Paraşüt bağlantısı > Paraşüt Hesabımı Bağla** ile Paraşüt'e giriş yapıp izin verin.

**Paraşüt'te yalnızca `https://crm.survivorbilisim.com/parasut/callback` kayıtlıysa** (localhost yoksa):
`bash yerel-https.sh` çalıştırın. Bilgisayar bu adresi kendine yönlendirir (`/etc/hosts`, Mac şifresi bir kez sorulur),
CRM yerel https ile `https://crm.survivorbilisim.com` adresinde açılır (tarayıcı bir kez sertifika uyarısı gösterir).
Geri almak için `bash yerel-https.sh kapat`. Canlı sunucuya geçmeden önce mutlaka kapatın.

Durdurmak: `docker compose stop` · Yeniden başlatmak: `bash kurulum.sh` (verileriniz silinmez).

Yeni sürüme güncellemek (ayarlarınız ve verileriniz korunur):
```
cd ~/Downloads && curl -fsSL -o crm.zip https://codeload.github.com/hactor01/survivor-crm/zip/refs/heads/main && unzip -oq crm.zip && rm crm.zip && cd survivor-crm-main && bash kurulum.sh
```
Ayarları değiştirmek için klasördeki `.env` dosyasını düzenleyip `bash kurulum.sh` çalıştırın.

## Kurulum (geliştirme)

Gerekenler: Node.js 22+, PostgreSQL 16+.

```bash
# 1. Bağımlılıklar
npm install

# 2. Veritabanı (örnek)
sudo -u postgres psql -c "CREATE USER crm WITH PASSWORD 'crm' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE survivor_crm OWNER crm;"

# 3. Ortam değişkenleri
cp .env.example .env
openssl rand -base64 32   # çıkan değeri .env içindeki ENCRYPTION_KEY'e yazın

# 4. Tablolar ve örnek veri
npm run db:migrate
npm run db:seed           # oluşturulan kullanıcıların şifrelerini ekrana yazar, not alın

# 5. Çalıştırma (iki ayrı terminal)
npm run dev               # web: http://localhost:3000
npm run worker            # Paraşüt kuyruğu
```

Worker çalışmazsa Paraşüt işleri kuyrukta bekler. Web tarafı çalışmaya devam eder.

### Komutlar

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusu |
| `npm run build` / `npm start` | Canlı derleme ve çalıştırma |
| `npm run worker` | Paraşüt kuyruk işçisi |
| `npm run db:migrate` | Geliştirmede migration oluşturur ve uygular |
| `npm run db:deploy` | Canlıda migration'ları uygular |
| `npm run db:seed` | Roller, yönetici ve örnek veriler |
| `npm test` | Birim testleri |
| `npm run test:db` | Veritabanı testleri dahil tüm testler (`survivor_crm_test` veritabanı gerekir) |
| `npm run typecheck` / `npm run lint` | Tip ve kod kontrolü |

## Ortam değişkenleri (.env)

| Değişken | Açıklama |
|---|---|
| `DATABASE_URL` | PostgreSQL bağlantısı |
| `APP_URL` | Uygulamanın dış adresi, ör. `https://crm.survivorbilisim.com` |
| `ENCRYPTION_KEY` | 32 bayt base64. Paraşüt token'larını şifreler. Değişirse Paraşüt'e yeniden bağlanmak gerekir |
| `PARASUT_CLIENT_ID` | Paraşüt geliştirici portalındaki Client ID |
| `PARASUT_CLIENT_SECRET` | Paraşüt geliştirici portalındaki Client Secret |
| `PARASUT_REDIRECT_URI` | Geri dönüş adresi. Başvuruda yazılanla **birebir** aynı olmalı |
| `PARASUT_COMPANY_ID` | Paraşüt firma numarası (Paraşüt'e girince adres çubuğundaki sayı) |
| `PARASUT_API_BASE` | `https://api.parasut.com` |
| `PARASUT_AUTH_BASE` | `https://id.parasut.com` |
| `PARASUT_RATE_LIMIT_PER_10S` | 10 saniyedeki istek sınırı (Temel paket: 10) |
| `PARASUT_WRITES_ENABLED` | `"true"` olmadıkça Paraşüt'e yazılmaz |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | İsteğe bağlı. Seed'in oluşturacağı yönetici. Şifre boşsa rastgele üretilir |
| `FILE_STORAGE_DIR` | Yüklenen belgelerin (imzalı sözleşme vb.) klasörü. Varsayılan `./storage`. **Yedeklemeye dahil edin** |
| `SEED_SAMPLE_DATA` | `"false"` ise seed yalnızca rolleri ve yöneticiyi oluşturur (canlı için) |

`.env` dosyası git'e gönderilmez.

## Paraşüt API erişimi nasıl alınır

1. **Ayrı bir test firması açın.** Geliştirme ve denemeler bu firmada yapılır. Gerçek firmaya yazmadan önce
   onay alınır.
2. **Geliştirici hesabı:** <https://devhub.parasut.com> adresinde Paraşüt kullanıcınızla giriş yapın.
3. **Uygulama başvurusu:** "Uygulamalarım" bölümünden yeni uygulama oluşturun.
   - Paket: **Temel** (ücretsiz). Limitler: 10 saniyede 10 istek, ayda 25.000 istek, 1 firma.
   - Geri dönüş adresleri (en fazla 3; başvuru gönderildikten sonra **değiştirilemez**):
     1. `http://localhost:3000/parasut/callback` (geliştirme)
     2. `https://crm.survivorbilisim.com/parasut/callback` (canlı)
     3. Gerekirse yedek bir adres
4. Onaydan sonra **Client ID** ve **Client Secret** değerlerini `.env` dosyasına yazın.
5. **Kullanıcı yetkisi:** Paraşüt > Ayarlar > Kullanıcılar bölümünde bağlantıyı kuracak kullanıcıda
   **"Uygulama Entegrasyonları"** yetkisini açın. Bu yetki varsayılan olarak kapalıdır, kapalıysa API 403 hatası verir.
   Bu iş için ayrı bir entegrasyon kullanıcısı açmanız önerilir.
6. `PARASUT_COMPANY_ID` değerine firma numarasını yazın.
7. CRM'de **Ayarlar > Paraşüt bağlantısı > Paraşüt Hesabımı Bağla**'ya tıklayın, Paraşüt'te izin verin.
   Ardından **Bağlantıyı test et** ile yetkiyi doğrulayın.

Notlar:
- Temel paket tek firmaya izin verir. Hem test hem gerçek firma için iki ayrı uygulama gerekebilir;
  devhubdestek@parasut.com adresine sorulabilir.
- Erişim token'ı 5 dakikada bir yenilenir. Yenileme token'ı 30 gün kullanılmazsa geçersiz olur.
  Worker her gece 04:00'te token'ı yeniler, bu yüzden worker sürekli çalışmalıdır.
- Webhook yalnızca Pro pakette var. CRM bu yüzden Paraşüt'ten periyodik okuma yapar.

## Paraşüt bağlantısı nasıl çalışır

- OAuth 2.0 Authorization Code + PKCE. Token'lar veritabanında AES-256-GCM ile şifreli tutulur.
- Her Paraşüt isteği `api_logs` tablosuna yazılır. Kişisel veriler ve token'lar maskelenir.
- İstekler 10 sn / 10 istek sınırına uyar. 429 yanıtında beklenip yeniden denenir.
- Kuyruktaki işler hata alırsa artan aralıklarla 5 kez yeniden denenir. Kalıcı hatalar
  **Senkron hataları** ekranına düşer ve oradan yeniden denenebilir.

## Canlıya alma (özet)

- Sunucuda PostgreSQL, Node.js 22 ve bir ters vekil (nginx veya Caddy) ile HTTPS kurulmalıdır.
  `crm.survivorbilisim.com` alt alan adı sunucuya yönlendirilir, SSL sertifikası (ör. Let's Encrypt) alınır.
- `.env`: `APP_URL=https://crm.survivorbilisim.com`,
  `PARASUT_REDIRECT_URI=https://crm.survivorbilisim.com/parasut/callback`, `SEED_SAMPLE_DATA=false`.
- `npm ci && npm run db:deploy && npm run db:seed && npm run build`
- `npm start` (web) ve `npm run worker` (kuyruk) iki ayrı servis olarak çalıştırılır (systemd veya pm2).

## Geliştirme sırası

1. ✅ Müşteriler + Paraşüt bağlantısı
2. ✅ Ürün senkronu
3. ✅ Teklifler
4. ✅ Sözleşmeler
5. ✅ Fatura aktarımı
6. Geri okuma ve Dashboard
7. Destek talepleri (NOC, SOC, sistem destek, network destek)
8. Stok ve tüm faturalar

## Adım 1: nasıl test edilir

1. Kurulumu yapın, `npm run db:seed` çıktısındaki yönetici bilgisiyle giriş yapın.
2. **Müşteriler > Yeni müşteri** ile bir firma ekleyin. Geçersiz VKN ve aynı VKN ile ikinci kayıt reddedilmelidir.
3. Müşteri kartında yetkili kişi ekleyin, düzenleyin, kaldırın. **Son değişiklikler** bölümünde kim, neyi, ne zaman değiştirdi görünür.
4. `satis1@survivor.local` ile giriş yapın: yalnızca kendisine atanmış müşterileri görmeli, ayar ekranlarına girememelidir.
5. **Kullanıcılar ve roller** ekranında yeni kullanıcı ekleyin, rol yetkilerini değiştirin.
6. KVKK: müşteri kartından silme talebi açın, **KVKK talepleri** ekranından anonimleştirin. Paraşüt'e dokunulmaz.
7. Paraşüt (test firması): `.env`'e test uygulamasının bilgilerini yazın, **Paraşüt bağlantısı** ekranından bağlanın,
   **Bağlantıyı test et**'e basın, ardından **İçe aktarımı başlat** ile carileri çekin (yalnızca okur).
   Worker açık olmalıdır.
8. Yazma testi (yalnızca test firmasında): `PARASUT_WRITES_ENABLED="true"` yapın, web ve worker'ı yeniden başlatın.
   Yeni müşteri kaydedince Paraşüt test firmasında cari oluşmalı, kartta "Paraşüt ile eşleşik" görünmelidir.

## Adım 2: Ürün senkronu nasıl test edilir

Ürünlerin ana kaydı Paraşüt'tedir. CRM ürünleri yalnızca okur, Paraşüt'e ürün yazmaz ve silmez.

1. `npm run db:seed` örnek 5 ürün ekler. **Ürünler** menüsünde görünür.
   Satış ve Personel alış fiyatını göremez; Finans, Muhasebe ve Yönetici görür.
2. Paraşüt test firmasına bağlıyken **Ürünler > Paraşüt'ten güncelle**'ye basın (worker açık olmalı).
   Paraşüt'teki tüm ürünler gelir, arşivliler **Arşivli ürünler** altında listelenir.
3. Paraşüt'te bir ürünün fiyatını değiştirip tekrar güncelleyin: CRM'de yeni fiyat görünmelidir.
4. Paraşüt'te bulunmayan ürünler (ör. örnek ürünler) silinmez, "Paraşüt'te bulunamadı" olarak işaretlenip arşive düşer.
5. Otomatik güncelleme her gün 08:00, 13:00 ve 18:00'de çalışır. Her güncelleme 25 ürün başına 1 istek harcar.

## Adım 3: Teklifler nasıl test edilir

Teklif CRM'de doğar. "Gönderildi olarak işaretle" denince o sürüm dondurulur ve
(yazma açıksa) Paraşüt'e teklif kopyası (`sales_offers`) olarak gönderilir.

1. **Ayarlar > Şirket bilgileri**: unvan, adres, VKN, IBAN, logo ve varsayılan teklif koşullarını girin.
2. **Teklifler > Yeni teklif** (ya da müşteri kartında **Teklif hazırla**): kalem ekleyin, ürün seçin, iskonto ve KDV
   girin. Toplamlar anında hesaplanır. Dövizli teklifte kur Paraşüt'ten (TCMB satış) alınabilir ya da elle girilir.
3. Kaydedince `TKL-YYYY-0001` numarası verilir. **PDF** ile teklif belgesini açın.
4. **Gönderildi olarak işaretle**: sürüm donar, artık düzenlenemez. Değişiklik için **Yeni revizyon aç**;
   eski sürümün PDF'i "Gönderilen sürümler" altında kalır.
5. **Kabul edildi / Reddedildi** ile sonucu işleyin (Paraşüt'teki teklif durumu da güncellenir).
6. **Sil**: onay penceresi çıkar. Paraşüt'te kopyası varsa onay penceresi bunu açıkça yazar ve yalnızca o teklif
   kopyası silinir. Faturalanmış teklif silinemez, yalnızca arşivlenir. Paraşüt'e yazma kapalıyken
   Paraşüt kopyası olan teklif silinmez.
7. Satış rolü yalnızca kendi müşterilerine teklif hazırlar ve kendi tekliflerini görür.

Test firmasında doğrulanacaklar: teklif kopyasının Paraşüt'te doğru göründüğü, revizyonda (PUT)
kalemlerin çoğalmadan yenilendiği.

## Adım 4: Sözleşmeler nasıl test edilir

Sözleşmeler yalnızca CRM'dedir; Paraşüt'e bir şey gönderilmez. Taksitlerin faturalanması 5. adımdadır.

1. **Ayarlar > Sözleşme şablonları**: beş başlangıç türü hazırdır (veri merkezi, KVKK, NDA, personel, sistem destek).
   `npm run db:seed` her tür için bir **iskelet** şablon ekler; hukuki metin içermez. Kendi metninizi yapıştırıp
   sağdaki listeden `{{musteri_unvan}}` gibi değişkenleri ekleyin. Şablon değişince sürümü artar,
   hazırlanmış sözleşmeler etkilenmez. Yeni tür ekranda eklenebilir.
2. **Sözleşmeler > Yeni sözleşme** (ya da kabul edilmiş teklifte **Sözleşme hazırla**): tür, şablon, karşı taraf
   (müşteri ya da çalışan), süre, tutar ve ödeme planı seçin. Kaydedince `SZL-YYYY-0001` numarası verilir,
   metin şablondan dolar ve ödeme planı (aylık / 3 aylık / yıllık / tek seferlik) oluşur.
3. Metinde `[eksik: …]` kalan alanlar varsa sözleşme imzaya gönderilemez ve imzalandı yapılamaz.
   **Düzenle** ekranında metni tamamlayın. Şirket bilgileri boşsa (`sirket_adres` vb.) önce **Şirket bilgileri**ni doldurun.
4. **İmzaya gönderildi → İmzalandı**, imzalı PDF'i **Belgeler** bölümünden yükleyin. **PDF** taslakta "TASLAK" filigranlıdır.
5. **Feshet**: fesih tarihinden sonraki faturalanmamış taksitler iptal edilir.
6. Bitişine "uyarı günü"nden az kalan sözleşmeler Özet ekranında ve **90 gün içinde bitecekler** listesinde görünür.
   Otomatik yenilenmeyen sözleşmeler bitiş tarihinden sonraki gece "Süresi doldu" olur (worker gerekir).
7. Çalışanlarla yapılan sözleşmeleri (personel, çalışan NDA'sı) yalnızca "Çalışan sözleşmeleri" yetkisi olanlar
   (varsayılan: Yönetici) görür. Satış yalnızca kendi sözleşmelerini görür.

## Adım 5: Fatura aktarımı nasıl test edilir

CRM fatura **kesmez**; Paraşüt'te satış faturası oluşturulmasını tetikler ve durumunu geri okur.

- **Faturala**: Satış ve Muhasebe (ve Yönetici). Tekliften faturada fatura, Paraşüt'teki teklif kopyasına bağlanır
  (Paraşüt'te teklif faturaya dönüşmüş görünür). Sözleşmede her taksitin yanında ayrı **Faturala** vardır.
- **Gönder** (e-Fatura / e-Arşiv): yalnızca Muhasebe (ve Yönetici). Alıcı e-Fatura mükellefiyse e-Fatura,
  değilse e-Arşiv olarak gönderilir. **Ayarlar > Paraşüt bağlantısı > Fatura ayarları**ndan kapatılabilir
  (kapalıysa gönderim Paraşüt'te yapılır) ve e-Fatura senaryosu (temel / ticari) seçilir.
- Aynı teklif veya taksit için ikinci fatura açılmaz: her talep Paraşüt'e tekil bir anahtarla (external reference key)
  gider; tekrar denemede mevcut fatura bulunur.

Adımlar (test firmasında, `PARASUT_WRITES_ENABLED=true` ve worker çalışırken):

1. Gönderilmiş bir teklifte tarih seçip **Faturala**. Teklif "Kabul edildi" olur, talep **Faturalar** ekranında
   "Paraşüt'e aktarılıyor", birkaç saniye sonra "Paraşüt'te oluştu" görünür. Paraşüt'te faturayı ve teklifle bağını kontrol edin.
2. İmzalı bir müşteri sözleşmesinde bir taksit için **Faturala**. Taksit "Faturalandı" olur.
3. Muhasebe kullanıcısıyla **Gönder**. Durum "Gönderiliyor", Paraşüt işlemi bitince "Gönderildi (resmileşti)" ve fatura numarası görünür.
4. Hata olursa talep "Hata" olur, **Senkron hataları**'na düşer; **Yeniden dene** aynı anahtarla tekrar dener.
5. Yazma kilidi kapalıyken (`false`) Faturala "Paraşüt'e yazma kapalı" uyarısı verir; hiçbir şey gönderilmez.

Paraşüt tarafındaki davranış (teklifin faturaya bağlanması, e-Fatura kutusu sorgusu) ancak demo firmaya API
erişimiyle doğrulanabilir; otomatik testler sahte Paraşüt istemcisiyle çalışır (`tests/invoices.db.test.ts`).
