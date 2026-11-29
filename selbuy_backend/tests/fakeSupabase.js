/**
 * Tiny in-memory stand-in for @supabase/supabase-js used by the recommendation tests.
 * Supports the query methods recommendationService.js uses:
 * select, eq, is, not(col,"is",null), gt, gte, in, or(ilike...), order, limit, insert, upsert, update.
 */
function getPath(row, path) {
  return path.split(".").reduce((value, key) => (value == null ? undefined : value[key]), row);
}

class Query {
  constructor(db, table) {
    this.db = db;
    this.table = table;
    this.filters = [];
    this.sorts = [];
    this.max = Infinity;
    this.mode = "select";
    this.payload = null;
    this.countMode = false;
  }
  select(_fields, opts = {}) { if (opts.count) this.countMode = true; return this; }
  eq(col, v) { this.filters.push((r) => String(getPath(r, col)) === String(v)); return this; }
  is(col, v) { this.filters.push((r) => (getPath(r, col) ?? null) === v); return this; }
  not(col, op, v) { if (op === "is") this.filters.push((r) => (getPath(r, col) ?? null) !== v); return this; }
  gt(col, v) { this.filters.push((r) => Number(getPath(r, col)) > Number(v)); return this; }
  gte(col, v) { this.filters.push((r) => String(getPath(r, col)) >= String(v)); return this; }
  in(col, values) { const set = new Set(values.map(String)); this.filters.push((r) => set.has(String(getPath(r, col)))); return this; }
  or(expr) {
    const parts = expr.split(/,(?=\w+\.ilike)/).map((p) => {
      const [col, , ...rest] = p.split(".");
      const needle = rest.join(".").replace(/^"%|%"$/g, "").toLowerCase();
      return (r) => String(r[col] || "").toLowerCase().includes(needle);
    });
    this.filters.push((r) => parts.some((fn) => fn(r)));
    return this;
  }
  order(col, { ascending = true } = {}) { this.sorts.push([col, ascending]); return this; }
  limit(n) { this.max = n; return this; }
  insert(row) { this.mode = "insert"; this.payload = row; return this; }
  upsert(row) { this.mode = "upsert"; this.payload = row; return this; }
  update(patch) { this.mode = "update"; this.payload = patch; return this; }

  rows() {
    const rows = this.db.tables[this.table];
    if (!rows) return null;
    return rows;
  }
  run() {
    const rows = this.rows();
    if (!rows) return { data: null, error: { code: "42P01", message: `relation ${this.table} does not exist` } };
    if (this.mode === "insert") {
      for (const r of [].concat(this.payload)) rows.push({ ...r });
      return { data: null, error: null };
    }
    if (this.mode === "upsert") { rows.push({ ...this.payload }); return { data: null, error: null }; }
    let out = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.mode === "update") { for (const r of out) Object.assign(r, this.payload); return { data: null, error: null }; }
    for (const [col, asc] of [...this.sorts].reverse()) {
      out = [...out].sort((a, b) => {
        const x = getPath(a, col), y = getPath(b, col);
        if (x === y) return 0;
        return (x > y ? 1 : -1) * (asc ? 1 : -1);
      });
    }
    const count = out.length;
    out = out.slice(0, this.max);
    return { data: out.map((r) => ({ ...r })), error: null, count };
  }
  single() { this.singleMode = true; return this; }
  maybeSingle() { this.singleMode = "maybe"; return this; }
  then(resolve, reject) {
    try {
      const result = this.run();
      if (this.singleMode && Array.isArray(result.data)) {
        const row = result.data[0] || null;
        if (!row && this.singleMode === true) {
          resolve({ data: null, error: { code: "PGRST116", message: "no rows" } });
          return;
        }
        resolve({ ...result, data: row });
        return;
      }
      resolve(result);
    } catch (e) { reject(e); }
  }
}

function createFakeDb(tables) {
  const db = { tables };
  return { db, client: { from: (table) => new Query(db, table) } };
}

module.exports = { createFakeDb };
