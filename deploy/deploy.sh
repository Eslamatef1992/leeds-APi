#!/usr/bin/env bash
# Deploys all three Leeds apps on the VPS. Only creates NEW nginx files, a new
# MySQL database/user and a new PM2 process; nothing belonging to other sites is changed.
# Usage (as a sudo user on the server): bash deploy.sh
set -euo pipefail
ROOT=/var/www/leeds
GH=https://github.com/Eslamatef1992

sudo mkdir -p $ROOT && sudo chown "$USER" $ROOT
cd $ROOT
for r in leeds-APi leeds-admin leeds-website; do
  [ -d "$r" ] && git -C "$r" pull --ff-only || git clone "$GH/$r.git"
done

# API
cd $ROOT/leeds-APi
[ -f .env ] || { cp .env.example .env; echo ">> Edit $ROOT/leeds-APi/.env (DB password, JWT secret, admin) then re-run"; exit 1; }
npm ci --omit=dev
npm run db:migrate && npm run db:seed
pm2 describe leeds-api >/dev/null 2>&1 && pm2 reload leeds-api || pm2 start ecosystem.config.cjs
pm2 save

# Admin + website builds
for app in admin website; do
  cd $ROOT/leeds-$app
  echo "VITE_API_URL=https://back.leedskw.com" > .env.production
  npm ci && npm run build
  rm -rf $ROOT/$app && cp -r dist $ROOT/$app
done

# nginx: add our three server blocks only
for f in back.leedskw.com admin.leedskw.com www.leedskw.com; do
  sudo cp $ROOT/leeds-APi/deploy/nginx/$f.conf /etc/nginx/sites-available/$f
  sudo ln -sf /etc/nginx/sites-available/$f /etc/nginx/sites-enabled/$f
done
sudo nginx -t && sudo systemctl reload nginx
echo "Done. Next: sudo certbot --nginx -d leedskw.com -d www.leedskw.com -d admin.leedskw.com -d back.leedskw.com"
