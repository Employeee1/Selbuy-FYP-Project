/**
 * Selbuy manual test run (UT-L1, FT-01..FT-05, IT-01) against the RUNNING app.
 * 1. Start the app with start_selbuy.bat
 * 2. In selbuy_backend run:  node qa_manual_tests.js
 * Uses the QA accounts qa.*@selbuy.test (password QaTest#2026) and creates QA listings/orders.
 */
const path = require("path");
const BE = __dirname;
require(path.join(BE, "node_modules/dotenv")).config({ path: path.join(BE, ".env") });
const { createClient } = require(path.join(BE, "node_modules/@supabase/supabase-js"));
const bcrypt = require(path.join(BE, "node_modules/bcryptjs"));
const crypto = require("crypto");
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const API = (process.env.QA_API || "http://localhost:5000") + "/api";
const TS = Date.now().toString(36), PW = "QaTest#2026";
const EM = { buyer: "qa.buyer@selbuy.test", biz: "qa.biz@selbuy.test", ind: "qa.ind@selbuy.test", admin: "qa.admin@selbuy.test", unv: "qa.unverified@selbuy.test", blk: "qa.blocked@selbuy.test" };
const out = [];
const log = (id, step, ok, detail) => { out.push({ id, step, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${id} | ${step} | ${detail}`); };
async function call(method, url, { token, body, headers = {}, form } = {}) {
  const h = { ...headers }; if (token) h.Authorization = `Bearer ${token}`;
  let b; if (form) b = form; else if (body !== undefined) { h["Content-Type"] = "application/json"; b = JSON.stringify(body); }
  const r = await fetch(API + url, { method, headers: h, body: b });
  let j = null; try { j = await r.json(); } catch {}
  return { s: r.status, j };
}
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function seed(key) {
  const { data, error } = await db.from("users").select("id,email").eq("email", EM[key]).single();
  if (error) throw new Error(`QA user ${EM[key]} not found: ${error.message}`);
  return data;
}
async function login(email) { const r = await call("POST", "/users/login", { body: { email, password: PW } }); return r.j?.data?.token; }
async function upload(token, n, big = false) {
  const fd = new FormData();
  for (let i = 0; i < n; i++) fd.append("images", new Blob([big ? Buffer.concat([PNG, Buffer.alloc(7 * 1024 * 1024)]) : PNG], { type: "image/png" }), `qa${i}.png`);
  return call("POST", "/products/images", { token, form: fd });
}
(async () => {
  try {
    try { await fetch(API.replace(/\/api$/, "/")); } catch { console.log("Backend is not running on " + API + " - start start_selbuy.bat first."); return; }
    const U = {};
    for (const k of Object.keys(EM)) U[k] = await seed(k);
    console.log("seeded", JSON.stringify(Object.fromEntries(Object.entries(U).map(([k, v]) => [k, v.email]))));
    // ---- UT-L1 ----
    let r = await call("POST", "/users/login", { body: { email: U.buyer.email, password: PW } });
    log("UT-L1", "(a) correct password", r.s === 200 && !!r.j?.data?.token && r.j.data.role === "buyer", `${r.s}, role=${r.j?.data?.role}, token=${!!r.j?.data?.token}`);
    r = await call("POST", "/users/login", { body: { email: U.buyer.email, password: "Wrong#123" } });
    log("UT-L1", "(b) wrong password", r.s === 401, `${r.s} "${r.j?.message}"`);
    r = await call("POST", "/users/login", { body: { email: U.unv.email, password: PW } });
    log("UT-L1", "(c) unverified", r.s === 403 && r.j?.needsVerification === true, `${r.s} "${r.j?.message}"`);
    r = await call("POST", "/users/login", { body: { email: U.blk.email, password: PW } });
    log("UT-L1", "(d) blocked", r.s === 403 && /blocked/i.test(r.j?.message || ""), `${r.s} "${r.j?.message}"`);
    const T = { buyer: await login(U.buyer.email), biz: await login(U.biz.email), ind: await login(U.ind.email), admin: await login(U.admin.email) };
    // ---- FT-01 ----
    r = await call("GET", "/admin/dashboard", { token: T.buyer });
    log("FT-01", "buyer opens admin API", r.s === 403 || r.s === 401, `${r.s} "${r.j?.message}"`);
    r = await call("GET", "/orders/my", { token: T.buyer });
    log("FT-01", "buyer opens own orders", r.s === 200, `${r.s}`);
    for (const k of ["biz", "ind"]) { r = await call("GET", "/seller/orders", { token: T[k] }); const e = await call("GET", "/seller/orders/earnings", { token: T[k] }); log("FT-01", `${k} seller: orders + earnings`, r.s === 200 && e.s === 200, `${r.s}/${e.s}`); }
    r = await call("GET", "/admin/dashboard", { token: T.admin });
    log("FT-01", "admin opens admin workspace API", r.s === 200, `${r.s}`);
    r = await call("GET", "/admin/dashboard", { token: T.biz });
    log("FT-01", "seller blocked from admin API", r.s === 403 || r.s === 401, `${r.s}`);
    // ---- FT-02 ----
    const regEmail = `qa.register.${TS}@selbuy.test`;
    r = await call("POST", "/users", { body: { name: "QA Register", email: regEmail, password: PW, role: "buyer" } });
    log("FT-02", "register", r.s === 201, `${r.s} "${r.j?.message}"`);
    r = await call("POST", "/users/login", { body: { email: regEmail, password: PW } });
    log("FT-02", "login before verification refused", r.s === 403 && r.j?.needsVerification === true, `${r.s} "${r.j?.message}"`);
    const tok = crypto.randomBytes(32).toString("hex");
    await db.from("users").update({ verification_code: crypto.createHash("sha256").update(tok).digest("hex"), verification_expires: new Date(Date.now() + 864e5).toISOString() }).eq("email", regEmail);
    r = await call("POST", "/users/verify-email", { body: { email: regEmail, token: tok } });
    log("FT-02", "open verify link", r.s === 200, `${r.s} "${r.j?.message}"`);
    r = await call("POST", "/users/login", { body: { email: regEmail, password: PW } });
    log("FT-02", "login after verification", r.s === 200, `${r.s}`);
    r = await call("POST", "/users/verify-email", { body: { email: regEmail, token: tok } });
    log("FT-02", "reuse same link", r.s !== 500 && /already|verified|used|invalid|expired/i.test(r.j?.message || ""), `${r.s} "${r.j?.message}"`);
    // ---- FT-03 ----
    r = await upload(T.biz, 3);
    const urls = r.j?.data?.urls || r.j?.urls || r.j?.data || [];
    const imgs = Array.isArray(urls) ? urls.map(u => typeof u === "string" ? u : (u.url || u.publicUrl)) : [];
    log("FT-03", "upload 3 images", r.s < 300 && imgs.length === 3, `${r.s}, ${imgs.length} URLs`);
    r = await upload(T.biz, 1, true);
    log("FT-03", "7 MB image rejected", r.s >= 400 && r.s < 500, `${r.s} "${r.j?.message}"`);
    const base = { description: "QA automated listing, please ignore", price: 1500, location: "Attock", images: imgs };
    r = await call("POST", "/products", { token: T.biz, body: { ...base, title: `QA Business Cable ${TS}`, category: "Not A Category", condition: "New", stock: 5 } });
    log("FT-03", "invalid category rejected", r.s === 400, `${r.s} "${r.j?.message}"`);
    r = await call("POST", "/products", { token: T.biz, body: { ...base, title: `QA Business Cable ${TS}`, category: "Mobile Phones", condition: "New", stock: 5 } });
    const pBiz = r.j?.data?.id || r.j?.product?.id || r.j?.data?.[0]?.id;
    log("FT-03", "business listing created as pending", r.s < 300 && (r.j?.data?.status || r.j?.product?.status) === "pending", `${r.s}, status=${r.j?.data?.status || r.j?.product?.status}`);
    r = await call("POST", "/products", { token: T.ind, body: { ...base, title: `QA Used Phone ${TS}`, category: "Mobile Phones", condition: "Used", price: 25000 } });
    const pInd = r.j?.data?.id || r.j?.product?.id || r.j?.data?.[0]?.id;
    log("FT-03", "individual listing created as pending", r.s < 300 && !!pInd, `${r.s}, status=${r.j?.data?.status || r.j?.product?.status}`);
    r = await call("GET", `/products/${pBiz}`);
    log("FT-03", "pending listing hidden from public", r.s === 404, `${r.s}`);
    for (const id of [pBiz, pInd]) { r = await call("PATCH", `/admin/products/${id}/status`, { token: T.admin, body: { status: "active" } }); log("FT-03", "admin approves", r.s === 200, `${r.s}`); }
    r = await call("GET", `/products/${pBiz}`);
    log("FT-03", "visible after approval", r.s === 200, `${r.s}`);
    // ---- FT-04 ----
    for (const id of [pBiz, pInd]) { r = await call("POST", "/cart", { token: T.buyer, body: { product_id: id, quantity: 1 } }); log("FT-04", "add to cart", r.s < 300, `${r.s}`); }
    r = await call("POST", "/orders", { token: T.buyer, body: { shipping_address: "House 1, Street 2, Attock", phone: "12345", shipping_city: "Attock" } });
    log("FT-04", "invalid phone rejected", r.s === 400 && /phone/i.test(r.j?.message || ""), `${r.s} "${r.j?.message}"`);
    const before = (await db.from("products").select("id,stock").in("id", [pBiz, pInd])).data;
    r = await call("POST", "/orders", { token: T.buyer, body: { shipping_address: "House 1, Street 2, Attock", phone: "03001112233", shipping_city: "Attock" } });
    const orderId = r.j?.data?.order_id || r.j?.data?.id || r.j?.order?.id || r.j?.order_id || r.j?.data?.order?.id;
    log("FT-04", "valid checkout", r.s < 300 && !!orderId, `${r.s} order=${orderId}`);
    const items = (await db.from("order_items").select("id,seller_id,product_id,seller_order_status").eq("order_id", orderId)).data || [];
    log("FT-04", "one order, two items (one per seller)", items.length === 2 && new Set(items.map(i => i.seller_id)).size === 2, `${items.length} items`);
    const after = (await db.from("products").select("id,stock").in("id", [pBiz, pInd])).data;
    const sb = id => before.find(p => p.id === id).stock - after.find(p => p.id === id).stock;
    log("FT-04", "stock reduced", sb(pBiz) === 1 && sb(pInd) === 1, `biz -${sb(pBiz)}, ind -${sb(pInd)}`);
    r = await call("GET", "/cart", { token: T.buyer });
    const cartLen = (r.j?.data?.items || r.j?.items || r.j?.data || []).length;
    log("FT-04", "cart cleared", cartLen === 0, `${cartLen} items left`);
    const notes = (await db.from("notifications").select("user_id").in("user_id", [U.biz.id, U.ind.id])).data || [];
    log("FT-04", "both sellers notified", new Set(notes.map(n => n.user_id)).size === 2, `${notes.length} notifications`);
    // ---- IT-01 ----
    r = await call("GET", `/orders/${orderId}`, { token: T.buyer });
    log("IT-01", "contact hidden while pending", !(r.j?.data?.seller_contacts || []).length, `${(r.j?.data?.seller_contacts || []).length} contacts, pending=${r.j?.data?.contact_pending_sellers}`);
    r = await call("GET", "/seller/orders", { token: T.ind });
    const list = JSON.stringify(r.j || {});
    log("IT-01", "seller sees the new order", r.s === 200 && list.includes(String(orderId)), `${r.s}`);
    const indItem = items.find(i => i.seller_id === U.ind.id);
    r = await call("PATCH", `/seller/orders/${orderId}/status`, { token: T.ind, body: { status: "processing" } });
    log("IT-01", "seller confirms", r.s === 200, `${r.s} "${r.j?.message}"`);
    const bn = (await db.from("notifications").select("title,message").eq("user_id", U.buyer.id)).data || [];
    log("IT-01", "buyer notified", bn.length > 0, `${bn.length} notification(s): ${bn.map(n => n.title).join("; ")}`);
    r = await call("GET", `/orders/${orderId}`, { token: T.buyer });
    const c = r.j?.data?.seller_contacts || [];
    log("IT-01", "buyer sees individual seller name + phone", c.length === 1 && /7778899/.test(JSON.stringify(c)), JSON.stringify(c));
    log("IT-01", "business seller number not shown", !/4445566/.test(JSON.stringify(r.j)), "checked");
    // ---- FT-05 ----
    const g = await call("POST", "/guest/session");
    const gid = g.j?.guestId; const H = { "x-anonymous-id": gid, "x-guest-id": gid };
    r = await call("GET", "/recommendations?n=8", { headers: H });
    log("FT-05", "first visit: popular products", r.s === 200 && r.j?.source === "popular" && (r.j?.products || r.j?.data || []).length > 0, `${r.s} source=${r.j?.source}, ${(r.j?.products || r.j?.data || []).length} items`);
    const phones = (await db.from("products").select("id,title").eq("status", "active").eq("category", "Mobile Phones").gt("stock", 0).limit(3)).data || [];
    for (const p of phones) await call("POST", "/recommendations/activity", { headers: H, body: { product_id: p.id, event_type: "view", event_id: crypto.randomUUID() } });
    r = await call("GET", "/recommendations?n=8", { headers: H });
    const recs = r.j?.products || r.j?.data || [];
    const top = recs.slice(0, 4);
    log("FT-05", "after 3 phone views: phones/related lead, with reason", r.s === 200 && top.some(p => p.category === "Mobile Phones") && recs.every(p => p.recommendation_reason), `source=${r.j?.source}; top: ${top.map(p => `${p.category}`).join(", ")}`);
    log("FT-05", "just-viewed phones not shown first", !phones.some(p => p.id === recs[0]?.id), `viewed ${phones.length} phones`);
  } catch (e) { console.log("ERROR", e.stack); }
  finally {
    require("fs").writeFileSync(path.join(BE, "qa_manual_results.json"), JSON.stringify(out, null, 1));
    const fail = out.filter(o => !o.ok);
    console.log(`\n===== ${out.length - fail.length} passed, ${fail.length} failed (saved to qa_manual_results.json) =====`);
  }
})();
