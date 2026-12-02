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
    <span className="sidebar-external-links inline-flex shrink-0 items-center gap-1.5 text-[10.5px] text-atc-faint">
      {flightAwareDestination ? (
        <a
          href={flightAwareDestination}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 transition-colors hover:bg-[var(--soft-row-hover)] hover:text-atc-text"
          aria-label={t("sidebar.openOnFlightAware", { identifier: label })}
        >
          <span>FA</span>
          <ArrowUpRight size={10} strokeWidth={2} aria-hidden="true" />
        </a>
      ) : null}
      {flightRadarDestination ? (
        <a
          href={flightRadarDestination}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 transition-colors hover:bg-[var(--soft-row-hover)] hover:text-atc-text"
          aria-label={t("sidebar.openOnFlightRadar24", { identifier: label })}
        >
          <span>FR24</span>
          <ArrowUpRight size={10} strokeWidth={2} aria-hidden="true" />
        </a>
      ) : null}
    </span>
  );
}
