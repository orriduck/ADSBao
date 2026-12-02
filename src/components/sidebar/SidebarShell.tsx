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
  surface?: "islands" | "sheet";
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
  surface = "islands",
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
  const isSheetSurface = surface === "sheet";
  const isMobileOverlay = !isSheetSurface && Boolean(onClose);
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
    isSheetSurface
      ? "sidebar-shell sidebar-shell--sheet flex h-full min-h-0 flex-col"
      : "sidebar-shell floating-islands-stack",
    variant === "airport" ? "airport-sidebar-panel" : "flight-sidebar-panel",
    isMobileOverlay
      ? variant === "airport"
        ? "airport-sidebar-panel--mobile"
        : "flight-sidebar-panel--mobile"
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={setScrollElement}
      className={panelClasses}
      data-surface={isSheetSurface ? "sheet" : undefined}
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
        <div
          className={
            isSheetSurface
              ? "sidebar-shell-body flex min-h-0 flex-1 flex-col gap-2.5"
              : "sidebar-shell-body floating-islands-stack"
          }
        >
          {header ? (
            <div
              className={
                isSheetSurface
                  ? "sidebar-shell-header flex-none"
                  : "sidebar-shell-header floating-islands-stack"
              }
            >
              {header}
            </div>
          ) : null}
          <div
            className={
              isSheetSurface
                ? "sidebar-shell-main flex min-h-0 flex-1 flex-col"
                : "sidebar-shell-main floating-islands-stack"
            }
          >
            {children}
          </div>
        </div>
      </SidebarScrollContext.Provider>
    </div>
  );
}
