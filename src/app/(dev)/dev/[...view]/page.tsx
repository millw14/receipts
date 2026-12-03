'use client';
/**
 * src/app/(dev)/dev/[...view]/page.tsx — the `_views` route. Owner `core` (scaffold).
 *
 * `dsys`'s Wave 1a acceptance loads `http://localhost:$PORT/dev/_views/dsys`, but `_views` is
 * a PRIVATE folder: Next opts a leading-underscore folder out of routing, so there is no
 * `_views/[owner]/page.tsx` to write. This catch-all serves the URL instead. Static segments
 * win over a catch-all, so `/dev/stage`, `/dev/figure`, `/dev/type`, `/dev/glyphs` and
 * `/dev/window` still reach their own pages; everything else under `/dev` lands here.
 *
 * `/dev/_views/<owner>` renders `_views/<owner>.tsx`. Any other path says so rather than 404,
 * because a dev harness that 404s tells an owner nothing about what it expected.
 */
import { usePath } from '../../_lib/useLocation';
import ViewSlot from '../_views/ViewSlot';

const PAGES = ['stage', 'figure', 'type', 'glyphs', 'window'];

export default function DevCatchAll() {
  const path = usePath();
  if (!path) return null;                                                 // the prerendered shell

  const segments = path.replace(/^\/+|\/+$/g, '').split('/').slice(1);    // drop the leading 'dev'
  if (segments[0] === '_views' && segments[1]) return <ViewSlot owner={segments[1]} />;

  return (
    <div style={{ padding: 16 }}>
      <p>{`no dev route at /dev/${segments.join('/')}`}</p>
      <p>{`pages: ${PAGES.map((p) => `/dev/${p}`).join('  ')}`}</p>
      <p>{'per-owner views: /dev/_views/<owner> — add src/app/(dev)/dev/_views/<owner>.tsx'}</p>
    </div>
  );
}
