/** An on or off setting. */
export function SwitchRow({
  label,
  description,
  on,
  onToggle,
}: {
  label: string;
  description: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="srow">
      <div>
        <b>{label}</b>
        <span className="d">{description}</span>
      </div>
      <button type="button" className="sw" role="switch" aria-checked={on} aria-label={label} onClick={onToggle} />
    </div>
  );
}
