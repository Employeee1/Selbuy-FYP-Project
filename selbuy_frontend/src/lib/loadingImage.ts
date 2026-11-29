// Product image placeholder: a neutral animated loading spinner.
// The SVG animates itself, so it also spins inside <img> and as a video poster.
export const LOADING_IMG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">` +
      `<rect width="400" height="300" fill="#f1f5f9"/>` +
      `<circle cx="200" cy="150" r="22" fill="none" stroke="#e2e8f0" stroke-width="5"/>` +
      `<circle cx="200" cy="150" r="22" fill="none" stroke="#6366f1" stroke-width="5" stroke-linecap="round" stroke-dasharray="40 100">` +
      `<animateTransform attributeName="transform" type="rotate" from="0 200 150" to="360 200 150" dur="0.9s" repeatCount="indefinite"/>` +
      `</circle>` +
      `<text x="200" y="200" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" fill="#94a3b8">Loading…</text>` +
    `</svg>`
  );
