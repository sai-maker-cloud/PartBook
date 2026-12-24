import crypto from 'crypto';
import { Product } from '../models/mongo/Product.js';

export const TRANSLATABLE_LANGUAGES = ['hi', 'mr'];
const SUPPORTED_LANGUAGES = new Set(['en', 'hi', 'mr']);

const TEXT_CACHE_MAX = 1500;
const textTranslationCache = new Map();
const inFlightProductTranslations = new Map();

export function normalizeLanguage(rawLang) {
  if (!rawLang) return 'en';
  const base = String(rawLang).trim().toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_LANGUAGES.has(base) ? base : 'en';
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
  const withoutUnits = str
    .replace(/\b(\d+(\.\d+)?\s*(mm|cm|m|km|kg|g|mg|ml|l|ltr|psi|bar|rpm|v|w|a|kw|hz|nm|cc|inch|in))\b/gi, '')
    .trim();
  // Translate descriptive words (e.g. "12 Months", "Ceramic Composite"), skip pure part codes/specs like "140 x 62 mm" or "DOT 4"
  return /[a-z]{2,}/.test(withoutUnits);
}

function splitTextChunks(text, maxLen = 1200) {
  const clean = String(text || '').trim();
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let splitIdx = remaining.lastIndexOf('\n', maxLen);
    if (splitIdx < maxLen * 0.4) splitIdx = remaining.lastIndexOf('. ', maxLen);
    if (splitIdx < maxLen * 0.4) splitIdx = remaining.lastIndexOf(' ', maxLen);
    if (splitIdx < 1) splitIdx = maxLen;
    chunks.push(remaining.slice(0, splitIdx + 1).trim());
    remaining = remaining.slice(splitIdx + 1).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function translateChunkGoogle(chunk, targetLang) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(
    targetLang
  )}&dt=t&q=${encodeURIComponent(chunk)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
  if (!res.ok) {
    throw new Error(`Google translate HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!Array.isArray(data?.[0])) {
    throw new Error('Unexpected Google translate response format');
  }
  const out = data[0].map((part) => part?.[0] || '').join('').trim();
  if (!out) {
    throw new Error('Empty Google translation');
  }
  return out;
}

async function translateChunkMyMemory(chunk, targetLang) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    chunk
  )}&langpair=en|${encodeURIComponent(targetLang)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
  if (!res.ok) {
    throw new Error(`MyMemory HTTP ${res.status}`);
  }
  const data = await res.json();
  const translated = String(data?.responseData?.translatedText || '').trim();
  if (
    Number(data?.responseStatus) !== 200 ||
    !translated ||
    translated.toUpperCase().includes('MYMEMORY WARNING')
  ) {
    throw new Error('MyMemory translation unavailable');
  }
  return translated;
}

function setTextCache(key, value) {
  if (textTranslationCache.size >= TEXT_CACHE_MAX) {
    const oldestKey = textTranslationCache.keys().next().value;
    textTranslationCache.delete(oldestKey);
  }
  textTranslationCache.set(key, value);
}

/**
 * Translates English text to targetLang ('hi' | 'mr').
 * Returns { text, ok } so callers avoid caching untranslated fallbacks if offline.
 */
export async function translateText(rawText, targetLang) {
  const text = String(rawText ?? '').trim();
  if (!text || !TRANSLATABLE_LANGUAGES.includes(targetLang)) {
    return { text, ok: true };
  }
  if (!/[A-Za-z]{2,}/.test(text)) {
    return { text, ok: true };
  }

  const cacheKey = `${targetLang}:${text}`;
  const cached = textTranslationCache.get(cacheKey);
  if (cached) {
    return { text: cached, ok: true };
  }

  const chunks = splitTextChunks(text);
  const translatedChunks = [];

  for (const chunk of chunks) {
    let result = null;
    try {
      result = await translateChunkGoogle(chunk, targetLang);
    } catch {
      try {
        result = await translateChunkMyMemory(chunk, targetLang);
      } catch {
        return { text, ok: false };
      }
    }
    translatedChunks.push(result);
  }

  const joined = translatedChunks.join(' ').trim();
  if (!joined) {
    return { text, ok: false };
  }
  setTextCache(cacheKey, joined);
  return { text: joined, ok: true };
}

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

  const hasValidName = !/[A-Za-z]{2,}/.test(String(product.name || '')) || nameRes.ok;
  const hasValidDescription =
    !String(product.description || '').trim() ||
    !/[A-Za-z]{2,}/.test(String(product.description || '')) ||
    descRes.ok;
  const specsOk = specResults.every((s) => s.ok);

  return {
    entry: {
      name: nameRes.text || product.name || '',
      description: descRes.text || product.description || '',
      technicalSpecs: specResults.map(({ key, value }) => ({ key, value })),
      sourceHash,
      updatedAt: new Date()
    },
    shouldPersist: hasValidName && hasValidDescription && specsOk
  };
}

async function ensureSingleProductTranslation(product, targetLang) {
  if (!product || !TRANSLATABLE_LANGUAGES.includes(targetLang)) return;

  const sourceHash = computeProductTranslationHash(product);
  const currentCached = product.translations?.[targetLang];
  if (
    currentCached?.sourceHash === sourceHash &&
    (currentCached.name || currentCached.description)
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
        ).catch(() => {});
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
    const existing =
      typeof product.translations?.toObject === 'function'
        ? product.translations.toObject()
        : { ...(product.translations || {}) };
    product.set('translations', { ...existing, [targetLang]: entry });
  } else {
    product.translations = { ...(product.translations || {}), [targetLang]: entry };
  }
}

/**
 * Ensures cached translations exist on product documents for targetLang ('hi' | 'mr').
 * Uses bounded concurrency to stay fast on storefront listings.
 */
export async function ensureProductTranslations(products, rawLang) {
  const lang = normalizeLanguage(rawLang);
  if (lang === 'en' || !Array.isArray(products) || products.length === 0) {
    return;
  }

  const concurrency = 4;
  for (let i = 0; i < products.length; i += concurrency) {
    const batch = products.slice(i, i + concurrency);
    await Promise.all(batch.map((p) => ensureSingleProductTranslation(p, lang)));
  }
}

/**
 * Pre-warms Hindi and Marathi translations cleanly in the background when Admin saves a product.
 */
export async function prewarmProductTranslations(product) {
  if (!product) return;
  await Promise.all(
    TRANSLATABLE_LANGUAGES.map((lang) => ensureSingleProductTranslation(product, lang))
  );
}

/**
 * Returns a plain product DTO with English source snapshot preserved inside translations.en
 * and top-level name/description/technicalSpecs localized for the requested storefront language.
 */
export function applyProductLanguage(productObj, rawLang) {
  const lang = normalizeLanguage(rawLang);
  if (!productObj) return productObj;

  const baseEn = {
    name: productObj.name || '',
    description: productObj.description || '',
    technicalSpecs: Array.isArray(productObj.technicalSpecs) ? productObj.technicalSpecs : []
  };

  const rawTranslations = productObj.translations || {};
  const translations = {
    en: baseEn,
    ...(rawTranslations.hi ? { hi: rawTranslations.hi } : {}),
    ...(rawTranslations.mr ? { mr: rawTranslations.mr } : {})
  };

  const localized = lang !== 'en' ? translations[lang] : null;
  const localizedSpecs =
    Array.isArray(localized?.technicalSpecs) && localized.technicalSpecs.length > 0
      ? localized.technicalSpecs
      : baseEn.technicalSpecs;

  return {
    ...productObj,
    name: localized?.name || baseEn.name,
    description: localized?.description || baseEn.description,
    technicalSpecs: localizedSpecs,
    translations
  };
}
