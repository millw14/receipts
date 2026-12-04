/**
 * src/intro/fx/commitSink.ts — the Profiler's commit sink. Owner `road`.
 *
 * `IntroRoot`'s one `<Profiler>` reports every commit here; `debug.ts`'s `noteCommit` is plugged
 * in once the stage chunk has loaded, and feeds `__rcpt.commits()` (DESIGN §3.6). A module slot
 * rather than a ref handed down as a prop: a child writing its parent's ref is a prop mutation.
 */
let sink: (() => void) | null = null;

export function setCommitSink(fn: (() => void) | null): void {
  sink = fn;
}

export function noteIntroCommit(): void {
  sink?.();
}
