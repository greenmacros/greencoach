interface Props<T extends number> {
  label: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}

/** One-tap rating scale: one button per answer, with its word. No good/bad colours: a colour would suggest a "right"
 * answer (more pump is not always better, "easy" is not a failure), so every answer looks the same until picked. */
export default function ChipRow<T extends number>({ label, value, options, onChange }: Props<T>) {
  return (
    <div className="grid gap-1" role="group" aria-label={label}>
      <span className="text-sm muted">{label}</span>
      <div className="scale">
        {options.map(o => (
          <button key={o.value} type="button" aria-pressed={value === o.value} aria-label={o.label} onClick={() => onChange(o.value)}>
            <span className="l" aria-hidden="true">{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
