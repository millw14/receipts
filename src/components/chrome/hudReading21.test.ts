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

const { Nav, hudAbsentLabel } = await import("./Nav");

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
    expect(src).toContain("return { ...hudView(r, now), reading: r.loading };");
    expect(src).toContain('hudAbsentLabel("SOL mark", reading)');
    expect(src).toContain('hudAbsentLabel("Solana slot", reading)');
  });
});

describe("the loader's skip link (src/intro/intro.css)", () => {
  const css = readFileSync(path.join(__dirname, "../../intro/intro.css"), "utf8");
  it("is hidden to hit-testing as its 0.8 s fade ends, not at data-nav", () => {
    // the transition lists both properties; the exit's single 0.8 s duration applies to both, and a
    // visible -> hidden transition stays visible until it ends
    expect(css).toContain(".r-loader-skip { transition: opacity 0.2s var(--r-ease-ink), visibility 0.2s linear; }");
    expect(css).toContain('.r-loader[data-phase="exit"] .r-loader-skip { opacity: 0; transition-duration: 0.8s; }');
    expect(css).toContain('.r-loader[data-phase="exit"] .r-loader-skip { visibility: hidden; }');
    // no delay or zero duration that would hide it before the fade ends
    const exits = [...css.matchAll(/\.r-loader\[data-phase="exit"\] \.r-loader-skip \{([^}]*)\}/g)].map((m) => m[1]).join(" ");
    expect(exits).not.toMatch(/transition-delay|transition-duration: 0s/);
    // data-nav still drops it (a slow machine's fade can outlast the cue)
    expect(css).toMatch(/\.r-loader\[data-nav\] \.r-loader-skip \{ pointer-events: none; \}/);
  });
});
