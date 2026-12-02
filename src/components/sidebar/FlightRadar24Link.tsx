import { ArrowUpRight } from "lucide-react";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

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

  return (
    <span className="sidebar-external-links">
      {flightAwareDestination ? (
        <a
          href={flightAwareDestination}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="sidebar-telemetry-link"
          aria-label={t("sidebar.openOnFlightAware", { identifier: label })}
        >
          <span>FA</span>
          <ArrowUpRight size={11} strokeWidth={2} aria-hidden="true" />
        </a>
      ) : null}
      {flightRadarDestination ? (
        <a
          href={flightRadarDestination}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="sidebar-telemetry-link"
          aria-label={t("sidebar.openOnFlightRadar24", { identifier: label })}
        >
          <span>FR24</span>
          <ArrowUpRight size={11} strokeWidth={2} aria-hidden="true" />
        </a>
      ) : null}
    </span>
  );
}
