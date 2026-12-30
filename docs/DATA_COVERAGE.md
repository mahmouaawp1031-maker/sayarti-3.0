# Sayarti 3.0 — Data Coverage & Missing Information Report

Last updated: `2026-12-30`

> **Data Integrity Policy:** Sayarti 3.0 does **not** fabricate vehicle specifications, spare-part compatibility, suppliers, service centers, stock counts, or live EGP prices. Missing fields remain `NULL` in SQLite and render honestly as **"Not yet verified"** or **"Price unavailable"** (`السعر غير متاح`).

## 1. Verified Baseline Seed Coverage

- **Car Brands (14):** Toyota, Hyundai, Kia, Nissan, Chevrolet, Renault, Peugeot, Volkswagen, Mercedes-Benz, BMW, MG, Chery, BYD, Geely.
- **Models:** 25 popular Egyptian-market models.
- **Generations:** 28 model generations.
- **Engines:** 25 engine configurations (with `NULL` left explicitly for unverified displacement/hp/torque/oil specs).
- **Trims:** 53 trim versions.
- **Maintenance Guidance / Common Problems:** 8 verified Egypt-relevant maintenance advisories.
- **Spare Part Categories:** All 13 standard categories created (`engine-parts`, `brakes`, `suspension-steering`, `filters`, `electrical`, `batteries`, `cooling`, `transmission`, `body-parts`, `tires`, `lighting`, `sensors`, `consumables`).
- **Spare Parts:** 33 verified OEM / standard reference entries across 10 populated categories, with 43 verified vehicle-compatibility links.
- **Verified Suppliers:** `0` (no fabricated suppliers seeded).
- **Verified EGP Prices / Offers:** `0` (every catalog part honestly displays **"Price unavailable"** until verified suppliers add/update offers or Admin approves imported supplier offer batches).
- **Verified Service Centers:** `0` (no fabricated workshops seeded).

## 2. Documented Data Gaps (Ready for Expansion)

1. **Empty Spare-Part Categories (0 parts yet):**
   - `electrical` (Electrical Components)
   - `cooling` (Cooling Systems)
   - `body-parts` (Body Parts)
2. **Partial Numeric Vehicle Specs:**
   - Several engine entries (`1GR-FE`, `HR16DE`, `1.5L-CVT`, `EC5 1.6`, `SQRE4T15B`, `Geely Emgrand 1.5L NA`) have unverified `cc`/`hp`/`torque` fields left `NULL`.
   - Oil viscosity & oil capacity (`oil_viscosity`, `oil_capacity_l`) are left `NULL` pending official Egyptian owner-manual / agent brochure imports.
   - Dimensions (`length_mm`, `width_mm`, `height_mm`), curb weight, tire sizes, battery specs, and airbag counts are populated only where verified and remain `NULL` elsewhere.
3. **Spare Part Product Images:**
   - Catalog entries currently have no licensed product image URLs (`image_url = NULL`) to avoid hotlinking copyrighted retailer images.
4. **Live Egyptian Market Pricing & Stock:**
   - Live supplier offers must come from verified Egyptian spare parts suppliers (via Supplier Dashboard, CSV/Excel upload reviewed by Admin, or authorized API feed keys).

## 3. How to Expand the Database Safely

1. **CSV / Excel Import Pipeline:**
   - Open **Admin Dashboard → Import Review** (or `GET /api/imports/templates/:type?format=csv|xlsx`).
   - Supported types: `vehicles`, `spare_parts`, `supplier_offers`, `service_centers`.
   - Every uploaded row undergoes schema validation, duplicate detection (intra-batch and against live SQLite), and missing-field detection before entering `pending_review`.
   - Admin approves with `skip` or `update_existing` duplicate strategy, executing atomically with source tracking and timestamps.
2. **Authorized Supplier API Feeds:**
   - Admin creates a feed key under **Admin Dashboard → Supplier API Feeds** (`POST /api/admin/feeds`).
   - Authorized suppliers push JSON payloads to `POST /api/feeds/ingest/:targetType` using header `X-Sayarti-Api-Key` (and optional `X-Sayarti-Signature` HMAC-SHA256).
   - Ingested payloads are staged into `import_batches` for Admin verification before going live.
