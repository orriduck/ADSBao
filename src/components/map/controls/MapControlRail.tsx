import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Home } from "lucide-react";
import { Toolbar, type ToolbarItem } from "glisse";
import Dropdown, { type DropdownEntry } from "@/components/ui/dropdown/Dropdown";
import { getThemeIconKey } from "@/features/app-shell/themePreference";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { buildPageNavigationHref } from "@/features/app-shell/navigationModel";
import LanguageSwitch from "@/components/app-shell/LanguageSwitch";
import ThemeToggle from "@/components/app-shell/ThemeToggle";
import { useAppRefreshToolbarItem } from "@/components/app-shell/AppRefreshButton";
import { MapControlIcon } from "./mapControlIcons";

const SETTINGS_ICON_KEY = "slidersHorizontal";

function MapControlRail({
  menuPlacement = "bottom",
  mobileLayout = false,
  traceItems = [],
  currentTheme,
  themeTitle,
  onSelectTheme,
  settingsOpen = false,
  showSidebarToggle = true,
  sidebarOpen = false,
  showMapButton = false,
  showZoom = true,
  showSettings = true,
  onToggleSidebar,
  onMap = null,
  onRecenter = null,
  onCycleTheme,
  onToggleSettings,
}: Record<string, any>) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const [zoomOpen, setZoomOpen] = useState(false);
  const railRef = useRef<HTMLDivElement>(null);
  const refreshItem = useAppRefreshToolbarItem();

  const hasMapMenuItems = Boolean(
    onRecenter ||
      showSettings ||
      traceItems.length > 0 ||
      (mobileLayout && !refreshItem.hasUpdate),
  );
  const mapMenuTitle = t("map.viewMenu");

  const handleGoHome = useCallback(() => {
    navigate(buildPageNavigationHref("/", locale));
  }, [locale, navigate]);

  const handleToggleZoom = useCallback(() => {
    setZoomOpen((value) => !value);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setZoomOpen(false);
    onToggleSettings?.();
  }, [onToggleSettings]);

  const navigationGroup = useMemo<ToolbarItem[]>(() => {
    const group: ToolbarItem[] = [
      {
        label: t("nav.homePage"),
        icon: <Home strokeWidth={1.8} aria-hidden />,
        onSelect: handleGoHome,
      },
    ];
    if (showSidebarToggle) {
      group.push({
        label: t("map.openDetails"),
        icon: <MapControlIcon iconKey="panelsTopLeft" />,
        pressed: Boolean(sidebarOpen),
        onSelect: () => onToggleSidebar?.(),
      });
    }
    if (showMapButton && onMap) {
      group.push({
        label: t("nav.map"),
        icon: <MapControlIcon iconKey="map" />,
        onSelect: () => onMap(),
      });
    }
    return group;
  }, [handleGoHome, onMap, onToggleSidebar, showMapButton, showSidebarToggle, sidebarOpen, t]);

  const toolsGroup = useMemo<ToolbarItem[]>(() => {
    const group: ToolbarItem[] = [];
    if (showZoom && hasMapMenuItems) {
      group.push({
        label: mapMenuTitle,
        icon: <MapControlIcon iconKey="map" />,
        pressed: zoomOpen || Boolean(settingsOpen),
        onSelect: handleToggleZoom,
      });
    } else if (showSettings) {
      group.push({
        label: t("map.settings"),
        icon: <MapControlIcon iconKey={SETTINGS_ICON_KEY} />,
        pressed: Boolean(settingsOpen),
        onSelect: handleOpenSettings,
      });
    }
    if (!mobileLayout || refreshItem.hasUpdate) {
      group.push(refreshItem);
    }
    return group;
  }, [
    handleOpenSettings,
    handleToggleZoom,
    hasMapMenuItems,
    mapMenuTitle,
    mobileLayout,
    refreshItem,
    settingsOpen,
    showSettings,
    showZoom,
    t,
    zoomOpen,
  ]);

  const toolbarItems = useMemo(
    () => [
      navigationGroup,
      toolsGroup,
      <LanguageSwitch key="language" menuAlign="right" />,
      <ThemeToggle
        key="theme"
        iconKey={getThemeIconKey(currentTheme)}
        preference={currentTheme}
        title={themeTitle}
        onClick={onCycleTheme}
        onSelectTheme={onSelectTheme}
        menuAlign="right"
      />,
    ],
    [currentTheme, navigationGroup, onCycleTheme, onSelectTheme, themeTitle, toolsGroup],
  );

  const mapMenuEntries = useMemo<DropdownEntry[]>(() => {
    const actions: DropdownEntry[] = [];
    if (onRecenter) {
      actions.push({
        id: "recenter",
        label: t("map.recenter"),
        textValue: t("map.recenter"),
        icon: <MapControlIcon iconKey="locateFixed" />,
      });
    }
    if (showSettings) {
      actions.push({
        id: "settings",
        label: t("map.settings"),
        textValue: t("map.settings"),
        icon: <MapControlIcon iconKey={SETTINGS_ICON_KEY} />,
        trailing: <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />,
      });
    }
    if (mobileLayout && !refreshItem.hasUpdate) {
      actions.push({
        id: "refresh",
        label: refreshItem.label,
        textValue: refreshItem.label,
        icon: refreshItem.icon,
      });
    }
    const traces: DropdownEntry[] = traceItems.map((item: any) => ({
      id: `trace:${item.id}`,
      label: item.label,
      textValue: String(item.label),
      icon: <MapControlIcon iconKey={item.iconKey} />,
      checked: Boolean(item.active),
      disabled: Boolean(item.disabled),
    }));
    return actions.length && traces.length
      ? [...actions, "separator", ...traces]
      : [...actions, ...traces];
  }, [mobileLayout, onRecenter, refreshItem, showSettings, t, traceItems]);

  const handleMapMenuSelect = (id: string) => {
    if (id === "recenter") onRecenter?.();
    else if (id === "settings") onToggleSettings?.();
    else if (id === "refresh") refreshItem.onSelect();
    else {
      const trace = traceItems.find((item: any) => `trace:${item.id}` === id);
      trace?.onSelect?.();
    }
  };

  const getMapMenuAnchor = useCallback(
    () =>
      railRef.current?.querySelector<HTMLElement>(
        `.lg-toolbar-item[aria-label="${CSS.escape(mapMenuTitle)}"]`,
      ) ?? null,
    [mapMenuTitle],
  );

  return (
    <div ref={railRef} className="map-control-rail-wrap relative inline-flex items-center pointer-events-auto">
      {showZoom && hasMapMenuItems ? (
        <Dropdown
          mode="action"
          label={mapMenuTitle}
          items={mapMenuEntries}
          onSelect={handleMapMenuSelect}
          open={zoomOpen}
          onOpenChange={setZoomOpen}
          getAnchor={getMapMenuAnchor}
          align={menuPlacement === "bottom" ? "end" : "start"}
          prefer={menuPlacement === "bottom" ? "bottom" : "top"}
          minWidth={224}
        />
      ) : null}

      <Toolbar
        aria-label={t("nav.homePage")}
        className="adsbao-glisse-toolbar map-control-toolbar"
        items={toolbarItems}
      />
    </div>
  );
}

export default memo(MapControlRail);
