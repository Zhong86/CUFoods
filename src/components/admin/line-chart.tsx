"use client";

import { useState } from "react";

const W = 640;
const H = 200;
const PAD = { top: 12, right: 12, bottom: 24, left: 32 };
// brand-600: brand-500 is below 3:1 against white, too faint for a 2px line
const LINE = "var(--color-brand-600)";

const dayLabel = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const longLabel = new Intl.DateTimeFormat("id-ID", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** A round top for the y axis: 1, 2, 5, 10, 20, 50… at or above the highest value. */
function niceMax(max: number): number {
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map((m) => m * step).find((v) => v >= max)!;
}

/**
 * One series per day (e.g. new accounts), with a crosshair and tooltip that snap to the
 * nearest day on hover, and arrow keys when focused. The table below the chart holds
 * the same data row by row.
 */
export function LineChart({
  points,
  unit,
}: {
  /** "YYYY-MM-DD" days, oldest first */
  points: { day: string; value: number }[];
  /** what is counted, for the tooltip: "akun baru" */
  unit: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const top = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) =>
    PAD.left + (points.length < 2 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  const ticks = [0, top / 2, top];
  // every day for a week; about six dates for a month
  const every = Math.max(1, Math.ceil(points.length / 6));
  const date = (day: string) => new Date(`${day}T00:00:00Z`);

  function pick(clientX: number, svg: SVGSVGElement) {
    const box = svg.getBoundingClientRect();
    const at = ((clientX - box.left) / box.width) * W;
    const i = Math.round(((at - PAD.left) / innerW) * (points.length - 1));
    setActive(Math.min(points.length - 1, Math.max(0, i)));
  }

  const point = active === null ? null : points[active];

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        role="img"
        aria-label={`Grafik ${unit} per hari`}
        tabIndex={0}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const step = e.key === "ArrowLeft" ? -1 : 1;
          setActive((i) =>
            Math.min(points.length - 1, Math.max(0, (i ?? points.length - 1) + step)),
          );
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--color-line)"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 6}
              y={y(t) + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--color-muted)"
            >
              {t}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % every === 0 || i === points.length - 1 ? (
            <text
              key={p.day}
              x={x(i)}
              y={H - 6}
              textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
              fontSize={11}
              fill="var(--color-muted)"
            >
              {dayLabel.format(date(p.day))}
            </text>
          ) : null,
        )}
        <path
          d={path}
          fill="none"
          stroke={LINE}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {point && active !== null && (
          <g>
            <line
              x1={x(active)}
              x2={x(active)}
              y1={PAD.top}
              y2={PAD.top + innerH}
              stroke="var(--color-muted)"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <circle
              cx={x(active)}
              cy={y(point.value)}
              r={5}
              fill={LINE}
              stroke="white"
              strokeWidth={2}
            />
          </g>
        )}
      </svg>
      {point && active !== null && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs shadow-sm"
          style={{
            left: `${(x(active) / W) * 100}%`,
            transform: `translateX(${active > points.length / 2 ? "-105%" : "5%"})`,
          }}
        >
          <p className="text-base leading-tight font-semibold tabular-nums">{point.value}</p>
          <p className="text-muted">
            {unit} · {longLabel.format(date(point.day))}
          </p>
        </div>
      )}
    </div>
  );
}
