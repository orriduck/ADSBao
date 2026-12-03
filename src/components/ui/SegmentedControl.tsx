import type { ReactNode } from "react";
import { SegmentedControl as GlisseSegmentedControl } from "glisse";
import { cn } from "@/lib/utils";

/** Liquid Glass segmented control adapter preserving typed string | number values. */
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
  return (
    <GlisseSegmentedControl
      aria-label={label}
      aria-disabled={disabled || undefined}
      size={size}
      value={String(value)}
      items={options.map((option) => ({
        value: String(option.value),
        label: option.label,
      }))}
      onValueChange={(nextKey) => {
        if (disabled) return;
        const matched = options.find(
          (option) => String(option.value) === nextKey,
        );
        if (matched !== undefined) {
          onChange(matched.value);
        }
      }}
      className={cn(
        "adsbao-glisse-segmented",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    />
  );
}
