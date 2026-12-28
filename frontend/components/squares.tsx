/** Ten squares that light up in turn while the local model writes. */
export function WorkingSquares() {
  return (
    <svg viewBox="0 0 118 10" width="118" height="10" aria-hidden className="working block">
      {Array.from({ length: 10 }, (_, i) => <rect key={i} x={i * 12} width="10" height="10" fill="var(--ai)" style={{ animationDelay: `${i * 0.15 - 1.5}s` }} />)}
    </svg>
  );
}

/** A score out of 100 as ten squares. Yellow, because the local model gave it. */
export function ScoreSquares({ score }: { score: number }) {
  return (
    <svg viewBox="0 0 58 4" width="58" height="4" aria-hidden className="block">
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} x={i * 6} width="4" height="4" fill={i < Math.round(score / 10) ? "var(--ai)" : "var(--chart-4)"} />
      ))}
    </svg>
  );
}
