import { memo, useMemo } from "react";
import { ChevronUp, Plane, Search } from "lucide-react";
import { Glass } from "glisse";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useReverseGeocode } from "@/hooks/useReverseGeocode";
import {
  resolveMobilePrimaryPillSummary,
  type MobilePrimaryPillMode,
} from "@/features/airport/explorer/mobileSecondaryViewModel";

type MobilePrimaryContextPillProps = {
  mode?: MobilePrimaryPillMode;
  open?: boolean;
  onOpen: () => void;
  icao?: string;
  iata?: string;
  name?: string;
  localizedName?: string;
  city?: string;
  lat?: number | null;
  lon?: number | null;
  placeLat?: number | null;
  placeLon?: number | null;
  aircraftCount?: number | null;
  callsign?: string;
  routeLabel?: string;
  typeLabel?: string;
  altitudeLabel?: string;
  airlineIconUrl?: string;
};

function MobilePrimaryContextPill({
  mode = "airport",
  open = false,
  onOpen,
  icao = "",
  iata = "",
  name = "",
  localizedName = "",
  city = "",
  lat = null,
  lon = null,
  placeLat = null,
  placeLon = null,
  aircraftCount = 0,
  callsign = "",
  routeLabel = "",
  typeLabel = "",
  altitudeLabel = "",
  airlineIconUrl = "",
}: MobilePrimaryContextPillProps) {
  const { locale, t } = useI18n();
  const nearMe = mode === "nearMe";
  const { data: place } = useReverseGeocode(
    nearMe ? (placeLat ?? lat) : null,
    nearMe ? (placeLon ?? lon) : null,
    locale,
  );

  const nearMeBadge =
    nearMe && (place?.city || place?.county)
      ? place.city || place.county
      : t("sidebar.nearMeBadge");
  const nearMeTitle =
    nearMe && place?.state ? place.state : t("sidebar.nearMeTitle");

  const summary = useMemo(
    () =>
      resolveMobilePrimaryPillSummary({
        mode,
        icao,
        iata,
        name,
        localizedName,
        city,
        locale,
        aircraftCount,
        nearMeBadge,
        nearMeTitle,
        callsign,
        routeLabel,
        typeLabel,
        altitudeLabel,
      }),
    [
      aircraftCount,
      altitudeLabel,
      callsign,
      city,
      iata,
      icao,
      locale,
      localizedName,
      mode,
      name,
      nearMeBadge,
      nearMeTitle,
      routeLabel,
      typeLabel,
    ],
  );

  const ariaLabel =
    mode === "flight"
      ? t("sidebar.mobileFlightPillOpenAria", { callsign: summary.code })
      : mode === "nearMe"
        ? t("sidebar.mobileNearMePillOpenAria")
        : t("sidebar.mobilePillOpenAria", {
            name: [summary.code, summary.subtitle].filter(Boolean).join(" "),
          });

  return (
    <div className="mobile-primary-pill-anchor">
      <Glass
        interactive
        variant="regular"
        role="button"
        tabIndex={0}
        data-ui="mobile-primary-pill"
        data-pill-mode={mode}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen();
          }
        }}
        className="mobile-primary-pill"
      >
        {mode === "flight" && airlineIconUrl ? (
          <img
            src={airlineIconUrl}
            alt=""
            className="mobile-primary-pill__airline-logo"
            loading="lazy"
            decoding="async"
          />
        ) : null}

        <span
          className="mobile-primary-pill__code notranslate"
          translate="no"
        >
          {summary.code}
        </span>

        {summary.subtitle ? (
          <>
            <span className="mobile-primary-pill__dot" aria-hidden="true">
              ·
            </span>
            <span className="mobile-primary-pill__subtitle">
              {summary.subtitle}
            </span>
          </>
        ) : null}

        {summary.count != null ? (
          <>
            <span className="mobile-primary-pill__dot" aria-hidden="true">
              ·
            </span>
            <span className="mobile-primary-pill__count tabular-nums">
              <AnimatedNumber value={summary.count} />
              <Plane size={11.5} strokeWidth={2} aria-hidden="true" />
            </span>
          </>
        ) : summary.trailingMetric ? (
          <>
            <span className="mobile-primary-pill__dot" aria-hidden="true">
              ·
            </span>
            <span
              className="mobile-primary-pill__metric notranslate tabular-nums"
              translate="no"
            >
              {summary.trailingMetric}
            </span>
          </>
        ) : null}

        <span className="mobile-primary-pill__affordance" aria-hidden="true">
          {mode === "flight" ? (
            <ChevronUp size={13.5} strokeWidth={2.2} />
          ) : (
            <Search size={12.5} strokeWidth={2.1} />
          )}
        </span>
      </Glass>
    </div>
  );
}

export default memo(MobilePrimaryContextPill);
