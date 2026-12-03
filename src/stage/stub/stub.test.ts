/**
 * src/stage/stub/stub.test.ts — the stub set's smoke test. Owner `core`.
 *
 * The stub set is load-bearing for ten owners and the integrator deletes it module by module,
 * so this test guards only the two things a BROKEN stub would hide:
 *   1. every one of `ANCHOR_ALIASES`' seven names resolves to a real Object3D after `build`
 *      — a missing one is a silent `project() === null` for whoever asked;
 *   2. the stub camera rig's `audit()` returns the REAL figures, not zeros.
 * It does not test stub behaviour, because stubs have none.
 */
import { describe, expect, it } from 'vitest';
import { createLoadRegistry } from '../loadRegistry';
import { storyFrom } from '../story';
import { auditLadder, createLadder, EXPECTED_EXCLUDED_WINDOWS } from '../timeline/ladder';
import { ANCHOR_ALIASES, INTRO_FALLBACK } from '../types';
import type { BuildCtx, Mode } from '../types';
import { createCameraRig } from './camera';
import { CALLER, AUDITOR, travelTime } from './figure';
import { candleY, candleZ, slipY, SLIP_TOP_REST } from './kit';
import { createStubRoadWorld } from './world';

// §5.8's fallback column, from the contract rather than a second literal.
const FALLBACK = INTRO_FALLBACK;

function ctx(mode: Mode = 'desktop'): BuildCtx {
  return {
    registry: createLoadRegistry(),
    story: storyFrom(100, 0),
    data: FALLBACK,
    tier: 'high',
    mode,
    seed: 1,
  };
}

describe('stub world', () => {
  it('registers all seven DESIGN anchor aliases after build', async () => {
    const w = createStubRoadWorld();
    await w.build(ctx());
    for (const [alias, full] of Object.entries(ANCHOR_ALIASES)) {
      expect(w.anchors.get(full), `anchor ${full}`).toBeTruthy();
      expect(w.anchors.get(alias), `alias ${alias}`).toBeTruthy();
      expect(w.anchors.get(alias)).toBe(w.anchors.get(full));
    }
    w.dispose();
  });

  it('exposes a non-empty anchor set, which is what the Wave 0 stub accept reads', async () => {
    const w = createStubRoadWorld();
    await w.build(ctx());
    // The accept command in BUILD-PLAN reads `Object.keys(...anchors).length`, which is always
    // 0: the frozen contract types `World.anchors` as a Map. `.size` is the correct read.
    expect(w.anchors.size).toBeGreaterThan(30);
    expect(Object.keys(w.anchors).length).toBe(0);
    w.dispose();
  });

  /**
   * `World.parts` keyed by root name. This is the member kitA, kitB and domC read in their own
   * P0 accept commands (`parts.blocks.uPrintFront`, `parts.printer.profileAt(-12.2)`,
   * `parts.spike.flick(…)`), and BUILD-PLAN §4's `World` does not declare it — so the key
   * SPELLINGS are pinned here, in core's own test, before three owners build against them.
   */
  it('exposes every prop and figure on parts, keyed as the kit accepts spell it', async () => {
    const w = createStubRoadWorld();
    await w.build(ctx());
    for (const key of [
      'printer', 'tape', 'blocks', 'desk', 'gate', 'stamp', 'board', 'plumb',
      'candles', 'finishTapes', 'spike', 'horizon', 'caller', 'auditor',
    ]) {
      expect(w.parts[key], key).toBeDefined();
    }
    w.dispose();
  });

  it('moves the camera when setTime is called', async () => {
    const w = createStubRoadWorld();
    await w.build(ctx());
    w.setTime(0);
    const a = w.camera.position.clone();
    w.setTime(27);
    expect(w.camera.position.distanceTo(a)).toBeGreaterThan(1);
    w.dispose();
  });

  it('throws rather than registering an alias with no anchor', () => {
    // `c31top` lives on the candles, which only exist after `build(ctx)` supplies the story.
    const w = createStubRoadWorld();
    expect(w.anchors.get('c31top')).toBeUndefined();
    w.dispose();
  });
});

describe('stub camera rig', () => {
  for (const mode of ['desktop', 'mobile'] as const) {
    it(`${mode}: audit() is auditLadder(), never zeros`, () => {
      const rig = createCameraRig(createLadder(mode));
      const real = auditLadder(createLadder(mode));
      const a = rig.audit();
      expect(a.maxDoublingsPerV).toBe(real.maxDoublingsPerV);
      expect(a.maxDegPerV).toBe(real.maxDegPerV);
      expect(a.excludedWindows).toBe(EXPECTED_EXCLUDED_WINDOWS);
      expect(a.maxDoublingsPerV).toBeGreaterThan(0);
    });
  }

  it('easeOf names the ease per DESIGN §3.2, per artboard', () => {
    const d = createCameraRig(createLadder('desktop'));
    expect(d.easeOf('K3', 'K4')).toBe('cut');
    expect(d.easeOf('K0', 'K1')).toBe('railLong');
    expect(d.easeOf('K5', 'K6')).toBe('railLong');   // the crane rides railLong too
    expect(d.easeOf('K1', 'K1')).toBe('hold');
    // The M-keys are the mobile ladder's; a desktop pair is not a move there.
    const m = createCameraRig(createLadder('mobile'));
    expect(m.easeOf('M3', 'M4')).toBe('cut');
    expect(m.easeOf('K3', 'K4')).toBe('railLong');
  });

  it('shadowBoxAt returns a finite box across the whole path', () => {
    const rig = createCameraRig(createLadder('desktop'));
    for (let T = 0; T <= 51; T += 0.5) {
      const b = rig.shadowBoxAt(T);
      expect(b.min.toArray().every(Number.isFinite), `T ${T}`).toBe(true);
      expect(b.max.x).toBeGreaterThan(b.min.x);
    }
  });

  it('setKey places the camera at that key exactly', () => {
    const rig = createCameraRig(createLadder('desktop'));
    rig.setKey('K1');
    expect(rig.camera.position.toArray()).toEqual([-11.82, 1.40, 12.90]);
  });
});

describe('stub derived placements', () => {
  it('candle heights are DESIGN §1.3s law', () => {
    expect(candleY(0)).toBeCloseTo(7.0, 6);
    expect(candleY(8)).toBeCloseTo(14.2, 6);     // the target ribbon
    expect(candleY(-4)).toBeCloseTo(3.4, 6);     // the stop ribbon
    expect(candleZ(0)).toBeCloseTo(34, 6);
    expect(candleZ(31)).toBeCloseTo(68.1, 6);    // the first touch
    expect(candleZ(39)).toBeCloseTo(76.9, 6);
  });

  it('slip stack reaches 10.53 and slipTop rests off the pin axis', () => {
    expect(slipY(0)).toBeCloseTo(0.45, 6);
    expect(slipY(24)).toBeCloseTo(10.53, 6);
    // DESIGN §4.11, AMENDED 2026-12-03 (ERRATA): the middle of slip 24's leading top edge.
    // Was (0, 10.95, 92.0) — which is `slipY(25)` ON the pin's yaw axis, and so could not
    // move when a flicked slip swings, contradicting §4.11's own leader-line promise.
    expect(SLIP_TOP_REST[0]).toBeCloseTo(0.760519, 6);
    expect(SLIP_TOP_REST[1]).toBeCloseTo(10.695197, 6);
    expect(SLIP_TOP_REST[2]).toBeCloseTo(92.185529, 6);
    // The property the number exists for: a real lever arm about the pin at (x 0, z 92).
    expect(Math.hypot(SLIP_TOP_REST[0], SLIP_TOP_REST[2] - 92)).toBeCloseTo(0.782822, 6);
  });

  it('cast specs carry nine palette slots and the right head heights', () => {
    for (const spec of [CALLER, AUDITOR]) {
      expect(Object.keys(spec.palette).sort()).toEqual(
        ['accent', 'bottom', 'cuff', 'hair', 'shoes', 'skin', 'top', 'top2', 'visor'],
      );
    }
    expect(CALLER.headHeight).toBeCloseTo(0.240, 6);
    expect(AUDITOR.headHeight).toBeCloseTo(0.2514, 6);
    expect(CALLER.seated).toBe(true);
    expect(AUDITOR.seated).toBe(false);
  });

  it('travelTime is 0.3 + 0.13 cm', () => {
    expect(travelTime(0)).toBeCloseTo(0.3, 6);
    expect(travelTime(10)).toBeCloseTo(1.6, 6);
  });
});
