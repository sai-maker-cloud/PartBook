import crypto from 'crypto';
import { Product } from '../models/mongo/Product.js';

export const TRANSLATABLE_LANGUAGES = ['en', 'hi', 'mr'];
const SUPPORTED_LANGUAGES = new Set(TRANSLATABLE_LANGUAGES);

const TEXT_CACHE_MAX = 2000;
const PROVIDER_COOLDOWN_MS = 5 * 60 * 1000;
const MYMEMORY_MAX_BYTES = 380;

const textTranslationCache = new Map();
const inFlightProductTranslations = new Map();
const providerCooldownUntil = new Map();

const MARATHI_MARKERS = [
  'आहे',
  'आहेत',
  'आणि',
  'नाही',
  'नाहीत',
  'तुमच्या',
  'तुमचे',
  'तुमचा',
  'तुमची',
  'तुम्ही',
  'करा',
  'वापरा',
  'मिळते',
  'मिळतो',
  'येते',
  'करून',
  'साठी',
  'मध्ये',
  'घ्या',
  'झाले',
  'किंवा',
  'वापरले',
  'दिले',
  'बसवू',
  'यांच्या',
  'असलेल्या',
  'बनवलेले',
  'गाडीला',
  'गाडीच्या'
];

const HINDI_MARKERS = [
  'है',
  'हैं',
  'और',
  'नहीं',
  'आपकी',
  'आपका',
  'आपके',
  'अपनी',
  'अपने',
  'अपना',
  'करें',
  'करता',
  'करती',
  'करते',
  'किया',
  'जाता',
  'जाती',
  'जाते',
  'सकते',
  'सकता',
  'सकती',
  'के लिए',
  'में',
  'से',
  'को',
  'शामिल',
  'साथ',
  'बने',
  'हुए',
  'वाला',
  'वाली',
  'वाले',
  'यह',
  'ये',
  'दोनों',
  'तरह',
  'बिना'
];

export function normalizeLanguage(rawLang) {
  if (!rawLang) return 'en';
  const base = String(rawLang).trim().toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_LANGUAGES.has(base) ? base : 'en';
}

/**
 * Detects whether text is primarily English ('en'), Hindi ('hi'), or Marathi ('mr').
 * Handles mixed automotive text (e.g., Hindi descriptions containing English brand/model names).
 */
export function detectSourceLanguage(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return 'en';

  const devanagariCount = (text.match(/[\u0900-\u097F]/g) || []).length;
  const latinCount = (text.match(/[A-Za-z]/g) || []).length;
  const totalLetters = devanagariCount + latinCount;

  if (devanagariCount < 3 || (totalLetters > 0 && devanagariCount / totalLetters < 0.15)) {
    return 'en';
  }

  let mrScore = 0;
  let hiScore = 0;
  const words = new Set(text.split(/[\s,।.!?:;()[\]{}"'•\-\/\\]+/).filter(Boolean));

  for (const w of MARATHI_MARKERS) {
    if (words.has(w)) mrScore += 2;
    else if (text.includes(w)) mrScore += 0.5;
  }
  for (const w of HINDI_MARKERS) {
    if (w.includes(' ')) {
      if (text.includes(w)) hiScore += 2.5;
    } else if (words.has(w)) {
      hiScore += 2;
    } else if (text.includes(w)) {
      hiScore += 0.5;
    }
  }

  // Marathi-specific Devanagari consonant 'ळ' (U+0933) is a strong signal
  if (text.includes('\u0933')) mrScore += 3;

  return mrScore > hiScore ? 'mr' : 'hi';
}

export function computeProductTranslationHash(product) {
  const payload = {
    name: String(product?.name || '').trim(),
    description: String(product?.description || '').trim(),
    technicalSpecs: Array.isArray(product?.technicalSpecs)
      ? product.technicalSpecs.map((s) => ({
          key: String(s?.key || '').trim(),
          value: String(s?.value || '').trim()
        }))
      : []
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
}

function shouldTranslateSpecValue(value) {
  const str = String(value || '').trim();
  if (!str) return false;
  if (/[\u0900-\u097F]/.test(str)) return true;
  const withoutUnits = str
    .replace(/\b(\d+(\.\d+)?\s*(mm|cm|m|km|kg|g|mg|ml|l|ltr|psi|bar|rpm|v|w|a|kw|hz|nm|cc|inch|in))\b/gi, '')
    .trim();
  return /[a-z]{2,}/.test(withoutUnits);
}

function hasTranslatableLetters(text) {
  return /[A-Za-z]{2,}|[\u0900-\u097F]{2,}/.test(String(text || ''));
}

function utf8ByteLength(str) {
  return Buffer.byteLength(String(str || ''), 'utf8');
}

function splitByMaxBytes(text, maxBytes = MYMEMORY_MAX_BYTES) {
  const clean = String(text || '').trim();
  if (utf8ByteLength(clean) <= maxBytes) return [clean];

  const chunks = [];
  let remaining = clean;

  while (utf8ByteLength(remaining) > maxBytes) {
    let low = 1;
    let high = remaining.length;
    let best = 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (utf8ByteLength(remaining.slice(0, mid)) <= maxBytes) {
        best = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    let splitIdx = best;
    const slice = remaining.slice(0, best);
    for (const sep of ['। ', '. ', '; ', ', ', ' ']) {
      const idx = slice.lastIndexOf(sep);
      if (idx >= Math.floor(best * 0.45)) {
        splitIdx = idx + sep.length;
        break;
      }
    }

    const piece = remaining.slice(0, splitIdx).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

function isProviderOnCooldown(name) {
  const until = providerCooldownUntil.get(name) || 0;
  return Date.now() < until;
}

function markProviderCooldown(name, status) {
  if (status === 429 || status === 403) {
    providerCooldownUntil.set(name, Date.now() + PROVIDER_COOLDOWN_MS);
  }
}

async function translateChunkGoogleOfficial(chunk, sourceLang, targetLang) {
  const apiKey = (process.env.GOOGLE_TRANSLATE_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GOOGLE_TRANSLATE_API_KEY not configured');
  }
  const url = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(
    apiKey
  )}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      q: chunk,
      source: sourceLang,
      target: targetLang,
      format: 'text'
    }),
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) {
    markProviderCooldown('google_official', res.status);
    throw new Error(`Google Official HTTP ${res.status}`);
  }
  const data = await res.json();
  const translated = String(data?.data?.translations?.[0]?.translatedText || '').trim();
  if (!translated) {
    throw new Error('Empty Google Official translation');
  }
  return translated;
}

async function translateChunkClients5(chunk, sourceLang, targetLang) {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(
    sourceLang
  )}&tl=${encodeURIComponent(targetLang)}&q=${encodeURIComponent(chunk)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    markProviderCooldown('clients5', res.status);
    throw new Error(`clients5 HTTP ${res.status}`);
  }
  const data = await res.json();
  let out = '';
  if (Array.isArray(data)) {
    out = data
      .map((item) => (Array.isArray(item) ? item[0] : typeof item === 'string' ? item : ''))
      .join(' ')
      .trim();
  }
  if (!out) {
    throw new Error('Empty clients5 translation');
  }
  return out;
}

async function translateChunkMyMemory(chunk, sourceLang, targetLang) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    chunk
  )}&langpair=${encodeURIComponent(`${sourceLang}|${targetLang}`)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(5500) });
  if (!res.ok) {
    markProviderCooldown('mymemory', res.status);
    throw new Error(`MyMemory HTTP ${res.status}`);
  }
  const data = await res.json();
  const translated = String(data?.responseData?.translatedText || '').trim();
  if (
    Number(data?.responseStatus) !== 200 ||
    !translated ||
    translated.toUpperCase().includes('MYMEMORY WARNING') ||
    translated.toUpperCase().includes('QUERY LENGTH LIMIT')
  ) {
    throw new Error(`MyMemory unavailable (${data?.responseStatus})`);
  }
  return translated;
}

async function translateChunkGoogleGtx(chunk, sourceLang, targetLang) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    sourceLang
  )}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(chunk)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
  if (!res.ok) {
    markProviderCooldown('google_gtx', res.status);
    throw new Error(`Google GTX HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!Array.isArray(data?.[0])) {
    throw new Error('Unexpected Google GTX response format');
  }
  const out = data[0].map((part) => part?.[0] || '').join('').trim();
  if (!out) {
    throw new Error('Empty Google GTX translation');
  }
  return out;
}

function setTextCache(key, value) {
  if (textTranslationCache.size >= TEXT_CACHE_MAX) {
    const oldestKey = textTranslationCache.keys().next().value;
    textTranslationCache.delete(oldestKey);
  }
  textTranslationCache.set(key, value);
}

async function translateSegment(segment, sourceLang, targetLang) {
  const clean = String(segment || '').trim();
  if (!clean || !hasTranslatableLetters(clean)) {
    return { text: clean, ok: true };
  }

  const cacheKey = `${sourceLang}->${targetLang}:${clean}`;
  const cached = textTranslationCache.get(cacheKey);
  if (cached) {
    return { text: cached, ok: true };
  }

  const providers = [];
  if (process.env.GOOGLE_TRANSLATE_API_KEY && !isProviderOnCooldown('google_official')) {
    providers.push(['google_official', translateChunkGoogleOfficial]);
  }
  if (!isProviderOnCooldown('clients5')) {
    providers.push(['clients5', translateChunkClients5]);
  }
  if (!isProviderOnCooldown('mymemory')) {
    providers.push(['mymemory', translateChunkMyMemory]);
  }
  if (!isProviderOnCooldown('google_gtx')) {
    providers.push(['google_gtx', translateChunkGoogleGtx]);
  }

  for (const [name, fn] of providers) {
    try {
      const translated = await fn(clean, sourceLang, targetLang);
      if (translated) {
        setTextCache(cacheKey, translated);
        return { text: translated, ok: true };
      }
    } catch (err) {
      if (process.env.NODE_ENV !== 'test') {
        console.warn(`[Partbook Translate] ${name} failed (${sourceLang}->${targetLang}):`, err.message);
      }
    }
  }

  return { text: clean, ok: false };
}

/**
 * Translates plain or multiline/bulleted text from its auto-detected source language
 * (en, hi, or mr) to targetLang ('en' | 'hi' | 'mr'), preserving line breaks and bullets.
 */
export async function translateText(rawText, targetLang, explicitSourceLang = null) {
  const text = String(rawText ?? '');
  const trimmed = text.trim();
  if (!trimmed || !SUPPORTED_LANGUAGES.has(targetLang)) {
    return { text: trimmed, ok: true };
  }

  const sourceLang = explicitSourceLang || detectSourceLanguage(trimmed);
  if (sourceLang === targetLang) {
    return { text: trimmed, ok: true };
  }
  if (!hasTranslatableLetters(trimmed)) {
    return { text: trimmed, ok: true };
  }

  const lines = trimmed.split(/\r?\n/);
  const translatedLines = [];
  let allOk = true;

  for (const rawLine of lines) {
    if (!rawLine.trim()) {
      translatedLines.push('');
      continue;
    }

    const bulletMatch = rawLine.match(/^(\s*[•\-\*]\s*)(.*)$/);
    const prefix = bulletMatch ? bulletMatch[1].trimStart() : '';
    const body = (bulletMatch ? bulletMatch[2] : rawLine).trim();

    if (!body || !hasTranslatableLetters(body)) {
      translatedLines.push(`${prefix}${body}`);
      continue;
    }

    const byteChunks = splitByMaxBytes(body, MYMEMORY_MAX_BYTES);
    const chunkResults = [];
    for (const chunk of byteChunks) {
      const res = await translateSegment(chunk, sourceLang, targetLang);
      if (!res.ok) allOk = false;
      chunkResults.push(res.text);
    }

    translatedLines.push(`${prefix}${chunkResults.join(' ').trim()}`);
  }

  const output = translatedLines.join('\n').trim();
  return { text: output || trimmed, ok: allOk };
}

/**
 * Returns the original English/Hindi/Marathi raw source values on the product document.
 * If applyProductLanguage previously mutated a copy, prefer calling on raw Mongoose docs.
 */
async function buildLocalizedProductEntry(product, targetLang, sourceHash) {
  const rawSpecs = Array.isArray(product.technicalSpecs) ? product.technicalSpecs : [];

  const [nameRes, descRes, ...specResults] = await Promise.all([
    translateText(product.name, targetLang),
    translateText(product.description, targetLang),
    ...rawSpecs.map(async (spec) => {
      const keyRes = await translateText(spec?.key || '', targetLang);
      const valText = String(spec?.value || '').trim();
      const valRes = shouldTranslateSpecValue(valText)
        ? await translateText(valText, targetLang)
        : { text: valText, ok: true };
      return {
        key: keyRes.text || spec?.key || '',
        value: valRes.text || valText,
        ok: keyRes.ok && valRes.ok
      };
    })
  ]);

  const hasValidName = !hasTranslatableLetters(product.name) || nameRes.ok;
  const hasValidDescription = !hasTranslatableLetters(product.description) || descRes.ok;
  const specsOk = specResults.every((s) => s.ok);

  return {
    entry: {
      name: nameRes.text || product.name || '',
      description: descRes.text || product.description || '',
      technicalSpecs: specResults.map(({ key, value }) => ({ key, value })),
      sourceHash,
      isManual: false,
      updatedAt: new Date()
    },
    shouldPersist: hasValidName && hasValidDescription && specsOk
  };
}

function getRawTranslationBucket(product, targetLang) {
  const tr = product?.translations;
  if (!tr) return null;
  if (typeof tr.get === 'function') {
    return tr.get(targetLang) || null;
  }
  return tr[targetLang] || null;
}

function productNeedsTranslation(product, targetLang) {
  const nameLang = detectSourceLanguage(product?.name);
  const descLang = detectSourceLanguage(product?.description);
  const specs = Array.isArray(product?.technicalSpecs) ? product.technicalSpecs : [];
  const specsNeed = specs.some(
    (s) =>
      detectSourceLanguage(s?.key) !== targetLang ||
      (shouldTranslateSpecValue(s?.value) && detectSourceLanguage(s?.value) !== targetLang)
  );
  return nameLang !== targetLang || descLang !== targetLang || specsNeed;
}

async function ensureSingleProductTranslation(product, targetLang) {
  if (!product || !SUPPORTED_LANGUAGES.has(targetLang)) return;

  // Fast skip when every field on the product is already written in targetLang
  if (!productNeedsTranslation(product, targetLang)) {
    return;
  }

  const sourceHash = computeProductTranslationHash(product);
  const currentCached = getRawTranslationBucket(product, targetLang);
  if (
    currentCached?.isManual ||
    (currentCached?.sourceHash === sourceHash &&
      (currentCached.name || currentCached.description))
  ) {
    return;
  }

  const dedupKey = `${String(product._id)}:${targetLang}:${sourceHash}`;
  let pending = inFlightProductTranslations.get(dedupKey);

  if (!pending) {
    pending = (async () => {
      const { entry, shouldPersist } = await buildLocalizedProductEntry(
        product,
        targetLang,
        sourceHash
      );
      if (shouldPersist && product._id) {
        await Product.updateOne(
          { _id: product._id },
          { $set: { [`translations.${targetLang}`]: entry } }
        ).catch((err) => {
          console.warn('[Partbook Translate] Failed to persist cached translation:', err.message);
        });
      }
      return { entry, shouldPersist };
    })().finally(() => {
      inFlightProductTranslations.delete(dedupKey);
    });
    inFlightProductTranslations.set(dedupKey, pending);
  }

  const { entry, shouldPersist } = await pending;
  if (!shouldPersist) return;

  if (typeof product.set === 'function') {
    product.set(`translations.${targetLang}`, entry);
  } else {
    product.translations = { ...(product.translations || {}), [targetLang]: entry };
  }
}

/**
 * Ensures cached translations exist on product documents for targetLang ('en' | 'hi' | 'mr').
 * Only calls external translators for fields whose detected source language differs from targetLang.
 */
export async function ensureProductTranslations(products, rawLang) {
  const lang = normalizeLanguage(rawLang);
  if (!Array.isArray(products) || products.length === 0) {
    return;
  }

  const concurrency = 4;
  for (let i = 0; i < products.length; i += concurrency) {
    const batch = products.slice(i, i + concurrency);
    await Promise.all(batch.map((p) => ensureSingleProductTranslation(p, lang)));
  }
}

/**
 * Pre-warms en, hi, and mr translations cleanly in the background when Admin saves a product.
 */
export async function prewarmProductTranslations(product) {
  if (!product) return;
  await Promise.all(
    TRANSLATABLE_LANGUAGES.map((lang) => ensureSingleProductTranslation(product, lang))
  );
}

/**
 * Returns a plain product DTO with top-level name/description/technicalSpecs localized
 * for the requested storefront language and cached translations preserved without overwriting
 * real English translations with Hindi/Marathi source text.
 */
export function applyProductLanguage(productObj, rawLang) {
  const lang = normalizeLanguage(rawLang);
  if (!productObj) return productObj;

  const baseRaw = {
    name: productObj.name || '',
    description: productObj.description || '',
    technicalSpecs: Array.isArray(productObj.technicalSpecs) ? productObj.technicalSpecs : []
  };

  const rawTranslations =
    typeof productObj.translations?.toObject === 'function'
      ? productObj.translations.toObject()
      : productObj.translations || {};

  const translations = {};
  for (const code of TRANSLATABLE_LANGUAGES) {
    if (rawTranslations[code]) {
      translations[code] = rawTranslations[code];
    }
  }

  // Only populate an uncached language bucket from raw DB text if that field actually matches the language
  if (!translations.en && detectSourceLanguage(baseRaw.name) === 'en' && detectSourceLanguage(baseRaw.description) === 'en') {
    translations.en = baseRaw;
  }
  if (!translations.hi && detectSourceLanguage(baseRaw.description) === 'hi' && detectSourceLanguage(baseRaw.name) === 'hi') {
    translations.hi = baseRaw;
  }
  if (!translations.mr && detectSourceLanguage(baseRaw.description) === 'mr' && detectSourceLanguage(baseRaw.name) === 'mr') {
    translations.mr = baseRaw;
  }

  const localized = translations[lang] || null;
  const localizedSpecs =
    Array.isArray(localized?.technicalSpecs) && localized.technicalSpecs.length > 0
      ? localized.technicalSpecs
      : baseRaw.technicalSpecs;

  return {
    ...productObj,
    name: localized?.name || baseRaw.name,
    description: localized?.description || baseRaw.description,
    technicalSpecs: localizedSpecs,
    translations
  };
}
