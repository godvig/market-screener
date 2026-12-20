/** A period choice: what it is called on screen and its value. */
export interface RangeOption<T> {
  label: string;
  value: T;
}

/**
 * The one period picker on the stock page, for both the score history and the
 * price chart: same size, same casing ("1M, 3M, 6M, 1Y, 2Y, 5Y, All"), and the
 * chosen period announced with aria-pressed.
 */
export function RangePicker<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  /** What the buttons choose, for screen readers: "Price chart period". */
  label: string;
  options: RangeOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="range-picker" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} className={o.value === value ? "active" : undefined} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
