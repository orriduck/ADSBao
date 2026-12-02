import { PanelLeftClose } from "lucide-react";
import { countryName, flagEmoji } from "../../utils/flag";
import {
  airportCityName,
  airportDisplayCodeLine,
  airportDisplayName,
  cleanAirportCode,
} from "../../utils/airport";
import { useOptionalExplorerUi } from "@/components/explorer/ExplorerUiContext";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useReverseGeocode } from "@/hooks/useReverseGeocode";
import DecodeText from "@/components/ui/DecodeText";

export default function AirportIdentity({
  icao = "",
  iata = "",
  name = "",
  localizedName = "",
  city = "",
  country = "",
  lat = 0,
  lon = 0,
  placeLat = null,
  placeLon = null,
  nearMe = false,
  nearMeRefresh,
}) {
  const { locale, t } = useI18n();
  const explorerUi = useOptionalExplorerUi();
  const showDesktopCollapse = Boolean(
    explorerUi && !explorerUi.isMobile && explorerUi.toggleSidebar,
  );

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
  const nearMeCountryCode = place?.countryCode || "";
  const nearMeCountryLabel =
    place?.countryName ||
    (nearMeCountryCode ? countryName(nearMeCountryCode, locale) : "") ||
    "";
  const nearMeFlag = nearMeCountryCode ? flagEmoji(nearMeCountryCode) : "";
  const nearMeSubtitle =
    nearMe && (nearMeFlag || nearMeCountryLabel)
      ? [nearMeFlag, nearMeCountryLabel].filter(Boolean).join(" ").trim()
      : t("sidebar.nearMeSubtitle");

  const displayIcao = cleanAirportCode(icao);
  const displayIata = cleanAirportCode(iata);
  const codeLine = nearMe
    ? nearMeBadge
    : airportDisplayCodeLine({ icao: displayIcao, iata: displayIata });
  const countryLabel = nearMe ? "" : countryName(country, locale) || country;
  const cityLabel = nearMe ? "" : airportCityName(city, locale);
  const displayName = nearMe
    ? nearMeTitle
    : airportDisplayName(
        { icao: displayIcao, iata: displayIata, name, localizedName },
        locale,
      );
  const placeText = nearMe
    ? nearMeSubtitle
    : [cityLabel, countryLabel].filter(Boolean).join(", ");
  const nameLine =
    displayName && displayName !== codeLine && displayName !== displayIcao
      ? displayName
      : "";
  const subtitleLine = [nameLine, placeText].filter(Boolean).join(" · ");

  return (
    <div
      data-identity-kind={nearMe ? "place" : "airport"}
      className="sidebar-compact-header"
    >
      <div className="sidebar-compact-header__top">
        <h1 className="sidebar-compact-header__title">
          <span className="notranslate" translate="no">
            {nearMe ? (
              <DecodeText text={codeLine || t("sidebar.unknownAirport")} />
            ) : (
              codeLine || t("sidebar.unknownAirport")
            )}
          </span>
        </h1>
        {showDesktopCollapse ? (
          <button
            type="button"
            className="sidebar-compact-header__collapse"
            onClick={explorerUi.toggleSidebar}
            aria-label={t("map.openDetails")}
            title={t("map.openDetails")}
          >
            <PanelLeftClose size={15} strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {subtitleLine ? (
        <div className="sidebar-compact-header__subtitle">
          {nearMe ? <DecodeText text={subtitleLine} /> : subtitleLine}
        </div>
      ) : null}
      {nearMeRefresh ? (
        <div className="mt-1 text-[11px] text-atc-dim">
          {nearMeRefresh.lastTime
            ? `${t("nearMe.lastUpdated", { time: nearMeRefresh.lastTime })} `
            : ""}
          <button
            type="button"
            onClick={nearMeRefresh.onRefresh}
            disabled={nearMeRefresh.refreshing}
            className="near-me-refresh__link"
          >
            {t("nearMe.relocate")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
