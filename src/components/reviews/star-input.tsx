"use client";

import { Star } from "lucide-react";
import clsx from "clsx";

const LABELS = ["", "Buruk", "Kurang", "Cukup", "Enak", "Mantap!"];

export function StarInput({
  value,
  onChange,
  size = "size-7",
}: {
  value: number;
  onChange: (rating: number) => void;
  size?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <div role="radiogroup" aria-label="Rating" className="flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} bintang`}
            onClick={() => onChange(n)}
            className="p-0.5"
          >
            <Star
              className={clsx(
                size,
                "transition",
                n <= value ? "fill-brand-500 text-brand-500" : "text-zinc-300 hover:text-brand-300",
              )}
            />
          </button>
        ))}
      </div>
      {value > 0 && <span className="text-sm font-medium text-brand-700">{LABELS[value]}</span>}
    </div>
  );
}
