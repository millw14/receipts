export function LogoMark({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={(size * 16) / 20}
      height={size}
      viewBox="0 0 16 20"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M1.5 1h13v16.2l-1.62 1.3-1.63-1.3-1.62 1.3L8 17.2l-1.63 1.3-1.62-1.3-1.63 1.3-1.62-1.3z"
        fill="var(--color-bone)"
      />
      <path d="M4.2 5.2h7.6M4.2 8.2h7.6M4.2 11.2h4.6" stroke="var(--color-ink)" strokeWidth="1.3" />
      <rect x="9.6" y="10.4" width="2.2" height="2.2" fill="var(--color-hi)" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className="text-[17px] font-medium tracking-[-0.03em] text-bone">Receipts</span>
    </span>
  );
}
