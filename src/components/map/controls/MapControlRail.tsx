import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, Home } from "lucide-react";
import { Glass, Slider, Toolbar, type ToolbarItem } from "glisse";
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
  activeZoom = 10,
  zoomMin = 10,
  zoomMax = 15,
  zoomDisabled = false,
  zoomAdjustmentDisabled = false,
  onZoom,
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

  const currentZoom = Math.max(
    zoomMin,
    Math.min(zoomMax, Math.round(Number(activeZoom)) || zoomMin),
  );
  const zoomTitle = t("map.viewMenuTitle", { label: `${currentZoom}x` });

  useEffect(() => {
    if (!zoomOpen) return undefined;
    const handleDocClick = (event: MouseEvent) => {
      if (!railRef.current?.contains(event.target as Node)) {
        setZoomOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setZoomOpen(false);
    };
    document.addEventListener("mousedown", handleDocClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleDocClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [zoomOpen]);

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
    if (showZoom) {
      group.push({
        label: zoomTitle,
        icon: <MapControlIcon iconKey="map" />,
        disabled: Boolean(zoomDisabled) && !showSettings && !onRecenter,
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
    mobileLayout,
    onRecenter,
    refreshItem,
    settingsOpen,
    showSettings,
    showZoom,
    t,
    zoomDisabled,
    zoomOpen,
    zoomTitle,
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

  const popoverPlacementClass =
    menuPlacement === "bottom"
      ? "top-full mt-2.5 right-0"
      : "bottom-full mb-2.5 left-1/2 -translate-x-1/2";

  return (
    <div ref={railRef} className="map-control-rail-wrap relative inline-flex items-center pointer-events-auto">
      {showZoom && zoomOpen ? (
        <Glass
          variant="regular"
          role="group"
          aria-label={t("map.viewMenu")}
          data-placement={menuPlacement}
          className={`adsbao-zoom-popover absolute z-dropdown ${popoverPlacementClass}`}
        >
          <div className="adsbao-zoom-popover__zoom-block">
            <div className="adsbao-zoom-popover__header">
              <span className="adsbao-zoom-popover__title">{t("map.viewMenu")}</span>
              <span className="adsbao-zoom-popover__value">{currentZoom}x</span>
            </div>
            <div className="adsbao-zoom-popover__slider-row">
              <span className="adsbao-zoom-popover__tick">{zoomMin}x</span>
              <div className="min-w-0 flex-1">
                <Slider
                  aria-label={t("map.viewMenu")}
                  min={zoomMin}
                  max={zoomMax}
                  step={1}
                  value={currentZoom}
                  disabled={Boolean(zoomDisabled || zoomAdjustmentDisabled)}
                  onValueChange={(nextValue) => {
                    if (!zoomAdjustmentDisabled) {
                      onZoom?.(Number(nextValue));
                    }
                  }}
                />
              </div>
              <span className="adsbao-zoom-popover__tick">{zoomMax}x</span>
            </div>
          </div>

          {(onRecenter || showSettings || (mobileLayout && !refreshItem.hasUpdate)) ? (
            <div className="adsbao-zoom-popover__section">
              {onRecenter ? (
                <button
                  type="button"
                  className="adsbao-zoom-popover__item"
                  onClick={() => {
                    onRecenter();
                    setZoomOpen(false);
                  }}
                >
                  <span className="adsbao-zoom-popover__item-icon">
                    <MapControlIcon iconKey="locateFixed" />
                  </span>
                  <span className="adsbao-zoom-popover__item-label">
                    {t("map.recenter")}
                  </span>
                </button>
              ) : null}
              {showSettings ? (
                <button
                  type="button"
                  className="adsbao-zoom-popover__item"
                  onClick={handleOpenSettings}
                >
                  <span className="adsbao-zoom-popover__item-icon">
                    <MapControlIcon iconKey={SETTINGS_ICON_KEY} />
                  </span>
                  <span className="adsbao-zoom-popover__item-label">
                    {t("map.settings")}
                  </span>
                  <ChevronRight
                    size={14}
                    strokeWidth={2}
                    className="adsbao-zoom-popover__item-chevron"
                    aria-hidden="true"
                  />
                </button>
              ) : null}
              {mobileLayout && !refreshItem.hasUpdate ? (
                <button
                  type="button"
                  className="adsbao-zoom-popover__item"
                  onClick={() => {
                    setZoomOpen(false);
                    refreshItem.onSelect();
                  }}
                >
                  <span className="adsbao-zoom-popover__item-icon">
                    {refreshItem.icon}
                  </span>
                  <span className="adsbao-zoom-popover__item-label">
                    {refreshItem.label}
                  </span>
                </button>
              ) : null}
            </div>
          ) : null}

          {traceItems.length > 0 ? (
            <div className="adsbao-zoom-popover__section">
              {traceItems.map((item: any) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={Boolean(item.active)}
                  disabled={Boolean(item.disabled)}
                  onClick={() => {
                    item.onSelect?.();
                    setZoomOpen(false);
                  }}
                  className="adsbao-zoom-popover__item"
                  data-active={item.active ? "true" : undefined}
                >
                  <span className="adsbao-zoom-popover__item-icon">
                    <MapControlIcon iconKey={item.iconKey} />
                  </span>
                  <span className="adsbao-zoom-popover__item-label">
                    {item.label}
                  </span>
                  {item.active ? (
                    <Check className="adsbao-zoom-popover__item-check" size={14} strokeWidth={2.2} aria-hidden="true" />
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
        </Glass>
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
