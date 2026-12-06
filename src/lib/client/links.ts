// External links: explorers, wallet deeplinks, share intents.
import { siteUrl } from "@/lib/site";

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

/** The origin links are copied and shared with: the page's own in a browser, else `siteUrl()`. */
export function siteOrigin(): string {
  if (typeof window !== "undefined") return window.location.origin;
  return siteUrl();
}

/**
 * A phone or tablet browser, where a wallet lives in its own app and the wallet sheet offers the
 * "Open in …" deep links. iPadOS Safari sends a Macintosh user agent, so a Mac UA with a touch
 * screen counts too (app10, WK-13: the same test `design/grain.ts` uses).
 */
export function isMobileUa(ua: string, maxTouchPoints = 0): boolean {
  return /android|iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

export const callPath = (id: string) => `/c/${id}`;
export const callerPath = (wallet: string) => `/u/${wallet}`;

/** Detected wallets in the adapter's order, Solflare first (ERRATA 2026-12-06 16:50, "Solflare first"). */
export function solflareFirst<W extends { adapter: { name: string } }>(wallets: readonly W[]): W[] {
  return [...wallets].sort((a, b) => Number(b.adapter.name === "Solflare") - Number(a.adapter.name === "Solflare"));
}
