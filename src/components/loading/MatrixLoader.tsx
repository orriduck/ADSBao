import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

const SPOKE_INDICES = Array.from({ length: 12 }, (_, index) => index);

type MatrixLoaderProps = {
  className?: string;
  size?: "sm" | "md" | "lg";
};

// Apple UIActivityIndicatorView / NSProgressIndicator 12-spoke radial tick spinner.
// Pure CSS staggered opacity cascade (0.84s = 12 * 70ms) with zero JS timers.
export default function MatrixLoader({ className, size }: MatrixLoaderProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      data-size={size}
      className={cn("apple-activity-spinner matrix-loader", className)}
    >
      {SPOKE_INDICES.map((index) => (
        <rect
          key={index}
          x="10.95"
          y="1.65"
          width="2.1"
          height="5.65"
          rx="1.05"
          fill="currentColor"
          transform={`rotate(${index * 30} 12 12)`}
          className="apple-activity-spinner__spoke"
          style={{ "--spoke-index": index } as CSSProperties}
        />
      ))}
    </svg>
  );
}

export { MatrixLoader as AppleActivitySpinner };
