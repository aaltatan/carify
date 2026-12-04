export type Bar = { key: string; label: string; value: number; display: string };

/** Horizontal bars sized by share of the largest value; no chart library. */
export function BarList({ bars }: { bars: Bar[] }) {
  const max = Math.max(...bars.map((b) => b.value), 1);

  return (
    <div>
      {bars.map((bar) => (
        <div key={bar.key} className="mb-2.5" role="group" aria-label={`${bar.label} ${bar.display}`}>
          <div className="mb-1 flex justify-between">
            <span>{bar.label}</span>

            <span>{bar.display}</span>
          </div>

          <div className="h-2 overflow-hidden rounded bg-neutral-200">
            <div className="h-2 rounded bg-blue-600" style={{ width: `${(bar.value / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
