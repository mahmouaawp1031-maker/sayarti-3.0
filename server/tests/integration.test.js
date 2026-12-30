const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const XLSX = require('xlsx');

const SERVER_DIR = path.resolve(__dirname, '..');
const PORT = 4599;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TMP_DB = path.join(os.tmpdir(), `sayarti-test-${Date.now()}.db`);

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['src/index.js'], {
      cwd: SERVER_DIR,
      env: {
        ...process.env,
        PORT: String(PORT),
        DB_PATH: TMP_DB,
        JWT_SECRET: 'test_secret_key_for_sayarti_3_integration_suite_123456',
        ADMIN_BOOTSTRAP_EMAIL: 'admin@sayarti.eg',
        ADMIN_BOOTSTRAP_PASSWORD: 'TestAdminPassword!',
        AI_PROVIDER: '',
        AI_API_KEY: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Server failed to start within timeout'));
    }, 8000);
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Server running')) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}`));
    });
  });
}

async function stopServer(child) {
  if (!child || child.killed) return;
  return new Promise((resolve) => {
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
  });
}

async function api(urlPath, { method = 'GET', body, token, headers = {}, rawForm } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (!rawForm && body !== undefined) h['Content-Type'] = 'application/json';
  const resp = await fetch(`${BASE_URL}${urlPath}`, {
    method,
    headers: h,
    body: rawForm ? rawForm : (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const data = await resp.json();
  return { status: resp.status, data };
}

test('Sayarti 3.0 End-to-End API, RBAC, Price Comparison, Import, Feed, AI Honesty & Restart Persistence', async (t) => {
  // Seed isolated temp database first
  process.env.DB_PATH = TMP_DB;
  process.env.ADMIN_BOOTSTRAP_EMAIL = 'admin@sayarti.eg';
  process.env.ADMIN_BOOTSTRAP_PASSWORD = 'TestAdminPassword!';
  const { seedDatabase } = require('../src/db/seed');
  const { closeDb } = require('../src/db/connection');
  const seeded = seedDatabase();
  closeDb();

  assert.equal(seeded.brands, 14, 'All 14 prioritized brands must be seeded');
  assert.equal(seeded.categories, 13, 'All 13 spare-part categories must be seeded');
  assert.equal(seeded.suppliers, 0, 'Zero fake suppliers allowed');
  assert.equal(seeded.offers, 0, 'Zero fake prices/offers allowed');
  assert.equal(seeded.serviceCenters, 0, 'Zero fake service centers allowed');

  let server = await startServer();

  try {
    // 1. Health & Baseline Honesty ("Price unavailable")
    await t.test('Baseline catalog serves 14 brands, 13 categories, and Price unavailable', async () => {
      const health = await api('/api/health');
      assert.equal(health.status, 200);
      const brands = await api('/api/vehicles/brands');
      assert.equal(brands.data.brands.length, 14);
      const cats = await api('/api/parts/categories');
      assert.equal(cats.data.categories.length, 13);
      const parts = await api('/api/parts?q=90915-YZZN2');
      assert.ok(parts.data.parts.length >= 1);
      assert.equal(parts.data.parts[0].lowest_price_egp, null);
      assert.equal(parts.data.parts[0].price_status, 'unavailable');
    });

    // 2. VIN WMI Decoder & Vehicle Filtering
    await t.test('VIN WMI decoder and vehicle filtering work', async () => {
      const vin = await api('/api/vehicles/vin/NMTKZ3BX0NR000123');
      assert.equal(vin.status, 200);
      assert.equal(vin.data.matched_brand.slug, 'toyota');
      assert.ok(vin.data.possible_model_years.includes(2022));

      const trims = await api('/api/vehicles/trims?transmission_type=CVT&fuel_type=Petrol');
      assert.ok(trims.data.trims.length >= 5);
    });

    // 3. Auth & RBAC isolation
    const adminLogin = await api('/api/auth/login', { method: 'POST', body: { email: 'admin@sayarti.eg', password: 'TestAdminPassword!' } });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const custReg = await api('/api/auth/register', { method: 'POST', body: { email: 'owner@test.eg', password: 'Password1!', full_name: 'Omar Hassan', role: 'customer', phone: '0100000001' } });
    assert.equal(custReg.status, 201);
    const custToken = custReg.data.token;

    const sup1Reg = await api('/api/auth/register', { method: 'POST', body: { email: 'sup1@test.eg', password: 'Password1!', full_name: 'Tarek', role: 'supplier', business_name_en: 'Alpha Auto Parts', business_name_ar: 'ألفا لقطع الغيار', governorate: 'Cairo', phone: '0100000002' } });
    const sup2Reg = await api('/api/auth/register', { method: 'POST', body: { email: 'sup2@test.eg', password: 'Password1!', full_name: 'Mona', role: 'supplier', business_name_en: 'Nile Spare Parts', business_name_ar: 'النيل لقطع الغيار', governorate: 'Giza', phone: '0100000003' } });
    const scReg = await api('/api/auth/register', { method: 'POST', body: { email: 'center@test.eg', password: 'Password1!', full_name: 'Karim', role: 'service_center', business_name_en: 'Cairo Tech Workshop', business_name_ar: 'ورشة كايرو تك', governorate: 'Cairo', latitude: 30.0561, longitude: 31.3301, phone: '0100000004' } });

    assert.equal(sup1Reg.status, 201);
    assert.equal(sup2Reg.status, 201);
    assert.equal(scReg.status, 201);

    await t.test('RBAC blocks unauthorized role access and self-admin registration', async () => {
      const fakeAdmin = await api('/api/auth/register', { method: 'POST', body: { email: 'hack@test.eg', password: 'Password1!', full_name: 'Hacker', role: 'admin' } });
      assert.equal(fakeAdmin.status, 400);
      const custAdmin = await api('/api/admin/stats', { token: custToken });
      assert.equal(custAdmin.status, 403);
      const noAuth = await api('/api/admin/stats');
      assert.equal(noAuth.status, 401);
      const custSupplier = await api('/api/supplier/offers', { token: custToken });
      assert.equal(custSupplier.status, 403);
    });

    // 4. Multi-Supplier Offers, Verification & Price Comparison
    const targetPart = (await api('/api/parts?q=90915-YZZN2')).data.parts[0];
    await t.test('Unverified supplier offers stay hidden until Admin verifies; comparison sorts accurately', async () => {
      await api('/api/supplier/offers', { token: sup1Reg.data.token, method: 'POST', body: { spare_part_id: targetPart.id, condition_type: 'original', price_egp: 480, stock_status: 'in_stock', stock_quantity: 12, warranty_en: '3 months' } });
      await api('/api/supplier/offers', { token: sup2Reg.data.token, method: 'POST', body: { spare_part_id: targetPart.id, condition_type: 'original', price_egp: 410, stock_status: 'in_stock', stock_quantity: 5 } });

      // Still hidden while pending verification
      let detail = await api(`/api/parts/${targetPart.id}`);
      assert.equal(detail.data.offers.length, 0);
      assert.equal(detail.data.price_comparison.price_status, 'unavailable');

      // Admin verifies both suppliers & service center
      await api(`/api/admin/businesses/suppliers/${sup1Reg.data.user.supplier.id}/verify`, { token: adminToken, method: 'PATCH', body: { status: 'verified' } });
      await api(`/api/admin/businesses/suppliers/${sup2Reg.data.user.supplier.id}/verify`, { token: adminToken, method: 'PATCH', body: { status: 'verified' } });
      await api(`/api/admin/businesses/service-centers/${scReg.data.user.service_center.id}/verify`, { token: adminToken, method: 'PATCH', body: { status: 'verified' } });

      detail = await api(`/api/parts/${targetPart.id}`);
      assert.equal(detail.data.offers.length, 2);
      assert.equal(detail.data.price_comparison.lowest_price_egp, 410);
      assert.equal(detail.data.price_comparison.highest_price_egp, 480);
      assert.equal(detail.data.offers[0].price_egp, 410);

      // Supplier 1 updates price to 395 EGP -> reflects immediately
      const offer1Id = (await api('/api/supplier/offers', { token: sup1Reg.data.token })).data.offers[0].id;
      await api(`/api/supplier/offers/${offer1Id}`, { token: sup1Reg.data.token, method: 'PATCH', body: { price_egp: 395 } });
      detail = await api(`/api/parts/${targetPart.id}`);
      assert.equal(detail.data.price_comparison.lowest_price_egp, 395);
    });

    // 5. CSV & Excel Import, Validation, Duplicate Detection & Admin Approval
    await t.test('CSV and XLSX imports detect duplicates/errors/missing fields and apply atomically', async () => {
      // CSV with 1 valid new part, 1 duplicate OEM, 1 error row (bad category)
      const csvContent = [
        'oem_number,manufacturer_brand,category_slug,name_en,name_ar,classification,compatible_brand_slug,compatible_model_slug,year_from,year_to,data_source',
        'TEST-RAD-001,Denso,cooling,Radiator Core (Corolla Test),ردياتير كورولا تجريبي,oem,toyota,corolla,2019,2026,Test Catalog',
        '90915-YZZN2,Toyota Genuine Parts,filters,Duplicate Oil Filter,فلتر مكرر,original,toyota,corolla,2019,2026,Test Catalog',
        'BAD-001,NoCat,nonexistent_cat,Invalid Row,صف خطأ,oem,toyota,corolla,2019,2026,Test Catalog',
      ].join('\n');

      const fd = new FormData();
      fd.append('target_type', 'spare_parts');
      fd.append('data_source', 'integration_csv');
      fd.append('file', new Blob([csvContent], { type: 'text/csv' }), 'parts_test.csv');

      const up = await api('/api/imports/upload', { token: adminToken, method: 'POST', rawForm: fd });
      assert.equal(up.status, 201);
      assert.equal(up.data.stats.total, 3);
      assert.equal(up.data.stats.duplicate, 1);
      assert.equal(up.data.stats.error, 1);

      const appRes = await api(`/api/imports/batches/${up.data.batch_id}/review`, { token: adminToken, method: 'POST', body: { decision: 'approve', duplicateStrategy: 'skip' } });
      assert.equal(appRes.data.inserted, 1);
      assert.equal(appRes.data.skipped, 2);

      // Verify Excel (.xlsx) upload for supplier_offers updating existing offer
      const ws = XLSX.utils.aoa_to_sheet([
        ['supplier_email', 'oem_number', 'condition_type', 'price_egp', 'stock_status', 'stock_quantity'],
        ['sup2@test.eg', '90915-YZZN2', 'original', 405, 'low_stock', 2],
      ]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'offers');
      const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      const fd2 = new FormData();
      fd2.append('target_type', 'supplier_offers');
      fd2.append('data_source', 'integration_xlsx');
      fd2.append('file', new Blob([xlsxBuf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'offers.xlsx');

      const up2 = await api('/api/imports/upload', { token: adminToken, method: 'POST', rawForm: fd2 });
      assert.equal(up2.status, 201);
      assert.equal(up2.data.stats.duplicate, 1);
      const rev2 = await api(`/api/imports/batches/${up2.data.batch_id}/review`, { token: adminToken, method: 'POST', body: { decision: 'approve', duplicateStrategy: 'update_existing' } });
      assert.equal(rev2.data.updated, 1);
    });

    // 6. Authorized Supplier API Feed Ingestion
    await t.test('Authorized supplier API feed stages payload via X-Sayarti-Api-Key', async () => {
      const feedRes = await api('/api/admin/feeds', { token: adminToken, method: 'POST', body: { feed_name: 'ERP Push Test', supplier_id: sup1Reg.data.user.supplier.id } });
      assert.equal(feedRes.status, 201);
      const apiKey = feedRes.data.api_key;

      const badKey = await api('/api/feeds/ingest/supplier_offers', { method: 'POST', headers: { 'X-Sayarti-Api-Key': 'wrong' }, body: { rows: [] } });
      assert.equal(badKey.status, 401);

      const ingest = await api('/api/feeds/ingest/supplier_offers', {
        method: 'POST',
        headers: { 'X-Sayarti-Api-Key': apiKey },
        body: { rows: [{ oem_number: '90915-YZZN2', condition_type: 'oem', price_egp: 350, stock_status: 'in_stock', stock_quantity: 20 }] },
      });
      assert.equal(ingest.status, 202);
      assert.equal(ingest.data.staged, true);
    });

    // 7. Full Maintenance Lifecycle (Car -> Request -> Quote -> Accept -> Extra Cost -> Approve -> Complete -> Invoice & History)
    await t.test('Full maintenance lifecycle creates bilingual invoice and maintenance history', async () => {
      const car = await api('/api/maintenance/my-cars', { token: custToken, method: 'POST', body: { brand_id: 1, model_id: 1, year: 2022, plate_number: 'ABC-123' } });
      assert.equal(car.status, 201);

      const mreq = await api('/api/maintenance/requests', { token: custToken, method: 'POST', body: { customer_car_id: car.data.car.id, vehicle_label: 'Toyota Corolla 2022', governorate: 'Cairo', service_type: 'periodic_maintenance', description: '40k km service' } });
      assert.equal(mreq.status, 201);

      const q = await api(`/api/maintenance/requests/${mreq.data.request.id}/quotations`, { token: scReg.data.token, method: 'POST', body: { labor_cost_egp: 600, parts_cost_egp: 1400, notes_en: 'Includes filter & oil' } });
      assert.equal(q.status, 201);
      assert.equal(q.data.quotation.total_cost_egp, 2000);

      const acc = await api(`/api/maintenance/quotations/${q.data.quotation.id}/respond`, { token: custToken, method: 'POST', body: { decision: 'accept' } });
      assert.equal(acc.data.status, 'accepted');

      const upd = await api(`/api/maintenance/requests/${mreq.data.request.id}/updates`, { token: scReg.data.token, method: 'POST', body: { status_stage: 'repairing', additional_cost_egp: 500, additional_cost_reason: 'Worn cabin filter replacement' } });
      assert.equal(upd.status, 201);

      const appExtra = await api(`/api/maintenance/updates/${upd.data.update.id}/approve-cost`, { token: custToken, method: 'POST', body: { decision: 'approve' } });
      assert.equal(appExtra.data.additional_cost_status, 'approved');

      const done = await api(`/api/maintenance/requests/${mreq.data.request.id}/complete`, { token: scReg.data.token, method: 'POST', body: { mileage_km: 40500 } });
      assert.equal(done.data.completed, true);
      assert.equal(done.data.invoice.total_egp, 2500);

      const hist = await api('/api/maintenance/history', { token: custToken });
      assert.equal(hist.data.history.length, 1);
      assert.equal(hist.data.history[0].total_cost_egp, 2500);

      const notifs = await api('/api/maintenance/notifications', { token: custToken });
      assert.ok(notifs.data.notifications.length >= 3);
    });

    // 8. Honest AI Car Diagnosis (Zero Simulated AI)
    await t.test('AI Car Diagnosis reports ai_not_configured honestly when no key set', async () => {
      const st = await api('/api/diagnosis/status');
      assert.equal(st.data.configured, false);
      const res = await api('/api/diagnosis/analyze', { method: 'POST', body: { brand_id: 1, model_id: 1, symptoms: 'CVT slipping slightly during acceleration' } });
      assert.equal(res.status, 200);
      assert.equal(res.data.ai_status, 'ai_not_configured');
      assert.equal(res.data.ai_result, null);
      assert.ok(res.data.vehicle_knowledge_base.common_problems.length >= 1);
    });

    // 9. Coverage & Missing Data Report
    await t.test('Admin coverage report flags empty categories and missing specs honestly', async () => {
      const cov = await api('/api/admin/coverage', { token: adminToken });
      assert.equal(cov.status, 200);
      assert.ok(cov.data.coverage.empty_categories.some((c) => c.slug === 'electrical'));
      assert.ok(cov.data.coverage.parts_without_verified_price > 0);
    });

    // 10. PERSISTENCE ACROSS FULL SERVER RESTART
    await t.test('Data persists cleanly after killing and restarting the server process', async () => {
      await stopServer(server);
      server = await startServer();

      const detailAfterRestart = await api(`/api/parts/${targetPart.id}`);
      assert.equal(detailAfterRestart.data.price_comparison.lowest_price_egp, 395);
      const radPart = await api('/api/parts?q=TEST-RAD-001');
      assert.equal(radPart.data.parts.length, 1);
      const histAfterRestart = await api('/api/maintenance/history', { token: custToken });
      assert.equal(histAfterRestart.data.history.length, 1);
      assert.equal(histAfterRestart.data.history[0].total_cost_egp, 2500);
    });
  } finally {
    await stopServer(server);
    for (const ext of ['', '-wal', '-shm']) {
      try { fs.unlinkSync(TMP_DB + ext); } catch {}
    }
  }
});
