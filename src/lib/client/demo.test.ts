/**
 * The tab's demo choice (ERRATA 2026-12-04 22:20) and the reads that carry it. app8.
 *
 * No flag lets the API decide (it fills a thin tape with the seeded rows, after the live ones);
 * ?demo=0 / ?demo=1 stick for the tab, and the intro's poll sends the same flag as every app read.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { INTRO_URL, introUrl } from "@/intro/useIntroData";
import { demoMode, demoOn, demoParam, exitDemo, exitDemoUrl } from "./demo";

describe("the tab's demo choice", () => {
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown; sessionStorage?: unknown };
  const setUrl = (search: string) => {
    g.window = { location: { search, href: `http://x/app${search}` } };
  };
  beforeEach(() => {
    store.clear();
    g.sessionStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
  });
  afterEach(() => {
    delete g.window;
    delete g.sessionStorage;
  });

  it("no flag: auto, the reads send none and the API decides (fill)", () => {
    setUrl("");
    expect(demoMode()).toBe("auto");
    expect(demoParam()).toBeNull();
    expect(demoOn()).toBe(false);
    expect(introUrl()).toBe(INTRO_URL);
  });
  it("?demo=0 sticks for the tab: live only, on every later read and on the intro's poll", () => {
    setUrl("?demo=0");
    expect(demoMode()).toBe("off");
    setUrl("");
    expect(demoParam()).toBe("0");
    expect(demoOn()).toBe(false);
    expect(introUrl()).toBe(`${INTRO_URL}?demo=0`);
  });
  it("?demo=1 sticks for the tab: demo mode, the pill shows", () => {
    setUrl("?x=1&demo=1");
    expect(demoMode()).toBe("on");
    setUrl("");
    expect(demoOn()).toBe(true);
    expect(introUrl("/api/intro?shot=1")).toBe("/api/intro?shot=1&demo=1");
  });
  it("on the server there is no choice", () => {
    expect(demoMode()).toBe("auto");
    expect(introUrl()).toBe(INTRO_URL);
  });
  it("Exit demo leaves for live rows only, not for the default (which would print the same rows as examples)", () => {
    let replaced = "";
    g.window = { location: { search: "?demo=1", href: "http://x/app?demo=1", replace: (u: string) => void (replaced = u) } };
    expect(demoMode()).toBe("on");
    exitDemo();
    expect(replaced).toBe("http://x/app?demo=0");
    expect(store.get("receipts.demo")).toBe("0");
    setUrl("");
    expect(demoMode()).toBe("off");
    expect(exitDemoUrl("http://x/c/abc?fresh=1")).toBe("http://x/c/abc?fresh=1&demo=0");
  });
});
