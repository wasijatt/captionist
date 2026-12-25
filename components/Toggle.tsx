"use client";

import { useId } from "react";

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
  tooltip?: string;
  id?: string;
}

export default function Toggle({
  checked,
  onChange,
  label,
  helperText,
  disabled = false,
  tooltip,
  id,
}: ToggleProps) {
  const autoId = useId();
  const switchId = id ?? autoId;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      onChange(!checked);
    }
  };

  return (
    <div className="flex items-center justify-between gap-3" title={tooltip}>
      {(label || helperText) && (
        <label htmlFor={switchId} className="min-w-0 flex-1 cursor-pointer select-none">
          {label && (
            <span className="block text-xs font-medium text-[var(--text)]">{label}</span>
          )}
          {helperText && (
            <span className="block text-[11px] text-[var(--muted)]">{helperText}</span>
          )}
        </label>
      )}
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label ?? "Toggle"}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        onKeyDown={handleKeyDown}
        className="relative inline-flex h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
      >
        <span
          className="relative inline-flex h-[24px] w-[44px] items-center rounded-full p-[2px]"
          style={{
            background: checked
              ? "linear-gradient(135deg, var(--primary), var(--primary-hover))"
              : "rgba(140, 136, 107, 0.35)",
            boxShadow: "inset 0 1px 3px rgba(30, 23, 2, 0.22)",
            transition: "background var(--dur-ui) var(--ease-premium)",
          }}
        >
          <span
            className="h-[20px] w-[20px] rounded-full bg-[var(--surface)]"
            style={{
              transform: checked ? "translateX(20px)" : "translateX(0px)",
              boxShadow:
                "0 1px 2px rgba(30, 23, 2, 0.22), 0 3px 6px rgba(30, 23, 2, 0.14)",
              transition: "transform var(--dur-ui) var(--ease-premium)",
            }}
          />
        </span>
      </button>
    </div>
  );
}
