/**
 * Typo-tolerant search ("Did you mean").
 *
 * The store search matches words in product titles, descriptions and categories.
 * A misspelled word ("ipone", "samsng", "labtop") matches nothing, so before
 * searching each word is checked against a vocabulary built from the titles and
 * categories and descriptions of active products (the same fields the search looks in):
 *  - a word that appears in (or inside) a vocabulary word is kept as typed;
 *  - otherwise it is replaced by the closest vocabulary word, measured with the
 *    Damerau-Levenshtein edit distance (insert, delete, change or swap two
 *    neighbouring letters). At most 1 edit is allowed for words of up to 7
 *    letters and 2 edits for words of 8 or more; ties go to the word used in
 *    more listings. A letter typed twice is tried first ("carr" -> "car");
 *  - words of 3 letters or fewer and words with digits ("tv", "14", "128gb")
 *    are never changed, because short words have too many close neighbours.
 * The vocabulary is cached for a few minutes, so new listings join it soon.
 */
const supabase = require("../config/supabase");

const CACHE_MS = 5 * 60 * 1000;
const MIN_LENGTH = 4;
let cache = { at: 0, vocab: null, loading: null };

/** Lower-case words of letters/digits, e.g. "iPhone 14 Pro-Max" -> ["iphone", "14", "pro", "max"]. */
function tokenize(text) {
  return String(text || "").toLowerCase().match(/[a-z0-9]+/g) || [];
}

/** Word -> number of listings using it, from product titles, categories and descriptions. */
function buildVocabulary(rows) {
  const vocab = new Map();
  for (const row of rows || []) {
    const words = new Set([...tokenize(row.title), ...tokenize(row.category), ...tokenize(row.description)]);
    for (const w of words) {
      if (w.length >= 2) vocab.set(w, (vocab.get(w) || 0) + 1);
    }
  }
  return vocab;
}

/** Damerau-Levenshtein distance (optimal string alignment), stopping early past `max`. */
function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = [];
  for (let i = 0; i <= a.length; i++) {
    rows.push(new Array(b.length + 1).fill(0));
    rows[i][0] = i;
  }
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, rows[i - 2][j - 2] + 1);
      }
      rows[i][j] = d;
      rowMin = Math.min(rowMin, d);
    }
    if (rowMin > max) return max + 1;
  }
  return rows[a.length][b.length];
}

/** The word to search for instead of `word`, or `word` itself when it is fine (or nothing is close). */
function correctWord(word, vocab) {
  if (word.length < MIN_LENGTH || /\d/.test(word) || vocab.has(word)) return word;
  for (const known of vocab.keys()) {
    if (known.includes(word)) return word; // a partial word ("iphon") already matches "iphone"
  }
  // a letter typed twice ("carr", "mobille"): drop one copy if that gives a known word
  for (let i = 1; i < word.length; i++) {
    if (word[i] === word[i - 1]) {
      const shorter = word.slice(0, i) + word.slice(i + 1);
      if (vocab.has(shorter)) return shorter;
    }
  }
  const maxEdits = word.length >= 8 ? 2 : 1;
  let best = null;
  for (const [known, count] of vocab) {
    if (known.length < 3) continue;
    const d = editDistance(word, known, maxEdits);
    if (d > maxEdits) continue;
    if (!best || d < best.d || (d === best.d && count > best.count)) best = { word: known, d, count };
  }
  return best ? best.word : word;
}

/**
 * Corrects a whole search query.
 * Returns { words, corrected, changed }: the words to search for, the corrected
 * query text, and whether any word was changed.
 */
function correctQuery(query, vocab) {
  const typed = tokenize(query);
  const words = typed.map((w) => correctWord(w, vocab));
  const changed = words.some((w, i) => w !== typed[i]);
  return { words, corrected: words.join(" "), changed };
}

/** Vocabulary of the active products (cached). Falls back to an empty one if the database is unavailable. */
async function getVocabulary() {
  if (cache.vocab && Date.now() - cache.at < CACHE_MS) return cache.vocab;
  if (cache.loading) return cache.loading;
  cache.loading = (async () => {
    try {
      const { data, error } = await supabase
        .from("products")
        .select("title, category, description")
        .eq("status", "active")
        .limit(10000);
      if (error) throw error;
      cache = { at: Date.now(), vocab: buildVocabulary(data), loading: null };
    } catch (error) {
      console.error("Search vocabulary could not be loaded:", error.message);
      cache = { ...cache, loading: null };
    }
    return cache.vocab || new Map();
  })();
  return cache.loading;
}

/** Corrects a query against the live product vocabulary. */
async function correctSearch(query) {
  return correctQuery(query, await getVocabulary());
}

module.exports = { tokenize, buildVocabulary, editDistance, correctWord, correctQuery, correctSearch };
