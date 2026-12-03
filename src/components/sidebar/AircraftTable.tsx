import type { CSSProperties } from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronDown,
  Minus,
  SlidersHorizontal,
} from "lucide-react";
import { Button, Glass, SearchField } from "glisse";
import {
  MenuSurface,
  MenuItem,
  MenuItemCheck,
  MenuItemLabel,
  MenuItemCount,
} from "@/components/ui/MenuPanel";
import { useExplorerFilters } from "@/components/explorer/ExplorerUiContext";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useListReorderMotion } from "@/animations/useListReorderMotion";
import {
  aircraftTypeSearchText,
  resolveAircraftDisplayModel,
} from "@/features/aircraft/aircraftTypeDisplayModel";
import {
  AIRBORNE_FILTER_OPTIONS,
  ALTITUDE_LEVEL_OPTIONS,
  ALTITUDE_LEVEL_VALUES,
  DEFAULT_ALTITUDE_LEVELS,
  ENTITY_FILTER_OPTIONS,
  aircraftMatchesFilters,
  getAircraftTypeGroups,
  isAltitudeSelectionAll,
  normalizeAltitudeLevelSelection,
} from "@/features/aircraft/filters/aircraftFilters";
import {
  getAircraftContextGroup,
  getAircraftIdentity,
  getContextTagLabel,
} from "../../features/airport/context/airportContextUiModel";
import { formatFlightRouteMunicipalityLabel } from "../../utils/flightRouteDisplay";
import { getDistanceNm } from "../../utils/aircraftTrafficIntent";
import AircraftList from "./AircraftList";
import { useFilterPopover } from "./useFilterPopover";
import AirportSlot from "./AirportSlot";
import VirtualNearbyList from "./VirtualNearbyList";
import { SidebarLoadingRows } from "./SidebarLoadingSkeleton";
import { SidebarScrollContext } from "./SidebarScrollContext";
import { shouldShowAircraftListLoading } from "@/features/aircraft/positions/aircraftLoadingOverlayModel";

type AircraftLike = Record<string, any>;
type AirportLike = Record<string, any>;

const DEFAULT_ALTITUDE_KEY = DEFAULT_ALTITUDE_LEVELS.join("|");

function AircraftTable({
  aircraft = [],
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
}: Record<string, any>) {
  const { t } = useI18n();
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

  const hasCustomFilters =
    entityFilter !== "aircraft" ||
    airborneFilter !== "all" ||
    selectedTypes.length > 0 ||
    selectedAltitudeLevels.join("|") !== DEFAULT_ALTITUDE_KEY;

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
  const filterControls = (
    <>
      <EntityFilterChip
        value={entityFilter}
        onValueChange={setEntityFilter}
        options={ENTITY_FILTER_OPTIONS}
        ariaLabel={t("filters.showAria")}
        active={entityFilter !== "aircraft"}
      />
      <EntityFilterChip
        prefix={t("sidebar.status")}
        value={airborneFilter}
        onValueChange={setAirborneFilter}
        options={AIRBORNE_FILTER_OPTIONS}
        ariaLabel={t("filters.airborneFilterAria")}
        active={airborneFilter !== "all"}
      />
      <AircraftTypeFilterChip
        groups={typeGroups}
        selectedTypes={selectedTypes}
        onChange={setTypeFilter}
      />
      <AircraftAltitudeFilterChip
        label={t("sidebar.altitudeFilter")}
        selectedLevels={selectedAltitudeLevels}
        onChange={setAltitudeLevel}
        ariaLabel={t("filters.altitudeFilterAria")}
      />
      {hasCustomFilters || query.trim() ? (
        <button
          type="button"
          onClick={resetFilters}
          className="sidebar-filter-reset"
        >
          {t("filters.clearAll")}
        </button>
      ) : null}
    </>
  );

  const listBody = (
    <SidebarScrollContext.Provider value={listScrollElement}>
      <div className="sidebar-shell-body flex flex-col">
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
            />
          ) : (
            <>
              {listRows.length > 0 && (
                <AircraftList
                  aircraft={listRows}
                  resetKey={aircraftListResetKey}
                  selectedAircraftId={selectedAircraftId}
                  onSelectAircraft={onSelectAircraft}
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
            className="sidebar-filter-pills sidebar-filter-pills--sheet pointer-events-auto flex-none"
            role="group"
            aria-label={t("sidebar.filtersAria")}
          >
            {filterControls}
          </div>
        ) : (
          <Glass
            variant="regular"
            className="floating-island floating-island--filters sidebar-filter-pills pointer-events-auto"
            role="group"
            aria-label={t("sidebar.filtersAria")}
          >
            {filterControls}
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

function EntityFilterChip({
  prefix = "",
  value,
  onValueChange,
  options,
  ariaLabel,
  active = false,
}: {
  prefix?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly any[];
  ariaLabel: string;
  active?: boolean;
}) {
  const { t } = useI18n();
  const option = options.find((item) => item.value === value) || options[0];
  const displayValue = option?.labelKey ? t(option.labelKey) : option?.label;

  return (
    <div
      className="sidebar-filter-chip soft-filter-select"
      data-active={active ? "true" : undefined}
    >
      <span className="truncate">
        {prefix ? `${prefix}: ${displayValue}` : displayValue}
      </span>
      <ChevronDown size={11} strokeWidth={2.2} aria-hidden="true" className="shrink-0 opacity-60" />
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
      >
        {options.map((item) => (
          <option key={item.value} value={item.value}>
            {t(item.labelKey)}
          </option>
        ))}
      </select>
    </div>
  );
}

function AircraftTypeFilterChip({ groups, selectedTypes, onChange }) {
  const { t } = useI18n();
  const { open, setOpen, panelStyle, wrapperRef, panelRef, menuId, onPanelKeyDown, portalTarget } = useFilterPopover();
  const isMultiSelect = selectedTypes.length > 0;

  const selectedSet = useMemo(() => new Set(selectedTypes), [selectedTypes]);
  const displayValue = useMemo(() => {
    if (!isMultiSelect) return t("sidebar.aircraftType");
    if (selectedTypes.length === 1) {
      return resolveAircraftDisplayModel({ type: selectedTypes[0] }).displayName;
    }
    return t("sidebar.typesCount", { count: selectedTypes.length });
  }, [isMultiSelect, selectedTypes, t]);

  const commit = (next) => {
    if (!next || next.length === 0) {
      onChange("all");
    } else {
      onChange(next);
    }
  };

  const toggleType = (type) => {
    const next = selectedSet.has(type)
      ? selectedTypes.filter((item) => item !== type)
      : [...selectedTypes, type];
    commit(next);
  };

  const toggleGroup = (group) => {
    const groupValues = group.types.map((type) => type.value);
    const allSelected = groupValues.every((value) => selectedSet.has(value));
    const next = allSelected
      ? selectedTypes.filter((type) => !groupValues.includes(type))
      : [...new Set([...selectedTypes, ...groupValues])];
    commit(next);
  };

  const clearAll = () => onChange("all");

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        className="sidebar-filter-chip"
        data-state={open ? "open" : "closed"}
        data-active={isMultiSelect ? "true" : undefined}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-label={t("filters.aircraftFilterAria")}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="truncate">{displayValue}</span>
        <ChevronDown size={11} strokeWidth={2.2} aria-hidden="true" className="shrink-0 opacity-60" />
      </button>
      {open && panelStyle && typeof document !== "undefined" && createPortal(
        <MenuSurface
          ref={panelRef}
          style={panelStyle}
          id={menuId}
          aria-label={t("filters.aircraftFilterAria")}
          role="menu"
          onKeyDown={onPanelKeyDown}
          className="aircraft-filter-menu absolute z-popover max-h-[320px] overflow-y-auto"
        >
          <MenuItem
            role="menuitemcheckbox"
            aria-checked={!isMultiSelect}
            selected={!isMultiSelect}
            onClick={clearAll}
          >
            <MenuItemCheck>
              {!isMultiSelect ? <Check size={11} aria-hidden="true" /> : null}
            </MenuItemCheck>
            <MenuItemLabel>{t("sidebar.all")}</MenuItemLabel>
          </MenuItem>
          {groups.map((group) => {
            const groupSelectedCount = group.types.filter((type) =>
              selectedSet.has(type.value),
            ).length;
            const allSelected = groupSelectedCount === group.types.length;
            const partialSelected =
              groupSelectedCount > 0 && !allSelected;
            return (
              <div key={group.category} className="[&:not(:first-of-type)]:mt-1">
                <MenuItem
                  variant="header"
                  role="menuitemcheckbox"
                  aria-checked={partialSelected ? "mixed" : allSelected}
                  selected={allSelected}
                  partial={partialSelected}
                  onClick={() => toggleGroup(group)}
                >
                  <MenuItemCheck>
                    {allSelected ? (
                      <Check size={11} aria-hidden="true" />
                    ) : partialSelected ? (
                      <Minus size={11} aria-hidden="true" />
                    ) : null}
                  </MenuItemCheck>
                  <MenuItemLabel>
                    {group.labelKey ? t(group.labelKey) : group.label}
                  </MenuItemLabel>
                  <MenuItemCount>{group.types.length}</MenuItemCount>
                </MenuItem>
                {group.types.map((type) => (
                  <MenuItem
                    key={type.value}
                    role="menuitemcheckbox"
                    aria-checked={selectedSet.has(type.value)}
                    selected={selectedSet.has(type.value)}
                    onClick={() => toggleType(type.value)}
                    className="[&_[data-ui=menu-label]]:pl-2"
                  >
                    <MenuItemCheck>
                      {selectedSet.has(type.value) ? (
                        <Check size={11} aria-hidden="true" />
                      ) : null}
                    </MenuItemCheck>
                    <MenuItemLabel
                      data-ui="menu-label"
                      className="flex min-w-0 flex-col gap-0.5"
                    >
                      <span className="min-w-0 truncate">{type.label}</span>
                      {type.icaoType && type.icaoType !== type.label ? (
                        <span
                          className="notranslate min-w-0 truncate font-mono text-[calc(9px*var(--sb-body-scale))] uppercase tracking-normal text-atc-faint"
                          translate="no"
                        >
                          {type.icaoType}
                        </span>
                      ) : null}
                    </MenuItemLabel>
                  </MenuItem>
                ))}
              </div>
            );
          })}
        </MenuSurface>,
        portalTarget || document.body,
      )}
    </div>
  );
}

function AircraftAltitudeFilterChip({
  label,
  selectedLevels,
  onChange,
  ariaLabel,
}) {
  const { t } = useI18n();
  const { open, setOpen, panelStyle, wrapperRef, panelRef, menuId, onPanelKeyDown, portalTarget } = useFilterPopover();
  const selectedSet = useMemo(() => new Set(selectedLevels), [selectedLevels]);
  const allSelected = isAltitudeSelectionAll(selectedLevels);
  const isCustom = selectedLevels.join("|") !== DEFAULT_ALTITUDE_KEY;
  const resolveLabel = (option) =>
    option.labelKey ? t(option.labelKey) : option.label;
  const selectedOption =
    selectedLevels.length === 1
      ? ALTITUDE_LEVEL_OPTIONS.find((item) => item.value === selectedLevels[0])
      : null;
  const displayValue = allSelected
    ? `${label}: ${t("sidebar.all")}`
    : selectedOption
      ? resolveLabel(selectedOption)
      : label;

  const commit = (next) => {
    onChange(next.length > 0 ? next : [...ALTITUDE_LEVEL_VALUES]);
  };

  const selectAll = () => commit([...ALTITUDE_LEVEL_VALUES]);

  const toggleLevel = (level) => {
    const next = selectedSet.has(level)
      ? selectedLevels.filter((item) => item !== level)
      : [...selectedLevels, level];
    commit(next);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        className="sidebar-filter-chip"
        data-state={open ? "open" : "closed"}
        data-active={isCustom ? "true" : undefined}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="truncate">{displayValue}</span>
        <ChevronDown size={11} strokeWidth={2.2} aria-hidden="true" className="shrink-0 opacity-60" />
      </button>
      {open && panelStyle && typeof document !== "undefined" && createPortal(
        <MenuSurface
          ref={panelRef}
          style={panelStyle}
          id={menuId}
          aria-label={ariaLabel}
          role="menu"
          onKeyDown={onPanelKeyDown}
          className="aircraft-filter-menu absolute z-popover max-h-[320px] gap-1 overflow-y-auto"
        >
          <MenuItem role="menuitemcheckbox" aria-checked={allSelected} selected={allSelected} onClick={selectAll}>
            <MenuItemCheck>
              {allSelected ? <Check size={11} aria-hidden="true" /> : null}
            </MenuItemCheck>
            <MenuItemLabel>{t("sidebar.all")}</MenuItemLabel>
          </MenuItem>
          {ALTITUDE_LEVEL_OPTIONS.map((option) => {
            const selected = selectedSet.has(option.value);
            return (
              <MenuItem
                key={option.value}
                role="menuitemcheckbox"
                aria-checked={selected}
                selected={selected}
                onClick={() => toggleLevel(option.value)}
              >
                <MenuItemCheck>
                  {selected ? <Check size={11} aria-hidden="true" /> : null}
                </MenuItemCheck>
                <MenuItemLabel>{resolveLabel(option)}</MenuItemLabel>
              </MenuItem>
            );
          })}
        </MenuSurface>,
        portalTarget || document.body,
      )}
    </div>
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
      aircraftMatchesFilters(item, {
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
