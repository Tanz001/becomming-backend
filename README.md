# Becoming Master API

Node.js + Express + MySQL backend for the multi-portal platform (admin, doctor, patient, affiliate, pharmacy).

Built for local development and AWS deployment (EC2/ECS + RDS MySQL).

## Folder structure

```text
backend/
  sql/                  MySQL schema + seeds
  scripts/              Utility scripts
  src/
    config/             env, db pool
    constants/          roles, permissions
    middleware/         auth, authorize, validate, errors
    modules/
      auth/             login + me
      providers/        Feature 1 (CRUD) ✅
      pharmacies/       Feature 2 (stub)
      products/         Feature 3 (stub)
    utils/
    app.js
    server.js
```

## Setup

1. Create a MySQL database user (or use root locally).
2. Run SQL in order:

```bash
mysql -u root -p < sql/001_init_schema.sql
mysql -u root -p < sql/002_seed_roles.sql
mysql -u root -p < sql/003_seed_admin.sql
```

3. Copy env and adjust credentials:

```bash
cp .env.example .env
```

4. Install & run:

```bash
npm install
npm run dev
```

Health check: `GET http://localhost:4000/health`

## Default admin

| Field    | Value                 |
|----------|-----------------------|
| Email    | `admin@becoming.local`|
| Password | `Admin123!`           |

## Auth

```http
POST /api/v1/auth/login
Content-Type: application/json

{ "email": "admin@becoming.local", "password": "Admin123!" }
```

Use the returned `token` as `Authorization: Bearer <token>`.

## Providers API (Feature 1)

| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/v1/providers` | `providers:view` |
| GET | `/api/v1/providers/:id` | `providers:view` |
| POST | `/api/v1/providers` | `providers:create` |
| PATCH | `/api/v1/providers/:id` | `providers:edit` |
| DELETE | `/api/v1/providers/:id` | `providers:delete` |

Query params on list: `page`, `limit`, `q`, `status`, `specialty`, `state`.

Example create body:

```json
{
  "firstName": "Ava",
  "lastName": "Chen",
  "credentials": "MD",
  "email": "ava.chen@clinic.example",
  "phone": "+1 555 0100",
  "npi": "1234567890",
  "specialty": "Weight Care",
  "status": "Active",
  "licensedStates": ["CA", "NY", "TX"],
  "notes": "Telehealth preferred"
}
```

## Roles & portals

| Role code | Portal |
|-----------|--------|
| `super_admin` | admin |
| `ops_admin` | admin |
| `support_agent` | admin |
| `provider` | doctor |
| `patient` | patient |
| `affiliate` | affiliate |
| `pharmacy_manager` | pharmacy |

Admin provider routes require `portal = admin` plus the matching permission. `super_admin` bypasses permission checks.

## AWS notes

- Point `DB_HOST` at your **RDS** endpoint.
- Set `DB_SSL=true` if the RDS instance requires SSL (pool already supports it).
- Put secrets in **Secrets Manager** / Parameter Store; inject as env vars on EC2/ECS.
- Put the API behind an ALB with HTTPS; set `CORS_ORIGIN` to your admin (and later portal) domains.
- Prefer Node 20 LTS; run with `npm start` under pm2 or a container.

## SQL order

```bash
mysql -u root -p < sql/001_init_schema.sql
mysql -u root -p < sql/002_seed_roles.sql
mysql -u root -p < sql/003_seed_admin.sql
mysql -u root -p < sql/004_products_affiliates.sql
mysql -u root -p < sql/005_seed_treatments_perms.sql
```

## Uploads (multer)

Assets live in `backend/assets/{products,affiliates,pharmacies,providers,general}/` and are served at `/assets/...`.

```http
POST /api/v1/uploads/products
Authorization: Bearer <token>
Content-Type: multipart/form-data

file: <image>
```

Response includes `data.url` like `/assets/products/1732-….jpg` — store that on the product `imageUrl` (prefix with API origin in the frontend).

Images only · max 5MB · jpg/png/webp/gif/svg.

## API logger

Every request is logged to the console with method, path, status, duration, redacted request body, and response body (`src/middleware/apiLogger.js`).

## APIs ready

| Module | Base path |
|--------|-----------|
| Auth | `/api/v1/auth` |
| Providers | `/api/v1/providers` |
| Pharmacies | `/api/v1/pharmacies` |
| Products | `/api/v1/products` |
| Affiliates | `/api/v1/affiliates` (alias `/api/v1/partners`) |

### Create product (affiliate catalog fields)

```json
{
  "name": "GLP-1 Metabolic Sculpt",
  "category": "Weight Management",
  "description": "Full clinical description",
  "shortDescription": "Storefront blurb",
  "imageUrl": "https://cdn.example.com/glp1.jpg",
  "basePrice": 299,
  "monthlyPrice": 299,
  "quarterlyPrice": 799,
  "active": true
}
```

### Create affiliate (storefront + commission + account)

Requires `storefront.subdomain`, branding colors, payout account, and default commission %.

## Roadmap

1. ✅ Auth + RBAC + providers  
2. ✅ Pharmacies CRUD  
3. ✅ Products (image, base price, category, catalog)  
4. ✅ Affiliates (storefront, domains, branding, accounts, commission)  
5. ⏳ Patients / orders / portal apps  
 
