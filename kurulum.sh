#!/usr/bin/env bash
# Survivor CRM: kendi bilgisayarınızda (Mac / Linux / Windows-WSL) tek komutla kurulum ve çalıştırma.
# Kullanım:  bash kurulum.sh
# Gerekli: Docker Desktop (açık olmalı). İlk çalıştırmada sorular sorar ve .env dosyasını oluşturur.
# Sonraki çalıştırmalarda yalnızca günceller ve yeniden başlatır; verileriniz silinmez.
set -euo pipefail
cd "$(dirname "$0")"

say() { printf '\n\033[1m%s\033[0m\n' "$1"; }
fail() { printf '\n\033[31mHATA: %s\033[0m\n' "$1"; exit 1; }

command -v docker >/dev/null 2>&1 || fail "Docker bulunamadı. Docker Desktop'ı kurun: https://www.docker.com/products/docker-desktop/"
docker info >/dev/null 2>&1 || fail "Docker çalışmıyor. Docker Desktop uygulamasını açın, balina simgesi belirince bu komutu tekrar çalıştırın."
docker compose version >/dev/null 2>&1 || fail "Docker Compose bulunamadı. Docker Desktop'ı güncelleyin."

if [ ! -f .env ]; then
  say "Survivor CRM ilk kurulum"
  echo "Paraşüt bilgilerini devhub.parasut.com > API Bilgilerim sayfasından kopyalayın."
  echo "(Yapıştırmak için Cmd+V. Client Secret yazarken ekranda görünmez, bu normaldir.)"
  echo
  read -r -p "Paraşüt Client ID: " CLIENT_ID
  read -r -s -p "Paraşüt Client Secret: " CLIENT_SECRET; echo
  read -r -p "Paraşüt firma numarası (uygulama.parasut.com/SAYI/... adresindeki sayı): " COMPANY_ID
  read -r -p "CRM'e giriş e-postanız [admin@survivor.local]: " ADMIN_EMAIL
  ADMIN_EMAIL=${ADMIN_EMAIL:-admin@survivor.local}
  echo
  echo "Paraşüt'e yazma: CRM'in Paraşüt'te cari, teklif ve fatura oluşturmasına izin verir."
  echo "YALNIZCA demo / test firması için 'evet' yazın. Gerçek firmada 'hayir' bırakın."
  read -r -p "Paraşüt'e yazma açılsın mı? (evet/hayir) [hayir]: " WRITES
  case "$(printf '%s' "${WRITES:-hayir}" | tr '[:upper:]' '[:lower:]')" in evet|e|yes|y) WRITES=true ;; *) WRITES=false ;; esac

  CLIENT_ID=$(printf '%s' "$CLIENT_ID" | tr -d "[:space:]'")
  CLIENT_SECRET=$(printf '%s' "$CLIENT_SECRET" | tr -d "[:space:]'")
  COMPANY_ID=$(printf '%s' "$COMPANY_ID" | tr -cd '0-9')
  [ -n "$CLIENT_ID" ] || fail "Client ID boş olamaz."
  [ -n "$CLIENT_SECRET" ] || fail "Client Secret boş olamaz."
  [ -n "$COMPANY_ID" ] || fail "Firma numarası yalnızca rakamlardan oluşmalı."

  ADMIN_PASSWORD=$(openssl rand -base64 24 | tr -d '/+=' | cut -c1-16)
  umask 077
  cat > .env <<EOF
# Bu dosya kurulum.sh tarafından oluşturuldu. GİZLİDİR: kimseyle paylaşmayın, GitHub'a yüklenmez.
APP_URL='http://localhost:3000'
ENCRYPTION_KEY='$(openssl rand -base64 32)'

PARASUT_CLIENT_ID='${CLIENT_ID}'
PARASUT_CLIENT_SECRET='${CLIENT_SECRET}'
PARASUT_REDIRECT_URI='http://localhost:3000/parasut/callback'
PARASUT_COMPANY_ID='${COMPANY_ID}'
PARASUT_API_BASE='https://api.parasut.com'
PARASUT_AUTH_BASE='https://id.parasut.com'
PARASUT_RATE_LIMIT_PER_10S='10'
# true: CRM Paraşüt'e yazabilir. Yalnızca test firmasında true yapın.
PARASUT_WRITES_ENABLED='${WRITES}'

# İlk yönetici hesabı (yalnızca ilk açılışta kullanılır; şifreyi CRM'de değiştirebilirsiniz)
SEED_ADMIN_EMAIL='${ADMIN_EMAIL}'
SEED_ADMIN_PASSWORD='${ADMIN_PASSWORD}'
SEED_SAMPLE_DATA='false'
EOF
  umask 022
  echo
  echo ".env dosyası oluşturuldu."
fi

say "CRM hazırlanıyor (ilk seferde 5-10 dakika sürebilir)..."
docker compose up -d --build

say "CRM'in açılması bekleniyor..."
for _ in $(seq 1 120); do
  if curl -fsS --noproxy '*' -o /dev/null http://localhost:3000/giris 2>/dev/null; then
    EMAIL=$(grep '^SEED_ADMIN_EMAIL=' .env | cut -d= -f2- | tr -d "'\"")
    PASS=$(grep '^SEED_ADMIN_PASSWORD=' .env | cut -d= -f2- | tr -d "'\"" || true)
    URL=$(grep '^APP_URL=' .env | cut -d= -f2- | tr -d "'\"")
    URL=${URL:-http://localhost:3000}
    say "Hazır!  Adres: ${URL}"
    echo "  E-posta: ${EMAIL}"
    [ -n "$PASS" ] && echo "  Şifre:   ${PASS}   (ilk giriş şifresi; .env dosyasında da yazılı)"
    echo
    echo "Durdurmak için:      docker compose stop"
    echo "Yeniden başlatmak:   bash kurulum.sh"
    command -v open >/dev/null 2>&1 && open "$URL" || true
    exit 0
  fi
  sleep 5
done
docker compose logs --tail 60 app
fail "CRM 10 dakikada açılmadı. Yukarıdaki kayıtların ekran görüntüsünü gönderin."
