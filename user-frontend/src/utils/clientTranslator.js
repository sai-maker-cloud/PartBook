const SUPPORTED_LANGUAGES = new Set(['en', 'hi', 'mr']);
const SEGMENT_CACHE_PREFIX = 'pb_seg_tr_v1:';
const PRODUCT_CACHE_PREFIX = 'pb_prd_tr_v1:';
const PROVIDER_COOLDOWN_MS = 5 * 60 * 1000;
const MYMEMORY_MAX_BYTES = 380;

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

const memorySegmentCache = new Map();
const providerCooldownUntil = new Map();
const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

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
  const words = new Set(text.split(/[\s,।.!?:;()[\]{}"'•\-/\\]+/).filter(Boolean));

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

  if (text.includes('\u0933')) mrScore += 3;

  return mrScore > hiScore ? 'mr' : 'hi';
}

export function computeProductContentHash(product) {
  const str = JSON.stringify({
    name: String(product?.name || '').trim(),
    description: String(product?.description || '').trim(),
    technicalSpecs: Array.isArray(product?.technicalSpecs)
      ? product.technicalSpecs.map((s) => [String(s?.key || '').trim(), String(s?.value || '').trim()])
      : []
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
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
  if (encoder) return encoder.encode(str).length;
  return str.length * 3;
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

function readStorageJson(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStorageJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or restricted storage errors
  }
}

function isProviderOnCooldown(name) {
  return Date.now() < (providerCooldownUntil.get(name) || 0);
}

function markProviderCooldown(name, status) {
  if (status === 429 || status === 403) {
    providerCooldownUntil.set(name, Date.now() + PROVIDER_COOLDOWN_MS);
  }
}

async function fetchWithTimeout(url, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function translateClients5(chunk, sourceLang, targetLang) {
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(
    sourceLang
  )}&tl=${encodeURIComponent(targetLang)}&q=${encodeURIComponent(chunk)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    markProviderCooldown('clients5', res.status);
    throw new Error(`clients5 HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Invalid clients5 response');
  const out = data
    .map((item) => (Array.isArray(item) ? item[0] : typeof item === 'string' ? item : ''))
    .join(' ')
    .trim();
  if (!out) throw new Error('Empty clients5 translation');
  return out;
}

async function translateGoogleGtx(chunk, sourceLang, targetLang) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    sourceLang
  )}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(chunk)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    markProviderCooldown('google_gtx', res.status);
    throw new Error(`gtx HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!Array.isArray(data?.[0])) throw new Error('Invalid gtx response');
  const out = data[0].map((part) => part?.[0] || '').join('').trim();
  if (!out) throw new Error('Empty gtx translation');
  return out;
}

async function translateMyMemory(chunk, sourceLang, targetLang) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
    chunk
  )}&langpair=${encodeURIComponent(`${sourceLang}|${targetLang}`)}`;
  const res = await fetchWithTimeout(url, 5500);
  if (!res.ok) {
    markProviderCooldown('mymemory', res.status);
    throw new Error(`mymemory HTTP ${res.status}`);
  }
  const data = await res.json();
  const translated = String(data?.responseData?.translatedText || '').trim();
  if (
    Number(data?.responseStatus) !== 200 ||
    !translated ||
    translated.toUpperCase().includes('MYMEMORY WARNING') ||
    translated.toUpperCase().includes('QUERY LENGTH LIMIT')
  ) {
    throw new Error('mymemory unavailable');
  }
  return translated;
}

async function translateSegment(segment, sourceLang, targetLang) {
  const clean = String(segment || '').trim();
  if (!clean || !hasTranslatableLetters(clean)) {
    return { text: clean, ok: true };
  }

  const memKey = `${sourceLang}->${targetLang}:${clean}`;
  if (memorySegmentCache.has(memKey)) {
    return { text: memorySegmentCache.get(memKey), ok: true };
  }

  const providers = [];
  if (!isProviderOnCooldown('clients5')) providers.push(['clients5', translateClients5]);
  if (!isProviderOnCooldown('google_gtx')) providers.push(['google_gtx', translateGoogleGtx]);
  if (!isProviderOnCooldown('mymemory')) providers.push(['mymemory', translateMyMemory]);

  for (const [, fn] of providers) {
    try {
      const translated = await fn(clean, sourceLang, targetLang);
      if (translated) {
        if (memorySegmentCache.size > 600) {
          memorySegmentCache.delete(memorySegmentCache.keys().next().value);
        }
        memorySegmentCache.set(memKey, translated);
        return { text: translated, ok: true };
      }
    } catch {
      // Try next CORS-enabled provider cleanly
    }
  }

  return { text: clean, ok: false };
}

export async function translateTextClient(rawText, targetLang) {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed || !SUPPORTED_LANGUAGES.has(targetLang)) {
    return { text: trimmed, ok: true };
  }

  const sourceLang = detectSourceLanguage(trimmed);
  if (sourceLang === targetLang || !hasTranslatableLetters(trimmed)) {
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

    const bulletMatch = rawLine.match(/^(\s*[•\-*]\s*)(.*)$/);
    const prefix = bulletMatch ? bulletMatch[1].trimStart() : '';
    const body = (bulletMatch ? bulletMatch[2] : rawLine).trim();

    if (!body || !hasTranslatableLetters(body)) {
      translatedLines.push(`${prefix}${body}`);
      continue;
    }

    const chunks = splitByMaxBytes(body, MYMEMORY_MAX_BYTES);
    const outChunks = [];
    for (const chunk of chunks) {
      const res = await translateSegment(chunk, sourceLang, targetLang);
      if (!res.ok) allOk = false;
      outChunks.push(res.text);
    }
    translatedLines.push(`${prefix}${outChunks.join(' ').trim()}`);
  }

  return {
    text: translatedLines.join('\n').trim() || trimmed,
    ok: allOk
  };
}

export function getCachedClientProductTranslation(product, targetLang) {
  const idPart = product?._id || product?.productId || product?.partNumber;
  if (!idPart || !SUPPORTED_LANGUAGES.has(targetLang)) return null;
  const hash = computeProductContentHash(product);
  const key = `${PRODUCT_CACHE_PREFIX}${idPart}:${targetLang}:${hash}`;
  return readStorageJson(key);
}

export function productNeedsClientTranslation(product, targetLang) {
  if (!product || !SUPPORTED_LANGUAGES.has(targetLang)) return false;
  if (product.translations?.[targetLang]) return false;

  const nameLang = detectSourceLanguage(product.name);
  const descLang = detectSourceLanguage(product.description);
  const specs = Array.isArray(product.technicalSpecs) ? product.technicalSpecs : [];
  const specsNeed = specs.some(
    (s) =>
      detectSourceLanguage(s?.key) !== targetLang ||
      (shouldTranslateSpecValue(s?.value) && detectSourceLanguage(s?.value) !== targetLang)
  );
  return nameLang !== targetLang || descLang !== targetLang || specsNeed;
}

export async function translateProductClient(product, targetLang) {
  if (!product || !SUPPORTED_LANGUAGES.has(targetLang)) return null;

  const hash = computeProductContentHash(product);
  const storageKey = `${PRODUCT_CACHE_PREFIX}${product._id || product.partNumber || 'tmp'}:${targetLang}:${hash}`;
  const cached = readStorageJson(storageKey);
  if (cached?.name || cached?.description) {
    return cached;
  }

  const rawSpecs = Array.isArray(product.technicalSpecs) ? product.technicalSpecs : [];
  const [nameRes, descRes, ...specResults] = await Promise.all([
    translateTextClient(product.name, targetLang),
    translateTextClient(product.description, targetLang),
    ...rawSpecs.map(async (spec) => {
      const keyRes = await translateTextClient(spec?.key || '', targetLang);
      const valText = String(spec?.value || '').trim();
      const valRes = shouldTranslateSpecValue(valText)
        ? await translateTextClient(valText, targetLang)
        : { text: valText, ok: true };
      return {
        key: keyRes.text || spec?.key || '',
        value: valRes.text || valText,
        ok: keyRes.ok && valRes.ok
      };
    })
  ]);

  const entry = {
    name: nameRes.text || product.name || '',
    description: descRes.text || product.description || '',
    technicalSpecs: specResults.map(({ key, value }) => ({ key, value }))
  };

  const hasValidName = !hasTranslatableLetters(product.name) || nameRes.ok;
  const hasValidDesc = !hasTranslatableLetters(product.description) || descRes.ok;
  const specsOk = specResults.every((s) => s.ok);

  if (hasValidName && hasValidDesc && specsOk) {
    writeStorageJson(storageKey, entry);
    return entry;
  }

  // Return partial translation (e.g. description succeeded) in memory without permanently caching failure
  if (descRes.ok && descRes.text !== product.description) {
    return entry;
  }
  return null;
}

export function clearSegmentCachePrefix() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(SEGMENT_CACHE_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}
