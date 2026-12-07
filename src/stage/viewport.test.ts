/**
 * src/stage/viewport.test.ts — sceneF r18: the frame holds through the iOS URL bar (WK18-01), and a
 * lost WebGL context restores or falls back to the stills (WK18-03).
 */
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { applyAspectLens, frameExtensionOf, setFrameExtension } from './camera/rig';
import { lowEndGate, markWebglLost, resetWebglLost } from './quality';
import { createLadder } from './timeline/ladder';
import { CONTEXT_GRACE_MS, createContextWatch, frameExtension, frameHeight, lossEntry, releaseContext } from './viewport';

describe('the frame is the paper window\'s, not the URL bar\'s (WK18-01)', () => {
  it('frames in the layout viewport\'s clientHeight, never taller than the canvas', () => {
    // iOS 390 wide: toolbar shown 664 = 664; collapsed, innerHeight 746 but clientHeight holds 664
    expect(frameHeight(664, 664)).toBe(664);
    expect(frameHeight(746, 664)).toBe(664);
    // desktop: the two agree, the frame is the window
    expect(frameHeight(900, 900)).toBe(900);
    // no clientHeight (no document, a detached root): the window
    expect(frameHeight(746, 0)).toBe(746);
    // a layout viewport taller than the canvas is never framed into
    expect(frameHeight(664, 746)).toBe(664);
    expect(frameExtension(746, 664)).toBeCloseTo(746 / 664, 12);
    expect(frameExtension(746, 0)).toBe(1);
  });

  /** CSS px of a world point on a canvas cw × ch drawn by `camera`. */
  const px = (camera: THREE.PerspectiveCamera, p: THREE.Vector3, cw: number, ch: number) => {
    const v = p.clone().project(camera);
    return [(v.x * 0.5 + 0.5) * cw, (-v.y * 0.5 + 0.5) * ch];
  };
  const cam = (w: number, fh: number, ch: number, shiftY: number) => {
    const c = new THREE.PerspectiveCamera(40, w / fh, 0.1, 500);
    c.position.set(3, 4, 20);
    c.lookAt(0, 2, 0);
    c.updateMatrixWorld();
    setFrameExtension(c, ch / fh);
    applyAspectLens(c, { zoom: 1.07, shiftY });
    return c;
  };

  it('the extended canvas draws every frame pixel where the frame drew it (with and without the lens shift)', () => {
    const pts = [new THREE.Vector3(0, 2, 0), new THREE.Vector3(-4, 6, -3), new THREE.Vector3(5, 0, 2), new THREE.Vector3(1, -1, 6)];
    for (const shiftY of [0, -0.0242, 0.031]) {
      const held = cam(390, 664, 664, shiftY);
      const ext = cam(390, 664, 746, shiftY);
      expect(ext.aspect).toBeCloseTo(390 / 664, 12);
      for (const p of pts) {
        const a = px(held, p, 390, 664);
        const b = px(ext, p, 390, 746);
        expect(b[0]).toBeCloseTo(a[0], 6);
        expect(b[1]).toBeCloseTo(a[1], 6);
      }
      // the vertical focal length in CSS px (the grain's and the sun disc's lens term) is unchanged
      expect(ext.projectionMatrix.elements[5] * 0.5 * 746).toBeCloseTo(held.projectionMatrix.elements[5] * 0.5 * 664, 6);
    }
  });

  it('POSITIVE CONTROL: re-framing to the collapsed toolbar\'s aspect (the old resize) moves the picture', () => {
    const p = new THREE.Vector3(-4, 6, -3);
    const held = cam(390, 664, 664, 0);
    const old = cam(390, 746, 746, 0);
    const a = px(held, p, 390, 664);
    const b = px(old, p, 390, 746);
    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeGreaterThan(5);
  });

  it('extension 1 is the old camera exactly: no view offset without a shift', () => {
    const c = cam(1440, 900, 900, 0);
    expect(frameExtensionOf(c)).toBe(1);
    expect(c.view).toBeNull();
    setFrameExtension(c, Number.NaN);
    expect(frameExtensionOf(c)).toBe(1);
  });
});

describe('a lost WebGL context restores, or falls back to the stills (WK18-03)', () => {
  afterEach(() => resetWebglLost());

  /** A hand-driven clock. */
  const clock = () => {
    let now = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    let id = 0;
    return {
      setTimer: (fn: () => void, ms: number) => { id += 1; timers.set(id, { at: now + ms, fn }); return id; },
      clearTimer: (i: unknown) => { timers.delete(i as number); },
      advance(ms: number) {
        now += ms;
        for (const [i, t] of [...timers]) if (t.at <= now) { timers.delete(i); t.fn(); }
      },
      pending: () => timers.size,
    };
  };

  it('a loss given back inside the grace changes nothing; one that outlives it goes to the stills, once', () => {
    const c = clock();
    let gone = 0;
    const w = createContextWatch({ hidden: () => false, onGone: () => { gone += 1; }, ...c });
    w.lost();
    expect(w.state).toBe('lost');
    c.advance(CONTEXT_GRACE_MS - 1);
    w.restored();
    expect(w.state).toBe('ok');
    c.advance(10 * CONTEXT_GRACE_MS);
    expect(gone).toBe(0);
    expect(c.pending()).toBe(0);
    // Positive control: the same loss, never given back
    w.lost();
    c.advance(CONTEXT_GRACE_MS);
    expect(gone).toBe(1);
    expect(w.state).toBe('gone');
    w.lost();
    w.restored();
    c.advance(10 * CONTEXT_GRACE_MS);
    expect(gone).toBe(1);
  });

  it('a grace that runs out while the page is hidden starts again when it is seen, and a restore then wins', () => {
    const c = clock();
    let hidden = true;
    let gone = 0;
    const w = createContextWatch({ hidden: () => hidden, onGone: () => { gone += 1; }, ...c });
    w.lost();
    c.advance(5 * CONTEXT_GRACE_MS);
    expect(gone).toBe(0);
    hidden = false;
    w.visible();
    c.advance(CONTEXT_GRACE_MS / 2);
    w.restored();
    c.advance(CONTEXT_GRACE_MS);
    expect(gone).toBe(0);
    // and unrestored, it goes once the reader has seen the grace through
    hidden = true;
    w.lost();
    c.advance(CONTEXT_GRACE_MS);
    hidden = false;
    w.visible();
    c.advance(CONTEXT_GRACE_MS);
    expect(gone).toBe(1);
  });

  it('dispose (the stage\'s own releaseContext follows it) never sends the reader anywhere', () => {
    const c = clock();
    let gone = 0;
    const w = createContextWatch({ hidden: () => false, onGone: () => { gone += 1; }, ...c });
    w.lost();
    w.dispose();
    c.advance(10 * CONTEXT_GRACE_MS);
    expect(gone).toBe(0);
  });

  it('teardown gives a live context back, and leaves one the device already took alone (no three warning); POSITIVE CONTROL: a live one is released', () => {
    const fake = (lost: boolean) => {
      const calls = { force: 0 };
      return { calls, r: { getContext: () => ({ isContextLost: () => lost }), forceContextLoss: () => { calls.force += 1; } } };
    };
    const gone = fake(true);
    expect(releaseContext(gone.r)).toBe(false);
    expect(gone.calls.force).toBe(0);
    const live = fake(false);
    expect(releaseContext(live.r)).toBe(true);
    expect(live.calls.force).toBe(1);
  });

  it('a recorded loss makes the low-end gate read true (the renewed visit\'s stills path); POSITIVE CONTROL: before it, false', () => {
    expect(lowEndGate()).toBe(false);     // node: no window, no loss
    markWebglLost();
    expect(lowEndGate()).toBe(true);
  });

  it('the stills visit enters at the reader\'s chapter on the desktop ladder, like a return', () => {
    const L = createLadder('desktop');
    expect(lossEntry({ chapter: 'H', p: 0.5 }, L)).toEqual({ kind: 'return', v: 0 });
    expect(lossEntry({ chapter: null, p: 0 }, L)).toEqual({ kind: 'return', v: 0 });
    const e = lossEntry({ chapter: '4b', p: 0.5 }, L);
    expect(e.v).toBeCloseTo(L.vOf('4b', 0.5), 3);
    expect(lossEntry({ chapter: '7b', p: 1 }, L).v).toBe(L.totalV);
    // clamped inside the chapter, so the return lands in it
    expect(lossEntry({ chapter: '6', p: 0 }, L).v).toBeCloseTo(L.vOf('6', 0.02), 3);
  });
});
