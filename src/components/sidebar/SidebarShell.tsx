import { useState } from "react";
import type React from "react";
import { Home, Map } from "lucide-react";
import { Toolbar, type ToolbarItem } from "glisse";
import LanguageSwitch from "@/components/app-shell/LanguageSwitch";
import ThemeToggle from "@/components/app-shell/ThemeToggle";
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
  const {
    themePreference,
    themeTitle,
    themeIconKey,
    cycleTheme,
    selectTheme,
  } = useThemePreference();
  const isMobileOverlay = Boolean(onClose);
  const mapAction = onMap || onClose;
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
    "sidebar-shell flex flex-col bg-transparent",
    variant === "airport" ? "airport-sidebar-panel" : "flight-sidebar-panel",
    isMobileOverlay
      ? variant === "airport"
        ? "airport-sidebar-panel--mobile h-full"
        : "flight-sidebar-panel--mobile h-full"
      : "",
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
      ) : null}

      <SidebarScrollContext.Provider value={scrollElement}>
        <div className="sidebar-shell-body flex min-h-0 flex-1 flex-col overflow-visible">
          {header ? <div className="sidebar-shell-header flex-none">{header}</div> : null}
          <div className="sidebar-shell-main flex min-h-0 flex-1 flex-col overflow-visible">
            {children}
          </div>
        </div>
      </SidebarScrollContext.Provider>
    </div>
  );
}
