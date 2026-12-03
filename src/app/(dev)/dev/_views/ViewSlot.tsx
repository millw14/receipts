'use client';
/**
 * src/app/(dev)/dev/_views/ViewSlot.tsx — the per-owner view slot. Owner `core` (scaffold).
 *
 * BUILD-PLAN §3: "core (scaffold); each W1 owner adds **only**
 * `src/app/(dev)/dev/_views/<owner>.tsx`." This is the mechanism that makes that literally
 * true. `_views` is a PRIVATE folder (leading underscore), so nothing in it is a route and
 * adding a file there cannot change anyone else's URL; this component resolves the file
 * through ONE dynamic import over the directory, so no shared registry needs editing and no
 * two owners ever touch the same file.
 *
 * Write `_views/<owner>.tsx` with a default-exported component taking no props. It is rendered
 * by `/dev/_views/<owner>` and, where a page names one, inside that page.
 *
 * A missing view is NOT an error: the slot says which file is absent, so an owner reading a
 * blank harness knows exactly what to add.
 */
import { useEffect, useState, type ComponentType } from 'react';

export default function ViewSlot({ owner }: { owner: string }) {
  const [View, setView] = useState<ComponentType | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const mod = (await import(`./${owner}`)) as { default: ComponentType };
        if (live) setView(() => mod.default);
      } catch {
        if (live) setMissing(true);
      }
    })();
    return () => { live = false; };
  }, [owner]);

  if (View) return <View />;
  return (
    <div style={{ padding: 16, border: '1px dashed #16112B', opacity: missing ? 1 : 0.5 }}>
      {missing
        ? `no view yet — add src/app/(dev)/dev/_views/${owner}.tsx, default-exporting a component`
        : `loading ${owner}…`}
    </div>
  );
}
