interface BubblesProps {
  size?: number;
  a?: string;
  b?: string;
  tail?: boolean;
  label?: string;
}

/** The two Memoo bubbles hopping in turn, like a conversation. */
export function Bubbles({ size = 30, a = '#0E7C66', b = '#C2410C', tail = false, label }: BubblesProps) {
  return (
    <svg className="bubbles" width={size} height={size * 0.62} viewBox="0 0 44 27" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle className="b1" cx="13" cy="12" r="9" fill="none" stroke={a} strokeWidth="4.5" />
      <circle className="b2" cx="30" cy="12" r="9" fill="none" stroke={b} strokeWidth="4.5" />
      {tail && <path className="tail" d="M35 19l6 6-1-8z" fill={b} />}
    </svg>
  );
}

export function BubbleLoader({ text = 'Loading' }: { text?: string }) {
  return (
    <div className="loader-full" role="status">
      <Bubbles size={72} tail label={text} />
      <span>{text}</span>
    </div>
  );
}

export function OrbitBubbles({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 24) / 44} viewBox="0 0 44 24" role="img" aria-label="Refreshing">
      <g className="orbit">
        <circle cx="13" cy="12" r="7" fill="none" stroke="#0E7C66" strokeWidth="4" />
        <circle cx="31" cy="12" r="7" fill="none" stroke="#C2410C" strokeWidth="4" />
      </g>
    </svg>
  );
}

export function PostSkeleton() {
  return (
    <div className="post" aria-hidden="true">
      <div className="row">
        <div className="skeleton" style={{ width: 42, height: 42, borderRadius: 21 }} />
        <div className="grow stack" style={{ gap: 6 }}>
          <div className="skeleton" style={{ height: 12, width: '55%' }} />
          <div className="skeleton" style={{ height: 10, width: '30%' }} />
        </div>
      </div>
      <div className="skeleton" style={{ height: 12 }} />
      <div className="skeleton" style={{ height: 12, width: '80%' }} />
      <div className="skeleton" style={{ height: 140, borderRadius: 14 }} />
    </div>
  );
}

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="list" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="list-item">
          <div className="skeleton" style={{ width: 48, height: 48, borderRadius: 24 }} />
          <div className="grow stack" style={{ gap: 6 }}>
            <div className="skeleton" style={{ height: 12, width: `${50 + ((i * 17) % 30)}%` }} />
            <div className="skeleton" style={{ height: 10, width: `${30 + ((i * 23) % 40)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
