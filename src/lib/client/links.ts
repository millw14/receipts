// External links: explorers, wallet deeplinks, share intents.

const CLUSTER = process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "mainnet-beta";
const clusterQs = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;

export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}${clusterQs}`;
export const solscanAccount = (addr: string) => `https://solscan.io/account/${addr}${clusterQs}`;
export const explorerTx = (sig: string) =>
  `https://explorer.solana.com/tx/${sig}${CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`}`;

export const phoenixMarket = (symbol: string) => `https://app.phoenix.trade/trade/${encodeURIComponent(symbol)}`;

/** Open a page inside a mobile wallet's in-app browser. */
export const phantomBrowse = (url: string, ref: string) =>
  `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(ref)}`;
export const solflareBrowse = (url: string, ref: string) =>
  `https://solflare.com/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(ref)}`;

export function xIntent(text: string, url: string): string {
  const qs = new URLSearchParams({ text, url });
  return `https://x.com/intent/post?${qs.toString()}`;
}

export function siteOrigin(): string {
  if (typeof window !== "undefined") return window.location.origin;
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

export const callPath = (id: string) => `/c/${id}`;
export const callerPath = (wallet: string) => `/u/${wallet}`;
