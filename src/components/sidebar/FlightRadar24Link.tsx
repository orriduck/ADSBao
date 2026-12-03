import { ArrowUpRight } from "lucide-react";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

function FlightAwareLogo() {
  return (
    <svg
      viewBox="0 0 20 20"
      width="16"
      height="16"
      aria-hidden="true"
      className="sidebar-brand-logo sidebar-brand-logo--fa"
    >
      <rect width="20" height="20" rx="5" fill="#0095D9" />
      <path
        d="M3.8 13.6c2.7-3.4 6.6-5.5 11.4-6.1"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.65"
      />
      <path
        d="M15.8 5.4l-2.9 1.1-4.1-1.3-1.1.7 3.1 1.7-2.6 1.5-1.5-.3-.8.5 1.7 1.1.9 1.8.6-.5-.1-1.5 2.5-1.6 1.2 3.3.9-.6-.4-4.2 2.9-1.9c.4-.3.3-.9-.2-.8z"
        fill="#FFFFFF"
      />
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
  flightAwareHref,
  flightRadarHref,
}: {
  identifier?: string;
  subject: "airport" | "aircraft";
  flightAwareHref?: string;
  flightRadarHref?: string;
}) {
  const { t } = useI18n();
  const label = String(identifier || "").trim();
  const flightAwareDestination = String(flightAwareHref || "").trim();
  const flightRadarDestination = String(flightRadarHref || "").trim();
  if (!label || (!flightAwareDestination && !flightRadarDestination)) return null;

  const hasBoth = Boolean(flightAwareDestination && flightRadarDestination);

  return (
    <div
      className="sidebar-external-links"
      data-count={hasBoth ? "2" : "1"}
    >
      {flightAwareDestination ? (
        <a
          href={flightAwareDestination}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="sidebar-telemetry-link"
          aria-label={t("sidebar.openOnFlightAware", { identifier: label })}
          title={t("sidebar.openOnFlightAware", { identifier: label })}
        >
          <span className="sidebar-telemetry-link__brand">
            <FlightAwareLogo />
            <span className="sidebar-telemetry-link__name notranslate" translate="no">
              FlightAware
            </span>
          </span>
          <ArrowUpRight size={12} strokeWidth={2} className="sidebar-telemetry-link__arrow" aria-hidden="true" />
        </a>
      ) : null}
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
    </div>
  );
}
