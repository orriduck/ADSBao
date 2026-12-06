import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Home, Monitor, Moon, Sun } from "lucide-react";
import { TabBar, Toolbar, type TabBarItem, type ToolbarItem } from "glisse";
import Dropdown, { type DropdownEntry } from "@/components/ui/dropdown/Dropdown";
import { getThemeIconKey } from "@/models/app/themePreference";
import { getLocaleMenuItems } from "@/models/app/i18nModel";
import { useI18n } from "@/hooks/useI18n";
import { buildPageNavigationHref } from "@/models/app/navigationModel";
import LanguageSwitch from "@/components/app-shell/LanguageSwitch";
import ThemeToggle from "@/components/app-shell/ThemeToggle";
import { useAppRefreshToolbarItem } from "@/components/app-shell/AppRefreshButton";
import { MapControlIcon } from "./mapControlIcons";

const SETTINGS_ICON_KEY = "slidersHorizontal";
const MOBILE_THEME_ITEMS = [
  { value: "light", labelKey: "ui.themeLight", Icon: Sun },
  { value: "dark", labelKey: "ui.themeDark", Icon: Moon },
  { value: "system", labelKey: "ui.themeSystem", Icon: Monitor },
] as const;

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
  const { locale, setLocale, t } = useI18n();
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
        icon: <MapControlIcon iconKey="detailCards" />,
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
    const entries: DropdownEntry[] =
      actions.length && traces.length
        ? [...actions, "separator", ...traces]
        : [...actions, ...traces];

    if (mobileLayout) {
      const localeEntries: DropdownEntry[] = getLocaleMenuItems().map((item) => ({
        id: `locale:${item.locale}`,
        label: item.label,
        textValue: item.label,
        checked: item.locale === locale,
      }));
      const themeEntries: DropdownEntry[] = MOBILE_THEME_ITEMS.map(
        ({ value, labelKey, Icon }) => {
          const label = t(labelKey);
          return {
            id: `theme:${value}`,
            label,
            textValue: label,
            icon: <Icon size={15} strokeWidth={1.8} aria-hidden="true" />,
            checked: value === currentTheme,
          };
        },
      );
      if (entries.length) entries.push("separator");
      entries.push(...localeEntries, "separator", ...themeEntries);
    }

    return entries;
  }, [currentTheme, locale, mobileLayout, onRecenter, refreshItem, showSettings, t, traceItems]);

  const handleMapMenuSelect = (id: string) => {
    if (id === "recenter") onRecenter?.();
    else if (id === "settings") onToggleSettings?.();
    else if (id === "refresh") refreshItem.onSelect();
    else if (id.startsWith("locale:")) setLocale(id.slice("locale:".length));
    else if (id.startsWith("theme:")) onSelectTheme?.(id.slice("theme:".length));
    else {
      const trace = traceItems.find((item: any) => `trace:${item.id}` === id);
      trace?.onSelect?.();
    }
  };

  const mobileTabItems = useMemo<TabBarItem[]>(() => {
    const items: TabBarItem[] = [
      {
        value: "home",
        label: <span className="sr-only">{t("nav.homePage")}</span>,
        icon: <Home strokeWidth={1.8} aria-hidden />,
      },
    ];
    if (showSidebarToggle) {
      items.push({
        value: "details",
        label: <span className="sr-only">{t("nav.details")}</span>,
        icon: <MapControlIcon iconKey="detailCards" />,
      });
    }
    if ((showZoom && hasMapMenuItems) || (showMapButton && onMap)) {
      items.push({
        value: "map",
        label: <span className="sr-only">{t("nav.map")}</span>,
        icon: <MapControlIcon iconKey="map" />,
      });
    } else if (showSettings) {
      items.push({
        value: "settings",
        label: <span className="sr-only">{t("map.settings")}</span>,
        icon: <MapControlIcon iconKey={SETTINGS_ICON_KEY} />,
      });
    }
    if (refreshItem.hasUpdate) {
      items.push({
        value: "refresh",
        label: <span className="sr-only">{refreshItem.label}</span>,
        icon: refreshItem.icon,
      });
    }
    return items;
  }, [
    hasMapMenuItems,
    onMap,
    refreshItem.hasUpdate,
    refreshItem.icon,
    refreshItem.label,
    showMapButton,
    showSettings,
    showSidebarToggle,
    showZoom,
    t,
  ]);

  const activeMobileTab = useMemo(() => {
    if (sidebarOpen && showSidebarToggle) return "details";
    if (settingsOpen && !hasMapMenuItems && showSettings) return "settings";
    if ((showZoom && hasMapMenuItems) || (showMapButton && onMap)) return "map";
    return "home";
  }, [
    hasMapMenuItems,
    onMap,
    settingsOpen,
    showMapButton,
    showSettings,
    showSidebarToggle,
    showZoom,
    sidebarOpen,
  ]);

  const handleMobileTabChange = useCallback(
    (value: string) => {
      if (value === "home") {
        setZoomOpen(false);
        handleGoHome();
        return;
      }
      if (value === "details") {
        setZoomOpen(false);
        onToggleSidebar?.();
        return;
      }
      if (value === "settings") {
        handleOpenSettings();
        return;
      }
      if (value === "refresh") {
        setZoomOpen(false);
        refreshItem.onSelect();
        return;
      }
      if (value === "map") {
        if (sidebarOpen && showSidebarToggle) {
          onToggleSidebar?.();
          return;
        }
        if (showMapButton && onMap) {
          onMap();
          return;
        }
        if (showZoom && hasMapMenuItems) {
          handleToggleZoom();
        }
      }
    },
    [
      handleGoHome,
      handleOpenSettings,
      handleToggleZoom,
      hasMapMenuItems,
      onMap,
      onToggleSidebar,
      refreshItem,
      showMapButton,
      showSidebarToggle,
      showZoom,
      sidebarOpen,
    ],
  );

  const getMobileTabAnchor = useCallback(
    (tabValue: string) => {
      if (!railRef.current) return null;
      const tabs = railRef.current.querySelectorAll<HTMLElement>(".lg-tab-labels .lg-tab");
      const idx = mobileTabItems.findIndex((item) => item.value === tabValue);
      return idx >= 0 ? (tabs[idx] ?? null) : null;
    },
    [mobileTabItems],
  );

  const getMapMenuAnchor = useCallback(() => {
    if (!railRef.current) return null;
    if (mobileLayout) return getMobileTabAnchor("map");
    return (
      railRef.current.querySelector<HTMLElement>(
        `.lg-toolbar-item[aria-label="${CSS.escape(mapMenuTitle)}"]`,
      ) ?? null
    );
  }, [getMobileTabAnchor, mapMenuTitle, mobileLayout]);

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
          align="end"
          prefer={menuPlacement === "bottom" ? "bottom" : "top"}
          minWidth={mobileLayout ? 268 : 244}
          maxHeight={480}
        />
      ) : null}

      {mobileLayout ? (
        <TabBar
          aria-label={t("nav.homePage")}
          className="adsbao-glisse-tab-bar"
          items={mobileTabItems}
          value={activeMobileTab}
          onValueChange={handleMobileTabChange}
        />
      ) : (
        <Toolbar
          aria-label={t("nav.homePage")}
          className="adsbao-glisse-toolbar map-control-toolbar"
          items={toolbarItems}
        />
      )}
    </div>
  );
}

export default memo(MapControlRail);
