// Demo mode: `?demo=1` asks the API for seeded demo rows, and stays on for this tab
// (sessionStorage) so links inside the site keep showing them. `?demo=0` turns it off.
// Demo rows are always overprinted DEMO, and a pill says demo mode is on.

const KEY = "receipts.demo";

export function demoOn(): boolean {
  if (typeof window === "undefined") return false;
  const m = /(?:^|[?&])demo=(0|1)(?:&|$)/.exec(window.location.search);
  try {
    if (m) {
      if (m[1] === "1") sessionStorage.setItem(KEY, "1");
      else sessionStorage.removeItem(KEY);
      return m[1] === "1";
    }
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return m?.[1] === "1";
  }
}

export function exitDemo() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
  const url = new URL(window.location.href);
  url.searchParams.delete("demo");
  window.location.replace(url.toString());
}
