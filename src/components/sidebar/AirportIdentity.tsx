import { memo } from "react";
import { PanelLeftClose, X } from "lucide-react";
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

function AirportIdentity({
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
  onClose = null,
}: Record<string, any>) {
  const { locale, t } = useI18n();
  const explorerUi = useOptionalExplorerUi();
  const closeAction =
    onClose ||
    (explorerUi && !explorerUi.isMobile ? explorerUi.toggleSidebar : null);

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
      : placeText;

  return (
    <div
      data-identity-kind={nearMe ? "place" : "airport"}
      className="sidebar-compact-header"
    >
      <div className="sidebar-compact-header__top">
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <h1 className="sidebar-compact-header__title shrink-0">
            <span className="notranslate" translate="no">
              {nearMe ? (
                <DecodeText text={codeLine || t("sidebar.unknownAirport")} />
              ) : (
                codeLine || t("sidebar.unknownAirport")
              )}
            </span>
          </h1>
          {nameLine ? (
            <span
              className="sidebar-compact-header__inline-name min-w-0 flex-1 truncate"
              title={[nameLine, placeText].filter(Boolean).join(" · ")}
            >
              {nearMe ? <DecodeText text={nameLine} /> : nameLine}
            </span>
          ) : null}
        </div>
        {closeAction ? (
          <button
            type="button"
            className="sidebar-compact-header__collapse"
            onClick={closeAction}
            aria-label={onClose ? t("ui.close") : t("map.openDetails")}
            title={onClose ? t("ui.close") : t("map.openDetails")}
          >
            {onClose ? (
              <X size={14} strokeWidth={2} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={14} strokeWidth={1.9} aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>
      {nearMeRefresh ? (
        <div className="mt-0.5 text-[10.5px] text-atc-dim">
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

export default memo(AirportIdentity);
