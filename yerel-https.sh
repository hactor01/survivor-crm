#!/usr/bin/env bash
# CRM'i bu bilgisayarda https://crm.survivorbilisim.com adresiyle açar.
# Neden: Paraşüt başvurusunda kayıtlı geri dönüş adresi bu. Bilgisayarınız bu adresi kendine yönlendirir
# (/etc/hosts), Caddy yerel https sağlar. Mac şifrenizi bir kez sorar (hosts dosyasını değiştirmek için).
# Geri almak için: bash yerel-https.sh kapat
set -euo pipefail
cd "$(dirname "$0")"
DOMAIN=crm.survivorbilisim.com
HOSTLINE="127.0.0.1 ${DOMAIN} # survivor-crm"

say() { printf '\n\033[1m%s\033[0m\n' "$1"; }
fail() { printf '\n\033[31mHATA: %s\033[0m\n' "$1"; exit 1; }
setenv() { # .env içinde KEY='değer' satırını değiştirir ya da ekler
  if grep -q "^$1=" .env; then perl -pi -e "s|^$1=.*|$1='$2'|" .env; else printf "%s='%s'\n" "$1" "$2" >> .env; fi
}

[ -f .env ] || fail "Önce kurulumu yapın: bash kurulum.sh"
docker info >/dev/null 2>&1 || fail "Docker çalışmıyor. Docker Desktop'ı açın."

if [ "${1:-}" = "kapat" ]; then
  say "Yerel https kapatılıyor, CRM tekrar http://localhost:3000 adresinde çalışacak."
  sudo perl -ni -e "print unless /# survivor-crm\$/" /etc/hosts
  setenv APP_URL "http://localhost:3000"
  setenv PARASUT_REDIRECT_URI "http://localhost:3000/parasut/callback"
  perl -ni -e "print unless /^COMPOSE_PROFILES=/" .env
  docker compose stop https >/dev/null 2>&1 || true
  docker compose up -d --remove-orphans
  say "Tamam."
  exit 0
fi

if ! grep -q "# survivor-crm\$" /etc/hosts; then
  say "Bilgisayar şifreniz istenecek (yazarken görünmez)."
  echo "$HOSTLINE" | sudo tee -a /etc/hosts >/dev/null
fi
setenv APP_URL "https://${DOMAIN}"
setenv PARASUT_REDIRECT_URI "https://${DOMAIN}/parasut/callback"
setenv COMPOSE_PROFILES "https"

say "CRM yeniden başlatılıyor..."
docker compose up -d
for _ in $(seq 1 60); do
  if curl -fsSk --noproxy '*' -o /dev/null --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/giris" 2>/dev/null; then
    say "Hazır! Adres: https://${DOMAIN}"
    echo "Tarayıcı ilk açılışta 'bağlantı gizli değil' uyarısı gösterebilir; bu sertifika bu bilgisayarda üretildiği için normaldir."
    echo "Safari: 'Ayrıntıları Göster' > 'bu web sitesini ziyaret et'.  Chrome: 'Gelişmiş' > 'devam et'."
    command -v open >/dev/null 2>&1 && open "https://${DOMAIN}" || true
    exit 0
  fi
  sleep 3
done
docker compose logs --tail 40 https app
fail "Yerel https açılmadı. Yukarıdaki kayıtların ekran görüntüsünü gönderin."
