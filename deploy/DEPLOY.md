# Deploy Leeds Ceramic on 82.29.178.28 (safe alongside other sites)

Everything below only **adds** new things: a new folder `/var/www/leeds`, a new MySQL database + user `leeds`,
a new PM2 process `leeds-api`, and three new nginx files. Nothing that belongs to the existing sites is edited,
restarted or removed. nginx is only **reloaded** (not restarted), and only after `nginx -t` passes.

Run the steps one by one as a sudo user. Stop and send me the output if anything looks different.

---

## Step 0. Look before touching anything (read-only)

```bash
# What web server is running? (expect nginx)
sudo systemctl is-active nginx apache2 httpd 2>/dev/null
# Existing nginx sites: make sure none already uses our domains
ls /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null
sudo grep -R "leedskw" /etc/nginx/ 2>/dev/null || echo "no leedskw config yet - good"
# Is port 4710 free? (no output = free)
sudo ss -ltnp | grep ':4710 ' || echo "port 4710 free"
# Tools already installed?
node -v; npm -v; pm2 -v; mysql --version; git --version; certbot --version
# Existing PM2 apps (do not touch them)
pm2 list
```

- If **port 4710 is taken**, pick a free one (e.g. 4110) and use it in Step 3 (`PORT=`) and Step 5 (`proxy_pass`).
- If nginx uses **`/etc/nginx/conf.d/`** instead of `sites-available/sites-enabled`, put the files from Step 5 in `conf.d/` with a `.conf` ending and skip the `ln -s` lines.
- The API runs on the server's existing Node 18. The admin and website **builds** need Node 20+, so Step 1 puts a
  private Node 22 in `/opt/node22`, used only for those build commands. The system Node and your other apps are not changed.

## Step 1. Install only what's missing

```bash
# Private Node 22 for building the React apps only (does NOT replace the system node)
cd /tmp && curl -fsSLO https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-x64.tar.xz
sudo mkdir -p /opt/node22 && sudo tar -xJf node-v22.12.0-linux-x64.tar.xz -C /opt/node22 --strip-components=1
/opt/node22/bin/node -v     # v22.12.0
node -v                     # still v18 - unchanged
# certbot nginx plugin (skip if already installed)
dpkg -l python3-certbot-nginx >/dev/null 2>&1 || sudo apt-get install -y python3-certbot-nginx
```

## Step 2. New database and user (existing databases untouched)

```bash
DBPASS=$(openssl rand -hex 16); echo "Save this DB password: $DBPASS"
sudo mysql -e "CREATE DATABASE leeds CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'leeds'@'localhost' IDENTIFIED BY '$DBPASS';
GRANT ALL PRIVILEGES ON leeds.* TO 'leeds'@'localhost'; FLUSH PRIVILEGES;"
```
(If `sudo mysql` asks for a password, use `mysql -u root -p -e "..."` instead.)
If a database called `leeds` already exists, **stop** and tell me; we'll pick another name.

## Step 3. Get the code and configure the API

```bash
sudo mkdir -p /var/www/leeds && sudo chown $USER:$USER /var/www/leeds && cd /var/www/leeds
git clone https://github.com/Eslamatef1992/leeds-APi.git api
git clone https://github.com/Eslamatef1992/leeds-admin.git admin-src
git clone https://github.com/Eslamatef1992/leeds-website.git website-src
```
If the repos are private, GitHub will ask for a username and a **personal access token** (not your password).

```bash
cd /var/www/leeds/api
cp .env.example .env
sed -i "s/^DB_PASSWORD=.*/DB_PASSWORD=$DBPASS/" .env
sed -i "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 48)/" .env
nano .env     # set ADMIN_EMAIL and ADMIN_PASSWORD (your first admin login); change PORT if 4710 was taken
```

## Step 4. Start the API

```bash
cd /var/www/leeds/api
npm ci --omit=dev
npm run db:migrate
npm run db:seed          # loads the 29 products + your admin account
pm2 start ecosystem.config.cjs
pm2 save                 # saves the list INCLUDING your other apps - nothing else changes
curl -s http://127.0.0.1:4710/api/health   # expect {"ok":true,...}
```
If `pm2 startup` was never set up on this server, run `pm2 startup` once and copy the command it prints.

## Step 5. Build the admin and website

```bash
export PATH=/opt/node22/bin:$PATH     # this terminal only
cd /var/www/leeds/admin-src && echo "VITE_API_URL=https://back.leedskw.com" > .env.production && npm ci && npm run build
rm -rf /var/www/leeds/admin && cp -r dist /var/www/leeds/admin

cd /var/www/leeds/website-src && echo "VITE_API_URL=https://back.leedskw.com" > .env.production && npm ci && npm run build
rm -rf /var/www/leeds/website && cp -r dist /var/www/leeds/website
export PATH=$(echo $PATH | sed 's#/opt/node22/bin:##')   # back to the system node
```

## Step 6. Add three NEW nginx server blocks

```bash
cd /var/www/leeds/api/deploy/nginx
for f in back.leedskw.com admin.leedskw.com www.leedskw.com; do
  sudo cp $f.conf /etc/nginx/sites-available/$f
  sudo ln -s /etc/nginx/sites-available/$f /etc/nginx/sites-enabled/$f
done
sudo nginx -t          # MUST say "syntax is ok" and "test is successful"
```
Only if the test passes:
```bash
sudo systemctl reload nginx
```
If `nginx -t` fails, remove our three links (`sudo rm /etc/nginx/sites-enabled/{back,admin,www}.leedskw.com`) and send me the error. The other sites keep running, since nothing is reloaded.

## Step 7. HTTPS (only for the Leeds domains)

The DNS A records for `leedskw.com`, `www`, `admin` and `back` must point to 82.29.178.28 first (check with `dig +short back.leedskw.com`).

```bash
sudo certbot --nginx -d leedskw.com -d www.leedskw.com -d admin.leedskw.com -d back.leedskw.com
```
certbot only edits the Leeds server blocks it finds for these names.

## Step 8. Check

- https://www.leedskw.com : website
- https://admin.leedskw.com : sign in with ADMIN_EMAIL / ADMIN_PASSWORD from `.env`
- https://back.leedskw.com/api/health : `{"ok":true}`

---

## Updating later

```bash
cd /var/www/leeds/api && git pull && npm ci --omit=dev && npm run db:migrate && pm2 reload leeds-api
export PATH=/opt/node22/bin:$PATH
cd /var/www/leeds/admin-src && git pull && npm ci && npm run build && rm -rf ../admin && cp -r dist ../admin
cd /var/www/leeds/website-src && git pull && npm ci && npm run build && rm -rf ../website && cp -r dist ../website
```

## Backups

Uploaded photos/files live in `/var/www/leeds/api/uploads/`; the data is in the `leeds` database
(`mysqldump leeds > leeds-$(date +%F).sql`).
