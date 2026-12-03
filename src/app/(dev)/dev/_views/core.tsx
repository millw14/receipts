'use client';
/**
 * src/app/(dev)/dev/_views/core.tsx — `core`'s own view, at `/dev/_views/core`.
 *
 * It prints the three ladders and the audit `cam` has to reproduce, so the numbers in
 * `ladder.test.ts` are visible in a browser without running vitest. It is also the SEED of the
 * `_views` directory: `ViewSlot`'s dynamic import needs the folder to contain at least one
 * matching module before any Wave 1 owner adds theirs.
 */
import { auditLadder, createLadder, cutJump, CUT_CHAPTERS, TOTAL_V } from '@/stage/timeline/ladder';
import { EYE_LINE_MIN_Y, HUMAN_KEYS, KEYS, hFovDeg, texelCm } from '@/stage/camera/keys';
import type { ChapterId, KeyId, Mode } from '@/stage/types';

const cell: React.CSSProperties = { padding: '2px 8px', borderBottom: '1px solid #c9c4bd', textAlign: 'right' };
const head: React.CSSProperties = { ...cell, textAlign: 'left', fontWeight: 700 };

export default function CoreView() {
  const modes: Mode[] = ['desktop', 'mobile'];

  return (
    <div style={{ padding: 16, display: 'grid', gap: 20, maxWidth: 1100 }}>
      <h1 style={{ font: '700 15px/1.2 inherit', margin: 0 }}>core — ladder, audit, keys</h1>

      <section>
        <h2 style={{ font: '700 13px/1.2 inherit' }}>audit() — DESIGN §3.0 caps: 4.0 dbl/V, 90 °/V</h2>
        <table style={{ borderCollapse: 'collapse', font: 'inherit' }}>
          <thead>
            <tr><th style={head}>mode</th><th style={cell}>totalV</th><th style={cell}>max dbl/V</th><th style={cell}>at V</th><th style={cell}>max °/V</th><th style={cell}>at V</th><th style={cell}>excluded</th></tr>
          </thead>
          <tbody>
            {modes.map((m) => {
              const a = auditLadder(createLadder(m));
              return (
                <tr key={m}>
                  <td style={head}>{m}</td>
                  <td style={cell}>{TOTAL_V[m].toFixed(2)}</td>
                  <td style={cell}>{a.maxDoublingsPerV.toFixed(2)}</td>
                  <td style={cell}>{a.atDoublings.toFixed(3)}</td>
                  <td style={cell}>{a.maxDegPerV.toFixed(1)}</td>
                  <td style={cell}>{a.atDeg.toFixed(3)}</td>
                  <td style={cell}>{a.excludedWindows}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p style={{ opacity: 0.7 }}>
          Feed-cut windows are EXCLUDED from the peak, not zeroed: 3 cuts × (0.45 / 0.005 + 1) = 273
          on both artboards. The cuts themselves jump:
          {' '}
          {modes.map((m) => {
            const l = createLadder(m);
            return `${m} ${CUT_CHAPTERS.map((c: ChapterId) => cutJump(l, c).doublings.toFixed(1)).join('/')} dbl`;
          }).join('  ·  ')}
        </p>
      </section>

      <section>
        <h2 style={{ font: '700 13px/1.2 inherit' }}>keys — eye-line floor {EYE_LINE_MIN_Y} m</h2>
        <table style={{ borderCollapse: 'collapse', font: 'inherit' }}>
          <thead>
            <tr><th style={head}>id</th><th style={cell}>pos.y</th><th style={cell}>f</th><th style={cell}>hFOV°</th><th style={cell}>far</th><th style={cell}>texel cm @2048</th><th style={head}>hole</th></tr>
          </thead>
          <tbody>
            {(Object.keys(KEYS) as KeyId[]).map((id) => {
              const k = KEYS[id];
              const human = HUMAN_KEYS.includes(id);
              const ok = !human || k.pos[1] >= EYE_LINE_MIN_Y;
              return (
                <tr key={id} style={ok ? undefined : { background: '#ffd5cc' }}>
                  <td style={head}>{id}{human ? ' ·' : ''}</td>
                  <td style={cell}>{k.pos[1].toFixed(2)}</td>
                  <td style={cell}>{k.f}</td>
                  <td style={cell}>{hFovDeg(k.f).toFixed(1)}</td>
                  <td style={cell}>{k.far}</td>
                  <td style={cell}>{texelCm(k).toFixed(1)}</td>
                  <td style={head}>{k.hole}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
