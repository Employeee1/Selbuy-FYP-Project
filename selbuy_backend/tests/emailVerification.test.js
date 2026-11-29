/**
 * Email verification is link-only: a long random token in the link, only its hash stored.
 * Run from selbuy_backend:   npm test
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { createHash } = require("node:crypto");
const { createFakeDb } = require("./fakeSupabase");

let current = null;
const sentEmails = [];
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "@supabase/supabase-js") return { createClient: () => ({ from: (t) => current.client.from(t) }) };
  if (request.endsWith("services/brevoService")) {
    return { sendBrevoEmail: async (msg) => { sentEmails.push(msg); return { success: true }; } };
  }
  return originalLoad.call(this, request, ...rest);
};
process.env.SUPABASE_URL = "http://fake.local";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake";
process.env.JWT_SECRET = "test-secret";
process.env.BREVO_API_KEY = "test-key";
process.env.BREVO_SENDER_EMAIL = "noreply@selbuy.test";
process.env.FRONTEND_URL = "https://selbuy.test/";

const { verifyEmail, resendVerificationCode } = require("../controllers/UserControllers");

const EMAIL = "ali@example.com";
const sha = (t) => createHash("sha256").update(t).digest("hex");

function freshDb(extra = {}) {
  current = createFakeDb({
    users: [{ id: "u1", name: "Ali", email: EMAIL, email_verified: false, status: "inactive",
      verification_code: null, verification_expires: null, ...extra }],
  });
  sentEmails.length = 0;
}
function call(handler, body) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(payload) { resolve({ status: this.statusCode, body: payload }); return this; },
    };
    handler({ body }, res);
  });
}
async function sendLink() {
  const r = await call(resendVerificationCode, { email: EMAIL });
  assert.equal(r.status, 200);
  const url = new URL(sentEmails.at(-1).text.match(/https?:\/\/\S+/)[0]);
  return { url, token: url.searchParams.get("token") };
}

test("TC-V01 email contains a one-click link and no 6-digit code", async () => {
  freshDb();
  const { url, token } = await sendLink();
  const mail = sentEmails[0];
  assert.equal(url.origin + url.pathname, "https://selbuy.test/verify-email");
  assert.equal(url.searchParams.get("email"), EMAIL);
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.match(mail.html, /Verify email/);
  assert.doesNotMatch(mail.html + mail.text, /6-digit|verification code is/i);
});

test("TC-V02 only the hash of the token is stored, valid for 24 hours", async () => {
  freshDb();
  const { token } = await sendLink();
  const user = current.db.tables.users[0];
  assert.notEqual(user.verification_code, token);
  assert.equal(user.verification_code, sha(token));
  const hours = (new Date(user.verification_expires) - Date.now()) / 3600000;
  assert.ok(hours > 23.9 && hours <= 24);
});

test("TC-V03 opening the link verifies and activates the account", async () => {
  freshDb();
  const { token } = await sendLink();
  const r = await call(verifyEmail, { email: EMAIL, token });
  assert.equal(r.status, 200);
  const user = current.db.tables.users[0];
  assert.equal(user.email_verified, true);
  assert.equal(user.status, "active");
  assert.equal(user.verification_code, null);
});

test("TC-V04 a used link cannot be used again", async () => {
  freshDb();
  const { token } = await sendLink();
  await call(verifyEmail, { email: EMAIL, token });
  const again = await call(verifyEmail, { email: EMAIL, token });
  assert.equal(again.status, 400);
  assert.match(again.body.message, /already verified/i);
});

test("TC-V05 a wrong or tampered token is rejected", async () => {
  freshDb();
  const { token } = await sendLink();
  const wrong = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
  const r = await call(verifyEmail, { email: EMAIL, token: wrong });
  assert.equal(r.status, 400);
  assert.equal(current.db.tables.users[0].email_verified, false);
});

test("TC-V06 an expired link is rejected and can be resent", async () => {
  freshDb();
  const { token } = await sendLink();
  current.db.tables.users[0].verification_expires = new Date(Date.now() - 1000).toISOString();
  const r = await call(verifyEmail, { email: EMAIL, token });
  assert.equal(r.status, 400);
  assert.equal(r.body.expired, true);
  const { token: fresh } = await sendLink();
  assert.notEqual(fresh, token);
  assert.equal((await call(verifyEmail, { email: EMAIL, token: fresh })).status, 200);
});

test("TC-V07 resending makes the older link stop working", async () => {
  freshDb();
  const { token: first } = await sendLink();
  const { token: second } = await sendLink();
  assert.equal((await call(verifyEmail, { email: EMAIL, token: first })).status, 400);
  assert.equal((await call(verifyEmail, { email: EMAIL, token: second })).status, 200);
});

test("TC-V08 old 6-digit codes and missing tokens are rejected", async () => {
  freshDb({ verification_code: "123456", verification_expires: new Date(Date.now() + 600000).toISOString() });
  assert.equal((await call(verifyEmail, { email: EMAIL, code: "123456" })).status, 400);
  assert.equal((await call(verifyEmail, { email: EMAIL, token: "123456" })).status, 400);
  assert.equal(current.db.tables.users[0].email_verified, false);
});
