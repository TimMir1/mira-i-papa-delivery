// Smart Search Engine for «Мира и Папа»
// Supports: instant partial match, EN↔RU layout fix, Levenshtein typo tolerance, synonyms, categories, history, popular queries

const EN_TO_RU = {
  q: 'й', w: 'ц', e: 'у', r: 'к', t: 'е', y: 'н', u: 'г', i: 'ш', o: 'щ', p: 'з', '[': 'х', ']': 'ъ',
  a: 'ф', s: 'ы', d: 'в', f: 'а', g: 'п', h: 'р', j: 'о', k: 'л', l: 'д', ';': 'ж', "'": 'э',
  z: 'я', x: 'ч', c: 'с', v: 'м', b: 'и', n: 'т', m: 'ь', ',': 'б', '.': 'ю', '`': 'ё'
};

const SYNONYMS = {
  'томаты': ['помидоры', 'помидор'],
  'помидоры': ['томаты', 'томат'],
  'курица': ['куриная', 'грудка', 'птица', 'филе'],
  'филе': ['грудка', 'куриная'],
  'булка': ['батон', 'хлеб', 'круассан'],
  'выпечка': ['хлеб', 'батон', 'круассан', 'лаваш'],
  'молочка': ['молоко', 'творог', 'сметана', 'сыр', 'масло'],
  'завтрак': ['молоко', 'яйца', 'творог', 'круассан', 'кофе', 'сыр', 'масло'],
  'картошка': ['картофель'],
  'картофель': ['картошка'],
  'макароны': ['спагетти'],
  'спагетти': ['макароны'],
  'сладкое': ['шоколад', 'печенье', 'мороженое', 'сладости'],
  'попить': ['вода', 'сок', 'морс', 'напитки'],
  'колбаса': ['докторская', 'сосиски'],
  'мясо': ['фарш', 'грудка', 'колбаса', 'сосиски']
};

export const POPULAR_QUERIES = [
  'Молоко', 'Помидоры', 'Яйца', 'Хлеб', 'Сыр', 'Авокадо', 'Куриная грудка', 'Кофе', 'Мороженое'
];

const HISTORY_KEY = 'mp5_search_history';

export function getSearchHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw).slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function addSearchHistory(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return;
  const list = getSearchHistory().filter((x) => x.toLowerCase() !== q.toLowerCase());
  list.unshift(q);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {}
}

export function clearSearchHistory() {
  try { localStorage.removeItem(HISTORY_KEY); } catch {}
}

export function fixKeyboardLayout(input) {
  const lower = String(input || '').toLowerCase();
  if (!/[a-z\[\];',.`]/.test(lower)) return lower;
  let converted = '';
  for (const ch of lower) {
    converted += EN_TO_RU[ch] || ch;
  }
  return converted;
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const temp = dp[i];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i] = Math.min(dp[i] + 1, dp[i - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[a.length];
}

function expandTerms(rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase().replace(/ё/g, 'е');
  const layoutFixed = fixKeyboardLayout(q).replace(/ё/g, 'е');
  const baseTerms = new Set([q, layoutFixed].filter(Boolean));
  const allTerms = new Set(baseTerms);
  for (const term of baseTerms) {
    for (const word of term.split(/\s+/).filter(Boolean)) {
      allTerms.add(word);
      for (const [key, vals] of Object.entries(SYNONYMS)) {
        if (key.startsWith(word) || word.startsWith(key)) {
          vals.forEach((v) => allTerms.add(v));
        }
      }
    }
  }
  return { original: q, layoutFixed, terms: [...allTerms] };
}

export function smartSearchProducts(products, rawQuery) {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) return { results: products, correctedQuery: null };

  const { original, layoutFixed, terms } = expandTerms(trimmed);
  const scored = [];

  for (const p of products) {
    const name = String(p.name || '').toLowerCase().replace(/ё/g, 'е');
    const cat = String(p.category || '').toLowerCase().replace(/ё/g, 'е');
    const sub = String(p.subcategory || '').toLowerCase().replace(/ё/g, 'е');
    const desc = String(p.description || '').toLowerCase().replace(/ё/g, 'е');
    const sku = String(p.sku || '').toLowerCase();
    const barcode = String(p.barcode || '').toLowerCase();
    const words = `${name} ${cat} ${sub}`.split(/[\s,/.-]+/).filter(Boolean);

    let score = 0;

    // Exact SKU / barcode match
    if (sku === original || barcode === original) score += 200;

    // Direct substring match
    if (name.includes(original)) score += 120;
    else if (layoutFixed !== original && name.includes(layoutFixed)) score += 110;
    else if (cat.includes(original) || cat.includes(layoutFixed)) score += 75;
    else if (sub.includes(original) || sub.includes(layoutFixed)) score += 70;
    else if (desc.includes(original) || desc.includes(layoutFixed)) score += 45;

    // Synonym & multi-word partial match
    for (const t of terms) {
      if (t.length < 2) continue;
      if (name.includes(t)) score += 40;
      else if (cat.includes(t)) score += 20;
      else if (t.length >= 4) {
        // Typo tolerance against product words
        const maxDist = t.length >= 6 ? 2 : 1;
        for (const w of words) {
          if (w.length < 3) continue;
          const prefix = w.slice(0, Math.min(w.length, t.length + 1));
          if (levenshtein(t, prefix) <= maxDist || levenshtein(t, w) <= maxDist) {
            score += 32;
            break;
          }
        }
      }
    }

    if (score > 0) {
      if (p.inStock && (p.availableStock ?? 1) > 0) score += 10;
      if (p.hit) score += 5;
      scored.push({ product: p, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const correctedQuery = layoutFixed !== original && scored.length > 0 ? layoutFixed : null;
  return { results: scored.map((s) => s.product), correctedQuery };
}
