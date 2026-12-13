import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Button, Slider, Switch } from "glisse";
import GlassLens from "@/components/ui/glass-lens/GlassLens";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { formatDistance } from "@/utils/units";
import {
  DEFAULT_MAP_BASE_LAYER,
  MAP_LAYER_KEYS,
  buildCustomMapSettings,
  buildMapSettingsWithBaseLayer,
  getMapBaseLayerOptions,
  mapSettingsToExplorerLayers,
  normalizeMapSettings,
} from "@/models/airport/mapSettingsModel";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useI18n } from "@/hooks/useI18n";
import { useUnitPreferences } from "@/providers/UnitPreferencesProvider";
import {
  ALTITUDE_UNITS,
  DISTANCE_UNITS,
  TEMPERATURE_UNITS,
} from "@/models/app/unitPreferencesModel";
import { useNotificationPreferences } from "@/providers/NotificationPreferencesProvider";
import { useNotificationPermission } from "@/hooks/useNotificationPermission";
import {
  NEARBY_AIRCRAFT_RADIUS_PRESETS_NM,
  NEARBY_AIRPORT_RADIUS_PRESETS_NM,
} from "@/models/notifications/notificationPreferencesModel";
import { MapControlIcon } from "./mapControlIcons";
import {
  MAP_LABEL_LEVEL_OPTIONS,
  getMapLabelLevelAtIndex,
  getMapLabelLevelIndex,
} from "@/models/airport/mapLabelLevelModel";
import {
  AIRSPACE_LEVEL_OPTIONS,
  getAirspaceLevelAtIndex,
  getAirspaceLevelIndex,
} from "@/models/airport/airspaceLevelModel";

const UNIT_GROUPS = [
  {
    key: "distance",
    iconKey: "route",
    titleKey: "mapSettings.units.distance.title",
    options: DISTANCE_UNITS,
    labelKey: (unit: string) => `mapSettings.units.distance.options.${unit}`,
  },
  {
    key: "temperature",
    iconKey: "gauge",
    titleKey: "mapSettings.units.temperature.title",
    options: TEMPERATURE_UNITS,
    labelKey: (unit: string) => `mapSettings.units.temperature.options.${unit}`,
  },
  {
    key: "altitude",
    iconKey: "arrowUpToLine",
    titleKey: "mapSettings.units.altitude.title",
    options: ALTITUDE_UNITS,
    labelKey: (unit: string) => `mapSettings.units.altitude.options.${unit}`,
  },
] as const;

const LAYER_CONTROLS = [
  {
    layerKey: MAP_LAYER_KEYS.APPROACH_BEAMS,
    iconKey: "spotlight",
    labelKey: "mapLayers.approachBeams",
    activeKey: "mapLayers.showApproachBeams",
    inactiveKey: "mapLayers.hideApproachBeams",
    prop: "showBeams",
    handler: "onToggleBeams",
  },
  {
    layerKey: MAP_LAYER_KEYS.NAVAID_MARKERS,
    iconKey: "antenna",
    labelKey: "mapLayers.navaidMarkers",
    activeKey: "mapLayers.showNavaidMarkers",
    inactiveKey: "mapLayers.hideNavaidMarkers",
    prop: "showNavaidMarkers",
    handler: "onToggleNavaidMarkers",
  },
  {
    layerKey: MAP_LAYER_KEYS.REPORTING_POINTS,
    iconKey: "signpost",
    labelKey: "mapLayers.reportingPoints",
    activeKey: "mapLayers.showReportingPoints",
    inactiveKey: "mapLayers.hideReportingPoints",
    prop: "showReportingPoints",
    handler: "onToggleReportingPoints",
  },
  {
    layerKey: MAP_LAYER_KEYS.SHOW_CALLSIGNS,
    iconKey: "text",
    labelKey: "mapLayers.showCallsigns",
    activeKey: "mapLayers.showCallsigns",
    inactiveKey: "mapLayers.hideCallsigns",
    prop: "showCallsigns",
    handler: "onToggleShowCallsigns",
  },
  {
    layerKey: MAP_LAYER_KEYS.ATMOSPHERIC_HAZE,
    iconKey: "cloudFog",
    labelKey: "mapLayers.atmosphericHaze",
    activeKey: "mapLayers.showAtmosphericHaze",
    inactiveKey: "mapLayers.hideAtmosphericHaze",
    prop: "showAtmosphericHaze",
    handler: "onToggleAtmosphericHaze",
  },
];

const sectionTitleClassName = "map-settings-section-title";

const settingsListGroupClassName = "map-settings-list-group";

function SettingsOptionRow({
  active,
  description,
  iconKey,
  onClick,
  title,
}: Record<string, any>) {
  return (
    <label
      className="group map-settings-option-row soft-radio-row"
      data-active={active ? "true" : "false"}
      data-lens-selected={active ? "true" : undefined}
    >
      <input
        type="radio"
        name="map-base-layer"
        checked={active}
        onChange={onClick}
        aria-label={title}
      />
      <span className="map-settings-row-rail" aria-hidden="true">
        <MapControlIcon iconKey={iconKey} />
      </span>
      <span className="map-settings-row-copy">
        <span className="map-settings-row-title">{title}</span>
        <span className="map-settings-row-subtitle">{description}</span>
      </span>
      <span aria-hidden="true" className="soft-radio-row__check">
        {active ? <Check size={15} strokeWidth={2.3} /> : null}
      </span>
    </label>
  );
}

function LayerToggleRow({
  active,
  ariaLabel,
  disabled = false,
  iconKey,
  label,
  onClick,
  subtitle,
}: Record<string, any>) {
  return (
    <label
      className="group map-settings-toggle-row"
      data-active={active ? "true" : "false"}
      data-disabled={disabled ? "true" : undefined}
    >
      <span className="map-settings-row-rail" aria-hidden="true">
        <MapControlIcon iconKey={iconKey} />
      </span>
      <span className="map-settings-row-copy">
        <span className="map-settings-row-title">{label}</span>
        <span className="map-settings-row-subtitle">{subtitle}</span>
      </span>
      <span className="map-settings-row-control">
        <Switch
          aria-label={ariaLabel}
          checked={Boolean(active)}
          disabled={Boolean(disabled)}
          onCheckedChange={() => {
            if (!disabled) onClick?.();
          }}
        />
      </span>
    </label>
  );
}

function LevelSliderRow({
  iconKey,
  title,
  levelLabel,
  controlLabel,
  levelIndex,
  levelCount,
  onIndexChange,
}: Record<string, any>) {
  return (
    <div className="map-settings-label-level-row">
      <div className="map-settings-row-head">
        <span className="map-settings-row-rail" aria-hidden="true">
          <MapControlIcon iconKey={iconKey} />
        </span>
        <span className="map-settings-row-title">{title}</span>
        <span
          key={levelLabel}
          className="map-settings-value-pill map-settings-value-pill--animated"
        >
          {levelLabel}
        </span>
      </div>
      <div className="map-settings-slider-slot">
        <Slider
          min={0}
          max={levelCount - 1}
          step={1}
          value={levelIndex}
          aria-label={controlLabel}
          aria-valuetext={levelLabel}
          onValueChange={onIndexChange}
        />
      </div>
    </div>
  );
}

function RadiusPresetRow({
  ariaLabel,
  options,
  distanceUnit,
  value,
  onSelect,
}: Record<string, any>) {
  return (
    <div className="map-settings-radius-wrap">
      <SegmentedControl
        label={ariaLabel}
        value={value}
        options={options.map((option: number) => {
          const distance = formatDistance(option, distanceUnit, {
            precision: 1,
          });
          return { value: option, label: `${distance.value} ${distance.unit}` };
        })}
        onChange={onSelect}
        className="map-settings-radius-control w-full"
      />
    </div>
  );
}

export default function MapSettingsSheet({
  id,
  open,
  onOpenChange,
  onCloseAutoFocus = undefined,
  onSaveMapSettings = null,
  mapSettings,
  mapSettingsDevice = "desktop",
  mobileLayout = false,
  userLocationActive = false,
  userLocationPending = false,
  userLocationNotice = "",
  userLocationPermissionDenied = false,
  onRequestUserLocationPermission = null,
  userLocationPositionReady = false,
  userLocationCompassHeadingDeg = null,
  wakeLockActive = false,
  wakeLockSupported = false,
  onToggleWakeLock = null,
}: Record<string, any>) {
  const { t } = useI18n();
  const { preferences: unitPreferences, setPreferences: setUnitPreferences } =
    useUnitPreferences();
  const {
    preferences: notificationPreferences,
    setPreferences: setNotificationPreferences,
  } = useNotificationPreferences();
  const {
    permission: notificationPermission,
    request: requestNotificationPermission,
  } = useNotificationPermission();
  const notificationsUnsupported = notificationPermission === "unsupported";
  const notificationsDenied = notificationPermission === "denied";
  const [category, setCategory] = useState("map");
  const [categoryDirection, setCategoryDirection] = useState<
    "none" | "forward" | "backward"
  >("none");
  const CATEGORY_ORDER = ["map", "units", "alerts"] as const;
  const selectCategory = (next: string) => {
    const prevIdx = CATEGORY_ORDER.indexOf(
      category as (typeof CATEGORY_ORDER)[number],
    );
    const nextIdx = CATEGORY_ORDER.indexOf(
      next as (typeof CATEGORY_ORDER)[number],
    );
    setCategoryDirection(
      prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx
        ? nextIdx > prevIdx
          ? "forward"
          : "backward"
        : "none",
    );
    setCategory(next);
  };
  const wasOpen = useRef(open);
  useEffect(() => {
    if (!open && wasOpen.current) {
      setCategory("map");
      setCategoryDirection("none");
    }
    wasOpen.current = open;
  }, [open]);

  const settings = normalizeMapSettings(mapSettings);
  const draftUnits = unitPreferences;
  const draftNotifications = notificationPreferences;

  const commitMapSetting = (
    update: (current: Record<string, any>) => Record<string, any>,
  ) => {
    void onSaveMapSettings?.((current: Record<string, any>) =>
      update(normalizeMapSettings(current)),
    );
  };
  const updateNotificationSetting = (patch: Record<string, any>) => {
    setNotificationPreferences({ ...notificationPreferences, ...patch });
  };
  const toggleAirportAlert = () =>
    updateNotificationSetting({
      nearbyAirportEnabled: !notificationPreferences.nearbyAirportEnabled,
    });
  const toggleAircraftAlert = () =>
    updateNotificationSetting({
      nearbyAircraftEnabled: !notificationPreferences.nearbyAircraftEnabled,
    });

  const draftLayers = mapSettingsToExplorerLayers(settings);
  const baseLayerOptions = getMapBaseLayerOptions();
  const activeBaseLayerId = settings.baseLayer || DEFAULT_MAP_BASE_LAYER;
  const state: Record<string, any> = {
    mapLabelLevel: draftLayers.mapLabelLevel,
    showBeams: draftLayers.showRunwayBeams,
    showNavaidMarkers: draftLayers.showNavaidMarkers,
    showReportingPoints: draftLayers.showReportingPoints,
    airspaceLevel: draftLayers.airspaceLevel,
    showCallsigns: draftLayers.showCallsigns,
    showAtmosphericHaze: draftLayers.showAtmosphericHaze,
  };
  const updateLayerDraft = (layerKey: string) => {
    const layerValues: Record<string, boolean> = {
      [MAP_LAYER_KEYS.APPROACH_BEAMS]: state.showBeams,
      [MAP_LAYER_KEYS.NAVAID_MARKERS]: state.showNavaidMarkers,
      [MAP_LAYER_KEYS.REPORTING_POINTS]: state.showReportingPoints,
      [MAP_LAYER_KEYS.SHOW_CALLSIGNS]: state.showCallsigns,
      [MAP_LAYER_KEYS.ATMOSPHERIC_HAZE]: state.showAtmosphericHaze,
      [MAP_LAYER_KEYS.USER_LOCATION]:
        settings.layerOverrides?.[MAP_LAYER_KEYS.USER_LOCATION] === true,
    };
    commitMapSetting((current) =>
      buildCustomMapSettings({
        settings: current,
        layerKey,
        value: !layerValues[layerKey],
      }),
    );
  };
  const updateLevelDraft = (layerKey: string, value: string) => {
    commitMapSetting((current) =>
      buildCustomMapSettings({ settings: current, layerKey, value }),
    );
  };
  const handleOpenChange = (nextOpen: boolean) => {
    onOpenChange?.(nextOpen);
  };
  const userLocationTitle = userLocationPending
    ? t("mapLayers.locatingUser")
    : settings.layerOverrides?.[MAP_LAYER_KEYS.USER_LOCATION] === true
      ? t("mapLayers.showUserLocation")
      : t("mapLayers.hideUserLocation");
  const mobileSheet = Boolean(mobileLayout) || mapSettingsDevice === "mobile";
  const sheetPositionStyle = mobileSheet
    ? {
        left: "env(safe-area-inset-left)",
        right: "env(safe-area-inset-right)",
        bottom: "0px",
        height: "auto",
        maxHeight: "min(560px, 74dvh)",
      }
    : {
        top: "82px",
        right: "calc(14px + env(safe-area-inset-right))",
        bottom: "auto",
        height: "auto",
        maxHeight: "min(540px, calc(100dvh - 98px))",
        width:
          "min(348px, calc(100vw - 28px - env(safe-area-inset-left) - env(safe-area-inset-right)))",
      };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        id={id}
        tabIndex={-1}
        hideClose
        onOpenAutoFocus={(event: Event) => {
          event.preventDefault();
          if (id) document.getElementById(id)?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={onCloseAutoFocus}
        side={mobileSheet ? "bottom" : "right"}
        overlayClassName="map-settings-sheet-overlay z-[var(--z-index-modal)]"
        style={sheetPositionStyle}
        className={cn(
          "map-settings-sheet",
          mobileSheet && "map-settings-sheet--mobile",
          "z-[var(--z-index-modal-content)]",
          mobileSheet ? "rounded-t-[28px]" : "rounded-[28px]",
          "p-0 text-atc-text",
          "motion-reduce:transition-none motion-reduce:animate-none",
        )}
      >
        <div className="map-settings-inner">
          {mobileSheet ? (
            <div className="map-settings-grabber" aria-hidden="true" />
          ) : null}
          <SheetHeader className="map-settings-header">
            <SheetTitle className="map-settings-title">
              {t("mapSettings.title")}
            </SheetTitle>
            <SheetDescription className="sr-only">
              {t("mapSettings.description")}
            </SheetDescription>
            <SheetClose
              className="map-settings-close"
              aria-label={t("ui.close")}
            >
              <X size={15} strokeWidth={2.2} aria-hidden="true" />
            </SheetClose>
          </SheetHeader>

          <div className="map-settings-categories">
            <SegmentedControl
              label={t("mapSettings.categoryLabel")}
              value={category}
              onChange={(value) => selectCategory(String(value))}
              className="map-settings-category-tabs w-full"
              options={[
                { value: "map", label: t("mapSettings.mapCategory") },
                { value: "units", label: t("mapSettings.unitsSection") },
                {
                  value: "alerts",
                  label: t("mapSettings.notificationsSection"),
                },
              ]}
            />
          </div>
          <div
            key={category}
            data-direction={categoryDirection}
            className="map-settings-body"
          >
            {category === "map" ? (
              <>
                <section
                  className="map-settings-section"
                  aria-labelledby={`${id}-base-map`}
                >
                  <h3 id={`${id}-base-map`} className={sectionTitleClassName}>
                    {t("mapSettings.baseMapSection")}
                  </h3>
                  <div
                    role="radiogroup"
                    aria-label={t("mapSettings.baseMapSection")}
                    className={cn(
                      settingsListGroupClassName,
                      "map-settings-list-group--options glass-lens-host",
                    )}
                  >
                    <GlassLens
                      activeKey={activeBaseLayerId}
                      selector='[data-lens-selected="true"]'
                      refract={false}
                    />
                    {baseLayerOptions.map((option) => {
                      const active = activeBaseLayerId === option.id;
                      return (
                        <SettingsOptionRow
                          key={option.id}
                          active={active}
                          iconKey={option.iconKey}
                          title={t(option.labelKey)}
                          description={t(option.descriptionKey)}
                          onClick={() =>
                            commitMapSetting((current) =>
                              buildMapSettingsWithBaseLayer({
                                settings: current,
                                baseLayer: option.id,
                              }),
                            )
                          }
                        />
                      );
                    })}
                  </div>
                </section>

                <section
                  className="map-settings-section"
                  aria-labelledby={`${id}-layers`}
                >
                  <h3 id={`${id}-layers`} className={sectionTitleClassName}>
                    {t("mapSettings.layersSection")}
                  </h3>
                  <div className={settingsListGroupClassName}>
                    <LevelSliderRow
                      iconKey="type"
                      title={t("mapLayers.mapLabels")}
                      levelLabel={t(`mapLayers.mapLabelLevels.${state.mapLabelLevel}`)}
                      controlLabel={t("mapLayers.mapLabelLevelControl")}
                      levelIndex={getMapLabelLevelIndex(state.mapLabelLevel)}
                      levelCount={MAP_LABEL_LEVEL_OPTIONS.length}
                      onIndexChange={(index: number) =>
                        updateLevelDraft(
                          MAP_LAYER_KEYS.MAP_LABELS,
                          getMapLabelLevelAtIndex(index),
                        )
                      }
                    />
                    <LevelSliderRow
                      iconKey="shieldAlert"
                      title={t("mapLayers.airspaces")}
                      levelLabel={t(`mapLayers.airspaceLevels.${state.airspaceLevel}`)}
                      controlLabel={t("mapLayers.airspaceLevelControl")}
                      levelIndex={getAirspaceLevelIndex(state.airspaceLevel)}
                      levelCount={AIRSPACE_LEVEL_OPTIONS.length}
                      onIndexChange={(index: number) =>
                        updateLevelDraft(
                          MAP_LAYER_KEYS.AIRSPACES,
                          getAirspaceLevelAtIndex(index),
                        )
                      }
                    />
                    {LAYER_CONTROLS.map((control) => {
                      const active = Boolean(state[control.prop]);
                      const title = active
                        ? t(control.activeKey)
                        : t(control.inactiveKey);
                      return (
                        <LayerToggleRow
                          key={control.layerKey}
                          active={active}
                          ariaLabel={title}
                          iconKey={control.iconKey}
                          label={t(control.labelKey)}
                          subtitle={title}
                          onClick={() => updateLayerDraft(control.layerKey)}
                        />
                      );
                    })}

                    <LayerToggleRow
                      active={
                        settings.layerOverrides?.[
                          MAP_LAYER_KEYS.USER_LOCATION
                        ] === true
                      }
                      ariaLabel={userLocationTitle}
                      disabled={userLocationPending}
                      iconKey="locateFixed"
                      label={t("mapLayers.userLocation")}
                      subtitle={userLocationTitle}
                      onClick={() =>
                        updateLayerDraft(MAP_LAYER_KEYS.USER_LOCATION)
                      }
                    />

                    <LayerToggleRow
                      active={wakeLockActive}
                      ariaLabel={t("map.wakeLock")}
                      disabled={!wakeLockSupported || !onToggleWakeLock}
                      iconKey="monitorCheck"
                      label={t("map.wakeLock")}
                      subtitle={t("mapSettings.sessionActionHint")}
                      onClick={onToggleWakeLock}
                    />
                  </div>
                  <p className="map-settings-note">
                    {t("mapSettings.labelAutoHideHint")}
                  </p>
                  {userLocationActive ? (
                    <div className="map-settings-rail-extension">
                      <div
                        className="map-settings-note"
                        role="status"
                        aria-live="polite"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              userLocationPositionReady
                                ? "text-[var(--atc-mint)]"
                                : userLocationPermissionDenied
                                  ? "text-[var(--atc-interaction-danger)]"
                                  : "text-atc-dim"
                            }
                          >
                            {userLocationPositionReady
                              ? t("map.locationReady")
                              : userLocationPermissionDenied
                                ? t("map.locationDeniedShort")
                                : userLocationPending
                                  ? t("mapLayers.locatingUser")
                                  : t("map.locationNotReady")}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <span>{t("map.compassHeading")}</span>
                          <span
                            className={
                              userLocationCompassHeadingDeg != null
                                ? "text-[var(--atc-mint)]"
                                : "text-atc-dim"
                            }
                          >
                            {userLocationCompassHeadingDeg != null
                              ? t("map.compassReady", {
                                  degrees: Math.round(
                                    userLocationCompassHeadingDeg,
                                  ),
                                })
                              : t("map.compassUnavailable")}
                          </span>
                        </div>
                      </div>
                      {userLocationNotice ? (
                        <div
                          className="map-settings-note"
                          role="status"
                          aria-live="polite"
                        >
                          {userLocationNotice}
                        </div>
                      ) : null}
                      {!userLocationPositionReady &&
                      !userLocationPending &&
                      onRequestUserLocationPermission ? (
                        <Button
                          size="sm"
                          onClick={onRequestUserLocationPermission}
                        >
                          {userLocationPermissionDenied
                            ? t("map.requestLocationPermission")
                            : t("map.forceRetryLocation")}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              </>
            ) : null}
            {category === "units" ? (
              <section
                className="map-settings-section"
                aria-labelledby={`${id}-units`}
              >
                <h3 id={`${id}-units`} className={sectionTitleClassName}>
                  {t("mapSettings.unitsSection")}
                </h3>
                <div className={settingsListGroupClassName}>
                  {UNIT_GROUPS.map((group) => {
                    const activeUnit = draftUnits[group.key];
                    return (
                      <div key={group.key} className="map-settings-unit-row">
                        <div className="map-settings-row-head">
                          <span
                            className="map-settings-row-rail"
                            aria-hidden="true"
                          >
                            <MapControlIcon iconKey={group.iconKey} />
                          </span>
                          <span className="map-settings-row-title">
                            {t(group.titleKey)}
                          </span>
                        </div>
                        <SegmentedControl
                          label={t(group.titleKey)}
                          value={activeUnit}
                          className="w-full"
                          options={group.options.map((option) => ({
                            value: option,
                            label: t(group.labelKey(option)),
                          }))}
                          onChange={(option) =>
                            setUnitPreferences({
                              ...unitPreferences,
                              [group.key]: option,
                            })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {category === "alerts" ? (
              <section
                className="map-settings-section"
                aria-labelledby={`${id}-notifications`}
              >
                <h3
                  id={`${id}-notifications`}
                  className={sectionTitleClassName}
                >
                  {t("mapSettings.notificationsSection")}
                </h3>
                <div className={settingsListGroupClassName}>
                  <div className="map-settings-alert-item">
                    <LayerToggleRow
                      active={draftNotifications.nearbyAirportEnabled}
                      ariaLabel={t("notifications.airport.label")}
                      disabled={notificationsUnsupported}
                      iconKey="towerControl"
                      label={t("notifications.airport.label")}
                      subtitle={
                        draftNotifications.nearbyAirportEnabled
                          ? t("notifications.airport.subtitleOn")
                          : t("notifications.airport.subtitleOff")
                      }
                      onClick={toggleAirportAlert}
                    />
                    {draftNotifications.nearbyAirportEnabled ? (
                      <RadiusPresetRow
                        ariaLabel={
                          t("notifications.airport.label") +
                          ": " +
                          t("notifications.radiusLabel")
                        }
                        options={NEARBY_AIRPORT_RADIUS_PRESETS_NM}
                        distanceUnit={draftUnits.distance}
                        value={draftNotifications.nearbyAirportRadiusNm}
                        onSelect={(radius: number) =>
                          updateNotificationSetting({
                            nearbyAirportRadiusNm: radius,
                          })
                        }
                      />
                    ) : null}
                  </div>

                  <div className="map-settings-alert-item">
                    <LayerToggleRow
                      active={draftNotifications.nearbyAircraftEnabled}
                      ariaLabel={t("notifications.aircraft.label")}
                      disabled={notificationsUnsupported}
                      iconKey="radar"
                      label={t("notifications.aircraft.label")}
                      subtitle={
                        draftNotifications.nearbyAircraftEnabled
                          ? t("notifications.aircraft.subtitleOn")
                          : t("notifications.aircraft.subtitleOff")
                      }
                      onClick={toggleAircraftAlert}
                    />
                    {draftNotifications.nearbyAircraftEnabled ? (
                      <RadiusPresetRow
                        ariaLabel={
                          t("notifications.aircraft.label") +
                          ": " +
                          t("notifications.radiusLabel")
                        }
                        options={NEARBY_AIRCRAFT_RADIUS_PRESETS_NM}
                        distanceUnit={draftUnits.distance}
                        value={draftNotifications.nearbyAircraftRadiusNm}
                        onSelect={(radius: number) =>
                          updateNotificationSetting({
                            nearbyAircraftRadiusNm: radius,
                          })
                        }
                      />
                    ) : null}
                  </div>
                </div>
                <div className="map-settings-rail-extension">
                  <div className="map-settings-note">
                    {t("notifications.airport.hint")}
                  </div>
                  {notificationPermission === "default" ? (
                    <div>
                      <Button size="sm" onClick={requestNotificationPermission}>
                        {t("mapSettings.allowNotifications")}
                      </Button>
                    </div>
                  ) : null}
                  {notificationsUnsupported ? (
                    <div
                      className="map-settings-note map-settings-note--danger"
                      role="status"
                      aria-live="polite"
                    >
                      {t("notifications.permissionUnsupported")}
                    </div>
                  ) : notificationsDenied ? (
                    <div
                      className="map-settings-note map-settings-note--danger"
                      role="status"
                      aria-live="polite"
                    >
                      {t("notifications.permissionDenied")}
                    </div>
                  ) : null}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
