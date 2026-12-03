import { Glass } from "glisse";
import MatrixLoader from "./MatrixLoader";
import PatternWavesCanvas from "./PatternWavesCanvas";

type AviationLoadingStateProps = {
  ariaLabel: string;
  label?: string;
};

type AviationLoadingIndicatorProps = {
  label?: string;
};

export function AviationLoadingIndicator({
  label,
}: AviationLoadingIndicatorProps) {
  return (
    <div className="apple-loading-pill-stage app-loading-indicator">
      <Glass
        variant="regular"
        className={
          label
            ? "apple-loading-pill"
            : "apple-loading-pill apple-loading-pill--icon-only"
        }
      >
        <MatrixLoader
          size="lg"
          className="matrix-loader--large apple-loading-pill__spinner"
        />
        {label ? (
          <div className="adsb-loading-overlay__label apple-loading-pill__label">
            <span key={label} className="soft-status-reveal">
              {label}
            </span>
          </div>
        ) : null}
      </Glass>
    </div>
  );
}

export function AviationLoadingState({
  ariaLabel,
  label,
}: AviationLoadingStateProps) {
  return (
    <main
      className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-atc-bg text-atc-text"
      role="status"
      aria-label={ariaLabel}
    >
      <div className="adsb-loading-overlay adsb-loading-overlay--flight">
        <PatternWavesCanvas active />
        <AviationLoadingIndicator label={label} />
      </div>
    </main>
  );
}
