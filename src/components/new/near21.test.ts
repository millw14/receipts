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

const { nearMark, NEAR_MARK_PCT, NEAR_MARK_HINT } = await import("./NewCallForm");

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

describe("the hint", () => {
  const src = readFileSync(path.join(__dirname, "NewCallForm.tsx"), "utf8");
  it("says why, in the brief's words", () => {
    expect(NEAR_MARK_HINT).toBe(
      "Within 0.5 % of the mark: it may close flat at 0 %.",
    );
  });
  it("is a Note (footnote mark, ink), never a Msg (the error's cross), and blocks nothing", () => {
    expect(src).toMatch(/\{near && <Note id="f-near-msg">\{NEAR_MARK_HINT\}<\/Note>\}/);
    expect(src).toMatch(/<Glyph name="asterisk" size=\{13\} className=\{s\.msgIco\} \/>/);
    // the submit gate is unchanged: no `near` in it
    expect(src).toMatch(/const canSubmit = !!market && !closed && !tpErr && !slErr && !noteErr && !busy;/);
    // a level that already has an error gets the error, not the hint
    expect(src).toContain("const nearTp = !tpErr && nearMark(tpN, mark);");
    expect(src).toContain("const nearSl = !slErr && nearMark(slN, mark);");
    const css = readFileSync(path.join(__dirname, "new.css"), "utf8");
    expect(css).toMatch(/\.rn-msgNote \{\s*color: var\(--r-ink-2\);\s*\}/);
    // not the note field's class: `.rn-note` is the call's ruled textarea (display block, 92 px)
    expect(src).toContain("className={`${s.msg} ${s.msgNote}`}");
    expect(src).not.toContain("${s.note}`");
  });
  it("is the field's description while it shows", () => {
    expect(src).toContain('const described = [error ? `f-${key}-msg` : null, close ? "f-near-msg" : null].filter(Boolean).join(" ");');
    expect(src).toContain("aria-describedby={described || undefined}");
  });
});
