/**
 * r21 app21 item 4: /new says, in one line and without blocking, when a level sits within 0.5 % of
 * the live mark: the entry locks at the mark when the call lands, so such a level may close flat
 * at 0 %. And item 3 for /new: a level's percentage prints an exact zero unsigned.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@solana/wallet-adapter-react", () => ({ useWallet: () => ({ publicKey: null }) }));
vi.mock("@/components/wallet/WalletModal", () => ({ useWalletModal: () => ({ open: () => {} }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => () => {} }));
vi.mock("@/lib/client/tx", () => ({ useSignAndSend: () => async () => [], humanError: (e: unknown) => String(e) }));

const { nearMark, NEAR_MARK_PCT, NEAR_MARK_HINT, tooCloseToMark, TOO_CLOSE_MSG } = await import("./NewCallForm");

describe("nearMark", () => {
  const mark = 61.38;
  it("is true within 0.5 % of the mark, either side", () => {
    expect(NEAR_MARK_PCT).toBe(0.5);
    expect(nearMark(mark * 1.003, mark)).toBe(true); // the 0.3 % level the review renders
    expect(nearMark(mark * 0.9974, mark)).toBe(true);
    expect(nearMark(mark * 1.0026, mark)).toBe(true); // the honest 0.26 % call of the brief
  });
  it("is false at and past 0.5 %, and with no level or no mark (the controls)", () => {
    expect(nearMark(mark * 1.006, mark)).toBe(false);
    expect(nearMark(mark * 0.99, mark)).toBe(false);
    expect(nearMark(null, mark)).toBe(false);
    expect(nearMark(mark * 1.003, null)).toBe(false);
  });
});

describe("under 0.25 %: the server refuses it, so the field says so (an error, not the hint)", () => {
  const mark = 61.38;
  it("tooCloseToMark is the server's rule (memo.ts checkLevels: under MIN_LEVEL_DISTANCE_PCT)", () => {
    expect(tooCloseToMark(mark * 1.002, mark)).toBe(true); // the 0.2 % level of the review
    expect(tooCloseToMark(mark * 0.998, mark)).toBe(true);
    // controls: 0.26 % and 0.3 % can be placed (they get the hint instead)
    expect(tooCloseToMark(mark * 1.0026, mark)).toBe(false);
    expect(tooCloseToMark(mark * 1.003, mark)).toBe(false);
  });
  it("is a field error that blocks Sign & stamp, after the wrong-side reason", () => {
    // one line under the field at 1440 and 390 (measured), the server's rule in its own terms
    expect(TOO_CLOSE_MSG).toBe("At least 0.25 % from the mark.");
    const src = readFileSync(path.join(__dirname, "NewCallForm.tsx"), "utf8");
    expect(src).toMatch(/: tpN != null && mark != null && tooCloseToMark\(tpN, mark\)\s*\? TOO_CLOSE_MSG/);
    expect(src).toMatch(/: slN != null && mark != null && tooCloseToMark\(slN, mark\)\s*\? TOO_CLOSE_MSG/);
    expect(src).toMatch(/const canSubmit = !!market && !closed && !tpErr && !slErr && !noteErr && !busy;/);
  });
});

describe("the hint, 0.25 to 0.5 % from the mark", () => {
  const src = readFileSync(path.join(__dirname, "NewCallForm.tsx"), "utf8");
  it("says why, in the brief's words (its place, under the level's own field, says which level)", () => {
    expect(NEAR_MARK_HINT).toBe(
      "Within 0.5 % of the mark. The entry locks at the mark when the call lands, so it may close flat at 0 %.",
    );
  });
  it("sits under its own field as a Note (footnote mark, ink), never a Msg, and blocks nothing", () => {
    expect(src).toMatch(/\{close && \(\s*<Note id=\{`f-\$\{key\}-near`\}>\s*<NumText text=\{NEAR_MARK_HINT\} size=\{12\.5\} \/>\s*<\/Note>\s*\)\}/);
    expect(src).not.toContain('id="f-near-msg"');
    expect(src).toMatch(/<Glyph name="asterisk" size=\{13\} className=\{s\.msgIco\} \/>/);
    // the submit gate has no `near` in it
    expect(src).toMatch(/const canSubmit = !!market && !closed && !tpErr && !slErr && !noteErr && !busy;/);
    // a level that already has an error gets the error, not the hint
    expect(src).toContain("const nearTp = !tpErr && nearMark(tpN, mark);");
    expect(src).toContain("const nearSl = !slErr && nearMark(slN, mark);");
    const css = readFileSync(path.join(__dirname, "new.css"), "utf8");
    expect(css).toMatch(/\.rn-msgNote \{\s*color: var\(--r-ink-2\);\s*\}/);
    expect(src).toContain("className={`${s.msg} ${s.msgNote}`}");
  });
  it("is its field's description while it shows (the error's when there is one)", () => {
    expect(src).toContain("aria-describedby={error ? `f-${key}-msg` : close ? `f-${key}-near` : undefined}");
  });
});
