// Demo mode: `?demo=1` asks the API for seeded demo rows mixed in with the live ones, and stays on
// for this tab (sessionStorage) so links inside the site keep showing them; a pill says demo mode is
// on. `?demo=0` asks for live rows only, and stays for the tab the same way. With neither, the API
// decides (ERRATA 2026-12-04 22:20): while the live tape is thin it prints the seeded rows AFTER the
// live ones, under a rule that says they are examples. Demo rows are always overprinted DEMO.

const KEY = "receipts.demo";

/** `on`: ?demo=1. `off`: ?demo=0. `auto`: no flag — the live rows, then the examples if the tape is thin. */
export type DemoChoice = "on" | "off" | "auto";

export function demoMode(): DemoChoice {
  if (typeof window === "undefined") return "auto";
  const m = /(?:^|[?&])demo=(0|1)(?:&|$)/.exec(window.location.search);
  try {
    if (m) {
      sessionStorage.setItem(KEY, m[1]);
      return m[1] === "1" ? "on" : "off";
    }
    const v = sessionStorage.getItem(KEY);
    return v === "1" ? "on" : v === "0" ? "off" : "auto";
  } catch {
    return m ? (m[1] === "1" ? "on" : "off") : "auto";
  }
}

/** Demo mode proper (?demo=1): the pill and the docked note show. */
export function demoOn(): boolean {
  return demoMode() === "on";
}

/** The `demo` query value a read sends for this tab's choice, or null to let the API decide. */
export function demoParam(): "1" | "0" | null {
  const m = demoMode();
  return m === "on" ? "1" : m === "off" ? "0" : null;
}

export function exitDemo() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
  const url = new URL(window.location.href);
  url.searchParams.delete("demo");
  window.location.replace(url.toString());
}
