import { useState } from "react";

interface MoneyRowProps {
  id: string;
  label: string;
  description: string;
  value: number;
  onChange: (dollars: number) => void;
}

/** A setting in dollars. The field keeps what's typed, so "0.0" can become "0.05"; only a positive amount is saved. */
export function MoneyRow({ id, label, description, value, onChange }: MoneyRowProps) {
  const [typed, setTyped] = useState(value.toFixed(2));
  const kept = Number(typed) > 0;
  return (
    <div className="srow">
      <label htmlFor={id}>
        <b>{label}</b>
        <span className="d" role={kept ? undefined : "alert"}>
          {kept ? description : `Needs an amount over $0. Until then it stays at $${value.toFixed(2)}.`}
        </span>
      </label>
      <div className="money">
        <span aria-hidden="true">$</span>
        <input
          id={id}
          type="number"
          min={0.01}
          step={value >= 5 ? 5 : 0.05}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            if (Number(e.target.value) > 0) onChange(Number(e.target.value));
          }}
          // What's typed takes the place of what was there.
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          onBlur={() => setTyped(value.toFixed(2))}
        />
      </div>
    </div>
  );
}
