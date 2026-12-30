const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const SERVER_DIR = path.resolve(__dirname, '..');

function startMockGeminiServer() {
  const state = { requests: [], mode: 'ok_ar', lastStatus: 200, transient503Hits: 0 };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(raw); } catch { body = raw; }
      state.requests.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
      });

      if (state.mode === 'quota_429') {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '45' });
        return res.end(JSON.stringify({
          error: {
            code: 429,
            status: 'RESOURCE_EXHAUSTED',
            message: 'Quota exceeded for metric: generate_content_free_tier_requests',
          },
        }));
      }

      if (state.mode === 'verify_403') {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          error: {
            code: 403,
            status: 'PERMISSION_DENIED',
            message: 'FREE_TIER_VERIFICATION_REQUIRED: verify project in AI Studio',
          },
        }));
      }

      if (state.mode === 'auth_401') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          error: {
            code: 401,
            status: 'UNAUTHENTICATED',
            message: 'API key not valid (simulated secret leaked-value-check)',
          },
        }));
      }

      if (state.mode === 'transient_503_then_ok_ar' && state.transient503Hits === 0) {
        state.transient503Hits += 1;
        res.writeHead(503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
          error: {
            code: 503,
            status: 'UNAVAILABLE',
            message: 'This model is currently experiencing high demand.',
          },
        }));
      }

      const payload = state.mode === 'ok_en'
        ? {
            summary: 'Preliminary suggestion: multiple cylinder misfires may be linked to ignition coils, spark plugs, or air-fuel mixture.',
            urgency: 'high',
            drive_safety: 'drive_cautiously',
            possible_causes: [
              { title: 'Worn spark plugs or ignition coils', likelihood: 'high', explanation: 'Common trigger for P0300 random misfires.' },
              { title: 'Vacuum leak or dirty MAF sensor', likelihood: 'medium', explanation: 'Can cause lean mixture code P0171.' },
            ],
            recommended_checks: [
              'Visually inspect intake hoses for cracks or loose clamps.',
              'Have a technician inspect spark plugs, coils, and fuel trims with a live scanner.',
            ],
            safety_warnings: [
              'If the Check Engine Light is flashing, reduce load immediately to prevent catalytic converter damage.',
            ],
            suggested_part_categories: ['engine-parts', 'sensors', 'filters', 'invalid-slug-ignored'],
            ai_disclaimer: 'Preliminary AI suggestion only; confirm with a qualified mechanic.',
          }
        : {
            summary: 'اقتراح أولي: التقطيع العشوائي في الأسطوانات قد يرتبط بالبوجيهات أو الكويلات أو خليط الهواء والوقود.',
            urgency: 'high',
            drive_safety: 'drive_cautiously',
            possible_causes: [
              { title: 'تلف البوجيهات أو ملفات الإشعال (الكويلات)', likelihood: 'high', explanation: 'سبب شائع لكود العطل P0300.' },
              { title: 'تسريب هواء أو اتساخ حساس MAF', likelihood: 'medium', explanation: 'قد يؤدي إلى كود الخليط الفقير P0171.' },
            ],
            recommended_checks: [
              'فحص خراطيم الهواء بصرياً للتأكد من عدم وجود تشققات.',
              'فحص البوجيهات والكويلات وقراءات الحساسات بجهاز كشف الأعطال لدى فني مختص.',
            ],
            safety_warnings: [
              'إذا كانت لمبة المحرك تومض، يُنصح بعدم القيادة بسرعة عالية لتجنب تلف علبة البيئة.',
            ],
            suggested_part_categories: ['engine-parts', 'sensors', 'filters'],
            ai_disclaimer: 'هذا اقتراح أولي من الذكاء الاصطناعي وليس تشخيصاً ميكانيكياً مؤكداً.',
          };

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify(payload) }],
            },
          },
        ],
      }));
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        state,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function startAppServer({ port, dbPath, envOverrides = {} }) {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['src/index.js'], {
      cwd: SERVER_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(port),
        DB_PATH: dbPath,
        JWT_SECRET: 'test_secret_key_for_gemini_diagnosis_suite_123456',
        AI_PROVIDER: '',
        AI_API_KEY: '',
        GEMINI_API_KEY: '',
        GEMINI_MODEL: '',
        GEMINI_TEST_BASE_URL: '',
        DISABLE_DIAGNOSIS_RATE_LIMIT: '1',
        ...envOverrides,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('App server startup timeout'));
    }, 8000);
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Server running')) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`App server exited early with code ${code}`));
    });
  });
}

function stopAppServer(child) {
  return new Promise((resolve) => {
    if (!child || child.killed) return resolve();
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
  });
}

async function api(port, urlPath, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const resp = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await resp.json();
  return { status: resp.status, data, headers: resp.headers };
}

test('Google Gemini Free-Tier Car Diagnosis Suite', async (t) => {
  const mock = await startMockGeminiServer();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sayarti-gem-'));
  const dbPath = path.join(tmpDir, 'test.db');

  // Seed isolated DB cleanly once
  await new Promise((resolve, reject) => {
    const seeder = spawn('node', ['src/db/seed.js'], {
      cwd: SERVER_DIR,
      env: { ...process.env, DB_PATH: dbPath, ADMIN_BOOTSTRAP_PASSWORD: 'TestPassword123!' },
      stdio: 'ignore',
    });
    seeder.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`seed exit ${c}`))));
  });

  t.after(async () => {
    await mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  await t.test('Blocks disallowed/paid Gemini model without silent fallback or outbound call', async () => {
    const port = 4611;
    const srv = await startAppServer({
      port,
      dbPath,
      envOverrides: {
        GEMINI_API_KEY: 'standin_test_key_never_sent',
        GEMINI_MODEL: 'gemini-4-carbon',
        GEMINI_TEST_BASE_URL: mock.baseUrl,
      },
    });
    try {
      const st = await api(port, '/api/diagnosis/status');
      assert.equal(st.status, 200);
      assert.equal(st.data.configured, false);
      assert.equal(st.data.config_error, 'model_not_allowed');
      assert.equal(st.data.free_tier_only, true);

      const res = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { brand_id: 1, model_id: 1, symptoms: 'Engine shaking at idle', lang: 'en' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.ai_status, 'model_not_allowed');
      assert.equal(res.data.ai_result, null);
      assert.equal(mock.state.requests.length, 0);
    } finally {
      await stopAppServer(srv);
    }
  });

  await t.test('Uses x-goog-api-key header, free-tier model, no sampling params, no PII, handles AR/EN + quota/errors', async () => {
    const port = 4612;
    const srv = await startAppServer({
      port,
      dbPath,
      envOverrides: {
        GEMINI_API_KEY: 'standin_secret_token_xyz',
        GEMINI_TEST_BASE_URL: mock.baseUrl,
      },
    });
    try {
      // Status shows default free-tier model
      const st = await api(port, '/api/diagnosis/status');
      assert.equal(st.data.configured, true);
      assert.equal(st.data.provider, 'gemini');
      assert.equal(st.data.model, 'gemini-3.5-flash-lite');
      assert.equal(st.data.tier, 'free');
      assert.ok(JSON.stringify(st.data).includes('standin_secret_token_xyz') === false);

      // Arabic diagnosis request
      mock.state.mode = 'ok_ar';
      mock.state.requests = [];
      const arRes = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: {
          brand_id: 1,
          model_id: 1,
          year: 2022,
          mileage_km: 55000,
          dtc_codes: 'p0300, P0171',
          vehicle_notes: '92 octane fuel',
          symptoms: 'تقطيع واضح في المحرك عند التوقف مع وميض لمبة التشيك',
          lang: 'ar',
        },
      });
      assert.equal(arRes.status, 200);
      assert.equal(arRes.data.ai_status, 'completed');
      assert.equal(arRes.data.provider_used, 'gemini');
      assert.equal(arRes.data.model_used, 'gemini-3.5-flash-lite');
      assert.deepEqual(arRes.data.dtc_codes, ['P0300', 'P0171']);
      assert.ok(arRes.data.ai_result.possible_causes.length >= 1);
      assert.ok(arRes.data.ai_result.recommended_checks.length >= 1);
      assert.ok(arRes.data.ai_result.safety_warnings.length >= 1);
      assert.ok(arRes.data.ai_disclaimer_ar.includes('ليست تشخيصاً ميكانيكياً مؤكداً'));
      assert.ok(arRes.data.vehicle_knowledge_base.common_problems.length >= 1);

      // Inspect exact outgoing HTTP request security
      assert.equal(mock.state.requests.length, 1);
      const outReq = mock.state.requests[0];
      assert.equal(outReq.url, '/v1beta/models/gemini-3.5-flash-lite:generateContent');
      assert.ok(!outReq.url.includes('key='));
      assert.equal(outReq.headers['x-goog-api-key'], 'standin_secret_token_xyz');
      assert.equal(outReq.body.generationConfig.temperature, undefined);
      assert.equal(outReq.body.generationConfig.topP, undefined);
      assert.equal(outReq.body.generationConfig.topK, undefined);
      assert.ok(outReq.body.systemInstruction.parts[0].text.includes('Arabic'));

      // English diagnosis request (also checks invalid part category filtering)
      mock.state.mode = 'ok_en';
      const enRes = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: {
          brand_id: 1,
          model_id: 1,
          year: 2022,
          dtc_codes: 'P0300 P0171',
          symptoms: 'Rough idle and hesitation under acceleration with check engine light.',
          lang: 'en',
        },
      });
      assert.equal(enRes.status, 200);
      assert.equal(enRes.data.ai_status, 'completed');
      assert.ok(enRes.data.ai_result.suggested_part_categories.includes('engine-parts'));
      assert.ok(!enRes.data.ai_result.suggested_part_categories.includes('invalid-slug-ignored'));
      assert.ok(enRes.data.ai_disclaimer_en.includes('NOT a confirmed mechanical diagnosis'));

      // Upstream 429 quota exhausted -> graceful temporary unavailability
      mock.state.mode = 'quota_429';
      const qRes = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { brand_id: 1, model_id: 1, symptoms: 'Brake squeal at low speed', lang: 'en' },
      });
      assert.equal(qRes.status, 200);
      assert.equal(qRes.data.ai_status, 'quota_exceeded');
      assert.equal(qRes.data.ai_result, null);
      assert.equal(qRes.data.retry_after_seconds, 45);
      assert.equal(qRes.headers.get('retry-after'), '45');
      assert.ok(qRes.data.user_message_en.includes('temporarily unavailable'));
      assert.ok(qRes.data.user_message_ar.includes('غير متاحة مؤقتاً'));
      assert.ok(qRes.data.vehicle_knowledge_base.common_problems.length >= 1);

      // Upstream 403 verification required
      mock.state.mode = 'verify_403';
      const vRes = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { symptoms: 'AC blowing warm air intermittently', lang: 'en' },
      });
      assert.equal(vRes.data.ai_status, 'verification_required');
      assert.ok(vRes.data.user_message_en.includes('Google AI Studio'));

      // Upstream 401 invalid key -> sanitized (never leaks raw upstream message or secret)
      mock.state.mode = 'auth_401';
      const aRes = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { symptoms: 'Car vibrates strongly when braking', lang: 'en' },
      });
      assert.equal(aRes.data.ai_status, 'auth_error');
      assert.ok(!JSON.stringify(aRes.data).includes('leaked-value-check'));
      assert.ok(!JSON.stringify(aRes.data).includes('standin_secret_token_xyz'));

      // Upstream transient 503 -> automatically retries exact same free-tier model and succeeds
      mock.state.mode = 'transient_503_then_ok_ar';
      mock.state.transient503Hits = 0;
      mock.state.requests = [];
      const retryRes = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { brand_id: 1, model_id: 1, symptoms: 'رجة خفيفة في المحرك على السلانسيه', dtc_codes: 'P0300', lang: 'ar' },
      });
      assert.equal(retryRes.status, 200);
      assert.equal(retryRes.data.ai_status, 'completed');
      assert.equal(retryRes.data.model_used, 'gemini-3.5-flash-lite');
      assert.ok(retryRes.data.ai_result && retryRes.data.ai_result.summary.length > 0);
      assert.equal(mock.state.requests.length, 2);
      assert.equal(mock.state.requests[0].url, '/v1beta/models/gemini-3.5-flash-lite:generateContent');
      assert.equal(mock.state.requests[1].url, '/v1beta/models/gemini-3.5-flash-lite:generateContent');

      // Invalid DTC code format -> HTTP 400
      const badDtc = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { dtc_codes: 'INVALID99', symptoms: 'Engine misfire when cold', lang: 'en' },
      });
      assert.equal(badDtc.status, 400);
      assert.ok(badDtc.data.error.includes('INVALID99'));

      // Non-existent brand_id -> safe 200 (never crashes with FK 500!)
      mock.state.mode = 'ok_en';
      const badFk = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { brand_id: 999999, symptoms: 'Engine knocking loudly at idle', lang: 'en' },
      });
      assert.equal(badFk.status, 200);
    } finally {
      await stopAppServer(srv);
    }
  });

  await t.test('Per-IP sliding-window rate limiter blocks excessive calls with HTTP 429', async () => {
    const port = 4613;
    const srv = await startAppServer({
      port,
      dbPath,
      envOverrides: {
        DISABLE_DIAGNOSIS_RATE_LIMIT: '0',
        DIAGNOSIS_RATE_LIMIT_MAX: '2',
        DIAGNOSIS_RATE_LIMIT_WINDOW_MS: '60000',
      },
    });
    try {
      const r1 = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { symptoms: 'First valid diagnosis check', lang: 'en' },
      });
      const r2 = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { symptoms: 'Second valid diagnosis check', lang: 'en' },
      });
      const r3 = await api(port, '/api/diagnosis/analyze', {
        method: 'POST',
        body: { symptoms: 'Third call should be rate limited', lang: 'en' },
      });
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r3.status, 429);
      assert.equal(r3.data.ai_status, 'rate_limited');
      assert.ok(Number(r3.headers.get('retry-after')) >= 1);
    } finally {
      await stopAppServer(srv);
    }
  });

  await t.test('Admin AI key manager (0600 perms, RBAC, no key leak, test endpoint, delete)', async () => {
    const port = 4614;
    const srv = await startAppServer({
      port,
      dbPath,
      envOverrides: {
        GEMINI_TEST_BASE_URL: mock.baseUrl,
        ADMIN_BOOTSTRAP_EMAIL: 'admin@sayarti.eg',
        ADMIN_BOOTSTRAP_PASSWORD: 'TestPassword123!',
      },
    });
    try {
      const adminLogin = await api(port, '/api/auth/login', {
        method: 'POST',
        body: { email: 'admin@sayarti.eg', password: 'TestPassword123!' },
      });
      assert.equal(adminLogin.status, 200);
      const adminToken = adminLogin.data.token;

      // Register a regular customer to assert RBAC 403
      const custReg = await api(port, '/api/auth/register', {
        method: 'POST',
        body: {
          email: 'cust-ai-test@sayarti.eg',
          password: 'CustPassword123!',
          full_name: 'Customer Test',
          role: 'customer',
        },
      });
      assert.equal(custReg.status, 201);
      const custToken = custReg.data.token;

      const custGet = await api(port, '/api/admin/ai-config', { token: custToken });
      assert.equal(custGet.status, 403);
      const custPut = await api(port, '/api/admin/ai-config', {
        method: 'PUT',
        token: custToken,
        body: { api_key: 'AIzaTestFakeSecretKey_9876543210' },
      });
      assert.equal(custPut.status, 403);

      // Reject disallowed/paid model
      const badModel = await api(port, '/api/admin/ai-config', {
        method: 'PUT',
        token: adminToken,
        body: { api_key: 'AIzaTestFakeSecretKey_9876543210', model: 'gemini-4-carbon' },
      });
      assert.equal(badModel.status, 400);

      // Save valid key & free model
      const fakeKey = 'AIzaTestFakeSecretKey_9876543210';
      const saveRes = await api(port, '/api/admin/ai-config', {
        method: 'PUT',
        token: adminToken,
        body: { api_key: fakeKey, model: 'gemini-3.5-flash-lite' },
      });
      assert.equal(saveRes.status, 200);
      assert.equal(saveRes.data.config.configured, true);
      assert.equal(saveRes.data.config.key_source, 'admin_panel');
      assert.equal(saveRes.data.config.key_hint, '••••3210');
      assert.ok(!JSON.stringify(saveRes.data).includes(fakeKey));

      // Verify 0600 file permissions
      const cfgPath = `${dbPath}.gemini_config.json`;
      assert.ok(fs.existsSync(cfgPath));
      const mode = fs.statSync(cfgPath).mode & 0o777;
      assert.equal(mode, 0o600);

      // Public status must report configured without leaking key
      const pubStatus = await api(port, '/api/diagnosis/status');
      assert.equal(pubStatus.status, 200);
      assert.equal(pubStatus.data.configured, true);
      assert.ok(!JSON.stringify(pubStatus.data).includes(fakeKey));

      // Admin test connection endpoint hits mock Gemini
      mock.state.mode = 'ok_ar';
      const testRes = await api(port, '/api/admin/ai-config/test', {
        method: 'POST',
        token: adminToken,
        body: { lang: 'ar' },
      });
      assert.equal(testRes.status, 200);
      assert.equal(testRes.data.ok, true);
      assert.equal(testRes.data.ai_status, 'completed');
      assert.ok(testRes.data.summary && testRes.data.summary.length > 5);

      // Delete clears config cleanly
      const delRes = await api(port, '/api/admin/ai-config', {
        method: 'DELETE',
        token: adminToken,
      });
      assert.equal(delRes.status, 200);
      assert.equal(delRes.data.config.configured, false);
      assert.ok(!fs.existsSync(cfgPath));

      // Dirty iOS/RTL paste with BiDi mark, prefix, quotes, and trailing newline is sanitized cleanly
      const dirtySave = await api(port, '/api/admin/ai-config', {
        method: 'PUT',
        token: adminToken,
        body: { api_key: `\u200fGEMINI_API_KEY="${fakeKey}"\n`, model: 'gemini-3.5-flash-lite' },
      });
      assert.equal(dirtySave.status, 200);
      assert.equal(dirtySave.data.config.configured, true);
      assert.equal(dirtySave.data.config.key_hint, '••••3210');
      assert.ok(!JSON.stringify(dirtySave.data).includes(fakeKey));

      mock.state.mode = 'ok_en';
      const dirtyTest = await api(port, '/api/admin/ai-config/test', {
        method: 'POST',
        token: adminToken,
        body: { lang: 'en' },
      });
      assert.equal(dirtyTest.status, 200);
      assert.equal(dirtyTest.data.ok, true);

      // Clean up after dirty test
      await api(port, '/api/admin/ai-config', { method: 'DELETE', token: adminToken });
      assert.ok(!fs.existsSync(cfgPath));
    } finally {
      await stopAppServer(srv);
    }
  });

  await t.test('Official Egyptian service centers API returns 14 verified entries with filter & distance sorting', async () => {
    const port = 4615;
    const srv = await startAppServer({ port, dbPath });
    try {
      const allRes = await api(port, '/api/service-centers');
      assert.equal(allRes.status, 200);
      assert.equal(allRes.data.official_centers.length, 14);
      assert.equal(allRes.data.registered_centers.length, 0);
      assert.equal(allRes.data.centers.length, 14);

      const govRes = await api(port, '/api/service-centers?governorate=Alexandria');
      assert.equal(govRes.status, 200);
      assert.equal(govRes.data.official_centers.length, 3);
      assert.ok(govRes.data.official_centers.every((c) => c.governorate === 'Alexandria'));

      const brandRes = await api(port, '/api/service-centers?brand=toyota');
      assert.equal(brandRes.status, 200);
      assert.equal(brandRes.data.official_centers.length, 1);
      assert.equal(brandRes.data.official_centers[0].slug, 'toyota-egypt-cfc');

      // Distance sorting near Alexandria should put Alexandria centers first
      const distRes = await api(port, '/api/service-centers?lat=31.2001&lng=29.9187');
      assert.equal(distRes.status, 200);
      assert.equal(distRes.data.centers[0].governorate, 'Alexandria');
      assert.ok(distRes.data.centers[0].distance_km <= distRes.data.centers[distRes.data.centers.length - 1].distance_km);

      // Public summary exposes official_service_centers
      const sumRes = await api(port, '/api/admin/public-summary');
      assert.equal(sumRes.status, 200);
      assert.equal(sumRes.data.official_service_centers, 14);
    } finally {
      await stopAppServer(srv);
    }
  });

  await t.test('POST /api/auth/change-password updates credentials and invalidates old password', async () => {
    const port = 4616;
    const srv = await startAppServer({ port, dbPath });
    try {
      const reg = await api(port, '/api/auth/register', {
        method: 'POST',
        body: {
          email: 'pwchange-test@sayarti.eg',
          password: 'OldPassword123!',
          full_name: 'PW Test User',
          role: 'customer',
        },
      });
      assert.equal(reg.status, 201);
      const token = reg.data.token;

      const badOld = await api(port, '/api/auth/change-password', {
        method: 'POST',
        token,
        body: { current_password: 'WrongPassword!', new_password: 'NewPassword456!' },
      });
      assert.equal(badOld.status, 401);

      const shortNew = await api(port, '/api/auth/change-password', {
        method: 'POST',
        token,
        body: { current_password: 'OldPassword123!', new_password: 'short' },
      });
      assert.equal(shortNew.status, 400);

      const ok = await api(port, '/api/auth/change-password', {
        method: 'POST',
        token,
        body: { current_password: 'OldPassword123!', new_password: 'NewPassword456!' },
      });
      assert.equal(ok.status, 200);
      assert.equal(ok.data.updated, true);

      const oldLogin = await api(port, '/api/auth/login', {
        method: 'POST',
        body: { email: 'pwchange-test@sayarti.eg', password: 'OldPassword123!' },
      });
      assert.equal(oldLogin.status, 401);

      const newLogin = await api(port, '/api/auth/login', {
        method: 'POST',
        body: { email: 'pwchange-test@sayarti.eg', password: 'NewPassword456!' },
      });
      assert.equal(newLogin.status, 200);
    } finally {
      await stopAppServer(srv);
    }
  });

  await t.test('Supplier location coordinates & pending offer self-visibility flow', async () => {
    const port = 4617;
    const srv = await startAppServer({
      port,
      dbPath,
      envOverrides: {
        ADMIN_BOOTSTRAP_EMAIL: 'admin@sayarti.eg',
        ADMIN_BOOTSTRAP_PASSWORD: 'TestPassword123!',
      },
    });
    try {
      // 1. Register supplier with initial coordinates
      const reg = await api(port, '/api/auth/register', {
        method: 'POST',
        body: {
          email: 'loc-supplier@sayarti.eg',
          password: 'SupPassword123!',
          full_name: 'Loc Merchant',
          role: 'supplier',
          business_name_en: 'Nasr Auto Parts',
          business_name_ar: 'النصر لقطع الغيار',
          governorate: 'Cairo',
          city: 'Nasr City',
          phone: '01012345678',
          latitude: 30.0566,
          longitude: 31.3452,
        },
      });
      assert.equal(reg.status, 201);
      const supToken = reg.data.token;
      const supId = reg.data.user.supplier.id;

      // Reject out-of-range coordinates with HTTP 400
      const badLat = await api(port, '/api/supplier/profile', {
        method: 'PUT',
        token: supToken,
        body: { latitude: 120, longitude: 31.34 },
      });
      assert.equal(badLat.status, 400);

      const badLng = await api(port, '/api/supplier/profile', {
        method: 'PUT',
        token: supToken,
        body: { latitude: 30.05, longitude: 200 },
      });
      assert.equal(badLng.status, 400);

      // Update coordinates cleanly
      const upd = await api(port, '/api/supplier/profile', {
        method: 'PUT',
        token: supToken,
        body: { latitude: 30.0612, longitude: 31.3518 },
      });
      assert.equal(upd.status, 200);
      assert.equal(upd.data.profile.latitude, 30.0612);
      assert.equal(upd.data.profile.longitude, 31.3518);

      // 2. Pending supplier posts a 5,000 EGP offer on first part
      const partsList = await api(port, '/api/parts?limit=5');
      assert.equal(partsList.status, 200);
      const partId = partsList.data.parts[0].id;

      const offerRes = await api(port, '/api/supplier/offers', {
        method: 'POST',
        token: supToken,
        body: { spare_part_id: partId, condition_type: 'original', price_egp: 5000, stock_status: 'in_stock', stock_quantity: 2 },
      });
      assert.equal(offerRes.status, 201);

      // Public GET /api/parts/:id MUST still keep unverified offer hidden
      const pubBefore = await api(port, `/api/parts/${partId}`);
      assert.equal(pubBefore.status, 200);
      assert.equal(pubBefore.data.offers.length, 0);
      assert.equal(pubBefore.data.price_comparison.price_status, 'unavailable');
      assert.deepEqual(pubBefore.data.my_pending_offers, []);

      // Authenticated pending supplier sees their own saved offer in my_pending_offers
      const supBefore = await api(port, `/api/parts/${partId}`, { token: supToken });
      assert.equal(supBefore.status, 200);
      assert.equal(supBefore.data.offers.length, 0);
      assert.equal(supBefore.data.my_pending_offers.length, 1);
      assert.equal(supBefore.data.my_pending_offers[0].price_egp, 5000);

      // Pending supplier must NOT appear on public map yet
      const mapBefore = await api(port, '/api/service-centers?lat=30.06&lng=31.35');
      assert.equal(mapBefore.status, 200);
      assert.ok(!mapBefore.data.suppliers_with_location.some((s) => s.supplier_id === supId));

      // 3. Admin verifies supplier
      const adminLogin = await api(port, '/api/auth/login', {
        method: 'POST',
        body: { email: 'admin@sayarti.eg', password: 'TestPassword123!' },
      });
      assert.equal(adminLogin.status, 200);
      const verRes = await api(port, `/api/admin/businesses/suppliers/${supId}/verify`, {
        method: 'PATCH',
        token: adminLogin.data.token,
        body: { status: 'verified' },
      });
      assert.equal(verRes.status, 200);

      // Public GET /api/parts/:id now shows verified price + supplier coords
      const pubAfter = await api(port, `/api/parts/${partId}`);
      assert.equal(pubAfter.status, 200);
      assert.equal(pubAfter.data.price_comparison.price_status, 'available');
      assert.equal(pubAfter.data.offers.length, 1);
      assert.equal(pubAfter.data.offers[0].price_egp, 5000);
      assert.equal(pubAfter.data.offers[0].supplier_latitude, 30.0612);
      assert.equal(pubAfter.data.offers[0].supplier_longitude, 31.3518);

      // Public /api/service-centers now exposes supplier in suppliers_with_location with distance_km
      const mapAfter = await api(port, '/api/service-centers?lat=30.06&lng=31.35');
      assert.equal(mapAfter.status, 200);
      const found = mapAfter.data.suppliers_with_location.find((s) => s.supplier_id === supId);
      assert.ok(found);
      assert.equal(found.source_type, 'verified_supplier');
      assert.equal(found.latitude, 30.0612);
      assert.equal(found.longitude, 31.3518);
      assert.ok(typeof found.distance_km === 'number' && found.distance_km < 5);
    } finally {
      await stopAppServer(srv);
    }
  });
});
