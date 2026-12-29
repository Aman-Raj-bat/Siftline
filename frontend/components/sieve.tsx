import { cn } from "cn";

import { Grain } from "@/components/item-card";
import { CONTENT_LABELS, formatNumber, plural } from "@/lib/format";
import type { ContentType, Dashboard } from "@/types/api";

type Kinds = Dashboard["kinds"];

const COLUMNS = 40;
const STEP = 10;
const MOST = 800; // squares drawn at once; a larger library lets one square stand for several items
const TOP_COLUMNS = 5;

/** Spreads the kinds through a layer in proportion, the same way every time. */
function mix(kinds: Kinds, count: (kind: Kinds[number]) => number, unit: number): ContentType[] {
  const grains = kinds.flatMap((kind) => {
    const total = count(kind);
    const squares = total > 0 ? Math.max(1, Math.round(total / unit)) : 0;
    return Array.from({ length: squares }, (_, i) => ({ kind: kind.kind, at: (i + 0.5) / squares }));
  });
  // A small fixed offset keeps the kinds from forming stripes.
  return grains.map((grain, i) => ({ ...grain, at: grain.at + (((i * 7919) % 97) / 97 - 0.5) * 0.22 })).sort((a, b) => a.at - b.at).map((grain) => grain.kind);
}

/** A layer of squares lying on a mesh. The incomplete row is on top, as in a real pile. */
function Layer({ grains, label, mesh = true, from }: { grains: ContentType[]; label: string; mesh?: boolean; from: number }) {
  const rows = Math.max(1, Math.ceil(grains.length / COLUMNS));
  const height = rows * STEP;
  const columns = Array.from({ length: COLUMNS }, (_, column) =>
    Array.from({ length: rows }, (_, row) => row).filter((row) => row * COLUMNS + ((column * 17) % COLUMNS) < grains.length));
  return (
    <div>
      <p className="mb-2 text-sm text-[#d5e5db]">{label}</p>
      <svg viewBox={`0 0 ${COLUMNS * STEP - 2} ${height + (mesh ? 6 : 0)}`} className="grains block w-full" aria-hidden>
        {columns.map((filled, column) => (
          <g key={column} style={{ "--i": from + ((column * 17) % COLUMNS) / 3 } as React.CSSProperties}>
            {filled.map((row) => (
              <rect key={row} x={column * STEP} y={height - (row + 1) * STEP} width="8" height="8" fill={`var(--kind-${grains[row * COLUMNS + ((column * 17) % COLUMNS)]})`} />
            ))}
          </g>
        ))}
        {mesh && Array.from({ length: COLUMNS / 2 }, (_, i) => <rect key={i} x={i * STEP * 2} y={height + 3} width="13" height="2" fill="#7fae9c" />)}
      </svg>
    </div>
  );
}

/**
 * Everything collected in a period, one square per item: what is still waiting, what the AI has read,
 * and the few that came through. The numbers add up to the items collected.
 */
export function Sieve({ kinds, className }: { kinds: Kinds; className?: string }) {
  const sum = (key: "collected" | "read" | "top") => kinds.reduce((total, kind) => total + kind[key], 0);
  const collected = sum("collected");
  if (collected === 0) return null;
  const read = sum("read");
  const top = sum("top");
  const unit = Math.max(1, Math.ceil(collected / MOST));
  const picks = kinds.flatMap((kind) => Array.from({ length: kind.top }, () => kind.kind));
  const waiting = `${formatNumber(collected - read)} not read by the AI`;
  const passed = `${formatNumber(read - top)} read, further from your interests`;
  const chosen = `${formatNumber(top)} closest to your interests`;

  return (
    <figure className={cn("rounded-xl border bg-sidebar p-5 text-[#f3f8f3] sm:p-6", className)}>
      <div role="img" aria-label={`${plural(collected, "item")} collected: ${waiting}, ${passed}, ${chosen}`} className="space-y-4">
        <Layer grains={mix(kinds, (kind) => kind.collected - kind.read, unit)} label={waiting} from={0} />
        <Layer grains={mix(kinds, (kind) => kind.read - kind.top, unit)} label={passed} from={12} />
        {top > 0 && (
          <div>
            <p className="mb-2 text-sm font-semibold text-ai">{chosen}</p>
            <svg viewBox={`0 0 ${COLUMNS * STEP - 2} 26`} className="grains block w-full" aria-hidden>
              {picks.slice(0, TOP_COLUMNS).map((kind, i) => (
                <g key={i} style={{ "--i": 28 + i * 3 } as React.CSSProperties}>
                  <rect x={i * 34} y="0" width="26" height="26" fill={`var(--kind-${kind})`} />
                </g>
              ))}
            </svg>
          </div>
        )}
      </div>
      <figcaption className="mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#23503f] pt-4 text-[0.8rem] text-[#b5d3c7]">
        {kinds.map(({ kind }) => <span key={kind} className="flex items-center gap-1.5"><Grain kind={kind} />{CONTENT_LABELS[kind]}</span>)}
        {unit > 1 && <span>One small square is {unit} items</span>}
      </figcaption>
    </figure>
  );
}
