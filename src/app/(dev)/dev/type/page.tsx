'use client';
/**
 * src/app/(dev)/dev/type/page.tsx — the type specimen harness. Owner `core` (scaffold).
 *
 * `dsys`'s acceptance shoots this page for the Doto burn at 176u and 22u, the two Nanum Pen
 * voices, and the five-family budget (`fontFamily` of every element, length <= 5, with no
 * Reenie, Gochi or Host). All of that content is `dsys`'s, in `_views/dsys.tsx`; this page is
 * the frame that hosts it.
 *
 * It renders NOTHING of its own inside the slot — not even a heading in another family —
 * because the acceptance counts distinct `fontFamily` values across the whole document and a
 * scaffold label in the wrong face would fail `dsys`'s gate for them.
 */
import ViewSlot from '../_views/ViewSlot';

export default function DevTypePage() {
  return <ViewSlot owner="dsys" />;
}
