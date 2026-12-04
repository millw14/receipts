/**
 * src/intro/fx/proofRows.test.ts — the PROOFS ply's row order is the spike's. Owner `road`.
 */
import { describe, expect, it } from 'vitest';
import { SPIKE_SLIP_NAMES } from '@/stage/kit/spike';
import { PROOF_ORDER, PROOF_PLAIN } from './proofRows';

describe('proof rows', () => {
  it('restates SPIKE_SLIP_NAMES exactly, in order', () => {
    expect([...PROOF_ORDER]).toEqual([...SPIKE_SLIP_NAMES]);
  });
  it('every slip has a plain-English row', () => {
    for (const n of PROOF_ORDER) expect(PROOF_PLAIN[n], n).toBeTruthy();
  });
});
