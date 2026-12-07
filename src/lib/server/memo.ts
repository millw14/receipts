// The RCPT1 memo format (pure; shared by build, confirm, verify and tests).
//
//   call:  RCPT1 {"m":"SOL","d":"long","tp":180,"sl":140,"h":86400,"n":"breakout retest"}
//   take:  RCPT1 {"take":"5h3Kx9aQ2mPz"}
//
// m = Phoenix market symbol, d = long|short, tp/sl = optional prices (omitted when none),
// h = horizon in seconds (one of HORIZONS), n = optional note (≤ 140 chars).
import { z } from "zod";
import { HORIZONS, type Dir, type HorizonKey } from "@/lib/types";

export const MEMO_PREFIX = "RCPT1 ";
export const NOTE_MAX = 140;
const HORIZON_SECS = new Set<number>(Object.values(HORIZONS));

export interface CallMemo {
  market: string;
  dir: Dir;
  tp: number | null;
  sl: number | null;
  horizonSecs: number;
  note: string | null;
}

const price = z.number().finite().positive().max(1e12);

const CallJson = z
  .object({
    m: z.string().min(1).max(16).regex(/^[A-Za-z0-9._-]+$/),
    d: z.enum(["long", "short"]),
    tp: price.nullable().optional(),
    sl: price.nullable().optional(),
    h: z.number().int().refine((h) => HORIZON_SECS.has(h), "unsupported horizon"),
    n: z.string().max(NOTE_MAX).nullable().optional(),
  })
  .strict();

const TakeJson = z.object({ take: z.string().min(8).max(16).regex(/^[1-9A-HJ-NP-Za-km-z]+$/) }).strict();

export type ParsedMemo = ({ kind: "call" } & CallMemo) | { kind: "take"; callId: string };

/** Normalise a free-text note: trim, collapse control chars, cap length. Empty → null. */
export function cleanNote(note: string | null | undefined): string | null {
  if (note == null) return null;
  // eslint-disable-next-line no-control-regex
  const s = note.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (!s) return null;
  return [...s].slice(0, NOTE_MAX).join("");
}

/** 8 significant digits is plenty for any Phoenix tick size and keeps memos short. */
export const roundPrice = (p: number) => Number(p.toPrecision(8));

export function encodeCallMemo(c: CallMemo): string {
  const o: Record<string, unknown> = { m: c.market, d: c.dir };
  if (c.tp != null) o.tp = roundPrice(c.tp);
  if (c.sl != null) o.sl = roundPrice(c.sl);
  o.h = c.horizonSecs;
  const note = cleanNote(c.note);
  if (note) o.n = note;
  return MEMO_PREFIX + JSON.stringify(o);
}

export function encodeTakeMemo(callId: string): string {
  return MEMO_PREFIX + JSON.stringify({ take: callId });
}

export function parseMemo(text: string | null | undefined): ParsedMemo | null {
  if (!text || !text.startsWith(MEMO_PREFIX)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(MEMO_PREFIX.length));
  } catch {
    return null;
  }
  const take = TakeJson.safeParse(raw);
  if (take.success) return { kind: "take", callId: take.data.take };
  const call = CallJson.safeParse(raw);
  if (!call.success) return null;
  const d = call.data;
  return {
    kind: "call",
    market: d.m,
    dir: d.d,
    tp: d.tp ?? null,
    sl: d.sl ?? null,
    horizonSecs: d.h,
    note: d.n ?? null,
  };
}

/**
 * getSignaturesForAddress returns all memos of a tx in one string: "[len] text; [len] text"
 * where len is the UTF-8 byte length. Split it exactly and return the RCPT1 memos.
 */
export function rcptMemosFromSignatureField(field: string | null | undefined): string[] {
  if (!field) return [];
  const bytes = new TextEncoder().encode(field);
  const dec = new TextDecoder();
  const out: string[] = [];
  let i = 0;
  while (i < bytes.length) {
    if (bytes[i] !== 0x5b /* [ */) break;
    const close = bytes.indexOf(0x5d /* ] */, i);
    if (close < 0) break;
    const len = Number(dec.decode(bytes.subarray(i + 1, close)));
    if (!Number.isInteger(len) || len < 0) break;
    const start = close + 2; // "] "
    const text = dec.decode(bytes.subarray(start, start + len));
    if (text.startsWith(MEMO_PREFIX)) out.push(text);
    i = start + len + 2; // "; "
  }
  // Fallback for RPCs that don't length-prefix.
  if (!out.length && field.includes(MEMO_PREFIX)) out.push(field.slice(field.indexOf(MEMO_PREFIX)));
  return out;
}

export function horizonKeyOf(secs: number): HorizonKey | null {
  return (Object.entries(HORIZONS).find(([, v]) => v === secs)?.[0] as HorizonKey) ?? null;
}

export interface LevelCheck {
  ok: boolean;
  error?: string;
}

/** Minimum distance between the mark and TP/SL, in % (stops micro-targets that farm win rate). */
export const MIN_LEVEL_DISTANCE_PCT = Number(process.env.MIN_LEVEL_DISTANCE_PCT ?? 0.25);

/** A level more than this many times the mark, or less than its reciprocal, is too far to be a call. */
export const MAX_LEVEL_FACTOR = 20;

/**
 * TP/SL must sit on the correct side of the reference price for the direction, at least
 * MIN_LEVEL_DISTANCE_PCT from it and within MAX_LEVEL_FACTOR of it either way (more than 20x OR
 * less than 1/20 is too far: a short's target at 1/100 of the mark is as unreal as a long's at 100x).
 * buildCallTx refuses a call that fails it; the index runs it again against the call's entry
 * (`flatReason` in score.ts).
 */
export function checkLevels(dir: Dir, mark: number, tp: number | null, sl: number | null): LevelCheck {
  const pct = (p: number) => (Math.abs(p - mark) / mark) * 100;
  const tooFar = (p: number) => p > mark * MAX_LEVEL_FACTOR || p < mark / MAX_LEVEL_FACTOR;
  if (tp != null) {
    if (dir === "long" && !(tp > mark)) return { ok: false, error: `Take-profit must be above the mark (${mark}) for a long` };
    if (dir === "short" && !(tp < mark)) return { ok: false, error: `Take-profit must be below the mark (${mark}) for a short` };
    if (pct(tp) < MIN_LEVEL_DISTANCE_PCT) return { ok: false, error: `Take-profit must be at least ${MIN_LEVEL_DISTANCE_PCT}% from the mark` };
    if (tooFar(tp)) return { ok: false, error: "Take-profit is unrealistically far from the mark" };
  }
  if (sl != null) {
    if (dir === "long" && !(sl < mark)) return { ok: false, error: `Stop-loss must be below the mark (${mark}) for a long` };
    if (dir === "short" && !(sl > mark)) return { ok: false, error: `Stop-loss must be above the mark (${mark}) for a short` };
    if (pct(sl) < MIN_LEVEL_DISTANCE_PCT) return { ok: false, error: `Stop-loss must be at least ${MIN_LEVEL_DISTANCE_PCT}% from the mark` };
    if (tooFar(sl)) return { ok: false, error: "Stop-loss is unrealistically far from the mark" };
  }
  return { ok: true };
}
