import { memo, useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Home, Languages, Monitor, Moon, Sun } from "lucide-react";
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
  const [languageOpen, setLanguageOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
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

  const mobileThemeMeta = useMemo(
    () =>
      MOBILE_THEME_ITEMS.find((item) => item.value === currentTheme) ??
      MOBILE_THEME_ITEMS[2],
    [currentTheme],
  );

  const mobileLocaleEntries = useMemo<DropdownEntry[]>(
    () =>
      getLocaleMenuItems().map((item) => ({
        id: item.locale,
        label: item.label,
        textValue: item.label,
        checked: item.locale === locale,
      })),
    [locale],
  );

  const mobileThemeEntries = useMemo<DropdownEntry[]>(
    () =>
      MOBILE_THEME_ITEMS.map(({ value, labelKey, Icon }) => {
        const label = t(labelKey);
        return {
          id: value,
          label,
          textValue: label,
          icon: <Icon size={15} strokeWidth={1.8} aria-hidden="true" />,
          checked: value === currentTheme,
        };
      }),
    [currentTheme, t],
  );

  const mobileTabItems = useMemo<TabBarItem[]>(() => {
    const ThemeIcon = mobileThemeMeta.Icon;
    const items: TabBarItem[] = [
      {
        value: "home",
        label: t("nav.homePage"),
        icon: <Home strokeWidth={1.8} aria-hidden />,
      },
    ];
    if (showSidebarToggle) {
      items.push({
        value: "details",
        label: t("nav.details"),
        icon: <MapControlIcon iconKey="detailCards" />,
      });
    }
    if ((showZoom && hasMapMenuItems) || (showMapButton && onMap)) {
      items.push({
        value: "map",
        label: t("nav.map"),
        icon: <MapControlIcon iconKey="map" />,
      });
    } else if (showSettings) {
      items.push({
        value: "settings",
        label: t("map.settings"),
        icon: <MapControlIcon iconKey={SETTINGS_ICON_KEY} />,
      });
    }
    items.push({
      value: "language",
      label: locale === "zh-CN" ? "中文" : "EN",
      icon: <Languages strokeWidth={1.8} aria-hidden />,
    });
    items.push({
      value: "theme",
      label: t(mobileThemeMeta.labelKey),
      icon: <ThemeIcon strokeWidth={1.8} aria-hidden />,
    });
    return items;
  }, [
    hasMapMenuItems,
    locale,
    mobileThemeMeta,
    onMap,
    showMapButton,
    showSettings,
    showSidebarToggle,
    showZoom,
    t,
  ]);

  const activeMobileTab = useMemo(() => {
    if (languageOpen) return "language";
    if (themeOpen) return "theme";
    if (sidebarOpen && showSidebarToggle) return "details";
    if (settingsOpen && !hasMapMenuItems && showSettings) return "settings";
    if ((showZoom && hasMapMenuItems) || (showMapButton && onMap)) return "map";
    return "home";
  }, [
    hasMapMenuItems,
    languageOpen,
    onMap,
    settingsOpen,
    showMapButton,
    showSettings,
    showSidebarToggle,
    showZoom,
    sidebarOpen,
    themeOpen,
  ]);

  const handleMobileTabChange = useCallback(
    (value: string) => {
      if (value === "home") {
        setZoomOpen(false);
        setLanguageOpen(false);
        setThemeOpen(false);
        handleGoHome();
        return;
      }
      if (value === "details") {
        setZoomOpen(false);
        setLanguageOpen(false);
        setThemeOpen(false);
        onToggleSidebar?.();
        return;
      }
      if (value === "settings") {
        setLanguageOpen(false);
        setThemeOpen(false);
        handleOpenSettings();
        return;
      }
      if (value === "language") {
        setZoomOpen(false);
        setThemeOpen(false);
        setLanguageOpen((open) => !open);
        return;
      }
      if (value === "theme") {
        setZoomOpen(false);
        setLanguageOpen(false);
        setThemeOpen((open) => !open);
        return;
      }
      if (value === "map") {
        setLanguageOpen(false);
        setThemeOpen(false);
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
          align={menuPlacement === "bottom" ? "end" : "center"}
          prefer={menuPlacement === "bottom" ? "bottom" : "top"}
          minWidth={224}
        />
      ) : null}

      {mobileLayout ? (
        <>
          <Dropdown
            mode="single"
            label={t("language.selectAria")}
            items={mobileLocaleEntries}
            onSelect={setLocale}
            open={languageOpen}
            onOpenChange={setLanguageOpen}
            getAnchor={() => getMobileTabAnchor("language")}
            align="end"
            prefer="top"
            minWidth={168}
          />
          <Dropdown
            mode="single"
            label={themeTitle || t(mobileThemeMeta.labelKey)}
            items={mobileThemeEntries}
            onSelect={(value) => onSelectTheme?.(value)}
            open={themeOpen}
            onOpenChange={setThemeOpen}
            getAnchor={() => getMobileTabAnchor("theme")}
            align="end"
            prefer="top"
            minWidth={168}
          />
          <TabBar
            aria-label={t("nav.homePage")}
            className="adsbao-glisse-tab-bar"
            items={mobileTabItems}
            value={activeMobileTab}
            onValueChange={handleMobileTabChange}
          />
        </>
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
