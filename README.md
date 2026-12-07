# Leeds Ceramic API

REST API for **back.leedskw.com**. Node.js 18+, Express, MySQL 8 / MariaDB 10.5+.

## Setup

```bash
cp .env.example .env        # fill in DB credentials, JWT_SECRET, first admin
npm install
npm run db:migrate          # creates tables (database/schema.sql)
npm run db:seed             # loads the 29 products from the products list, default settings, first admin
npm start                   # listens on 127.0.0.1:$PORT (default 4710)
```

## Endpoints

Public:

| Method | Path | Notes |
|---|---|---|
| GET | `/api/products` | `search`, `effect`, `size`, `color`, `finish`, `roughness`, `model`, `body_type`, `cut` (comma-separated for multiple), `featured=1`, `sort=newest\|model`, `page`, `limit` |
| GET | `/api/products/filters` | distinct values + counts for every filter |
| GET | `/api/products/:slugOrCode` | product with images, downloads, other variants of the series, related |
| GET | `/api/downloads` | `?category=catalogue\|technical\|certificate\|installation\|other` |
| GET | `/api/settings` | site texts and contact details |
| POST | `/api/messages` | contact / enquiry form (rate limited) |

Admin (Bearer token from `POST /api/auth/login`): `/api/admin/stats`, `/api/admin/upload`,
`/api/admin/products` (CRUD + `/:id/images`), `/api/admin/downloads`, `/api/admin/messages`,
`/api/admin/settings`, `/api/admin/admins`, `PUT /api/auth/password`.

`factory` and `reference_code` are internal and never returned by public endpoints.

Uploaded files are stored in `uploads/` and served at `/uploads/...`.

## Deployment

See `deploy/`: `deploy.sh`, nginx server blocks for the three subdomains, and `ecosystem.config.cjs` for PM2.
The deploy only adds new nginx files, a new database/user and a new PM2 process, so other sites on the server are untouched.
