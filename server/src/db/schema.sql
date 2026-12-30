-- Sayarti 3.0 Relational Automotive Database Schema (SQLite WAL + FK)
-- Designed to scale to thousands of vehicle configurations, spare parts, and supplier offers.

PRAGMA foreign_keys = ON;

-- 1. Users & Authentication
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('customer', 'service_center', 'supplier', 'admin')),
  preferred_lang TEXT NOT NULL DEFAULT 'ar' CHECK (preferred_lang IN ('ar', 'en')),
  preferred_theme TEXT NOT NULL DEFAULT 'system' CHECK (preferred_theme IN ('light', 'dark', 'system')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- 2. Car Brands / Manufacturers
CREATE TABLE IF NOT EXISTS car_brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  origin_country_en TEXT,
  origin_country_ar TEXT,
  region TEXT, -- Japanese, Korean, Chinese, European, American
  egypt_authorized_agent_en TEXT,
  egypt_authorized_agent_ar TEXT,
  wmi_prefixes_json TEXT, -- JSON array of 3-char World Manufacturer Identifiers
  data_source TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'partial', 'unverified', 'pending_review')),
  last_verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_car_brands_region ON car_brands(region);

-- 3. Car Models
CREATE TABLE IF NOT EXISTS car_models (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL,
  slug TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  body_type TEXT, -- Sedan, SUV, Crossover, Hatchback, Pickup, Coupe
  popularity_tier_egypt TEXT DEFAULT 'common', -- high, common, niche
  data_source TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'partial', 'unverified', 'pending_review')),
  last_verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(brand_id, slug),
  FOREIGN KEY (brand_id) REFERENCES car_brands(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_car_models_brand ON car_models(brand_id);
CREATE INDEX IF NOT EXISTS idx_car_models_body ON car_models(body_type);

-- 4. Car Generations
CREATE TABLE IF NOT EXISTS car_generations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_id INTEGER NOT NULL,
  code TEXT NOT NULL, -- e.g., E210, CN7, N17, W206, G20
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  year_start INTEGER,
  year_end INTEGER, -- NULL means ongoing
  chassis_notes_en TEXT,
  chassis_notes_ar TEXT,
  data_source TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'partial', 'unverified', 'pending_review')),
  last_verified_at TEXT,
  UNIQUE(model_id, code),
  FOREIGN KEY (model_id) REFERENCES car_models(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_car_generations_model ON car_generations(model_id);

-- 5. Car Engines
CREATE TABLE IF NOT EXISTS car_engines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL,
  engine_code TEXT, -- e.g., 1ZR-FE, HR15DE, EA211, B48
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  displacement_cc INTEGER,
  cylinders INTEGER,
  aspiration TEXT, -- Naturally Aspirated, Turbocharged, Mild-Hybrid Turbo, Hybrid
  fuel_type TEXT NOT NULL, -- Petrol, Hybrid, Diesel, Electric, Dual-Fuel CNG
  recommended_octane TEXT, -- 92, 95, etc.
  horsepower_hp INTEGER,
  horsepower_rpm TEXT,
  torque_nm INTEGER,
  torque_rpm TEXT,
  timing_type TEXT, -- Chain, Belt, N/A
  oil_viscosity TEXT,
  oil_capacity_l REAL,
  data_source TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'partial', 'unverified', 'pending_review')),
  last_verified_at TEXT,
  FOREIGN KEY (brand_id) REFERENCES car_brands(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_car_engines_brand ON car_engines(brand_id);
CREATE INDEX IF NOT EXISTS idx_car_engines_code ON car_engines(engine_code);
CREATE INDEX IF NOT EXISTS idx_car_engines_fuel ON car_engines(fuel_type);

-- 6. Car Trims / Versions
CREATE TABLE IF NOT EXISTS car_trims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_id INTEGER NOT NULL,
  generation_id INTEGER,
  engine_id INTEGER,
  year_from INTEGER NOT NULL,
  year_to INTEGER, -- NULL means ongoing / current
  trim_name_en TEXT NOT NULL,
  trim_name_ar TEXT NOT NULL,
  transmission_type TEXT, -- CVT, Automatic, Dual-Clutch (DCT), Manual, e-CVT
  transmission_gears INTEGER,
  drivetrain TEXT, -- FWD, RWD, AWD, 4WD
  length_mm INTEGER,
  width_mm INTEGER,
  height_mm INTEGER,
  wheelbase_mm INTEGER,
  ground_clearance_mm INTEGER,
  curb_weight_kg INTEGER,
  trunk_capacity_l INTEGER,
  fuel_tank_l REAL,
  fuel_consumption_l_100km REAL,
  tire_size_front TEXT,
  battery_spec TEXT,
  seats INTEGER,
  airbags_count INTEGER,
  assembly_country_en TEXT,
  assembly_country_ar TEXT,
  vin_pattern_notes TEXT,
  data_source TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'partial', 'unverified', 'pending_review')),
  last_verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (model_id) REFERENCES car_models(id) ON DELETE CASCADE,
  FOREIGN KEY (generation_id) REFERENCES car_generations(id) ON DELETE SET NULL,
  FOREIGN KEY (engine_id) REFERENCES car_engines(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_car_trims_model_years ON car_trims(model_id, year_from, year_to);
CREATE INDEX IF NOT EXISTS idx_car_trims_generation ON car_trims(generation_id);
CREATE INDEX IF NOT EXISTS idx_car_trims_engine ON car_trims(engine_id);
CREATE INDEX IF NOT EXISTS idx_car_trims_transmission ON car_trims(transmission_type);

-- 7. Vehicle Common Problems & Maintenance Guidance
CREATE TABLE IF NOT EXISTS vehicle_common_problems (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model_id INTEGER NOT NULL,
  generation_id INTEGER,
  engine_id INTEGER,
  title_en TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  description_en TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  typical_mileage_km TEXT,
  severity TEXT DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
  maintenance_advice_en TEXT,
  maintenance_advice_ar TEXT,
  related_category_slug TEXT,
  data_source TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'partial', 'unverified')),
  last_verified_at TEXT,
  FOREIGN KEY (model_id) REFERENCES car_models(id) ON DELETE CASCADE,
  FOREIGN KEY (generation_id) REFERENCES car_generations(id) ON DELETE SET NULL,
  FOREIGN KEY (engine_id) REFERENCES car_engines(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_problems_model ON vehicle_common_problems(model_id);

-- 8. Spare Part Categories (13 standard categories)
CREATE TABLE IF NOT EXISTS part_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  icon_key TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 9. Spare Parts Master Catalog
CREATE TABLE IF NOT EXISTS spare_parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL,
  oem_number TEXT,
  manufacturer_brand TEXT,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  classification TEXT NOT NULL DEFAULT 'oem' CHECK (classification IN ('original', 'oem', 'aftermarket', 'used')),
  description_en TEXT,
  description_ar TEXT,
  specs_json TEXT, -- structured technical specs (dimensions, thread, capacity, standard)
  image_url TEXT,
  warranty_default_en TEXT,
  warranty_default_ar TEXT,
  data_source TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified', 'partial', 'unverified', 'pending_review')),
  last_verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (category_id) REFERENCES part_categories(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_spare_parts_oem ON spare_parts(oem_number);
CREATE INDEX IF NOT EXISTS idx_spare_parts_category ON spare_parts(category_id);
CREATE INDEX IF NOT EXISTS idx_spare_parts_class ON spare_parts(classification);

-- 10. Part-to-Vehicle Compatibility Mapping
CREATE TABLE IF NOT EXISTS part_vehicle_compatibility (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  spare_part_id INTEGER NOT NULL,
  brand_id INTEGER NOT NULL,
  model_id INTEGER,
  generation_id INTEGER,
  engine_id INTEGER,
  year_from INTEGER,
  year_to INTEGER,
  fitment_notes_en TEXT,
  fitment_notes_ar TEXT,
  data_source TEXT NOT NULL,
  source_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'partial', 'unverified')),
  FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id) ON DELETE CASCADE,
  FOREIGN KEY (brand_id) REFERENCES car_brands(id) ON DELETE CASCADE,
  FOREIGN KEY (model_id) REFERENCES car_models(id) ON DELETE CASCADE,
  FOREIGN KEY (generation_id) REFERENCES car_generations(id) ON DELETE SET NULL,
  FOREIGN KEY (engine_id) REFERENCES car_engines(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_compat_lookup ON part_vehicle_compatibility(brand_id, model_id, year_from, year_to);
CREATE INDEX IF NOT EXISTS idx_compat_part ON part_vehicle_compatibility(spare_part_id);

-- 11. Verified Spare Parts Suppliers
CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  business_name_en TEXT NOT NULL,
  business_name_ar TEXT NOT NULL,
  governorate TEXT NOT NULL,
  city TEXT,
  address_en TEXT,
  address_ar TEXT,
  latitude REAL,
  longitude REAL,
  phone TEXT,
  whatsapp TEXT,
  email TEXT,
  website TEXT,
  commercial_reg_no TEXT,
  tax_card_no TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected', 'suspended')),
  verified_by INTEGER,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_suppliers_status ON suppliers(verification_status);
CREATE INDEX IF NOT EXISTS idx_suppliers_gov ON suppliers(governorate);

-- 12. Supplier Offers (Real Live EGP Pricing & Availability; price_egp NULL = "Price unavailable")
CREATE TABLE IF NOT EXISTS supplier_offers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_id INTEGER NOT NULL,
  spare_part_id INTEGER NOT NULL,
  condition_type TEXT NOT NULL DEFAULT 'oem' CHECK (condition_type IN ('original', 'oem', 'aftermarket', 'used')),
  price_egp REAL CHECK (price_egp IS NULL OR price_egp >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP',
  stock_status TEXT NOT NULL DEFAULT 'unknown' CHECK (stock_status IN ('in_stock', 'low_stock', 'out_of_stock', 'on_order', 'unknown')),
  stock_quantity INTEGER CHECK (stock_quantity IS NULL OR stock_quantity >= 0),
  warranty_en TEXT,
  warranty_ar TEXT,
  notes_en TEXT,
  notes_ar TEXT,
  data_source TEXT NOT NULL DEFAULT 'supplier_dashboard',
  is_active INTEGER NOT NULL DEFAULT 1,
  last_price_update TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(supplier_id, spare_part_id, condition_type),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE,
  FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_offers_part ON supplier_offers(spare_part_id, is_active);
CREATE INDEX IF NOT EXISTS idx_offers_supplier ON supplier_offers(supplier_id);
CREATE INDEX IF NOT EXISTS idx_offers_price ON supplier_offers(price_egp);

-- 13. Customer Saved Parts
CREATE TABLE IF NOT EXISTS saved_parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  spare_part_id INTEGER NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, spare_part_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id) ON DELETE CASCADE
);

-- 14. Customer-to-Supplier Part Inquiries
CREATE TABLE IF NOT EXISTS part_inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  supplier_id INTEGER NOT NULL,
  spare_part_id INTEGER NOT NULL,
  offer_id INTEGER,
  vehicle_summary TEXT,
  message TEXT NOT NULL,
  supplier_reply TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'replied', 'closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE,
  FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id) ON DELETE CASCADE,
  FOREIGN KEY (offer_id) REFERENCES supplier_offers(id) ON DELETE SET NULL
);

-- 15. Verified Service Centers
CREATE TABLE IF NOT EXISTS service_centers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  governorate TEXT NOT NULL,
  city TEXT,
  address_en TEXT,
  address_ar TEXT,
  latitude REAL,
  longitude REAL,
  phone TEXT,
  whatsapp TEXT,
  working_hours_en TEXT,
  working_hours_ar TEXT,
  supported_brands_json TEXT, -- JSON array of brand slugs
  services_json TEXT, -- JSON array of service keys
  description_en TEXT,
  description_ar TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected', 'suspended')),
  verified_by INTEGER,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_service_centers_status ON service_centers(verification_status);
CREATE INDEX IF NOT EXISTS idx_service_centers_gov ON service_centers(governorate);

-- 16. Customer Cars (Digital Garage)
CREATE TABLE IF NOT EXISTS customer_cars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  brand_id INTEGER,
  model_id INTEGER,
  trim_id INTEGER,
  custom_make TEXT,
  custom_model TEXT,
  year INTEGER,
  plate_number TEXT,
  vin TEXT,
  current_mileage_km INTEGER,
  color TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (brand_id) REFERENCES car_brands(id) ON DELETE SET NULL,
  FOREIGN KEY (model_id) REFERENCES car_models(id) ON DELETE SET NULL,
  FOREIGN KEY (trim_id) REFERENCES car_trims(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_customer_cars_user ON customer_cars(user_id);

-- 17. Maintenance Requests
CREATE TABLE IF NOT EXISTS maintenance_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  customer_car_id INTEGER,
  vehicle_label TEXT NOT NULL,
  preferred_service_center_id INTEGER,
  governorate TEXT NOT NULL,
  service_type TEXT NOT NULL,
  description TEXT NOT NULL,
  preferred_date TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'quoted', 'accepted', 'in_progress', 'awaiting_extra_approval', 'completed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (customer_car_id) REFERENCES customer_cars(id) ON DELETE SET NULL,
  FOREIGN KEY (preferred_service_center_id) REFERENCES service_centers(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_maint_req_customer ON maintenance_requests(customer_id);
CREATE INDEX IF NOT EXISTS idx_maint_req_gov_status ON maintenance_requests(governorate, status);

-- 18. Service Center Quotations
CREATE TABLE IF NOT EXISTS service_quotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL,
  service_center_id INTEGER NOT NULL,
  labor_cost_egp REAL NOT NULL DEFAULT 0,
  parts_cost_egp REAL NOT NULL DEFAULT 0,
  total_cost_egp REAL NOT NULL DEFAULT 0,
  estimated_days INTEGER DEFAULT 1,
  items_json TEXT,
  notes_en TEXT,
  notes_ar TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  appointment_datetime TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (request_id) REFERENCES maintenance_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (service_center_id) REFERENCES service_centers(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_quotations_req ON service_quotations(request_id);

-- 19. Repair Updates & Additional-Cost Approval Requests
CREATE TABLE IF NOT EXISTS repair_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL,
  service_center_id INTEGER NOT NULL,
  status_stage TEXT NOT NULL, -- inspection, parts_ordered, repairing, awaiting_extra_approval, quality_check, ready_for_pickup
  note_en TEXT,
  note_ar TEXT,
  additional_cost_egp REAL,
  additional_cost_reason TEXT,
  additional_cost_status TEXT NOT NULL DEFAULT 'none' CHECK (additional_cost_status IN ('none', 'pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (request_id) REFERENCES maintenance_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (service_center_id) REFERENCES service_centers(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_repair_updates_req ON repair_updates(request_id);

-- 20. Digital Maintenance History
CREATE TABLE IF NOT EXISTS maintenance_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  customer_car_id INTEGER,
  request_id INTEGER,
  service_center_name TEXT NOT NULL,
  service_date TEXT NOT NULL,
  mileage_km INTEGER,
  summary_en TEXT NOT NULL,
  summary_ar TEXT NOT NULL,
  total_cost_egp REAL,
  parts_replaced_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (customer_car_id) REFERENCES customer_cars(id) ON DELETE SET NULL,
  FOREIGN KEY (request_id) REFERENCES maintenance_requests(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_maint_history_customer ON maintenance_history(customer_id);

-- 21. Invoices
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_number TEXT NOT NULL UNIQUE,
  request_id INTEGER NOT NULL,
  customer_id INTEGER NOT NULL,
  service_center_id INTEGER NOT NULL,
  line_items_json TEXT NOT NULL,
  subtotal_egp REAL NOT NULL DEFAULT 0,
  additional_approved_egp REAL NOT NULL DEFAULT 0,
  total_egp REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'EGP',
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'cancelled')),
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (request_id) REFERENCES maintenance_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (service_center_id) REFERENCES service_centers(id) ON DELETE CASCADE
);

-- 22. AI Diagnosis Logs
CREATE TABLE IF NOT EXISTS diagnosis_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  customer_car_id INTEGER,
  brand_id INTEGER,
  model_id INTEGER,
  year INTEGER,
  symptoms TEXT NOT NULL,
  obd_codes TEXT,
  mileage_km INTEGER,
  provider_used TEXT,
  ai_status TEXT NOT NULL CHECK (ai_status IN ('completed', 'ai_not_configured', 'provider_error')),
  response_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (customer_car_id) REFERENCES customer_cars(id) ON DELETE SET NULL,
  FOREIGN KEY (brand_id) REFERENCES car_brands(id) ON DELETE SET NULL,
  FOREIGN KEY (model_id) REFERENCES car_models(id) ON DELETE SET NULL
);

-- 23. Import Batches (CSV / Excel / API Feed Staging)
CREATE TABLE IF NOT EXISTS import_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uploaded_by INTEGER,
  target_type TEXT NOT NULL CHECK (target_type IN ('vehicles', 'spare_parts', 'supplier_offers', 'service_centers')),
  file_name TEXT NOT NULL,
  file_format TEXT NOT NULL, -- csv, xlsx, xls, json_feed
  data_source TEXT NOT NULL,
  source_url TEXT,
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  missing_info_rows INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'approved', 'rejected', 'partially_applied')),
  reviewed_by INTEGER,
  review_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 24. Import Rows
CREATE TABLE IF NOT EXISTS import_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL,
  row_number INTEGER NOT NULL,
  raw_json TEXT NOT NULL,
  normalized_json TEXT,
  validation_status TEXT NOT NULL CHECK (validation_status IN ('valid', 'warning_missing', 'duplicate', 'error')),
  errors_json TEXT,
  missing_fields_json TEXT,
  duplicate_of_ref TEXT,
  action_taken TEXT NOT NULL DEFAULT 'pending' CHECK (action_taken IN ('pending', 'inserted', 'updated', 'skipped', 'rejected')),
  FOREIGN KEY (batch_id) REFERENCES import_batches(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_import_rows_batch ON import_rows(batch_id);

-- 25. Authorized Supplier API Feeds
CREATE TABLE IF NOT EXISTS supplier_api_feeds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier_id INTEGER,
  feed_name TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'webhook_push', -- webhook_push, scheduled_pull
  endpoint_url TEXT,
  api_key_hash TEXT NOT NULL,
  api_key_prefix TEXT NOT NULL,
  hmac_secret_hash TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_sync_at TEXT,
  last_sync_status TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
);

-- 26. Complaints
CREATE TABLE IF NOT EXISTS complaints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  target_type TEXT, -- service_center, supplier, part_data, price_accuracy, platform
  target_id INTEGER,
  request_id INTEGER,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'resolved', 'dismissed')),
  admin_response TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (request_id) REFERENCES maintenance_requests(id) ON DELETE SET NULL
);

-- 27. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  title_en TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  body_en TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  link_path TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);

-- 28. Verified Official Authorized Agent Service Centers (Public directory, separate from registered partner accounts)
CREATE TABLE IF NOT EXISTS official_service_centers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  agent_name_en TEXT,
  agent_name_ar TEXT,
  governorate TEXT NOT NULL,
  city TEXT,
  address_en TEXT,
  address_ar TEXT,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  phone TEXT,
  working_hours_en TEXT,
  working_hours_ar TEXT,
  supported_brands_json TEXT,
  services_json TEXT,
  data_source TEXT NOT NULL,
  source_url TEXT,
  last_verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_official_centers_gov ON official_service_centers(governorate);

