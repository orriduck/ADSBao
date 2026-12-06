type ContextRecord = Record<string, any>;

const NAVAID_COUNT_MAX_DETAIL_ZOOM = 8;

const numberOrNull = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export function shouldUseNavaidCountTiles({
  fullTraceMode = false,
  zoom,
}: ContextRecord = {}) {
  const numericZoom = numberOrNull(zoom);
  return Boolean(
    fullTraceMode &&
      numericZoom != null &&
      numericZoom <= NAVAID_COUNT_MAX_DETAIL_ZOOM,
  );
}
