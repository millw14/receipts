/**
 * Integrator fixes after r12 (2026-12-06):
 * - the LEADERBOARD ply's AVG / CALL never prints a green "+0.0%" for an average that rounds to zero
 *   (seed2 recheck: the fifth example caller averages exactly 0);
 * - the loader's CLOCK line follows the poll through the tape's exit, as MARK and SLOT do.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { avgFlat, avgShown, avgSign, avgTone } from './Plies';

describe('AVG / CALL tone at one decimal', () => {
  it('prints an average that rounds to 0.0 % in plain ink, with no sign', () => {
    for (const v of [0, 0.0004, -0.0004, 1e-9, -1e-9]) {
      expect(avgFlat(v)).toBe(true);
      expect(avgShown(v)).toBe(0);
      expect(avgSign(v)).toBe('auto');
      expect(avgTone(v)).toBe('ink');
    }
  });
  it('keeps green and red, signed, for an average the cell can show', () => {
    expect(avgTone(0.0005)).toBe('long');
    expect(avgTone(0.025)).toBe('long');
    expect(avgTone(-0.0005)).toBe('short');
    expect(avgTone(-0.015)).toBe('short');
    expect(avgSign(0.025)).toBe('always');
    expect(avgShown(-0.015)).toBe(-0.015);
  });
  it('the ply cell uses the helpers', () => {
    const src = readFileSync(join(__dirname, 'Plies.tsx'), 'utf8');
    expect(src).toContain('tone={avgTone(row.avgReturn)}');
    expect(src).not.toContain("tone={row.avgReturn >= 0 ? 'long' : 'short'}");
  });
});

describe('loader CLOCK latch', () => {
  it('latches a late answer until the loader is gone, not only while it prints', () => {
    const src = readFileSync(join(__dirname, 'Loader.tsx'), 'utf8');
    expect(src).toContain("if (!clockLate && phase !== 'gone' && feed.okAt !== null) setClockLate(true);");
  });
});
