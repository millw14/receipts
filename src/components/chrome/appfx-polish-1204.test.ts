/**
 * The contracts the 2026-12-04 app POLISH round introduced, pinned so the next
 * edit cannot quietly undo them. It sits next to `appfx-errata-1204.test.ts`
 * and follows it: pure modules are imported, everything else is read as text.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { djb2Hash } from "next/dist/shared/lib/hash";
import { describe, expect, it } from "vitest";
import { CALL_ID, CALL_IMAGE_PARENT, CALL_IMAGE_SUFFIX, callImagePath, isCallId } from "@/components/call/shareImage";
import { couldntLoad } from "@/components/ui/errorCopy";
import { toastStamp, type ToastTone } from "@/components/ui/toastStamp";
import { groupsFrom1000, joinDotoRuns, splitDotoNum } from "@/design/dotoSplit";
import { glides } from "./bottomBars";

const root = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
/** Source with comments removed, so a rule quoted in a comment is not a rule. */
const code = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\//g, "");
const classes = (css: string, prefix: string) => new Set(css.match(new RegExp(`\\.${prefix}[A-Za-z0-9_-]+`, "g")) ?? []);

describe("ERRATA 03:54 / 05:33: a toast is a state, so no toast stamp is green or red", () => {
  const tones: ToastTone[] = ["ok", "info", "err"];
  const titles = ["Link copied", "Copied", "Call posted", "Wallet declined", "Rate limited", ""];

  it("no tone resolves to long or short, whatever the title", () => {
    for (const tone of tones) {
      for (const title of titles) {
        const st = toastStamp({ tone, title });
        expect(st.tone).toBe("violet");
        expect(["long", "short"]).not.toContain(st.tone);
      }
    }
  });

  it("an error is VOID at overprint strength; ok and note are full-strength violet", () => {
    expect(toastStamp({ tone: "err", title: "Wallet declined" })).toEqual({ label: "VOID", tone: "violet", overprint: true });
    expect(toastStamp({ tone: "ok", title: "Link copied" })).toEqual({ label: "COPIED", tone: "violet", overprint: false });
    expect(toastStamp({ tone: "ok", title: "Call posted" })).toMatchObject({ label: "DONE", overprint: false });
    expect(toastStamp({ tone: "info", title: "Heads up" })).toMatchObject({ label: "NOTE", overprint: false });
  });

  it("Toast.tsx takes the stamp from toastStamp and names no outcome tone itself", () => {
    const src = code("src/components/ui/Toast.tsx");
    expect(src).toMatch(/toastStamp\(t\)/);
    expect(src).not.toMatch(/tone:\s*["'](long|short)["']/);
    expect(src).not.toMatch(/tone=["'](long|short)["']/);
    expect(src).not.toMatch(/function\s+stampFor/);
  });

  it("the toast's DEMO overprint stays at 30 % violet; ErrorVoid's VOID is struck at 70 % (ERRATA 14:55)", () => {
    const css = code("src/components/ui/ui.css");
    const toast = css.match(/\.r-toast-stamp\[data-overprint\] \.stamp\[data-tone\]\s*\{([^}]*)\}/);
    expect(toast).not.toBeNull();
    expect(toast![1]).toMatch(/--r-stamp-tone:\s*color-mix\(in srgb, var\(--r-violet\) 30%, transparent\)/);
    const slip = css.match(/\.r-void-stamp > \.stamp\[data-tone\]\s*\{([^}]*)\}/);
    expect(slip).not.toBeNull();
    expect(slip![1]).toMatch(/--r-stamp-tone:\s*color-mix\(in srgb, var\(--r-violet\) 70%, transparent\)/);
  });
});

describe("MAJOR: the app footer's rules stay inside the app shell", () => {
  it("every .r-foot / .r-foot-print rule in chrome.css is scoped under .r-app", () => {
    const css = code("src/components/chrome/chrome.css");
    // Selectors that start a rule (after `}` or `{` or a comma) with a bare `.r-foot` or `.r-foot-print`.
    const bare = css.match(/(^|[},{])\s*\.r-foot(-print)?(?![\w-])[^{}]*\{/g) ?? [];
    expect(bare).toEqual([]);
    expect(css).toMatch(/\.r-app \.r-foot\s*\{/);
    expect(css).toMatch(/\.r-app \.r-foot-print\s*\{/);
  });

  it("at 1024 and up the footer stands 72 to 96 px off the page's last line", () => {
    const css = code("src/components/chrome/chrome.css");
    const m = css.match(/@media \(min-width: 1024px\)\s*\{\s*\.r-app \.r-foot\s*\{\s*margin-top:\s*(\d+)px/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(72);
    expect(Number(m![1])).toBeLessThanOrEqual(96);
  });
});

describe("MAJOR: /c pins a tall receipt column by its bottom edge", () => {
  it("call.css pins by min(84px, viewport - column - margin) and CallScreen measures the column", () => {
    const css = code("src/components/call/call.css");
    expect(css).toMatch(/\.rc-pin\s*\{[^}]*position:\s*sticky[^}]*top:\s*min\(84px,\s*calc\(100dvh - var\(--rcpt-col-h/);
    const src = read("src/components/call/CallScreen.tsx");
    expect(src).toMatch(/ResizeObserver/);
    expect(src).toMatch(/--rcpt-col-h/);
    expect(src).not.toMatch(/lg:top-\[84px\]/);
  });

  it("the share actions are repeated in the header, on large screens only", () => {
    const css = code("src/components/call/call.css");
    expect(css).toMatch(/\.rc-share\.rc-ledeShare\s*\{\s*display:\s*none/);
    expect(css).toMatch(/@media \(min-width: 1024px\)\s*\{\s*\.rc-share\.rc-ledeShare\s*\{\s*display:\s*flex/);
    expect(read("src/components/call/CallScreen.tsx")).toMatch(/<ShareRow call=\{call\} className=\{s\.ledeShare\}/);
  });
});

describe("POLISH: call.css and receipt.css share the rc- prefix but no class", () => {
  it("no class name is declared in both sheets", () => {
    const call = classes(code("src/components/call/call.css"), "rc-");
    const receipt = classes(code("src/components/receipt/receipt.css"), "rc-");
    expect(call.size).toBeGreaterThan(20);
    expect(receipt.size).toBeGreaterThan(20);
    expect([...call].filter((c) => receipt.has(c))).toEqual([]);
  });

  it("the /c headline is one left-aligned line that scales to its column", () => {
    const css = code("src/components/call/call.css");
    const rule = css.match(/\.rc-ticker\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).toMatch(/white-space:\s*nowrap/);
    expect(rule![1]).toMatch(/text-align:\s*left/);
    expect(rule![1]).toMatch(/font-size:\s*min\(var\(--rc-cap\),\s*calc\(100cqi/);
  });
});

describe("POLISH: thousands grouping is decided on the ROUNDED value", () => {
  it("groupsFrom1000 rounds to the printed precision first", () => {
    expect(groupsFrom1000(999.995, 2)).toBe(true); // prints 1,000.00
    expect(groupsFrom1000(999.994, 2)).toBe(false); // prints 999.99
    expect(groupsFrom1000(1000, 2)).toBe(true);
    expect(groupsFrom1000(999.6, 0)).toBe(true); // prints 1,000
    expect(groupsFrom1000(999.4, 0)).toBe(false);
    expect(groupsFrom1000(-999.995, 2)).toBe(true);
    expect(groupsFrom1000(Number.NaN, 2)).toBe(false);
  });

  it("999.995 prints 1,000.00, not 1000.00", () => {
    const v = 999.995;
    expect(joinDotoRuns(splitDotoNum(v, { frac: 2, group: groupsFrom1000(v, 2) }))).toBe("1,000.00");
    expect(joinDotoRuns(splitDotoNum(999.994, { frac: 2, group: groupsFrom1000(999.994, 2) }))).toBe("999.99");
  });

  it("the page and the card both ask groupsFrom1000, and no caller compares the raw value to 1000", () => {
    for (const rel of [
      "src/components/receipt/nums.tsx",
      "src/components/og/ReceiptCard.tsx",
      "src/components/receipt/Receipt.tsx",
      "src/components/leaderboard/LeaderTable.tsx",
      "src/components/call/CallChart.tsx",
    ]) {
      const src = code(rel).replace(/\/\/.*$/gm, "");
      expect(src, rel).toMatch(/groupsFrom1000\(/);
      expect(src, rel).not.toMatch(/group[=:]\s*\{?\s*(Math\.abs\()?[\w.]+\)?\s*>=\s*1_?000/);
    }
  });
});

describe("POLISH: one sentence pattern for a failed load", () => {
  it("curly apostrophe, a full stop, and the detail as its own sentence", () => {
    expect(couldntLoad("the tape")).toBe("Couldn’t load the tape.");
    expect(couldntLoad("the tape", "rate limited")).toBe("Couldn’t load the tape. Rate limited.");
    expect(couldntLoad("this receipt", "Failed to fetch.")).toBe("Couldn’t load this receipt. Failed to fetch.");
    expect(couldntLoad("this caller", "  ")).toBe("Couldn’t load this caller.");
    expect(couldntLoad("the leaderboard", null)).toBe("Couldn’t load the leaderboard.");
  });

  it("no screen keeps a hand-written variant", () => {
    for (const rel of [
      "src/components/feed/Tape.tsx",
      "src/components/leaderboard/LeaderTable.tsx",
      "src/components/caller/CallerScreen.tsx",
      "src/components/call/CallScreen.tsx",
      "src/components/new/NewCallForm.tsx",
      "src/app/(app)/c/[id]/error.tsx",
    ]) {
      const src = read(rel);
      expect(src, rel).toMatch(/couldntLoad\(/);
      expect(src, rel).not.toMatch(/Couldn['’]t load/);
    }
  });
});

describe("POLISH: /c asks the API only for ids that can exist", () => {
  it("the client shape is the server's zCallId: base58, 8 to 16", () => {
    const http = read("src/lib/server/http.ts");
    const base58 = http.match(/const BASE58 = \/\^(\[[^\]]+\])\+\$\//);
    expect(base58).not.toBeNull();
    const z = http.match(/zCallId = z\.string\(\)\.trim\(\)\.regex\(BASE58, "invalid call id"\)\.min\((\d+)\)\.max\((\d+)\)/);
    expect(z).not.toBeNull();
    expect(CALL_ID.source).toBe(`^${base58![1]}{${z![1]},${z![2]}}$`);
  });

  it("accepts real ids, refuses the rest", () => {
    expect(isCallId("3k5SjiRkDPmc")).toBe(true);
    expect(isCallId(" 3k5SjiRkDPmc ")).toBe(true); // the server trims too
    expect(isCallId("does-not-exist")).toBe(false);
    expect(isCallId("1234567")).toBe(false); // 7
    expect(isCallId("12345678912345678")).toBe(false); // 17
    expect(isCallId("0OIl0OIl")).toBe(false); // not base58
    expect(isCallId("")).toBe(false);
  });

  it("CallScreen gives useApi no key for a malformed id", () => {
    expect(read("src/components/call/CallScreen.tsx")).toMatch(/useApi<CallDetail>\(wellFormed \? `call:\$\{id\}` : null/);
  });
});

describe("POLISH: the Receipt image link goes where Next serves the card", () => {
  it("the suffix is Next's own hash of the file's parent path, and the file is there", () => {
    expect(existsSync(path.join(root, "src/app", CALL_IMAGE_PARENT, "opengraph-image.tsx"))).toBe(true);
    expect(CALL_IMAGE_SUFFIX).toBe(djb2Hash(CALL_IMAGE_PARENT).toString(36).slice(0, 6));
    expect(callImagePath("3k5SjiRkDPmc")).toBe(`/c/3k5SjiRkDPmc/opengraph-image-${CALL_IMAGE_SUFFIX}`);
  });

  it("the share row links it, not the unsuffixed path", () => {
    const src = read("src/components/call/CallScreen.tsx");
    expect(src).toMatch(/callImagePath\(call\.id\)/);
    expect(src).not.toMatch(/\/opengraph-image[`"']/);
  });
});

describe("POLISH: the demo note jumps up, glides down, and folds", () => {
  it("only the way down to rest glides", () => {
    expect(glides(137, 0)).toBe(true);
    expect(glides(0, 137)).toBe(false); // a bar arrived: jump
    expect(glides(-1, 137)).toBe(false); // first placement
    expect(glides(-1, 0)).toBe(false);
    expect(glides(137, 90)).toBe(false); // following a bar as it scrolls
    expect(glides(90, 137)).toBe(false);
    expect(glides(0, 0)).toBe(false);
  });

  it("DemoPill places in the frame a bar registers and docks after FOLD_MS or the first scroll", () => {
    const src = read("src/components/chrome/DemoPill.tsx");
    expect(src).toMatch(/export const FOLD_MS = 4_000/);
    expect(src).toMatch(/if \(glides\(lift, next\)\) glideUntil/);
    expect(src).toMatch(/window\.setTimeout\(dockWhenFree, FOLD_MS\)/);
    expect(src).toMatch(/if \(window\.scrollY > 0\) dock\(\)/);
    // The line is one string, printed by the whole note and by the docked tab's slip.
    expect(src).toMatch(/export const DEMO_LINE = "Seeded rows, overprinted DEMO\. Not real calls\."/);
    expect(src.match(/\{DEMO_LINE\}/g)?.length).toBe(2);
  });

  it("docked, the note is the header's tab: its slip opens on hover, focus and tap, and never uses display", () => {
    const css = code("src/components/chrome/chrome.css");
    // Tap (`data-open`) and keyboard focus (on the ribbon, or in the slip) in one rule; hover in a
    // second, behind `(hover: hover)`, so a tap's sticky hover cannot hold the slip open (app6
    // polish 1). Both show it by opacity and visibility, never `display`.
    // Both yield to Escape's `data-dismissed` (ERRATA 2026-12-04 19:45, WCAG 1.4.13).
    const tapFocus = css.match(
      /\.r-demo-tab\[data-docked="1"\]:not\(\[data-dismissed="1"\]\):is\(\s*\[data-open="1"\],\s*:has\(\.r-demo-tab-btn:focus-visible\),\s*:has\(\.r-demo-slip:focus-within\)\s*\)\s*\.r-demo-slip\s*\{([^}]*)\}/,
    );
    const hover = css.match(
      /@media \(hover: hover\) \{\s*\.r-demo-tab\[data-docked="1"\]:not\(\[data-dismissed="1"\]\):is\(:has\(\.r-demo-tab-btn:hover\), :has\(\.r-demo-slip:hover\)\)\s*\.r-demo-slip\s*\{([^}]*)\}/,
    );
    for (const open of [tapFocus, hover]) {
      expect(open).not.toBeNull();
      expect(open![1]).toMatch(/opacity:\s*1/);
      expect(open![1]).toMatch(/visibility:\s*visible/);
      expect(open![1]).not.toMatch(/display\s*:/);
    }
    const docked = css.match(/\.r-demo\[data-docked="1"\]\s*\{([^}]*)\}/);
    expect(docked).not.toBeNull();
    expect(docked![1]).toMatch(/visibility:\s*hidden/);
    expect(read("src/components/chrome/Nav.tsx")).toMatch(/<DemoTab \/>/);
  });

  it("the bar registers before paint, so the jump lands in the bar's first frame", () => {
    const src = read("src/components/new/NewCallForm.tsx");
    expect(src).toMatch(/useLayoutEffect\(\(\) => \{[\s\S]{0,400}registerBottomBar\(el\)/);
  });
});

describe("POLISH: an invalid field's cross is not drawn where a clear button lives", () => {
  it("the invalid rule draws no image in the well", () => {
    const css = code("src/app/globals.css");
    const rule = css.match(/\.field\[aria-invalid="true"\]\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule![1]).not.toMatch(/background-image|background-position|linear-gradient/);
    expect(rule![1]).toMatch(/border-color:\s*var\(--r-violet\)/);
    expect(rule![1]).toMatch(/inset 0 0 0 1px var\(--r-violet\)/);
  });

  it("the cross leads the message line instead", () => {
    expect(read("src/components/new/NewCallForm.tsx")).toMatch(/function Msg[\s\S]{0,200}<Glyph name="cross"/);
  });
});

describe("POLISH: reduced motion has one owner", () => {
  it("Providers sets MotionConfig reducedMotion=user and Printer no longer asks for itself", () => {
    expect(read("src/components/Providers.tsx")).toMatch(/<MotionConfig reducedMotion="user">/);
    const printer = code("src/components/receipt/Printer.tsx").replace(/\/\/.*$/gm, "");
    expect(printer).not.toMatch(/useReducedMotion/);
  });
});

describe("POLISH: the share card", () => {
  const src = () => code("src/components/og/ReceiptCard.tsx");

  it("ENTRY / TARGET / STOP print at 44 px or the largest size that fits, never below 28 px (og2, DESIGN 7.13)", () => {
    expect(src()).toMatch(/export const LEVEL_MAX_PX = 44\b/);
    expect(src()).toMatch(/export const LEVEL_MIN_PX = 28\b/);
    expect(src()).toMatch(/function levelSize\(/);
  });

  it("the decimal point's bottom edge sits on the digits' bottom dot row (ERRATA 2026-12-04 14:55)", () => {
    expect(src()).toMatch(/const DOTO_ROW_EM = 0\.05 - DOT_EM \/ 2\b/);
    expect(src()).toMatch(/function DecimalPoint\(/);
  });

  it("a production build warns when the site URL is local", () => {
    const cfg = read("next.config.ts");
    expect(cfg).toMatch(/PHASE_PRODUCTION_BUILD/);
    expect(cfg).toMatch(/phase === PHASE_PRODUCTION_BUILD && !typegen\(\)\) warnIfSiteUrlIsLocal\(\)/);
    expect(cfg).toMatch(/NEXT_PUBLIC_SITE_URL/);
  });
});
