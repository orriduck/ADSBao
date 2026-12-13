import { useRef, type KeyboardEvent, type ReactNode } from "react";
import GlassLens from "@/components/ui/glass-lens/GlassLens";
import { cn } from "@/lib/utils";

const STEP: Record<string, number> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
};

/** A radio group whose selected segment sits under the Glisse glass lens. */
export default function SegmentedControl<Value extends string | number>({
  label,
  value,
  options,
  onChange,
  className,
  size = "lg",
  disabled = false,
}: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: ReactNode }[];
  onChange: (value: Value) => void;
  className?: string;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
}) {
  const groupRef = useRef<HTMLDivElement>(null);
  const selected = options.findIndex((option) => option.value === value);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = options.length - 1;
    const step = STEP[event.key];
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : step === undefined
            ? -1
            : (Math.max(selected, 0) + step + options.length) % options.length;
    if (next < 0 || disabled) return;
    event.preventDefault();
    onChange(options[next].value);
    const radios =
      groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[next]?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      data-size={size}
      className={cn(
        "adsbao-segmented glass-lens-host",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
      onKeyDown={onKeyDown}
    >
      <GlassLens
        activeKey={String(value)}
        layoutKey={String(options.length)}
        selector='[aria-checked="true"]'
        refract={false}
      />
      {options.map((option, index) => {
        const checked = index === selected;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (selected < 0 && index === 0) ? 0 : -1}
            disabled={disabled}
            className="adsbao-segmented__option"
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
