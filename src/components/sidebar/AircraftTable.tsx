import type { CSSProperties } from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Button, Glass, SearchField } from "glisse";
import Dropdown, {
  type DropdownEntry,
  type DropdownMode,
} from "@/components/ui/dropdown/Dropdown";
import { useExplorerFilters } from "@/components/explorer/ExplorerUiContext";
import { useI18n } from "@/hooks/useI18n";
import { useListReorderMotion } from "@/hooks/useListReorderMotion";
import {
  aircraftTypeSearchText,
  resolveAircraftDisplayModel,
} from "@/models/aircraft/aircraftTypeDisplayModel";
import {
  AIRBORNE_FILTER_OPTIONS,
  ALTITUDE_LEVEL_OPTIONS,
  ALTITUDE_LEVEL_VALUES,
  DEFAULT_ALTITUDE_LEVELS,
  ENTITY_FILTER_OPTIONS,
  getAircraftTypeGroups,
  isAltitudeSelectionAll,
  normalizeAltitudeLevelSelection,
  summarizeAltitudeSelection,
} from "@/models/aircraft/aircraftFilters";
import { aircraftFilterService } from "@/services";
import {
  getAircraftContextGroup,
  getAircraftIdentity,
  getContextTagLabel,
} from "@/models/airport/airportContextUiModel";
import { formatFlightRouteMunicipalityLabel } from "../../utils/flightRouteDisplay";
import { getDistanceNm } from "../../utils/aircraftTrafficIntent";
import AircraftList from "./AircraftList";
import AirportSlot from "./AirportSlot";
import VirtualNearbyList from "./VirtualNearbyList";
import { SidebarLoadingRows } from "./SidebarLoadingSkeleton";
import { SidebarScrollContext } from "./SidebarScrollContext";
import { shouldShowAircraftListLoading } from "@/models/aircraft/aircraftLoadingOverlayModel";
import { resolveDisplayAltitude } from "@/models/aircraft/barometricAltitudeModel";
import type { OnFinalAircraftEntry } from "@/models/airport/onFinalModel";
import { useUnitPreferences } from "@/providers/UnitPreferencesProvider";
import { formatAltitude, formatDistance } from "@/utils/units";

type AircraftLike = Record<string, any>;
type AirportLike = Record<string, any>;

const DEFAULT_ALTITUDE_KEY = DEFAULT_ALTITUDE_LEVELS.join("|");

function AircraftTable({
  aircraft = [],
  onFinalAircraft = [],
  airports = [],
  focusLat = null,
  focusLon = null,
  selectedAircraftId = "",
  suppressedAircraftDistanceId = "",
  selectedAirportIcao = "",
  movementFilter = "all",
  onSelectAircraft,
  onSelectAirport,
  suppressSelectedAircraftDistance = false,
  fill = true,
  aircraftLoading = false,
  surface = "islands",
  hideSearch = false,
  altimInHg = null,
}: Record<string, any>) {
  const { t } = useI18n();
  const { preferences: units } = useUnitPreferences();
  const {
    airborneFilter,
    typeFilter,
    altitudeLevel,
    entityFilter,
    setAirborneFilter,
    setTypeFilter,
    setAltitudeLevel,
    setEntityFilter,
  } = useExplorerFilters();
  const [query, setQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [listScrollElement, setListScrollElement] =
    useState<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const prevHideSearchRef = useRef(hideSearch);
  useEffect(() => {
    if (prevHideSearchRef.current && !hideSearch) {
      searchRef.current?.focus({ preventScroll: true });
    }
    prevHideSearchRef.current = hideSearch;
  }, [hideSearch]);

  const selectedTypes = useMemo(
    () => (Array.isArray(typeFilter) ? typeFilter : []),
    [typeFilter],
  );
  const selectedAltitudeLevels = useMemo(
    () => normalizeAltitudeLevelSelection(altitudeLevel),
    [altitudeLevel],
  );

  const activeFilters = {
    entity: entityFilter !== "aircraft",
    status: airborneFilter !== "all",
    type: selectedTypes.length > 0,
    altitude: selectedAltitudeLevels.join("|") !== DEFAULT_ALTITUDE_KEY,
  };
  const activeFilterCount = Object.values(activeFilters).filter(Boolean).length;
  const hasCustomFilters = activeFilterCount > 0;

  const resetFilters = () => {
    setEntityFilter("aircraft");
    setAirborneFilter("all");
    setTypeFilter("all");
    setAltitudeLevel([...DEFAULT_ALTITUDE_LEVELS]);
    setQuery("");
  };

  const typeGroups = useMemo(
    () => getAircraftTypeGroups(aircraft, selectedTypes),
    [aircraft, selectedTypes],
  );

  const aircraftWithDist = useMemo(() => {
    const shouldSuppressSelectedDistance = (item) =>
      suppressSelectedAircraftDistance &&
      [selectedAircraftId, suppressedAircraftDistanceId]
        .filter(Boolean)
        .includes(getAircraftIdentity(item));

    return aircraft.map((item) => {
      if (shouldSuppressSelectedDistance(item)) {
        return { ...item, distanceNm: undefined };
      }
      if (focusLat == null || focusLon == null) return item;
      const computed = getDistanceNm(focusLat, focusLon, item?.lat, item?.lon);
      if (computed == null) return item;
      return { ...item, distanceNm: computed };
    });
  }, [
    aircraft,
    focusLat,
    focusLon,
    selectedAircraftId,
    suppressedAircraftDistanceId,
    suppressSelectedAircraftDistance,
  ]);

  const rows = useMemo(
    () =>
      filterAndSortAircraft({
        aircraft: aircraftWithDist,
        altitudeLevel: selectedAltitudeLevels,
        query,
        airborneFilter,
        typeFilter,
        movementFilter,
      }),
    [
      aircraftWithDist,
      movementFilter,
      query,
      selectedAltitudeLevels,
      airborneFilter,
      typeFilter,
    ],
  );

  const filteredAirports = useMemo(() => {
    if (entityFilter === "aircraft") return [];
    if (airborneFilter !== "all") return [];
    if (movementFilter !== "all") return [];
    const normalizedQuery = query.trim().toLowerCase();
    return airports
      .filter((airport) =>
        normalizedQuery
          ? airportSearchText(airport).includes(normalizedQuery)
          : true,
      )
      .toSorted(
        (left, right) => (left.distanceNm || 0) - (right.distanceNm || 0),
      );
  }, [airborneFilter, airports, entityFilter, movementFilter, query]);

  const filteredAircraft = useMemo(() => {
    if (entityFilter === "airports") return [];
    return rows;
  }, [rows, entityFilter]);

  const hasRouteEndpointAirports = useMemo(
    () => filteredAirports.some((airport) => airport?.routeEndpointRole),
    [filteredAirports],
  );
  const endpointAirportRows = hasRouteEndpointAirports ? filteredAirports : [];
  const listRows = filteredAircraft;

  const combinedRows = useMemo(() => {
    const out = [];
    for (const aircraftItem of listRows) {
      const id = getAircraftIdentity(aircraftItem);
      out.push({
        type: "aircraft",
        id: id || `aircraft-idx:${out.length}`,
        data: aircraftItem,
      });
    }
    if (hasRouteEndpointAirports) return out;
    for (const airport of filteredAirports) {
      out.push({
        type: "airport",
        id: `airport:${airport.icao}`,
        data: airport,
      });
    }
    return out;
  }, [filteredAirports, hasRouteEndpointAirports, listRows]);

  const showUncorrectedAltitudeNote = useMemo(
    () =>
      altimInHg == null &&
      listRows.some((item) => resolveDisplayAltitude(item, null).uncorrectedBaro),
    [altimInHg, listRows],
  );

  const hasEmptyResults =
    listRows.length === 0 && filteredAirports.length === 0;
  const showAircraftListLoading = shouldShowAircraftListLoading({
    aircraftLoading,
    aircraftCount: aircraft.length,
    entityFilter,
  });

  const aircraftListResetKey = useMemo(
    () =>
      [
        query.trim().toLowerCase(),
        airborneFilter,
        Array.isArray(typeFilter) ? typeFilter.join("|") : typeFilter,
        selectedAltitudeLevels.join("|"),
        entityFilter,
        movementFilter,
      ].join("::"),
    [
      entityFilter,
      movementFilter,
      query,
      selectedAltitudeLevels,
      airborneFilter,
      typeFilter,
    ],
  );
  const airportListMotionRef = useRef<HTMLUListElement | null>(null);
  const airportListMotionKey = useMemo(
    () =>
      filteredAirports
        .map((airport, index) => `airport:${airport.icao || index}`)
        .join("|"),
    [filteredAirports],
  );
  useListReorderMotion(airportListMotionRef, airportListMotionKey, {
    resetKey: aircraftListResetKey,
  });

  const isSheetSurface = surface === "sheet";
  const filterPanel = (
    <>
      <div className="flight-filter-panel__header">
        <span className="flight-filter-panel__title">{t("filters.title")}</span>
        {hasCustomFilters ? (
          <span className="flight-filter-panel__count">
            {t("filters.activeCount", { count: activeFilterCount })}
          </span>
        ) : null}
        <button
          type="button"
          onClick={resetFilters}
          disabled={!hasCustomFilters && !query.trim()}
          className="flight-filter-panel__reset"
        >
          {t("filters.reset")}
        </button>
      </div>
      <div className="flight-filter-grid">
        <SingleFilterField
          label={t("filters.show")}
          value={entityFilter}
          options={ENTITY_FILTER_OPTIONS}
          onChange={setEntityFilter}
          ariaLabel={t("filters.showAria")}
          active={activeFilters.entity}
        />
        <SingleFilterField
          label={t("sidebar.status")}
          value={airborneFilter}
          options={AIRBORNE_FILTER_OPTIONS}
          onChange={setAirborneFilter}
          ariaLabel={t("filters.airborneFilterAria")}
          active={activeFilters.status}
        />
        <AircraftTypeFilterField
          groups={typeGroups}
          selectedTypes={selectedTypes}
          onChange={setTypeFilter}
        />
        <AltitudeFilterField
          selectedLevels={selectedAltitudeLevels}
          onChange={setAltitudeLevel}
          active={activeFilters.altitude}
        />
      </div>
    </>
  );

  const visibleOnFinal: OnFinalAircraftEntry[] = useMemo(() => {
    if (
      !Array.isArray(onFinalAircraft) ||
      onFinalAircraft.length === 0 ||
      query.trim() ||
      entityFilter === "airports" ||
      airborneFilter === "ground"
    ) {
      return [];
    }
    return onFinalAircraft;
  }, [airborneFilter, entityFilter, onFinalAircraft, query]);

  const listBody = (
    <SidebarScrollContext.Provider value={listScrollElement}>
      <div className="sidebar-shell-body flex flex-col">
        {visibleOnFinal.length > 0 ? (
          <section
            aria-label={t("sidebar.onFinalAria")}
            className="border-b border-[var(--airport-wayfinding-divider)] px-3 py-2.5"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-[0.06em] text-atc-dim">
                {t("sidebar.onFinal")}
              </span>
              <span className="notranslate font-mono text-[11px] tabular-nums text-atc-faint">
                {visibleOnFinal.length}
              </span>
            </div>
            <ul className="flex flex-col gap-1">
              {visibleOnFinal.map((entry) => {
                const isSelected =
                  Boolean(selectedAircraftId) &&
                  (selectedAircraftId === entry.id ||
                    selectedAircraftId === getAircraftIdentity(entry.aircraft));
                const distFormatted = formatDistance(
                  entry.distanceNm,
                  units.distance,
                  { precision: 1, showSubOneAs: null },
                );
                const altFormatted = formatAltitude(
                  entry.altitudeAglFt,
                  units.altitude,
                  { kind: "ground", precision: 0 },
                );
                const telemetryParts: string[] = [];
                if (distFormatted) {
                  const distText =
                    distFormatted.text ??
                    (distFormatted.value != null
                      ? distFormatted.value.toFixed(1)
                      : null);
                  if (distText) {
                    telemetryParts.push(`${distText} ${distFormatted.unit}`);
                  }
                }
                if (altFormatted) {
                  const altText =
                    altFormatted.text ??
                    (altFormatted.value != null
                      ? Math.round(altFormatted.value).toLocaleString()
                      : null);
                  if (altText) {
                    telemetryParts.push(`${altText} ${altFormatted.unit}`);
                  }
                }
                if (entry.groundSpeedKt != null) {
                  telemetryParts.push(`${Math.round(entry.groundSpeedKt)} kt`);
                }

                return (
                  <li key={`on-final:${entry.id}`} className="list-none">
                    <button
                      type="button"
                      onClick={() => onSelectAircraft?.(entry.aircraft)}
                      data-selected={isSelected ? "true" : undefined}
                      className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-2 py-1.5 text-left transition-colors ${
                        isSelected
                          ? "bg-[color-mix(in_srgb,var(--atc-text)_11%,transparent)]"
                          : "hover:bg-[color-mix(in_srgb,var(--atc-text)_6%,transparent)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="notranslate inline-flex shrink-0 items-center justify-center rounded-[4px] border border-[var(--airport-wayfinding-divider)] px-1.5 py-[1px] font-mono text-[10.5px] tracking-[0.02em] text-atc-text">
                          {entry.runwayLabel}
                        </span>
                        <span className="notranslate truncate font-mono text-[12px] text-atc-text">
                          {entry.callsign}
                        </span>
                        {entry.aircraftType ? (
                          <span className="notranslate shrink-0 font-mono text-[10.5px] text-atc-faint">
                            {entry.aircraftType}
                          </span>
                        ) : null}
                      </span>
                      <span className="notranslate shrink-0 font-mono text-[11px] tabular-nums text-atc-dim">
                        {telemetryParts.join(" · ")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {endpointAirportRows.length > 0 ? (
          <ul>
            {endpointAirportRows.map((airport, index) => (
              <li
                key={`endpoint-airport:${airport.icao || index}`}
                className="relative list-none [perspective:800px]"
              >
                <AirportSlot
                  airport={airport}
                  cascadeOrder={index}
                  airportId={airport.icao}
                  selected={airport.icao === selectedAirportIcao}
                  onSelectAirport={onSelectAirport}
                />
              </li>
            ))}
          </ul>
        ) : null}

        <div className="aircraft-table-scroll-shell overflow-visible">
          {showAircraftListLoading ? (
            <div role="status" aria-label={t("map.loadingAircraftAria")}>
              <SidebarLoadingRows />
            </div>
          ) : hasEmptyResults ? (
            <div className="aircraft-table-empty-state px-4 py-4 text-center text-[11px] text-atc-dim">
              {aircraft.length + airports.length
                ? t("sidebar.noMatches")
                : t("sidebar.nothingInRange")}
              {hasCustomFilters || query.trim() ? (
                <div className="mt-1.5">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="sidebar-filter-reset"
                  >
                    {t("filters.clearAll")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : fill ? (
            <VirtualNearbyList
              items={combinedRows}
              selectedAircraftId={selectedAircraftId}
              selectedAirportIcao={selectedAirportIcao}
              onSelectAircraft={onSelectAircraft}
              onSelectAirport={onSelectAirport}
              resetSignal={aircraftListResetKey}
              altimInHg={altimInHg}
            />
          ) : (
            <>
              {listRows.length > 0 && (
                <AircraftList
                  aircraft={listRows}
                  resetKey={aircraftListResetKey}
                  selectedAircraftId={selectedAircraftId}
                  onSelectAircraft={onSelectAircraft}
                  altimInHg={altimInHg}
                />
              )}
              {filteredAirports.length > 0 && (
                <ul
                  ref={airportListMotionRef}
                  className="app-list-motion"
                >
                  {filteredAirports.map((airport, index) => {
                    const motionStyle = {
                      "--motion-order": Math.min(index, 5),
                    } as CSSProperties;
                    return (
                      <li
                        key={`airport:${airport.icao}`}
                        data-gsap-reorder-key={`airport:${airport.icao || index}`}
                        className="relative list-none [perspective:800px]"
                        style={motionStyle}
                      >
                        <AirportSlot
                          airport={airport}
                          cascadeOrder={-1}
                          airportId={airport.icao}
                          selected={airport.icao === selectedAirportIcao}
                          onSelectAirport={onSelectAirport}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
          {showUncorrectedAltitudeNote && !showAircraftListLoading ? (
            <p className="px-3 pb-2 pt-1.5 text-[10px] leading-snug text-atc-faint">
              * {t("aircraft.uncorrectedAltitudeNote")}
            </p>
          ) : null}
        </div>
      </div>
    </SidebarScrollContext.Provider>
  );

  return (
    <div
      className={
        isSheetSurface
          ? "aircraft-table-shell aircraft-table-shell--sheet flex min-h-0 flex-1 flex-col gap-2.5"
          : "aircraft-table-shell floating-islands-stack"
      }
      data-surface={isSheetSurface ? "sheet" : undefined}
      data-empty-results={hasEmptyResults ? "true" : undefined}
      data-aircraft-loading={showAircraftListLoading ? "true" : undefined}
    >
      {!hideSearch ? (
        <div className="aircraft-table-search-row pointer-events-auto flex-none">
          <SearchField
            ref={searchRef}
            size="md"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onValueChange={setQuery}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                setQuery("");
              }
            }}
            placeholder={t("sidebar.searchPlaceholder")}
            aria-label={t("sidebar.searchAria")}
            style={{ flex: 1, maxWidth: "none" }}
          />
          <Button
            className="sidebar-filter-toggle"
            data-open={filtersOpen ? "true" : undefined}
            data-filtered={hasCustomFilters ? "true" : undefined}
            aria-expanded={filtersOpen}
            aria-label={t("sidebar.filtersAria")}
            title={t("sidebar.filtersAria")}
            onClick={() => setFiltersOpen((open) => !open)}
            icon={
              <span className="adsbao-toolbar-icon-wrap">
                <SlidersHorizontal strokeWidth={1.85} aria-hidden="true" />
                {hasCustomFilters ? (
                  <span className="sidebar-filter-toggle__dot" aria-hidden="true" />
                ) : null}
              </span>
            }
          />
        </div>
      ) : null}

      {!hideSearch && filtersOpen ? (
        isSheetSurface ? (
          <div
            className="flight-filter-panel flight-filter-panel--sheet pointer-events-auto flex-none"
            role="group"
            aria-label={t("sidebar.filtersAria")}
          >
            {filterPanel}
          </div>
        ) : (
          <Glass
            variant="regular"
            className="floating-island floating-island--filters flight-filter-panel pointer-events-auto"
            role="group"
            aria-label={t("sidebar.filtersAria")}
          >
            {filterPanel}
          </Glass>
        )
      ) : null}

      {isSheetSurface ? (
        <div
          ref={setListScrollElement}
          className="mobile-sheet-flight-list aircraft-table-list-card pointer-events-auto flex min-h-0 flex-1 flex-col"
        >
          {listBody}
        </div>
      ) : (
        <Glass
          variant="regular"
          className="floating-island floating-island--flight-list pointer-events-auto flex flex-col"
        >
          <div
            ref={setListScrollElement}
            className="floating-island__scroll aircraft-table-list-card flex flex-col"
          >
            {listBody}
          </div>
        </Glass>
      )}
    </div>
  );
}

function FilterField({
  label,
  value,
  active,
  mode,
  items,
  onSelect,
  ariaLabel,
}: {
  label: string;
  value: string;
  active: boolean;
  mode: DropdownMode;
  items: readonly DropdownEntry[];
  onSelect: (id: string) => void;
  ariaLabel: string;
}) {
  return (
    <Dropdown
      mode={mode}
      label={ariaLabel}
      items={items}
      onSelect={onSelect}
      minWidth={mode === "single" ? 0 : 240}
      maxHeight={340}
      renderTrigger={(trigger) => (
        <button
          {...trigger}
          className="flight-filter-field"
          data-active={active ? "true" : undefined}
          title={ariaLabel}
        >
          <span className="flight-filter-field__label">
            {active ? <span className="flight-filter-field__dot" aria-hidden="true" /> : null}
            {label}
          </span>
          <span className="flight-filter-field__value">{value}</span>
          <ChevronDown
            className="flight-filter-field__chevron"
            strokeWidth={2.2}
            aria-hidden="true"
          />
        </button>
      )}
    />
  );
}

function SingleFilterField({
  label,
  value,
  options,
  onChange,
  ariaLabel,
  active,
}: {
  label: string;
  value: string;
  options: readonly { value: string; labelKey: string }[];
  onChange: (value: string) => void;
  ariaLabel: string;
  active: boolean;
}) {
  const { t } = useI18n();
  const { preferences: units } = useUnitPreferences();
  const items = options.map((option) => ({
    id: option.value,
    label: t(option.labelKey),
    textValue: t(option.labelKey),
    checked: option.value === value,
  }));
  const current = items.find((item) => item.checked) || items[0];
  return (
    <FilterField
      mode="single"
      label={label}
      value={current?.label ?? ""}
      active={active}
      items={items}
      onSelect={onChange}
      ariaLabel={ariaLabel}
    />
  );
}

function AircraftTypeFilterField({ groups, selectedTypes, onChange }) {
  const { t } = useI18n();
  const { preferences: units } = useUnitPreferences();
  const selectedSet = useMemo(() => new Set(selectedTypes), [selectedTypes]);
  const isFiltered = selectedTypes.length > 0;

  const displayValue = !isFiltered
    ? t("sidebar.all")
    : selectedTypes.length === 1
      ? resolveAircraftDisplayModel({ type: selectedTypes[0] }).displayName
      : t("sidebar.typesCount", { count: selectedTypes.length });

  const commit = (next) => onChange(next.length > 0 ? next : "all");

  const items = useMemo(() => {
    const entries: DropdownEntry[] = [
      {
        id: "all",
        label: t("sidebar.all"),
        textValue: t("sidebar.all"),
        checked: !isFiltered,
      },
    ];
    for (const group of groups) {
      const groupLabel = group.labelKey ? t(group.labelKey) : group.label;
      const count = group.types.filter((type) => selectedSet.has(type.value)).length;
      entries.push({
        id: `group:${group.category}`,
        label: groupLabel,
        textValue: groupLabel,
        tone: "header",
        trailing: group.types.length,
        checked:
          count === 0 ? false : count === group.types.length ? true : "mixed",
      });
      for (const type of group.types) {
        entries.push({
          id: `type:${type.value}`,
          label: type.label,
          textValue: type.label,
          indent: true,
          checked: selectedSet.has(type.value),
          detail:
            type.icaoType && type.icaoType !== type.label ? (
              <span className="notranslate" translate="no">
                {type.icaoType}
              </span>
            ) : undefined,
        });
      }
    }
    return entries;
  }, [groups, isFiltered, selectedSet, t]);

  const onSelect = (id: string) => {
    if (id === "all") {
      onChange("all");
      return;
    }
    if (id.startsWith("group:")) {
      const group = groups.find((item) => `group:${item.category}` === id);
      if (!group) return;
      const values = group.types.map((type) => type.value);
      const allSelected = values.every((value) => selectedSet.has(value));
      commit(
        allSelected
          ? selectedTypes.filter((type) => !values.includes(type))
          : [...new Set([...selectedTypes, ...values])],
      );
      return;
    }
    const type = id.slice("type:".length);
    commit(
      selectedSet.has(type)
        ? selectedTypes.filter((item) => item !== type)
        : [...selectedTypes, type],
    );
  };

  return (
    <FilterField
      mode="multiple"
      label={t("filters.type")}
      value={displayValue}
      active={isFiltered}
      items={items}
      onSelect={onSelect}
      ariaLabel={t("filters.aircraftFilterAria")}
    />
  );
}

function formatFeet(value: number, locale: string) {
  return locale === "zh-CN" ? String(value) : value.toLocaleString("en-US");
}

function AltitudeFilterField({ selectedLevels, onChange, active }) {
  const { t, locale } = useI18n();
  const selectedSet = useMemo(() => new Set(selectedLevels), [selectedLevels]);
  const allSelected = isAltitudeSelectionAll(selectedLevels);
  const summary = summarizeAltitudeSelection(selectedLevels);
  const optionLabel = (value: string) => {
    const option = ALTITUDE_LEVEL_OPTIONS.find((item) => item.value === value);
    return option ? t(option.labelKey) : value;
  };
  const displayValue =
    summary.kind === "all"
      ? t("sidebar.all")
      : summary.kind === "option"
        ? optionLabel(summary.value)
        : summary.kind === "below"
          ? t("filters.altBelow", { value: formatFeet(summary.ft, locale) })
          : summary.kind === "above"
            ? t("filters.altAbove", { value: formatFeet(summary.ft, locale) })
            : summary.kind === "range"
              ? t("filters.altRange", {
                  from: formatFeet(summary.fromFt, locale),
                  to: formatFeet(summary.toFt, locale),
                })
              : t("filters.altBands", { count: summary.count });

  const items: DropdownEntry[] = [
    {
      id: "all",
      label: t("sidebar.all"),
      textValue: t("sidebar.all"),
      checked: allSelected,
    },
    ...ALTITUDE_LEVEL_OPTIONS.map((option) => ({
      id: option.value,
      label: t(option.labelKey),
      textValue: t(option.labelKey),
      checked: selectedSet.has(option.value),
    })),
  ];

  const onSelect = (id: string) => {
    if (id === "all") {
      onChange([...ALTITUDE_LEVEL_VALUES]);
      return;
    }
    const next = selectedSet.has(id)
      ? selectedLevels.filter((item) => item !== id)
      : [...selectedLevels, id];
    onChange(next.length > 0 ? next : [...ALTITUDE_LEVEL_VALUES]);
  };

  return (
    <FilterField
      mode="multiple"
      label={t("filters.altitude")}
      value={displayValue}
      active={active}
      items={items}
      onSelect={onSelect}
      ariaLabel={t("filters.altitudeFilterAria")}
    />
  );
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function filterAndSortAircraft({
  aircraft = [],
  altitudeLevel = [],
  query = "",
  airborneFilter = "all",
  typeFilter = "all",
  movementFilter = "all",
}: {
  aircraft?: AircraftLike[];
  altitudeLevel?: string | string[];
  query?: string;
  airborneFilter?: string;
  typeFilter?: any;
  movementFilter?: string;
}) {
  const normalizedQuery = query.trim().toLowerCase();

  return [...aircraft]
    .filter((item) =>
      aircraftFilterService.matches(item, {
        airborneFilter,
        typeFilter,
        altitudeLevel,
        movementFilter,
      }),
    )
    .filter((item) =>
      normalizedQuery ? aircraftSearchText(item).includes(normalizedQuery) : true,
    )
    .sort(sortAircraftByAltitude);
}

function airportSearchText(airport: AirportLike = {}) {
  return [
    airport.icao,
    airport.iata,
    airport.name,
    airport.city,
    airport.country,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function aircraftSearchText(aircraft: AircraftLike = {}) {
  const routeMunicipalities = formatFlightRouteMunicipalityLabel(
    aircraft.flightRoute,
  );

  return [
    aircraft.callsign,
    aircraft.icao24,
    aircraft.registration,
    aircraftTypeSearchText(aircraft),
    aircraft.flightRouteLabel,
    routeMunicipalities,
    getAircraftContextGroup(aircraft),
    getContextTagLabel(aircraft),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function sortAircraftByAltitude(a: AircraftLike, b: AircraftLike) {
  const altitudeDelta = altitudeSortValue(b) - altitudeSortValue(a);
  if (altitudeDelta !== 0) return altitudeDelta;

  const speedDelta = (toNumber(b.velocity) ?? -1) - (toNumber(a.velocity) ?? -1);
  if (speedDelta !== 0) return speedDelta;

  return getAircraftIdentity(a).localeCompare(getAircraftIdentity(b));
}

function altitudeSortValue(aircraft: AircraftLike = {}) {
  if (aircraft.onGround) return -1;
  return toNumber(aircraft.altitude) ?? -2;
}

export default memo(AircraftTable);
