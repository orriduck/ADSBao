import { Clock3 } from "lucide-react";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useAirportTimeComparison } from "@/hooks/useAirportLocalTime";
import AnimatedNumber from "@/components/ui/AnimatedNumber";

export default function AirportTimeStatusBar({
  airportTimeZone,
  loading = false,
}: {
  airportTimeZone: string;
  loading?: boolean;
}) {
  const { t, locale } = useI18n();
  const { airport, differenceMinutes } = useAirportTimeComparison(
    airportTimeZone,
    locale,
  );

  if (differenceMinutes == null && !loading) return null;

  const magnitude = Math.abs(differenceMinutes ?? 0);
  const hours = Math.floor(magnitude / 60);
  const minutes = magnitude % 60;
  const duration = [
    hours ? t("sidebar.timeComparison.hours", { count: hours }) : "",
    minutes ? t("sidebar.timeComparison.minutes", { count: minutes }) : "",
  ]
    .filter(Boolean)
    .join(" ");

  const difference =
    differenceMinutes == null
      ? t(
          loading
            ? "sidebar.timeComparison.loading"
            : "sidebar.timeComparison.unavailable",
        )
      : differenceMinutes === 0
        ? t("sidebar.timeComparison.same")
        : t(
            differenceMinutes > 0
              ? "sidebar.timeComparison.ahead"
              : "sidebar.timeComparison.behind",
            { duration },
          );

  return (
    <div
      className="airport-time-status-bar"
      aria-label={t("sidebar.timeComparison.title")}
    >
      <span className="airport-time-status-bar__clock">
        <Clock3 size={13} strokeWidth={2} aria-hidden="true" />
        <span className="airport-time-status-bar__value tabular-nums">
          <AnimatedNumber value={airport.value || "--:--"} />
        </span>
        {airport.zone ? (
          <span className="airport-time-status-bar__zone">{airport.zone}</span>
        ) : null}
      </span>
      <span className="airport-time-status-bar__diff">{difference}</span>
    </div>
  );
}
