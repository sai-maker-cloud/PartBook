export function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function tokenizeQuery(rawQuery) {
  return String(rawQuery || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
}

const SEARCHABLE_FIELDS = [
  'name',
  'partNumber',
  'sku',
  'oemNumber',
  'brand',
  'category',
  'description',
  'technicalSpecs.value',
  'compatibleVehicles.make',
  'compatibleVehicles.model'
];

export function buildTokenMatchConditions(rawQuery) {
  const tokens = tokenizeQuery(rawQuery);
  if (tokens.length === 0) return null;

  return tokens.map((token) => {
    const regex = new RegExp(escapeRegex(token), 'i');
    return {
      $or: SEARCHABLE_FIELDS.map((field) => ({ [field]: regex }))
    };
  });
}

export function buildFuzzyRegex(rawQuery) {
  const compact = String(rawQuery || '')
    .trim()
    .replace(/\s+/g, '')
    .slice(0, 16);
  if (compact.length < 3) return null;

  const pattern = compact
    .split('')
    .map((ch) => escapeRegex(ch))
    .join('.{0,2}');
  return new RegExp(pattern, 'i');
}

export function buildFuzzyOrClauses(fuzzyRegex) {
  if (!fuzzyRegex) return [];
  return [
    { name: fuzzyRegex },
    { brand: fuzzyRegex },
    { category: fuzzyRegex },
    { partNumber: fuzzyRegex },
    { sku: fuzzyRegex },
    { oemNumber: fuzzyRegex },
    { 'compatibleVehicles.make': fuzzyRegex },
    { 'compatibleVehicles.model': fuzzyRegex }
  ];
}

export function levenshteinDistance(a, b) {
  const s = String(a || '').toLowerCase();
  const t = String(b || '').toLowerCase();
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  const prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    let curr = [i];
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= t.length; j++) prev[j] = curr[j];
  }
  return prev[t.length];
}

function getAllSearchTexts(product) {
  const vehicles = (product.compatibleVehicles || []).flatMap((v) => [
    v.make,
    v.model,
    `${v.make} ${v.model}`
  ]);
  const specs = (product.technicalSpecs || []).map((s) => s.value);
  return {
    primary: [
      product.name,
      product.brand,
      product.partNumber,
      product.sku,
      product.oemNumber,
      product.category
    ].filter(Boolean),
    secondary: [...vehicles, ...specs, product.description].filter(Boolean)
  };
}

export function scoreProductRelevance(product, rawQuery) {
  const query = String(rawQuery || '').trim().toLowerCase();
  const tokens = tokenizeQuery(query);
  if (!query || tokens.length === 0) return 0;

  const { primary, secondary } = getAllSearchTexts(product);
  const allTexts = [...primary, ...secondary];

  let score = 0;

  // Full query prefix / exact match boosts
  for (const field of primary) {
    const lower = String(field).toLowerCase();
    if (lower === query) score += 200;
    else if (lower.startsWith(query)) score += 130;
    else if (lower.includes(query)) score += 70;
  }

  // Per-token word-start and substring boosts
  for (const token of tokens) {
    const lowerTok = token.toLowerCase();
    const wordStart = new RegExp(`(^|\\s|-)${escapeRegex(lowerTok)}`, 'i');
    let tokenMatched = false;

    for (const field of primary) {
      if (wordStart.test(field)) {
        score += 55;
        tokenMatched = true;
        break;
      }
      if (String(field).toLowerCase().includes(lowerTok)) {
        score += 30;
        tokenMatched = true;
        break;
      }
    }

    if (!tokenMatched) {
      for (const field of secondary) {
        if (wordStart.test(field)) {
          score += 40;
          tokenMatched = true;
          break;
        }
        if (String(field).toLowerCase().includes(lowerTok)) {
          score += 20;
          tokenMatched = true;
          break;
        }
      }
    }

    // Fuzzy typo similarity if token didn't substring-match
    if (!tokenMatched && lowerTok.length >= 3) {
      const words = allTexts.join(' ').toLowerCase().split(/[\s,/()-]+/).filter((w) => w.length >= 3);
      for (const w of words) {
        const dist = levenshteinDistance(lowerTok, w.slice(0, lowerTok.length + 1));
        if (dist <= 1 || (lowerTok.length >= 5 && dist <= 2)) {
          score += 18;
          break;
        }
      }
    }
  }

  // Availability nudge
  if (Number(product.stock) > 0) score += 10;
  return score;
}

export function extractQuerySuggestions(products, rawQuery, limit = 5) {
  const query = String(rawQuery || '').trim().toLowerCase();
  if (!query) return [];

  const tokens = tokenizeQuery(query).map((t) => t.toLowerCase());
  const candidates = new Map();

  const register = (label, type) => {
    const clean = String(label || '').trim();
    if (!clean) return;
    const lower = clean.toLowerCase();

    const matchesToken = tokens.some((tok) => lower.includes(tok));
    const fuzzy = !matchesToken && query.length >= 3 && buildFuzzyRegex(query)?.test(clean);
    if (!matchesToken && !fuzzy) return;

    const score = lower.startsWith(query) ? 100 : matchesToken ? 60 : 25;
    const key = lower;
    const existing = candidates.get(key);
    if (!existing || existing.score < score) {
      candidates.set(key, { label: clean, query: clean, type, score });
    }
  };

  for (const p of products) {
    register(p.brand, 'brand');
    register(p.category, 'category');
    for (const v of p.compatibleVehicles || []) {
      register(`${v.make} ${v.model}`, 'vehicle');
    }
    // Extract concise part keyword phrases from product name
    const nameWords = String(p.name || '').split(/\s+/);
    for (let i = 0; i < nameWords.length; i++) {
      if (tokens.some((tok) => nameWords[i].toLowerCase().includes(tok))) {
        const phrase = nameWords.slice(Math.max(0, i), Math.min(nameWords.length, i + 2)).join(' ');
        register(phrase, 'keyword');
      }
    }
  }

  return Array.from(candidates.values())
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map(({ label, query: qVal, type }) => ({ label, query: qVal, type }));
}
