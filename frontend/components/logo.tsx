"use client";

import { cn } from "cn";
import { useState } from "react";

const GRID = [0, 6, 12, 18];
/** Column, row, and how many columns away the square starts before it is sorted. */
const KEPT = [[0, 0, 2], [1, 0, -1], [2, 0, 1], [3, 0, -2], [0, 1, 1], [1, 1, 2], [0, 2, 3]] as const;

/**
 * Three passes through a sieve: many squares, fewer, then the one worth reading.
 * While a collection runs the squares really do sift: they drop in, sort into rows, and settle when it ends.
 */
export function LogoMark({ sifting = false, className }: { sifting?: boolean; className?: string }) {
  const [was, setWas] = useState(sifting);
  const [settling, setSettling] = useState(false);
  if (was !== sifting) {
    setWas(sifting);
    setSettling(!sifting);
  }
  return (
    <svg viewBox="0 0 23 23" aria-hidden className={cn(className, sifting ? "sifting" : settling && "settling")}>
      <g fill="var(--primary)" opacity=".22">
        {[1, 2].flatMap((row) => GRID.map((x) => <rect key={`${x}${row}`} x={x} y={row * 9} width="5" height="5" />))}
      </g>
      {KEPT.map(([column, row, from], i) => (
        <rect
          key={i} className="square" x={GRID[column]} y={row * 9} width="5" height="5" fill={row === 2 ? "var(--ai)" : "var(--primary)"}
          style={{ "--from": `${from * 6}px`, "--drop": `${-9 * (row + 1)}px`, "--i": i } as React.CSSProperties}
        />
      ))}
    </svg>
  );
}
