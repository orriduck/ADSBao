import { ArrowUpRight } from "lucide-react";
import { useI18n } from "@/hooks/useI18n";

function AdsbFiLogo() {
  return (
    <svg
      viewBox="0 0 20 20"
      width="16"
      height="16"
      aria-hidden="true"
      className="sidebar-brand-logo sidebar-brand-logo--adsbfi"
    >
      <rect width="20" height="20" rx="5" fill="#111827" />
      <circle
        cx="10"
        cy="10"
        r="6.2"
        fill="none"
        stroke="#38BDF8"
        strokeWidth="1.25"
        strokeOpacity="0.45"
      />
      <path
        d="M6.4 13.4c1.6-2.8 4.1-4.8 7.6-5.8"
        fill="none"
        stroke="#38BDF8"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="14.2" cy="7.5" r="1.7" fill="#38BDF8" />
    </svg>
  );
}

function FlightRadar24Logo() {
  return (
    <svg
      viewBox="0 0 20 20"
      width="16"
      height="16"
      aria-hidden="true"
      className="sidebar-brand-logo sidebar-brand-logo--fr24"
    >
      <rect width="20" height="20" rx="5" fill="#182230" />
      <circle
        cx="10"
        cy="10"
        r="6.6"
        fill="none"
        stroke="#F5B800"
        strokeWidth="1.25"
        strokeOpacity="0.4"
      />
      <circle
        cx="10"
        cy="10"
        r="3.7"
        fill="none"
        stroke="#F5B800"
        strokeWidth="1.1"
        strokeOpacity="0.55"
      />
      <path d="M10 10L10 3.4A6.6 6.6 0 0 1 16.2 7.7Z" fill="#F5B800" fillOpacity="0.88" />
      <circle cx="10" cy="10" r="1.45" fill="#FFD44D" />
    </svg>
  );
}

export default function FlightRadar24Link({
  identifier,
  flightRadarHref,
  adsbFiHref,
}: {
  identifier?: string;
  subject: "airport" | "aircraft";
  flightRadarHref?: string;
  adsbFiHref?: string;
}) {
  const { t } = useI18n();
  const label = String(identifier || "").trim();
  const flightRadarDestination = String(flightRadarHref || "").trim();
  const adsbFiDestination = String(adsbFiHref || "").trim();
  if (!label || (!flightRadarDestination && !adsbFiDestination)) return null;

  const hasBoth = Boolean(flightRadarDestination && adsbFiDestination);

  return (
    <div
      className="sidebar-external-links"
      data-count={hasBoth ? "2" : "1"}
    >
      {flightRadarDestination ? (
        <a
          href={flightRadarDestination}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="sidebar-telemetry-link"
          aria-label={t("sidebar.openOnFlightRadar24", { identifier: label })}
          title={t("sidebar.openOnFlightRadar24", { identifier: label })}
        >
          <span className="sidebar-telemetry-link__brand">
            <FlightRadar24Logo />
            <span className="sidebar-telemetry-link__name notranslate" translate="no">
              FR24
            </span>
          </span>
          <ArrowUpRight size={12} strokeWidth={2} className="sidebar-telemetry-link__arrow" aria-hidden="true" />
        </a>
      ) : null}
      {adsbFiDestination ? (
        <a
          href={adsbFiDestination}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="sidebar-telemetry-link"
          aria-label={t("sidebar.openOnAdsbFi", { identifier: label })}
          title={t("sidebar.openOnAdsbFi", { identifier: label })}
        >
          <span className="sidebar-telemetry-link__brand">
            <AdsbFiLogo />
            <span className="sidebar-telemetry-link__name notranslate" translate="no">
              adsb.fi
            </span>
          </span>
          <ArrowUpRight size={12} strokeWidth={2} className="sidebar-telemetry-link__arrow" aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}
