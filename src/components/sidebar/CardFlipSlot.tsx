import type { ReactNode } from "react";

// Fixed-position list slot wrapper for virtualized & static aircraft rows.
// Updates in place without fading rows to zero opacity during live SSE re-sorts,
// keeping every visible callsign, distance, and altitude crisp at all times.
export default function CardFlipSlot({
  value,
  children,
}: {
  swapKey: string;
  value: unknown;
  disabled?: boolean;
  delaySeconds?: number;
  children: (
    displayed: any,
    state: { phase: string; replacing: boolean },
  ) => ReactNode;
}) {
  return (
    <div className="card-flip-slot">
      {children(value, { phase: "idle", replacing: false })}
    </div>
  );
}
