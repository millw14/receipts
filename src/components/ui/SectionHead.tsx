import type { ReactNode } from "react";

export function SectionHead({
  idx,
  title,
  right,
  className = "",
}: {
  idx: string;
  title: string;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center justify-between gap-4 border-b border-hair pb-3 ${className}`}>
      <p className="label">
        <span className="label-idx">{`{${idx}}`}</span>&nbsp;&nbsp;{title}
      </p>
      {right && <div className="label flex items-center gap-3">{right}</div>}
    </div>
  );
}

export function Frame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`xframe border border-hair ${className}`}>
      <span className="xm xm-tl" />
      <span className="xm xm-tr" />
      <span className="xm xm-bl" />
      <span className="xm xm-br" />
      {children}
    </div>
  );
}
