import { useMemo } from "react";
import NumberFlow, { NumberFlowGroup, type Format } from "@number-flow/react";
import { parseNumberText } from "./numberText";

const TRANSFORM_TIMING: EffectTiming = { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };
const OPACITY_TIMING: EffectTiming = { duration: 180, easing: "ease-out" };

const flowProps = {
  transformTiming: TRANSFORM_TIMING,
  spinTiming: TRANSFORM_TIMING,
  opacityTiming: OPACITY_TIMING,
  className: "animated-number",
};

export default function AnimatedNumber({
  value,
  format,
  locales,
}: {
  value: number | string;
  format?: Format;
  locales?: string | string[];
}) {
  const fields = useMemo(
    () => (typeof value === "string" ? parseNumberText(value) : null),
    [value],
  );
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return <>—</>;
    return <NumberFlow {...flowProps} value={value} format={format} locales={locales} />;
  }
  if (!fields) return <>{value}</>;
  const flows = fields.map((field, index) => (
    <NumberFlow
      key={index}
      {...flowProps}
      value={field.value}
      format={field.format}
      locales="en-US"
      prefix={field.prefix}
      suffix={field.suffix}
    />
  ));
  return flows.length === 1 ? flows[0] : <NumberFlowGroup>{flows}</NumberFlowGroup>;
}
