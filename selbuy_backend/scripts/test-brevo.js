// Usage (from selbuy_backend):  node scripts/test-brevo.js you@example.com
// Shows exactly why Brevo refuses to send. Never prints the API key.
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const key = String(process.env.BREVO_API_KEY || "").trim();
const sender = String(process.env.BREVO_SENDER_EMAIL || "").trim();
const to = process.argv[2] || sender;

async function call(path, opts = {}) {
  const res = await fetch("https://api.brevo.com/v3" + path, {
    ...opts,
    headers: { "api-key": key, accept: "application/json", "content-type": "application/json", ...(opts.headers || {}) },
  });
  let body = await res.text();
  try { body = JSON.parse(body); } catch {}
  return { status: res.status, body };
}

(async () => {
  console.log("Key present:", !!key, "| starts with xkeysib-:", key.startsWith("xkeysib-"), "| length:", key.length);
  console.log("Sender:", sender || "(missing)");
  if (!key || !sender) return;

  const acc = await call("/account");
  console.log("\n1) Account check -> HTTP", acc.status);
  if (acc.status !== 200) { console.log(acc.body); return; }
  console.log("   Account email:", acc.body.email, "| plan:", JSON.stringify(acc.body.plan?.map(p => ({ type: p.type, credits: p.credits }))));

  const senders = await call("/senders");
  console.log("\n2) Verified senders -> HTTP", senders.status);
  const list = senders.body?.senders || [];
  list.forEach(s => console.log("   ", s.email, "| active:", s.active));
  const match = list.find(s => s.email.toLowerCase() === sender.toLowerCase());
  console.log("   BREVO_SENDER_EMAIL is", match ? (match.active ? "VERIFIED" : "added but NOT verified") : "NOT in the senders list");

  const send = await call("/smtp/email", {
    method: "POST",
    body: JSON.stringify({
      sender: { email: sender, name: process.env.BREVO_SENDER_NAME || "Selbuy" },
      to: [{ email: to }],
      subject: "Selbuy Brevo test",
      textContent: "If you got this, Brevo is working.",
    }),
  });
  console.log("\n3) Test send to", to, "-> HTTP", send.status);
  console.log("  ", send.body);
})().catch(e => console.error("Network error:", e.message));
