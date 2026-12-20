#!/bin/sh
# Generate a private configuration without touching the user's mailbox or deploying.
set -eu
umask 077
cd "$(dirname "$0")"
case "${1:-}" in
  docker|supabase) ;;
  *) echo "Usage: ./setup.sh docker|supabase" >&2; exit 2;;
esac
test ! -e .env || { echo "Existing .env left unchanged." >&2; exit 1; }
printf "Public HTTPS base URL (include /functions/v1/delivery on Supabase): "
read -r url
printf "Allowed sending addresses (comma-separated): "
read -r accounts
case "$url" in https://?*) ;; *) exit 2;; esac
case "$accounts" in *@*) ;; *) exit 2;; esac
set -C
{
  echo "MODE=self"
  printf 'PUBLIC_URL=%s\nALLOW_EMAILS=%s\n' "${url%/}" "$accounts"
  printf 'DELIVERY_KEY=%s\nCRON_SECRET=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)"
  if [ "$1" = docker ]; then
    printf 'POSTGRES_PASSWORD=%s\nSMTP_DEVICE_KEY=smtp_%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)"
    echo '# SMTP_EMAIL=  SMTP_HOST=  SMTP_USER=  SMTP_PASSWORD=  SMTP_PORT=587'
  fi
  echo '# Complete one or more provider pairs, one entry per line.'
  echo 'MICROSOFT_CLIENT_ID='
  echo 'MICROSOFT_CLIENT_SECRET='
  echo 'GOOGLE_CLIENT_ID='
  echo 'GOOGLE_CLIENT_SECRET='
} > .env
echo "Created .env. Keep it private and back it up. Register the OAuth redirect at ${url%/}/callback."
