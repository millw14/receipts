'use client';
/**
 * src/intro/IntroRoot.tsx — the intro's client root. Owner `road`.
 *
 * The visit's once-only decisions — `history.scrollRestoration = 'manual'` (§4.16 rule 1),
 * `--r-vh`, the entry (a known `location.hash`, else `sessionStorage[RETURN_KEY]`, read once
 * and deleted), the gate (WebGL, or the stills of §9.2 under reduced motion / the low-end gate),
 * the load registry — are opened once on the client by `fx/introBoot.ts` and read here through
 * `useSyncExternalStore`, so the server render and the hydrating render both see `null`. One
 * React Profiler wraps the whole intro; its commits feed `__rcpt.commits()`.
 */
import { Profiler, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { LEDGER_LEAN_PATH } from '@/design/tokens';
import { createBus } from '@/stage/bus';
import { startLoop, stopLoop } from '@/stage/loop';
import { createLadder } from '@/stage/timeline/ladder';
import { BUS_PRIORITY, type KeyId } from '@/stage/types';
import { configureDirector, disposeDirector } from '@/intro/director';
import type { StillsMode } from '@/intro/gate';
import { IntroFooter } from '@/intro/IntroFooter';
import { NavCard } from '@/intro/NavCard';
import { Plies } from '@/intro/Plies';
import { SpikeCard } from '@/intro/SpikeCard';
import { StillsFallback } from '@/intro/StillsFallback';
import { useIntroFeed } from '@/intro/useIntroData';
import { IntroExperience } from '@/intro/IntroExperience';
import { FOOTER_COPY, NAV_CHAPTERS, NAV_COPY, PLIES_COPY, SPIKE_COPY } from '@/intro/fx/introCopy';
import { noteIntroCommit } from '@/intro/fx/commitSink';
import { holdIntroBoot, readIntroBoot, readIntroBootServer, subscribeIntroBoot } from '@/intro/fx/introBoot';

export interface IntroRootProps {
  /** The existing `ProofExplorer`, rendered by the server page with its theorem sources. */
  proofExplorer?: ReactNode;
}

export function IntroRoot({ proofExplorer }: IntroRootProps) {
  const boot = useSyncExternalStore(subscribeIntroBoot, readIntroBoot, readIntroBootServer);
  useEffect(() => holdIntroBoot(), []);

  if (boot?.gate.path === 'stills') {
    return <IntroStills mode={boot.gate.mode ?? 'reduced'} proofExplorer={proofExplorer} />;
  }
  return (
    <Profiler id="intro" onRender={noteIntroCommit}>
      <IntroExperience start={boot?.start ?? null} proofExplorer={proofExplorer} />
    </Profiler>
  );
}

/**
 * §9.2's stills path: no WebGL, no Lenis. The reduced ladder (4.6 V) swaps one still per chapter
 * under a plain native scroll; the nav, the proof card, the plies and the footer are the same
 * components as the WebGL path.
 */
function IntroStills({ mode, proofExplorer }: { mode: StillsMode; proofExplorer?: ReactNode }) {
  const router = useRouter();
  const feed = useIntroFeed();
  const reduced = useMemo(() => createLadder('reduced'), []);
  const keys = useMemo(() => reduced.chapters.map((c) => (c.to ?? c.from ?? 'K0') as KeyId), [reduced]);

  useEffect(() => {
    const bus = createBus();
    configureDirector({ bus, window: null, project: () => null });
    const off = bus.on('raf', () => {
      bus.emit('progress', reduced.at(window.scrollY / Math.max(window.innerHeight, 1)));
    }, BUS_PRIORITY.ladder);
    startLoop(bus);
    return () => { off(); stopLoop(); disposeDirector(); };
  }, [reduced]);

  return (
    <div className="r-intro" data-r-intro="" data-r-stills-path="">
      <StillsFallback mode={mode} keys={keys} />
      <NavCard
        copy={NAV_COPY}
        chapters={NAV_CHAPTERS}
        entered
        onJump={(to) => {
          if (to.kind === 'v') window.scrollTo({ top: (to.v / 17) * reduced.totalV * window.innerHeight, behavior: 'instant' });
        }}
        onOpenApp={() => router.push('/app')}
      />
      <SpikeCard featuredId={feed.data.featuredId ?? null} leanPath={LEDGER_LEAN_PATH} copy={SPIKE_COPY} flow />
      <div aria-hidden="true" style={{ height: `${(reduced.totalV + 1) * 100}vh` }} />
      <div className="r-intro-flow" data-r-flow="" style={{ position: 'relative', zIndex: 16 }}>
        <Plies leaderboard={feed.data.top5 ?? []} copy={PLIES_COPY} proofExplorer={proofExplorer} />
        <IntroFooter copy={FOOTER_COPY} onOpenApp={() => router.push('/app')} href="/app" />
      </div>
    </div>
  );
}
