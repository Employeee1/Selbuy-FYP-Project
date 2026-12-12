import { Link } from "react-router";

type Feature = "bidding" | "chat" | "wallet" | "buyer-wallet";

const CONTENT: Record<Feature, { title: string; text: string; points: string[]; back?: { to: string; label: string } }> = {
  bidding: {
    title: "Live Bidding",
    text: "Put a used item up for auction and let buyers bid on it.",
    points: ["Set a starting price and an end time", "See bids live as they come in", "The highest bidder wins the item"],
  },
  chat: {
    title: "Chat",
    text: "Talk to buyers inside Selbuy, without sharing your phone number.",
    points: ["Answer questions about your listings", "Agree on the handover with the buyer", "Report abusive messages"],
  },
  wallet: {
    title: "Wallet",
    text: "Receive buyer payments online and keep track of what you have earned.",
    points: ["See the money from your sold items", "Withdraw to your bank account", "View your payment history"],
  },
  "buyer-wallet": {
    title: "Wallet",
    text: "Keep a Selbuy balance and pay for orders in one tap.",
    points: ["Add money to your wallet", "Pay for orders from your balance", "Get refunds back into your wallet"],
    back: { to: "/buyer/wallet", label: "View Purchases & Payments" },
  },
};

/** Placeholder for Phase 2 features: shows what is coming, does nothing else. */
export default function ComingSoon({ feature }: { feature: Feature }) {
  const c = CONTENT[feature];
  return (
    <div className="mx-auto w-full max-w-xl py-10">
      <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm dark:border-white/10 dark:bg-gray-900">
        <span className="inline-block rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
          Coming soon
        </span>
        <h1 className="mt-4 text-2xl font-bold text-gray-900 dark:text-white">{c.title}</h1>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{c.text}</p>
        <ul className="mx-auto mt-6 max-w-sm space-y-2 text-left text-sm text-gray-600 dark:text-gray-300">
          {c.points.map((p) => (
            <li key={p} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gray-300 dark:bg-gray-600" />
              {p}
            </li>
          ))}
        </ul>
        <p className="mt-6 text-xs text-gray-400 dark:text-gray-500">This feature is not available yet.</p>
        <Link
          to={c.back?.to || "/seller/products"}
          className="mt-6 inline-flex rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
        >
          {c.back?.label || "Go to My Listings"}
        </Link>
      </div>
    </div>
  );
}
