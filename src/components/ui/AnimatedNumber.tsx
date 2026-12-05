import { useEffect, useMemo, useState } from "react";
import NumberFlow, { NumberFlowGroup, type Format } from "@number-flow/react";
import { nextLiveRoll, parseNumberText, type LiveRollGate } from "./numberText";

type Trend = number | ((oldValue: number, value: number) => number);
type Digits = Record<number, { max?: number }>;

const TRANSFORM_TIMING: EffectTiming = { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
const OPACITY_TIMING: EffectTiming = { duration: 180, easing: "ease-out" };
const LIVE_ROLL_COOLDOWN_MS = 2_000;

const flowProps = {
  transformTiming: TRANSFORM_TIMING,
  spinTiming: TRANSFORM_TIMING,
  opacityTiming: OPACITY_TIMING,
  className: "animated-number",
};

function useLiveRoll(value: number | string, liveStep: number | undefined) {
  const [gate, setGate] = useState<LiveRollGate>({ value, anchor: value, animated: false, cooling: false });
  if (liveStep != null && gate.value !== value) setGate(nextLiveRoll(gate, value, liveStep));
  useEffect(() => {
    if (!gate.cooling) return undefined;
    const id = window.setTimeout(() => setGate((current) => ({ ...current, cooling: false })), LIVE_ROLL_COOLDOWN_MS);
    return () => window.clearTimeout(id);
  }, [gate.cooling]);
  return liveStep == null || gate.animated;
}

export default function AnimatedNumber({
  value,
  format,
  locales,
  liveStep,
  trend,
  digits,
}: {
  value: number | string;
  format?: Format;
  locales?: string | string[];
  liveStep?: number;
  trend?: Trend;
  digits?: Digits;
}) {
  const animated = useLiveRoll(value, liveStep);
  const fields = useMemo(
    () => (typeof value === "string" ? parseNumberText(value) : null),
    [value],
  );
  const shared = {
    ...flowProps,
    animated,
    ...(trend === undefined ? null : { trend }),
    ...(digits === undefined ? null : { digits }),
  };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return <>—</>;
    return <NumberFlow {...shared} value={value} format={format} locales={locales} />;
  }
  if (!fields) return <>{value}</>;
  const flows = fields.map((field, index) => (
    <NumberFlow
      key={index}
      {...shared}
      value={field.value}
      format={field.format}
      locales="en-US"
      prefix={field.prefix}
      suffix={field.suffix}
    />
  ));
  return flows.length === 1 ? flows[0] : <NumberFlowGroup>{flows}</NumberFlowGroup>;
}
