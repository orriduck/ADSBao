import { useState } from "react";
import type React from "react";
import { Home, Map, PanelLeftClose } from "lucide-react";
import { Toolbar, type ToolbarItem } from "glisse";
import LanguageSwitch from "@/components/app-shell/LanguageSwitch";
import ThemeToggle from "@/components/app-shell/ThemeToggle";
import AppToolbarBrand from "@/components/brand/AppToolbarBrand";
import { useOptionalExplorerUi } from "@/components/explorer/ExplorerUiContext";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useThemePreference } from "@/features/app-shell/useThemePreference";
import { SidebarScrollContext } from "./SidebarScrollContext";

type SidebarShellProps = {
  onBack: () => void;
  onMap?: (() => void) | null;
  onClose?: (() => void) | null;
  header?: React.ReactNode;
  children?: React.ReactNode;
  variant?: "airport" | "flight" | string;
  feedSource?: string;
  feedStatus?: string;
  lastUpdated?: unknown;
  loadingStatus?: string;
  mobileToolbar?: React.ReactNode;
};

// Shared chrome for the airport + flight sidebars. Handles:
//   - The outer panel container + responsive overlay variant.
//   - One scroll owner for the whole sidebar content.
//
// Pages provide their identity content via `header` and the scrollable
// content (typically the AircraftTable) via `children`.
export default function SidebarShell({
  onBack,
  onMap = null,
  onClose = null,
  header,
  children,
  variant = "airport",
  mobileToolbar = null,
}: SidebarShellProps) {
  const { t } = useI18n();
  const explorerUi = useOptionalExplorerUi();
  const {
    themePreference,
    themeTitle,
    themeIconKey,
    cycleTheme,
    selectTheme,
  } = useThemePreference();
  const isMobileOverlay = Boolean(onClose);
  const mapAction = onMap || onClose;
  // Publish the mounted element itself rather than a stable ref object. A ref's
  // `.current` changing does not notify context consumers, which let the nearby
  // virtualizer occasionally initialize before its shared scroll owner existed.
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null,
  );

  const fallbackMobileItems: ToolbarItem[] = [
    {
      label: t("nav.homePage"),
      icon: <Home strokeWidth={1.8} aria-hidden />,
      onSelect: onBack,
    },
    ...(mapAction
      ? [
          {
            label: t("nav.map"),
            icon: <Map strokeWidth={1.8} aria-hidden />,
            onSelect: mapAction,
          },
        ]
      : []),
  ];

  const panelClasses = [
    "sidebar-shell flex h-full flex-col border-r border-atc-line-strong bg-transparent",
    variant === "airport" ? "airport-sidebar-panel" : "flight-sidebar-panel",
    isMobileOverlay
      ? variant === "airport"
        ? "airport-sidebar-panel--mobile"
        : "flight-sidebar-panel--mobile"
      : "",
    // The panel is the single scroll owner: the brand row pins via
    // `position: sticky` while the identity, hero, filters, and nearby list
    // scroll together as one region below it. The nearby list still windows —
    // it virtualizes against THIS scroll element via a scroll-margin offset
    // (see VirtualNearbyList) instead of owning a nested scroll container.
    "min-h-0 overflow-y-auto",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={setScrollElement}
      className={panelClasses}
      data-mobile-overlay={isMobileOverlay ? "true" : undefined}
    >
      {isMobileOverlay ? (
        <div className="sidebar-top-dock">
          {mobileToolbar || (
            <Toolbar
              aria-label={t("nav.home")}
              className="pointer-events-auto"
              items={[fallbackMobileItems]}
            >
              <LanguageSwitch menuPlacement="top" menuAlign="center" />
              <ThemeToggle
                iconKey={themeIconKey}
                preference={themePreference}
                title={themeTitle}
                onClick={cycleTheme}
                onSelectTheme={selectTheme}
                menuPlacement="top"
                menuAlign="center"
              />
            </Toolbar>
          )}
        </div>
      ) : (
        <div className="sidebar-desktop-topbar">
          <div className="sidebar-desktop-topbar__brand">
            <AppToolbarBrand className="sidebar-desktop-topbar__logo" />
            <span className="sidebar-desktop-topbar__wordmark notranslate" translate="no">
              ADSBao
            </span>
          </div>
          {explorerUi?.toggleSidebar ? (
            <button
              type="button"
              className="sidebar-desktop-topbar__collapse"
              onClick={explorerUi.toggleSidebar}
              aria-label={t("map.openDetails")}
              title={t("map.openDetails")}
            >
              <PanelLeftClose size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      )}

      <SidebarScrollContext.Provider value={scrollElement}>
        <div className="sidebar-shell-body flex min-h-0 flex-1 flex-col overflow-visible">
          {header ? <div className="flex-none">{header}</div> : null}
          <div className="sidebar-shell-main flex min-h-0 flex-1 flex-col overflow-visible">
            {children}
          </div>
        </div>
      </SidebarScrollContext.Provider>
    </div>
  );
}
