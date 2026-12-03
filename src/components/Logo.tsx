interface Props {
  size?: number;
  dark?: boolean;
}

/** "memoo" wordmark: the two o's are speech bubbles. */
export function Wordmark({ size = 28, dark = false }: Props) {
  const teal = dark ? '#34C3A0' : '#0E7C66';
  const orange = dark ? '#F0743E' : '#C2410C';
  const w = size * 1.57;
  return (
    <span className="wordmark" style={{ fontSize: size, color: dark ? '#F4F1EC' : 'var(--ink)' }}>
      mem
      <svg width={w} height={w / 2} viewBox="0 0 44 22" role="img" aria-label="oo" style={{ marginTop: size * 0.18 }}>
        <circle cx="11" cy="11" r="8" fill="none" stroke={teal} strokeWidth="4.5" />
        <circle cx="31" cy="11" r="8" fill="none" stroke={orange} strokeWidth="4.5" />
        <path d="M36 17l5 4-1-6z" fill={orange} />
      </svg>
    </span>
  );
}

export function LogoMark({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.62} viewBox="0 0 44 27" role="img" aria-label="Memoo">
      <circle cx="13" cy="12" r="9" fill="none" stroke="#34C3A0" strokeWidth="4.5" />
      <circle cx="30" cy="12" r="9" fill="none" stroke="#F0743E" strokeWidth="4.5" />
      <path d="M35 19l6 6-1-8z" fill="#F0743E" />
    </svg>
  );
}
