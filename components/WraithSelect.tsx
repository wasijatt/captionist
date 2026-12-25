"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface WraithSelectOption {
  value: string;
  label: string;
}

interface WraithSelectProps {
  label?: string;
  value: string;
  options: WraithSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
}

export default function WraithSelect({
  label,
  value,
  options,
  onChange,
  ariaLabel,
  className = "",
  compact = false,
}: WraithSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const selected = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label && (
        <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-[var(--olive)]">
          {label}
        </span>
      )}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ?? label ?? "Select option"}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-2 rounded-[12px] border bg-[var(--surface-2)] text-left font-medium text-[var(--text-secondary)] hover:bg-[var(--surface)] ${
          compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-xs"
        }`}
        style={{
          borderColor: open ? "var(--primary)" : "var(--border)",
          boxShadow: open ? "0 0 0 3px var(--accent-soft)" : "none",
        }}
      >
        <span className="truncate">{selected?.label ?? value}</span>
        <ChevronDown
          size={14}
          className="shrink-0 text-[var(--olive)]"
          style={{
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform var(--dur-ui) var(--ease-premium)",
          }}
        />
      </button>

      <div
        role="listbox"
        aria-hidden={!open}
        className="absolute left-0 top-full z-50 mt-1.5 min-w-full overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-1"
        style={{
          boxShadow: "var(--shadow-soft)",
          opacity: open ? 1 : 0,
          transform: open ? "translateY(0px) scale(1)" : "translateY(-6px) scale(0.98)",
          pointerEvents: open ? "auto" : "none",
          transformOrigin: "top center",
          transition:
            "opacity var(--dur-ui) var(--ease-premium), transform var(--dur-ui) var(--ease-premium)",
        }}
      >
        {options.map((opt) => {
          const isSelected = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs font-medium hover:bg-[var(--accent-soft)]"
              style={{
                backgroundColor: isSelected ? "var(--accent-soft)" : "transparent",
                color: isSelected ? "var(--primary)" : "var(--text)",
              }}
            >
              <span className="truncate">{opt.label}</span>
              {isSelected && <Check size={13} className="shrink-0 text-[var(--primary)]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
