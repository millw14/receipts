/**
 * r21 app21: the app header's HUD tells a screen reader "reading" while its first read is pending
 * (the server's paint and the first poll), and "unavailable" only after a real failure (item 6).
 * Nothing visible changes: the dashes are the same DotoNum absent row either way.
 *
 * And the loader's skip link stops taking presses the moment it has faded (item 7): source check of
 * the one rule; the timing is measured on the built page (scr/out/app21 skip probe).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/app", useRouter: () => ({ push: () => {}, prefetch: () => {} }) }));
vi.mock("@/components/wallet/ConnectButton", () => ({ ConnectButton: () => null }));
vi.mock("./DemoPill", () => ({ DemoTab: () => null, useDemoOn: () => false }));

const { Nav, hudAbsentLabel, HUD_READ_GIVE_UP_MS } = await import("./Nav");

describe("the HUD's words for its dashes", () => {
  it("reading while pending, unavailable after a failure", () => {
    expect(hudAbsentLabel("SOL mark", true)).toBe("SOL mark reading");
    expect(hudAbsentLabel("Solana slot", true)).toBe("Solana slot reading");
    expect(hudAbsentLabel("SOL mark", false)).toBe("SOL mark unavailable");
    expect(hudAbsentLabel("Solana slot", false)).toBe("Solana slot unavailable");
  });

  it("the server's paint (no answer yet) says reading, never unavailable", () => {
    const html = renderToStaticMarkup(createElement(Nav));
    expect(html).toContain("SOL mark reading");
    expect(html).toContain("Solana slot reading");
    expect(html).not.toMatch(/unavailable/);
  });

  it("the failure branch still exists: a read that failed or carried no value says unavailable", () => {
    const src = readFileSync(path.join(__dirname, "Nav.tsx"), "utf8");
    expect(src).toContain("return { ...hudView(r, now), reading: r.loading && !gaveUp };");
    expect(src).toContain('hudAbsentLabel("SOL mark", reading)');
    expect(src).toContain('hudAbsentLabel("Solana slot", reading)');
  });
});

describe("a read that never answers", () => {
  it("stops saying reading after 10 s: a timer, started while the first read is pending, says unavailable", () => {
    expect(HUD_READ_GIVE_UP_MS).toBe(10_000);
    const src = readFileSync(path.join(__dirname, "Nav.tsx"), "utf8");
    expect(src).toMatch(
      /useEffect\(\(\) => \{\s*if \(!r\.loading\) return;\s*const t = setTimeout\(\(\) => setGaveUp\(true\), HUD_READ_GIVE_UP_MS\);\s*return \(\) => clearTimeout\(t\);\s*\}, \[r\.loading\]\);/,
    );
    // control: the server's paint is still "reading" (the timer never runs there)
    expect(renderToStaticMarkup(createElement(Nav))).toContain("SOL mark reading");
  });
});

describe("the loader's skip link (src/intro/intro.css)", () => {
  const css = readFileSync(path.join(__dirname, "../../intro/intro.css"), "utf8");
  it("is hidden to hit-testing once its fade has left it at 5 % ink (0.5 s of 0.8 s), not at data-nav", () => {
    // the transition lists both properties, opacity then visibility; the exit fades opacity over
    // 0.8 s and holds visibility for 0.5 s (a visible -> hidden transition stays visible until it ends)
    expect(css).toContain(".r-loader-skip { transition: opacity 0.2s var(--r-ease-ink), visibility 0.2s linear; }");
    expect(css).toContain('.r-loader[data-phase="exit"] .r-loader-skip { opacity: 0; transition-duration: 0.8s; }');
    expect(css).toContain('.r-loader[data-phase="exit"] .r-loader-skip { visibility: hidden; transition-duration: 0.8s, 0.5s; }');
    // the ink ease, cubic-bezier(.12, .55, .25, 1), is at 0.95 at 0.5 of 0.8 s: the link at 5 %
    const ease = (x: number) => {
      const [x1, y1, x2, y2] = [0.12, 0.55, 0.25, 1];
      const b = (t: number, a: number, c: number) => 3 * a * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + t ** 3;
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 60; i++) {
        const m = (lo + hi) / 2;
        if (b(m, x1, x2) < x) lo = m;
        else hi = m;
      }
      return b((lo + hi) / 2, y1, y2);
    };
    expect(1 - ease(0.5 / 0.8)).toBeLessThan(0.051);
    // control: a 0.12 s hold would hide it while it still prints at about half ink (a visible pop)
    expect(1 - ease(0.12 / 0.8)).toBeGreaterThan(0.45);
    // no delay or zero duration that would hide it before the fade ends
    const exits = [...css.matchAll(/\.r-loader\[data-phase="exit"\] \.r-loader-skip \{([^}]*)\}/g)].map((m) => m[1]).join(" ");
    expect(exits).not.toMatch(/transition-delay|transition-duration: 0s/);
    // data-nav still drops it (a slow machine's fade can outlast the cue)
    expect(css).toMatch(/\.r-loader\[data-nav\] \.r-loader-skip \{ pointer-events: none; \}/);
  });
});
