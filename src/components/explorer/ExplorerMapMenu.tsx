import { Button } from "glisse";
import MapControlBar from "@/components/ui/MapControlBar";
import { MapControlIcon } from "@/components/map/controls/mapControlIcons";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import MobileMapSourceStatus from "./MobileMapSourceStatus";
import { useExplorerUi } from "./ExplorerUiContext";

export default function ExplorerMapMenu({
  surface = "map",
  feedSource = "",
  feedStatus = "live",
  lastUpdated = null,
  loadingStatus = "",
  realtimeStatus = "",
  traceViewItems = [],
  userLocationActive = false,
  userLocationPending = false,
  userLocationNotice = "",
  userLocationPermissionDenied = false,
  onRequestUserLocationPermission = null,
  userLocationPositionReady = false,
  userLocationCompassHeadingDeg = null,
  userLocationStatusLines = [],
  wakeLockState = { supported: false, active: false },
  onToggleWakeLock = null,
  onMap = null,
  onRecenter = null,
  zoomDisabled = false,
  hideMobileStatus = false,
}: Record<string, any> = {}) {
  const { t } = useI18n();
  const {
    clientDeviceLayout,
    isMobile,
    sidebarOpen,
    mapZoom,
    mapFollowsAircraft,
    mapSettings,
    mapSettingsDevice,
    saveMapSettings,
    setMapZoom,
    toggleSidebar,
  } = useExplorerUi();

  const toolbar = (
    <MapControlBar
      surface={surface}
      menuPlacement={isMobile ? "top" : "bottom"}
      activeZoom={mapZoom}
      zoomActive={mapFollowsAircraft}
      zoomDisabled={zoomDisabled}
      traceViewItems={traceViewItems}
      mapSettings={mapSettings}
      mapSettingsDevice={mapSettingsDevice}
      mobileLayout={isMobile}
      onSaveMapSettings={saveMapSettings}
      userLocationActive={userLocationActive}
      userLocationPending={userLocationPending}
      userLocationNotice={userLocationNotice}
      userLocationPermissionDenied={userLocationPermissionDenied}
      onRequestUserLocationPermission={onRequestUserLocationPermission}
      userLocationPositionReady={userLocationPositionReady}
      userLocationCompassHeadingDeg={userLocationCompassHeadingDeg}
      showSidebarToggle={surface === "map"}
      sidebarOpen={sidebarOpen}
      showMapButton={surface === "sidebar"}
      wakeLockActive={wakeLockState.active}
      wakeLockSupported={wakeLockState.supported}
      onZoom={setMapZoom}
      onToggleSidebar={toggleSidebar}
      onMap={onMap}
      onRecenter={onRecenter}
      onToggleWakeLock={onToggleWakeLock}
    />
  );

  if (surface === "sidebar") return toolbar;

  return (
    <>
      {!isMobile && !clientDeviceLayout?.useDesktopMobileLandscapeLayout ? (
        <div
          className="airport-sidebar-reopen-trigger"
          data-visible={!sidebarOpen ? "true" : "false"}
          aria-hidden={sidebarOpen}
        >
          <Button
            icon={<MapControlIcon iconKey="panelsTopLeft" />}
            aria-label={t("map.openDetails")}
            title={t("map.openDetails")}
            tabIndex={sidebarOpen ? -1 : 0}
            onClick={toggleSidebar}
          />
        </div>
      ) : null}

      <div
        className={`airport-map-menu ${
          isMobile ? "airport-map-menu--mobile" : "airport-map-menu--desktop"
        }`}
      >
        {toolbar}

        {!(isMobile && hideMobileStatus) ? (
          <MobileMapSourceStatus
            feedSource={feedSource}
            feedStatus={feedStatus}
            lastUpdated={lastUpdated}
            loadingStatus={loadingStatus}
            realtimeStatus={realtimeStatus}
            statusLines={userLocationStatusLines}
            wakeLockActive={wakeLockState.active}
          />
        ) : null}
      </div>
    </>
  );
}
