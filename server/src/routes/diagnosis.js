const express = require('express');
const { getDb } = require('../db/connection');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const {
  MANDATORY_DISCLAIMER_EN,
  MANDATORY_DISCLAIMER_AR,
  getPublicAiStatus,
  runDiagnosis,
} = require('../services/aiDiagnosis');
const { toNullableInt, safeJsonParse } = require('../utils/validation');

const router = express.Router();

const DTC_REGEX = /^[PBCU][0-9A-F]{4}$/;
const MAX_SYMPTOMS_LENGTH = 2000;
const MAX_VEHICLE_NOTES_LENGTH = 300;
const MAX_DTC_CODES = 10;

// In-memory sliding-window rate limiter to protect Google AI Studio free-tier quota
const rateLimitBuckets = new Map();

function checkDiagnosisRateLimit(req, res, next) {
  if (process.env.NODE_ENV === 'test' && process.env.DISABLE_DIAGNOSIS_RATE_LIMIT === '1') {
    return next();
  }
  const maxRequests = Math.max(1, Number(process.env.DIAGNOSIS_RATE_LIMIT_MAX || 10));
  const windowMs = Math.max(1000, Number(process.env.DIAGNOSIS_RATE_LIMIT_WINDOW_MS || 10 * 60 * 1000));
  const now = Date.now();
  const key = req.ip || req.socket?.remoteAddress || 'unknown';

  // Opportunistic cleanup so the map stays small
  if (rateLimitBuckets.size > 500) {
    for (const [k, stamps] of rateLimitBuckets.entries()) {
      const fresh = stamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) rateLimitBuckets.delete(k);
      else rateLimitBuckets.set(k, fresh);
    }
  }

  const timestamps = (rateLimitBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    res.set('Retry-After', String(retryAfterSeconds));
    return res.status(429).json({
      ai_status: 'rate_limited',
      retry_after_seconds: retryAfterSeconds,
      ai_disclaimer_en: MANDATORY_DISCLAIMER_EN,
      ai_disclaimer_ar: MANDATORY_DISCLAIMER_AR,
      error: `Too many diagnosis requests. Please wait about ${retryAfterSeconds} seconds before trying again (protects the free-tier Gemini quota).`,
      error_ar: `تم تجاوز عدد طلبات التشخيص المسموح بها مؤقتاً. يُرجى الانتظار نحو ${retryAfterSeconds} ثانية قبل المحاولة مجدداً (لحماية الحصة المجانية من Gemini).`,
    });
  }

  timestamps.push(now);
  rateLimitBuckets.set(key, timestamps);
  next();
}

function parseDtcCodes(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { codes: [], invalid: [] };
  }
  const tokens = String(raw)
    .toUpperCase()
    .split(/[\s,،;|]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const unique = [...new Set(tokens)];
  if (unique.length > MAX_DTC_CODES) {
    return { codes: [], tooMany: true };
  }
  const invalid = unique.filter((code) => !DTC_REGEX.test(code));
  if (invalid.length > 0) {
    return { codes: [], invalid };
  }
  return { codes: unique, invalid: [] };
}

router.get('/status', (_req, res) => {
  res.json(getPublicAiStatus());
});

router.post('/analyze', optionalAuth, checkDiagnosisRateLimit, async (req, res, next) => {
  try {
  const db = getDb();
  const body = req.body || {};
  const lang = body.lang === 'en' ? 'en' : 'ar';

  const symptoms = typeof body.symptoms === 'string' ? body.symptoms.trim() : '';
  if (symptoms.length < 5) {
    return res.status(400).json({
      error: 'Please describe the symptoms (at least 5 characters).',
      error_ar: 'يُرجى وصف الأعراض (5 أحرف على الأقل).',
    });
  }
  if (symptoms.length > MAX_SYMPTOMS_LENGTH) {
    return res.status(400).json({
      error: `Symptoms description must not exceed ${MAX_SYMPTOMS_LENGTH} characters.`,
      error_ar: `يجب ألا يتجاوز وصف الأعراض ${MAX_SYMPTOMS_LENGTH} حرفاً.`,
    });
  }

  // Accept either `dtc_codes` or legacy `obd_codes`
  const rawDtc = body.dtc_codes !== undefined ? body.dtc_codes : body.obd_codes;
  const parsedDtc = parseDtcCodes(rawDtc);
  if (parsedDtc.tooMany) {
    return res.status(400).json({
      error: `Please enter at most ${MAX_DTC_CODES} DTC/OBD-II codes per request.`,
      error_ar: `يُرجى إدخال ${MAX_DTC_CODES} أكواد أعطال كحد أقصى في الطلب الواحد.`,
    });
  }
  if (parsedDtc.invalid.length > 0) {
    return res.status(400).json({
      error: `Invalid DTC/OBD-II code format: ${parsedDtc.invalid.join(', ')}. Use standard 5-character codes like P0300, P0171, B0001, C0035, or U0100.`,
      error_ar: `تنسيق كود العطل غير صحيح: ${parsedDtc.invalid.join(', ')}. استخدم أكواداً قياسية من 5 أحرف/أرقام مثل P0300 أو P0171 أو C0035.`,
    });
  }
  const dtcCodes = parsedDtc.codes;

  let brandId = toNullableInt(body.brand_id);
  let modelId = toNullableInt(body.model_id);
  let trimId = toNullableInt(body.trim_id);
  let year = toNullableInt(body.year);
  let mileageKm = toNullableInt(body.mileage_km);
  let customerCarId = null;

  const vehicleNotes = typeof body.vehicle_notes === 'string'
    ? body.vehicle_notes.trim().slice(0, MAX_VEHICLE_NOTES_LENGTH)
    : '';

  // Validate year and mileage ranges when provided
  if (year !== null && (year < 1970 || year > 2030)) {
    return res.status(400).json({
      error: 'Model year must be between 1970 and 2030.',
      error_ar: 'يجب أن تكون سنة الصنع بين 1970 و 2030.',
    });
  }
  if (mileageKm !== null && (mileageKm < 0 || mileageKm > 2000000)) {
    return res.status(400).json({
      error: 'Mileage must be between 0 and 2,000,000 km.',
      error_ar: 'يجب أن يكون عداد الكيلومترات بين 0 و 2,000,000 كم.',
    });
  }

  // Saved customer car lookup — strictly enforce authenticated ownership, never send PII/plates to AI
  const requestedCarId = toNullableInt(body.customer_car_id);
  let savedCarNotes = null;
  if (requestedCarId && req.user) {
    const ownedCar = db.prepare(`
      SELECT id, brand_id, model_id, trim_id, custom_make, custom_model, year, current_mileage_km
      FROM customer_cars
      WHERE id = ? AND user_id = ?
    `).get(requestedCarId, req.user.id);
    if (ownedCar) {
      customerCarId = ownedCar.id;
      if (!brandId && ownedCar.brand_id) brandId = ownedCar.brand_id;
      if (!modelId && ownedCar.model_id) modelId = ownedCar.model_id;
      if (!trimId && ownedCar.trim_id) trimId = ownedCar.trim_id;
      if (!year && ownedCar.year) year = ownedCar.year;
      if (mileageKm === null && ownedCar.current_mileage_km != null) mileageKm = ownedCar.current_mileage_km;
      if (!ownedCar.model_id && (ownedCar.custom_make || ownedCar.custom_model)) {
        savedCarNotes = [ownedCar.custom_make, ownedCar.custom_model].filter(Boolean).join(' ');
      }
    }
  }

  // Verify foreign keys exist before logging so invalid IDs never cause SQLite FK 500 errors
  let brandRow = null;
  let modelRow = null;
  let trimRow = null;

  if (trimId) {
    trimRow = db.prepare(`
      SELECT t.id, t.model_id, t.trim_name_en, t.trim_name_ar, t.transmission_type, t.drivetrain,
             e.engine_code, e.displacement_cc, e.fuel_type, e.horsepower_hp, e.torque_nm, e.recommended_octane
      FROM car_trims t
      LEFT JOIN car_engines e ON e.id = t.engine_id
      WHERE t.id = ?
    `).get(trimId);
    if (trimRow) {
      if (!modelId) modelId = trimRow.model_id;
    } else {
      trimId = null;
    }
  }

  if (modelId) {
    modelRow = db.prepare(`
      SELECT m.id, m.brand_id, m.name_en, m.name_ar, b.name_en AS brand_name_en, b.name_ar AS brand_name_ar
      FROM car_models m
      JOIN car_brands b ON b.id = m.brand_id
      WHERE m.id = ?
    `).get(modelId);
    if (modelRow) {
      brandId = modelRow.brand_id;
    } else {
      modelId = null;
    }
  }

  if (brandId && !modelRow) {
    brandRow = db.prepare('SELECT id, name_en, name_ar FROM car_brands WHERE id = ?').get(brandId);
    if (!brandRow) brandId = null;
  }

  let vehicleSummary = null;
  let commonProblems = [];
  let specsSnapshot = null;

  if (modelRow) {
    vehicleSummary = `${modelRow.brand_name_en} ${modelRow.name_en}${trimRow ? ` (${trimRow.trim_name_en})` : ''}${year ? ` ${year}` : ''}`;
    commonProblems = db.prepare('SELECT * FROM vehicle_common_problems WHERE model_id = ?').all(modelRow.id);
    specsSnapshot = trimRow
      ? [trimRow]
      : db.prepare(`
          SELECT t.trim_name_en, t.transmission_type, e.engine_code, e.displacement_cc, e.fuel_type, e.horsepower_hp, e.torque_nm, e.recommended_octane
          FROM car_trims t LEFT JOIN car_engines e ON e.id = t.engine_id
          WHERE t.model_id = ? LIMIT 3
        `).all(modelRow.id);
  } else if (brandRow) {
    vehicleSummary = `${brandRow.name_en}${year ? ` ${year}` : ''}`;
  } else if (savedCarNotes) {
    vehicleSummary = `${savedCarNotes}${year ? ` ${year}` : ''}`;
  } else if (year) {
    vehicleSummary = `Model year ${year}`;
  }

  const vehicleContext = {
    summary: vehicleSummary,
    year,
    trim: trimRow
      ? {
          name: trimRow.trim_name_en,
          transmission: trimRow.transmission_type || null,
          drivetrain: trimRow.drivetrain || null,
          engine_code: trimRow.engine_code || null,
          displacement_cc: trimRow.displacement_cc || null,
          fuel_type: trimRow.fuel_type || null,
          horsepower_hp: trimRow.horsepower_hp || null,
          torque_nm: trimRow.torque_nm || null,
          recommended_octane: trimRow.recommended_octane || null,
        }
      : null,
    reference_specs: !trimRow && specsSnapshot ? specsSnapshot : undefined,
    notes: vehicleNotes || undefined,
  };

  const aiOutcome = await runDiagnosis({
    vehicleContext,
    symptoms,
    dtcCodes,
    mileageKm,
    commonProblems: commonProblems.map((p) => ({
      title: p.title_en,
      advice: p.maintenance_advice_en,
      severity: p.severity,
    })),
    lang,
  });

  // Map detailed outcome status to existing diagnosis_logs CHECK constraint ('completed' | 'ai_not_configured' | 'provider_error')
  const dbAiStatus = aiOutcome.ai_status === 'completed'
    ? 'completed'
    : (aiOutcome.ai_status === 'ai_not_configured' ? 'ai_not_configured' : 'provider_error');

  // Always log sanitized diagnosis attempt honestly (never stores API keys or raw upstream bodies)
  db.prepare(`
    INSERT INTO diagnosis_logs (user_id, customer_car_id, brand_id, model_id, year, symptoms, obd_codes, mileage_km, provider_used, ai_status, response_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user ? req.user.id : null,
    customerCarId,
    brandId,
    modelId,
    year,
    symptoms,
    dtcCodes.length ? dtcCodes.join(', ') : null,
    mileageKm,
    aiOutcome.provider_used,
    dbAiStatus,
    JSON.stringify({
      detail_status: aiOutcome.ai_status,
      model_used: aiOutcome.model_used || null,
      tier: 'free',
      ai_result: aiOutcome.ai_result,
      message_en: aiOutcome.message_en || null,
    })
  );

  // Recommend matching verified part categories from database notes only (clearly separated from AI)
  const recommended_categories = [...new Set(commonProblems.map((p) => p.related_category_slug).filter(Boolean))];

  if (aiOutcome.retry_after_seconds) {
    res.set('Retry-After', String(aiOutcome.retry_after_seconds));
  }

  res.json({
    ai_status: aiOutcome.ai_status,
    provider_used: aiOutcome.provider_used,
    model_used: aiOutcome.model_used || null,
    tier: 'free',
    ai_result: aiOutcome.ai_result,
    retry_after_seconds: aiOutcome.retry_after_seconds || null,
    user_message_en: aiOutcome.message_en || null,
    user_message_ar: aiOutcome.message_ar || null,
    provider_error: aiOutcome.ai_status === 'completed' ? null : (lang === 'ar' ? aiOutcome.message_ar : aiOutcome.message_en),
    ai_disclaimer_en: MANDATORY_DISCLAIMER_EN,
    ai_disclaimer_ar: MANDATORY_DISCLAIMER_AR,
    dtc_codes: dtcCodes,
    vehicle_knowledge_base: {
      vehicle_summary: vehicleSummary,
      specs_reference: specsSnapshot,
      common_problems: commonProblems,
      recommended_categories,
      disclaimer_en: 'Database knowledge-base items above are verified maintenance guidance references — NOT generated by AI.',
      disclaimer_ar: 'عناصر قاعدة المعرفة أعلاه هي إرشادات صيانة مرجعية موثقة من قاعدة البيانات وليست مخرجات ذكاء اصطناعي.',
    },
  });
  } catch (err) {
    next(err);
  }
});

router.get('/history', requireAuth, (req, res) => {
  const db = getDb();
  const logs = db.prepare(`
    SELECT d.*, b.name_en AS brand_name_en, b.name_ar AS brand_name_ar, m.name_en AS model_name_en, m.name_ar AS model_name_ar
    FROM diagnosis_logs d
    LEFT JOIN car_brands b ON b.id = d.brand_id
    LEFT JOIN car_models m ON m.id = d.model_id
    WHERE d.user_id = ?
    ORDER BY d.created_at DESC
    LIMIT 30
  `).all(req.user.id).map((l) => ({ ...l, response: safeJsonParse(l.response_json, null) }));
  res.json({ logs });
});

module.exports = router;
