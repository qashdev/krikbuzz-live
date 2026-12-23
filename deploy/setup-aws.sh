#!/usr/bin/env bash
# Sets up Krikbuzz Live on a new Ubuntu 24.04 EC2 instance, or updates it.
#   curl -fsSL https://raw.githubusercontent.com/qashdev/krikbuzz-live/main/deploy/setup-aws.sh -o setup.sh
#   sudo bash setup.sh
# Ports 80 and 443 must be open. Safe to run again: it keeps .env and the data.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo"; exit 1; }

REPO=https://github.com/qashdev/krikbuzz-live.git
DIR=/opt/krikbuzz-live
ENV=$DIR/server/.env

# sslip.io turns an IP address into a host name, which HTTPS needs.
IP=$(curl -fsS https://checkip.amazonaws.com)
DOMAIN=${1:-${IP//./-}.sslip.io}

# Building the web app needs more memory than a 1 GB instance has.
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq curl git openssl postgresql caddy
if ! command -v node >/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -yq nodejs
fi

id krikbuzz >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin krikbuzz
as_app() { sudo -u krikbuzz -H "$@"; }

if [ -d $DIR/.git ]; then
  as_app git -C $DIR pull --ff-only
else
  install -d -o krikbuzz -g krikbuzz $DIR
  as_app git clone $REPO $DIR
fi

if [ ! -f $ENV ]; then
  read -rp  "Admin email for the app: " ADMIN_EMAIL
  read -rsp "Admin password, 8 or more letters and digits: " ADMIN_PASSWORD; echo
  read -rsp "Gemini API key: " GEMINI_API_KEY; echo
  DB_PASSWORD=$(openssl rand -hex 24)
  cd /
  sudo -u postgres psql -qtAc "SELECT 1 FROM pg_roles WHERE rolname = 'krikbuzz'" | grep -q 1 \
    || sudo -u postgres psql -qc "CREATE ROLE krikbuzz LOGIN"
  # Sent through a pipe, so the password is not visible in the process list.
  echo "ALTER ROLE krikbuzz PASSWORD '$DB_PASSWORD'" | sudo -u postgres psql -q
  sudo -u postgres psql -qtAc "SELECT 1 FROM pg_database WHERE datname = 'krikbuzz'" | grep -q 1 \
    || sudo -u postgres createdb -O krikbuzz krikbuzz
  install -m 600 -o krikbuzz -g krikbuzz /dev/null $ENV
  cat > $ENV <<EOF
DATABASE_URL=postgres://krikbuzz:$DB_PASSWORD@127.0.0.1:5432/krikbuzz
JWT_SECRET=$(openssl rand -hex 32)
MATCH_SEED=$(openssl rand -hex 16)
ADMIN_EMAIL=$ADMIN_EMAIL
ADMIN_PASSWORD='$ADMIN_PASSWORD'
GEMINI_API_KEY=$GEMINI_API_KEY
PORT=4000
EOF
fi

as_app npm --prefix $DIR/server ci --omit=dev
as_app npm --prefix $DIR/web ci
as_app npm --prefix $DIR/web run build

cat > /etc/systemd/system/krikbuzz.service <<EOF
[Unit]
Description=Krikbuzz Live
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
User=krikbuzz
WorkingDirectory=$DIR/server
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=2
LimitNOFILE=65535
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

# Caddy gets and renews the HTTPS certificate, and passes WebSockets through.
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	reverse_proxy 127.0.0.1:4000
}
EOF

systemctl daemon-reload
systemctl enable -q krikbuzz caddy
systemctl restart krikbuzz
systemctl restart caddy

for _ in $(seq 30); do
  if curl -fsS "https://$DOMAIN/api/health" 2>/dev/null; then
    echo; echo "Live at https://$DOMAIN"; exit 0
  fi
  sleep 2
done
echo "Not answering yet. Check: journalctl -u krikbuzz -u caddy -n 50"
exit 1
