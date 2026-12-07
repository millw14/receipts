'use client';
/**
 * src/intro/ComposerCard.tsx — beat 1's composer card (DESIGN §4.5). Owner `domB`.
 *
 * A 520u slip of `--r-paper-hi` docked in the hole under the Caller's pad, on which the call
 * she is writing is TYPED glyph by glyph during the hold, then signed, then torn away:
 *
 *   p 0.00 – 0.045   the slip prints up into the hole (stepped clip, feed(6))
 *   p 0.05 – 0.85    `LONG SOL · TP {tp} · SL {sl} · 24H` types, one glyph per step
 *   p 0.88           Sign takes `--r-sh-press`; `SIGNED` (stencil, −8°, speckle) PRINTS on
 *                    the signature block, the slip's lower-left corner: the thermal head lays
 *                    it down a raster row at a time, at its size, over 0.014 p (ERRATA
 *                    2026-12-06 21:36, no stamp slams; `printMark.ts`). The signer label
 *                    gives way as it lands (§8's "the stamp replaces the status text"), and
 *                    its box clears every glyph left (ERRATA 19:00) — the wallet line among
 *                    them, which NEVER fades (ERRATA 2026-12-04 03:51): `SIGN IN` /
 *                    `SOLFLARE · PHANTOM · BACKPACK` stays printed, opacity 1, from its first
 *                    print until the card exits
 *   p 0.94 – 1.00    the card tears out: rot 7° about the top-left, y +40u, on toss
 *
 * The three numbers are §4.5's derived ordering — write, THEN sign, THEN tear: the pen stops
 * at T 12.03 (p 0.842), the press lands at T 12.17 (p 0.88), and the tear ends exactly on
 * the hold's end. They live in `COMPOSER_TIMING`, which `copy.test.ts` pins by snapshot.
 *
 * `.r-stamp-signed` is the accept's probe. It is NOT in the server markup: the stamp's host
 * gains that class only when the scrubbed timeline crosses `signP` (a zero-length attribute
 * set, reverted when scrubbing back), so `document.querySelector('.r-stamp-signed')` is null
 * at p 0.85 and present at p 0.88.
 *
 * Positioned by `useDock('pad')` (§3.6 rule 3): top at hole fy .76 — or lower, to clear the
 * ring B1's marginalia actually draws around the pad (`ringOf`, the same solve), when the
 * world frames the pad below its authored fy .66 — centred on the pad's projected x,
 * clamped to the hole by 24u. The caret blinks on the wall clock (a CSS animation; §4.5
 * allows it — UI, not a human). Everything else is scrubbed.
 *
 * TYPING. Each glyph is its own span, revealed by a zero-length `display` set at its own p
 * (`composerSchedule`), so the field always shows whole glyphs at their real advances — a
 * width tween in `ch` cannot, because 1ch is the unspaced "0" while the field sets
 * letter-spacing −0.01em, so the clip drifted into half glyphs by the end of the line.
 *
 * EXAMPLE (ERRATA 2026-12-04 04:30). The call on the slip is an example and says so: the header
 * carries the EXAMPLE tag and its date, and the last footer line quotes the example's own
 * entry, target and result (`ENTRY {mark} · TARGET {tp} · +8.00%`, the real call in
 * src/stage/exampleCall.ts). Both arrive as props from fx/introCopy; nothing here computes against
 * the live mark.
 *
 * FRAME. §4.5's rows — header 20u · field 40u · sign 44u — then a footer of THREE 14u lines, not
 * §4.5's two, and one more 14u of paper under the last of them: 160u. The third line is what two
 * rulings cost together. ERRATA 19:00 wants SIGNED's border box clear of every glyph; ERRATA
 * 03:51 wants the wallet line printed until the card exits. On one line the wallet line is
 * 289 px of a 360 px measure at 1440, which leaves no 124 px seat anywhere on the slip (measured:
 * best seat −4.00 px, the stamp across `SIGN IN`). So the wallet line is set as a key over its
 * value — `SIGN IN` / `SOLFLARE · PHANTOM · BACKPACK`, the same string and the same glyphs,
 * flush right, the three wallets together on one row and no separator left hanging at a line's
 * end — the example line sits under it, and the slip's lower-left corner is paper for the stamp.
 * The foot margin is the paper a printed slip keeps under its last line: without it the example
 * line's descender box sat on the cut edge. Below 1920 the type floors (`--r-fs-label` 11 px, the
 * field's 14 px, the 40 px-floored button at its 28 px intro scale) hold some rows above their u
 * size, so the frame is 160u only at ≥ 1920; the per-row floors are in the CSS and the report.
 */
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { PaperButton } from '@/design/PaperButton';
import { StampMark } from '@/design/StampMark';
import type { ChapterId } from '@/stage/types';
import { COMPOSER } from './copy';
import { ExampleTag } from './ExampleTag';
import { feedEase } from './eases';
import { printMarkIn } from './printMark';
import { HoleLayer, RING_REACH, clamp, ringOf, seatStamp, useCard, useChapterTrack, useDock, useLayoutKey } from './Marginalia';

/** BUILD-PLAN's `ComposerCardProps`, verbatim (absent from the frozen `src/stage/types.ts`). */
export interface ComposerCardProps {
  text: string;
  typeP: [number, number];
  signP: number;
  tearP: [number, number];
  anchor: 'pad';
  /** ERRATA 04:30: the tag (`EXAMPLE · {date}`) and the line quoting the example's numbers. */
  example?: { tag: string; line: string };
}

/** §4.5's three derived numbers. Pinned by `copy.test.ts`. */
export const COMPOSER_TIMING: Pick<ComposerCardProps, 'typeP' | 'signP' | 'tearP'> = {
  typeP: [0.05, 0.85],
  signP: 0.88,
  tearP: [0.94, 1.0],
};

/**
 * The hold's schedule in p, as the timeline builds it: glyph i appears at `glyphAt[i]` (the
 * last exactly at `typeP[1]`), the caret and the signer label go and the stamp prints at
 * `signP` (over `slamS`: the old slam's window, kept so the autoplay's 1b rest does not move),
 * the tear runs over `tearP`. Pure, so `copy.test.ts` checks the numbers the timeline actually
 * uses rather than a copy of them.
 */
export function composerSchedule(t: Pick<ComposerCardProps, 'typeP' | 'signP' | 'tearP'>, glyphs: number) {
  const span = t.typeP[1] - t.typeP[0];
  return {
    glyphAt: Array.from({ length: glyphs }, (_, i) => t.typeP[0] + ((i + 1) / glyphs) * span),
    sign: t.signP,
    slamS: 0.014,
    tear: t.tearP,
  };
}

/**
 * The wallet line as its two printed rows: the key over its value, broken at the space before the
 * first name of the ` · ` list (`SIGN IN` / `SOLFLARE · PHANTOM · BACKPACK`), so the list stays
 * whole on one row and no separator is left at a row's end or start. Joined by one space the two
 * are the string again, so the copy is §4's, verbatim. A line with no list, or with no key before
 * it, is one row. Pure.
 */
export function walletLines(line: string): [string, string] {
  const sep = line.indexOf(' · ');
  const cut = sep < 0 ? -1 : line.lastIndexOf(' ', sep - 1);
  return cut <= 0 ? [line, ''] : [line.slice(0, cut), line.slice(cut + 1)];
}

/** The Sign button once the call is signed: `.btn[disabled]`'s opacity (src/design/paper.css). */
export const SPENT_OPACITY = 0.45;

/** Clear air between the pad's drawn ring and the card's serrated top (u). */
const RING_GAP_U = 8;
/** The ring's tilt is −7° ± 2° (`solveLeader`); its vertical half-extent is taken at the worst. */
const RING_TILT_MAX = (9 * Math.PI) / 180;

const CSS = `
/* 520u, floored at 390 px (= 520u at 1440): below 1440 the field's 14 px type floor needs
   the room, or the call clips its "24H" (measured 27 px over at 1280, 6 at 1366 on the earlier
   38-glyph example; the re-pinned example's field is 36 glyphs, so the floor keeps margin). */
.r-cc-dock{position:absolute;left:0;top:0;width:max(calc(520 * var(--r-u)),390px);will-change:translate}
.r-cc{position:relative;transform-origin:0 0;visibility:hidden;
  --r-cc-hh:max(calc(20 * var(--r-u)),calc(1.2 * var(--r-fs-label) + 4 * var(--r-u)));
  --r-cc-fh:max(calc(40 * var(--r-u)),28px);
  --r-cc-sh:max(calc(44 * var(--r-u)),32px);
  --r-cc-lh:max(calc(14 * var(--r-u)),13px)}
.r-cc-shadow{filter:drop-shadow(4px 4px 0 rgb(34 29 43 / .10))}
.r-cc-sheet{position:relative;box-sizing:border-box;width:100%;background:var(--r-paper-hi);
  padding:0 calc(20 * var(--r-u)) var(--r-cc-lh);
  --r-tooth:calc(8 * var(--r-u));
  -webkit-mask:linear-gradient(#000,#000) bottom/100% calc(100% - var(--r-tooth) / 2 + 1px) no-repeat,
    conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg) top/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x;
  mask:linear-gradient(#000,#000) bottom/100% calc(100% - var(--r-tooth) / 2 + 1px) no-repeat,
    conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg) top/var(--r-tooth) calc(var(--r-tooth) / 2) repeat-x}
.r-cc-sheet *{box-sizing:border-box}
.r-cc-lab{font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-label);letter-spacing:.06em;line-height:1.2;
  color:var(--r-ink-3);white-space:nowrap;font-variant-numeric:tabular-nums}
.r-cc-head{display:flex;align-items:flex-end;justify-content:space-between;height:var(--r-cc-hh)}
.r-cc-field{display:flex;align-items:center;height:var(--r-cc-fh);
  padding:0 calc(8 * var(--r-u));background:var(--r-paper-lo);border:max(calc(1.5 * var(--r-u)),1px) solid var(--r-ink);
  border-radius:calc(2 * var(--r-u));font-family:var(--r-ff-mono),ui-monospace,monospace;font-size:var(--r-fs-field);
  font-variation-settings:"wdth" 87.5;color:var(--r-ink);letter-spacing:-0.01em;white-space:pre;overflow:hidden}
.r-cc-typed{flex:none;display:inline-block;white-space:pre}
.r-cc-caret{flex:none;display:inline-block;width:max(calc(2 * var(--r-u)),1.5px);height:1.15em;margin-left:1px;background:var(--r-violet);
  animation:r-cc-blink 1s steps(1) infinite}
@keyframes r-cc-blink{50%{opacity:0}}
.r-cc-sign{display:flex;align-items:center;justify-content:space-between;gap:calc(16 * var(--r-u));height:var(--r-cc-sh);
  border-bottom:max(var(--r-u),1px) dashed var(--r-rule);
  --r-k:max(calc(0.75 * var(--r-u)), calc(28px / 48))}
.r-cc-sign .btn{flex:none}
/* The footer is set flush right under the Sign button, at Martian's wdth 87.5 (DESIGN §5's
   machine-label range), so the slip's lower-left corner is paper: that is where SIGNED lands. */
/* 6-8 px of air under the dashed rule before the wallet line (8u, held to [6, 8] px). */
.r-cc-foot{padding-top:clamp(6px,calc(8 * var(--r-u)),8px)}
.r-cc-foot > div{height:var(--r-cc-lh);line-height:var(--r-cc-lh);text-align:right;font-variation-settings:"wdth" 87.5}
/* The wallet line is set on two rows (see FRAME): its key, then its three names, flush right. */
.r-cc-foot > .r-cc-wallet{height:calc(2 * var(--r-cc-lh))}
.r-cc-wallet > span{display:block}
/* SIGNED lands on the signature block — the signer label gives way as it does — and is seated
   by seatStamp() so its border box clears every glyph left, all three footer rows included
   (ERRATA 19:00; the wallet line never fades, ERRATA 03:51). left/top are written by the
   solver; these are only its pre-measure defaults. */
.r-cc-stamp.r-stamp{position:absolute;left:calc(20 * var(--r-u));top:calc(var(--r-cc-hh) + var(--r-cc-fh));
  rotate:-8deg;opacity:0;pointer-events:none}
/* speckle-sm, not the full .55 cut: at 28-40 px the full mask eats the letterforms (style
   tile note 12). The size, ink and rotation stay §4.5's. */
.r-cc-stamp .stamp{-webkit-mask-image:var(--r-speckle-sm);mask-image:var(--r-speckle-sm)}
@media (prefers-reduced-motion: reduce){.r-cc-caret{animation:none}}
`;

export function ComposerCard({ text, typeP, signP, tearP, anchor, example }: ComposerCardProps): ReactNode {
  const card = useCard();
  const hold: ChapterId = card?.hold ?? '1b';
  const layoutKey = useLayoutKey();
  const glyphs = [...text].length;
  const wallet = walletLines(COMPOSER.footer[0]);
  const range = useMemo<[number, number]>(() => [0, 1], []);

  const dockRef = useDock<HTMLDivElement>(anchor, ({ hole, a, w, h, u }) => {
    const m = 24 * u;
    const seen = !!a && a.visible;
    const cx = seen ? a.x : hole.left + hole.width / 2;
    // §4.5: top at hole fy .76, "docked under the pad". Where the shipped K1 frames the pad
    // lower than its authored fy .66 (DESIGN §3.4 measures .7548), fy .76 would cover the pad
    // and B1's ring around it, so the card drops to clear the ring that is actually drawn —
    // its measured radii and tilt, in px, so the 390 px width floor below 1440 cannot make a
    // fixed u clearance fall short. The hole clamp still wins: where the hole is too short
    // for both (1280 × 720 under the shipped K1) the card, paper in front of the world, covers
    // the ring's lower arc — never the pad at its centre — rather than the pencil crossing the
    // card's live type. The cure is K1's framing (REQUESTS, to cam).
    let ringBottom = -Infinity;
    if (seen) {
      const r = ringOf(anchor, a);
      const half = Math.hypot(r.rx * Math.sin(RING_TILT_MAX), r.ry * Math.cos(RING_TILT_MAX)) * RING_REACH;
      ringBottom = r.cy + half + RING_GAP_U * u;
    }
    const y = Math.max(hole.top + hole.height * 0.76, ringBottom);
    return {
      x: clamp(cx - w / 2, hole.left + m, hole.right - m - w),
      y: clamp(y, hole.top + m, hole.bottom - m - h),
    };
  });

  // The hold's one timeline, authored in p (duration exactly 1, scrubbed over [0, 1]).
  const ref = useChapterTrack<HTMLDivElement>(hold, range, (el) => {
    const u = window.innerWidth / 1920;
    const chars = Array.from(el.querySelectorAll<HTMLElement>('.r-cc-c'));
    const caret = el.querySelector<HTMLElement>('.r-cc-caret');
    // The signer label gives way as SIGNED lands on it. The wallet line does NOT (ERRATA 03:51:
    // it names Solflare, and stays printed until the card exits), so the stamp is seated clear of
    // it like any other glyph on the slip.
    const yields = Array.from(el.querySelectorAll<HTMLElement>('.r-cc-signer'));
    const btn = el.querySelector<HTMLElement>('.r-cc-sign .btn');
    const stamp = el.querySelector<HTMLElement>('.r-cc-stamp');
    const sch = composerSchedule({ typeP, signP, tearP }, chars.length);
    const tl = gsap.timeline({ paused: true, defaults: { immediateRender: false } });
    gsap.set(el, { visibility: 'hidden', clipPath: 'inset(-20% -12% 100% -12%)', rotate: 0, y: 0, opacity: 1, transformOrigin: '0% 0%' });
    // Seat SIGNED against the slip as it stands at signP — every glyph of the call typed — in
    // the lower-left corner the flush-right footer leaves as paper (ERRATA 19:00). Its authored
    // seat is the middle of the signature block: between the field and the example line, which
    // runs most of the measure and so is the row the stamp has to stay above.
    const sheet = el.querySelector<HTMLElement>('.r-cc-sheet');
    const field = el.querySelector<HTMLElement>('.r-cc-field');
    const note = el.querySelector<HTMLElement>('.r-cc-note');
    if (stamp && sheet && field) {
      chars.forEach((c) => { c.style.display = 'inline'; });
      const o = el.getBoundingClientRect();
      const sr = sheet.getBoundingClientRect();
      const fb = field.getBoundingClientRect().bottom - o.top;
      const box = { l: sr.left - o.left, t: sr.top - o.top, r: sr.right - o.left, b: sr.bottom - o.top };
      const nt = note ? note.getBoundingClientRect().top - o.top : box.b;
      const sw = stamp.offsetWidth;
      seatStamp({
        root: el,
        host: stamp,
        rot: -8,
        // below the serrated top edge (teeth 4u deep)
        paper: [{ ...box, t: box.t + 4 * u }],
        avoid: [sheet],
        yields,
        area: { l: box.l, t: fb - 20 * u, r: box.l + (box.r - box.l) * 0.6, b: box.b },
        prefer: { x: box.l + 20 * u + sw / 2, y: (fb + nt) / 2 },
        want: 4,
      });
    }
    tl.fromTo(el, { visibility: 'hidden' }, { visibility: 'visible', duration: 0.0005, ease: 'none' }, 0);
    tl.fromTo(el, { clipPath: 'inset(-20% -12% 100% -12%)' }, { clipPath: 'inset(-20% -12% -20% -12%)', duration: 0.045, ease: feedEase(6) }, 0);
    // One whole glyph per step at its real advance: the span leaves `display: none`.
    gsap.set(chars, { display: 'none' });
    chars.forEach((c, i) => { tl.set(c, { display: 'inline' }, sch.glyphAt[i]); });
    if (caret) {
      gsap.set(caret, { visibility: 'visible' });
      tl.fromTo(caret, { visibility: 'visible' }, { visibility: 'hidden', duration: 0.0005, ease: 'none' }, sch.sign);
    }
    // The button goes down as SIGNED lands and stays down — the call is signed, there is nothing
    // left to press — then settles to the design system's spent look (`.btn[disabled]`, opacity
    // .45) over one more slam's length, so the hold's pause frame reads "done", not "stuck".
    if (btn) {
      tl.set(btn, { attr: { 'data-force': 'press' } }, sch.sign);
      gsap.set(btn, { opacity: 1 });
      tl.fromTo(btn, { opacity: 1 }, { opacity: SPENT_OPACITY, duration: sch.slamS, ease: 'none' }, sch.sign + sch.slamS);
    }
    if (yields.length) {
      gsap.set(yields, { opacity: 1 });
      tl.fromTo(yields, { opacity: 1 }, { opacity: 0, duration: sch.slamS * 0.5, ease: 'none' }, sch.sign);
    }
    if (stamp) {
      // Printed, not slammed (ERRATA 2026-12-06 21:36): the head prints SIGNED a raster row at a
      // time over the slam's old window, at its seat and size (printMark.ts).
      tl.set(stamp, { attr: { class: `${stamp.getAttribute('class') ?? 'r-stamp'} r-stamp-signed` } }, sch.sign);
      printMarkIn(tl, stamp, sch.sign, sch.slamS);
    }
    const [t0, t1] = sch.tear;
    tl.fromTo(el, { rotate: 0, y: 0 }, { rotate: 7, y: 40 * u, duration: t1 - t0, ease: 'toss' }, t0);
    tl.fromTo(el, { opacity: 1 }, { opacity: 0, duration: (t1 - t0) * 0.45, ease: 'none' }, t1 - (t1 - t0) * 0.45);
    tl.set({}, {}, 1);
    return tl;
  }, `${layoutKey}:${text}:${example?.line ?? ''}`);

  return (
    <HoleLayer>
      <style href="rcpt-domb-composer" precedence="medium">{CSS}</style>
      <div ref={dockRef} className="r-cc-dock" data-glyphs={glyphs}>
        <div ref={ref} className="r-cc" role="img" aria-label={`${COMPOSER.header}. ${example ? `${example.tag}. ` : ''}${text}. ${COMPOSER.signer}.`}>
          <div className="r-cc-shadow" aria-hidden="true" inert>
            <div className="r-cc-sheet">
              <div className="r-cc-head r-cc-lab">
                <span>{COMPOSER.header}</span>
                {example ? <ExampleTag tag={example.tag} className="r-cc-ex" /> : null}
              </div>
              <div className="r-cc-field">
                <span className="r-cc-typed" style={{ '--n': glyphs } as CSSProperties}>
                  {[...text].map((c, i) => <span key={i} className="r-cc-c">{c}</span>)}
                </span>
                <span className="r-cc-caret" />
              </div>
              <div className="r-cc-sign">
                <span className="r-cc-lab r-cc-signer">{COMPOSER.signer}</span>
                <PaperButton label={COMPOSER.button} variant="primary" />
              </div>
              <div className="r-cc-foot r-cc-lab">
                <div className="r-cc-wallet"><span>{wallet[0]}</span>{wallet[1] ? <> <span>{wallet[1]}</span></> : null}</div>
                <div className="r-cc-note">{example?.line}</div>
              </div>
            </div>
          </div>
          <StampMark label={COMPOSER.stamp} tone="violet" className="r-cc-stamp" />
        </div>
      </div>
    </HoleLayer>
  );
}

export default ComposerCard;
