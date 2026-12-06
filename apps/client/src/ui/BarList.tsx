export type Bar = { key: string; label: string; value: number; display: string };

/** Horizontal bars sized by share of the largest value; no chart library. */
export function BarList({ bars }: { bars: Bar[] }) {
  const max = Math.max(...bars.map((b) => b.value), 1);

  return (
    <div className="space-y-3">
      {bars.map((bar) => (
        <div key={bar.key} role="group" aria-label={`${bar.label} ${bar.display}`}>
          <div className="mb-1 flex justify-between gap-3 text-sm">
            <span>{bar.label}</span>

            <span className="num font-medium">{bar.display}</span>
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-sunken">
            <div className="h-2 rounded-full bg-accent" style={{ width: `${(bar.value / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
