import { Glyph } from "@/design/glyphs/Glyph";
import { s } from "./styles";

const STEPS = [
  { n: 1, title: "Market", h: 72 },
  { n: 2, title: "Side", h: 138 },
  { n: 3, title: "Exits", h: 120 },
  { n: 4, title: "Horizon", h: 54 },
  { n: 5, title: "Note", h: 92 },
] as const;

/**
 * The order pad before the form mounts (DESIGN §8.4): the same pad, its five
 * ballpoint numerals and labels, and a blank index card where each field goes.
 * The slot on the right stays empty — nothing prints until there is a draft.
 */
export function NewCallLoading() {
  return (
    <div className={s.grid} role="status">
      <span className="sr-only">Loading the order pad…</span>
      <div className="min-w-0">
        <div className={s.pad}>
          <div className={s.padBind} aria-hidden="true" />
          <div className={s.padPerf} aria-hidden="true" />
          <div className={s.padHead}>
            <span className="label">Order pad · new call</span>
            <span className="label">Unsigned draft</span>
          </div>
          {STEPS.map((st) => (
            <div key={st.n} className={s.step} aria-hidden="true">
              <Glyph name={`num-${st.n}`} size={34} className={s.num} />
              <div className={s.stepHead}>
                <p className="label">{st.title}</p>
              </div>
              <div className={s.stepBody}>
                <div className={s.blankCard} style={{ minHeight: st.h, gridTemplateColumns: "1fr" }}>
                  <span className="grid gap-2">
                    <span className={s.skel} style={{ width: "38%" }} />
                    <span className={s.skel} style={{ width: "64%" }} />
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <aside className="min-w-0" aria-hidden="true">
        <div className={s.asideCol}>
          <div className={s.asideHead}>
            <span className="label">
              <span className="label-idx">{"{ }"}</span>&nbsp;&nbsp;Live preview
            </span>
            <span className="label">Entry locks on confirm</span>
          </div>
          <div className="slot relative z-20 mx-auto w-full max-w-[396px]" />
        </div>
      </aside>
    </div>
  );
}
