import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { GitBranch, Home, Info, Monitor, Moon, SlidersHorizontal, Sun } from "lucide-react";
import { TabBar, Toolbar, type TabBarItem } from "glisse";
import Dropdown, { type DropdownEntry } from "@/components/ui/dropdown/Dropdown";
import LanguageSwitch from "@/components/app-shell/LanguageSwitch";
import ThemeToggle from "@/components/app-shell/ThemeToggle";
import { useAppRefreshToolbarItem } from "@/components/app-shell/AppRefreshButton";
import { buildPageNavigationHref } from "@/models/app/navigationModel";
import { getLocaleMenuItems } from "@/models/app/i18nModel";
import { useClientDeviceProfile } from "@/hooks/useClientDeviceProfile";
import { useI18n } from "@/hooks/useI18n";
import { useThemePreference } from "@/hooks/useThemePreference";

const PAGE_ITEMS = [
  { href: "/", labelKey: "nav.homePage", Icon: Home },
  { href: "/about", labelKey: "nav.about", Icon: Info },
  { href: "/mechanism", labelKey: "nav.mechanism", Icon: GitBranch },
] as const;

const MOBILE_THEME_ITEMS = [
  { value: "light", labelKey: "ui.themeLight", Icon: Sun },
  { value: "dark", labelKey: "ui.themeDark", Icon: Moon },
  { value: "system", labelKey: "ui.themeSystem", Icon: Monitor },
] as const;

function resolveActiveHref(pathname: string) {
  const segment = String(pathname || "").split("/").filter(Boolean)[0] || "";
  if (segment === "about") return "/about";
  if (segment === "mechanism") return "/mechanism";
  return "/";
}

function PageNavigationDock() {
  const { locale, setLocale, t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const clientDeviceProfile = useClientDeviceProfile();
  const isMobile =
    (clientDeviceProfile.viewport?.width ?? 1024) < 768 ||
    clientDeviceProfile.isMobileDevice;
  const activeHref = resolveActiveHref(pathname);
  const {
    themePreference,
    themeTitle,
    themeIconKey,
    selectTheme,
  } = useThemePreference();

  const dockRef = useRef<HTMLDivElement>(null);
  const [displayOpen, setDisplayOpen] = useState(false);
  const refreshItem = useAppRefreshToolbarItem();

  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (typeof document === "undefined") return;
    setPortalTarget(document.body);
  }, []);

  const toolbarItems = useMemo(
    () => [
      PAGE_ITEMS.map((item) => {
        const Icon = item.Icon;
        const active = item.href === activeHref;
        const label = t(item.labelKey);
        return {
          label,
          icon: <Icon strokeWidth={1.8} aria-hidden />,
          pressed: active,
          onSelect: () =>
            navigate(buildPageNavigationHref(item.href, locale)),
        };
      }),
      ...(refreshItem.hasUpdate ? [[refreshItem]] : []),
      <LanguageSwitch key="language" menuAlign="right" />,
      <ThemeToggle
        key="theme"
        iconKey={themeIconKey}
        preference={themePreference}
        title={themeTitle}
        onSelectTheme={selectTheme}
        menuAlign="right"
      />,
    ],
    [activeHref, locale, navigate, refreshItem, selectTheme, t, themeIconKey, themePreference, themeTitle],
  );

  const displayMenuEntries = useMemo<DropdownEntry[]>(() => {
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
          checked: value === themePreference,
        };
      },
    );
    const refreshEntry: DropdownEntry = {
      id: "refresh",
      label: refreshItem.label,
      textValue: refreshItem.label,
      icon: refreshItem.icon,
    };
    return [refreshEntry, "separator", ...localeEntries, "separator", ...themeEntries];
  }, [locale, refreshItem.icon, refreshItem.label, t, themePreference]);

  const handleDisplayMenuSelect = useCallback(
    (id: string) => {
      if (id === "refresh") refreshItem.onSelect();
      else if (id.startsWith("locale:")) setLocale(id.slice("locale:".length));
      else if (id.startsWith("theme:")) selectTheme(id.slice("theme:".length));
    },
    [refreshItem, selectTheme, setLocale],
  );

  const mobileTabItems = useMemo<TabBarItem[]>(() => {
    const items: TabBarItem[] = [
      ...PAGE_ITEMS.map((item) => {
        const Icon = item.Icon;
        return {
          value: item.href,
          label: <span className="sr-only">{t(item.labelKey)}</span>,
          icon: <Icon strokeWidth={1.8} aria-hidden />,
        };
      }),
      {
        value: "display",
        label: <span className="sr-only">{t("map.settings")}</span>,
        icon: <SlidersHorizontal strokeWidth={1.8} aria-hidden />,
      },
    ];
    if (refreshItem.hasUpdate) {
      items.push({
        value: "refresh",
        label: <span className="sr-only">{refreshItem.label}</span>,
        icon: refreshItem.icon,
      });
    }
    return items;
  }, [refreshItem.hasUpdate, refreshItem.icon, refreshItem.label, t]);

  const activeMobileTab = displayOpen ? "display" : activeHref;

  const getDisplayTabAnchor = useCallback(() => {
    if (!dockRef.current) return null;
    const tabs = dockRef.current.querySelectorAll<HTMLElement>(".lg-tab-labels .lg-tab");
    const idx = mobileTabItems.findIndex((item) => item.value === "display");
    return idx >= 0 ? (tabs[idx] ?? null) : null;
  }, [mobileTabItems]);

  const handleMobileTabChange = useCallback(
    (value: string) => {
      if (value === "refresh") {
        setDisplayOpen(false);
        refreshItem.onSelect();
        return;
      }
      if (value === "display") {
        setDisplayOpen((open) => !open);
        return;
      }
      setDisplayOpen(false);
      navigate(buildPageNavigationHref(value, locale));
    },
    [locale, navigate, refreshItem],
  );

  const dock = (
    <nav className="page-nav-dock" aria-label={t("nav.homePage")}>
      {isMobile ? (
        <div ref={dockRef} className="relative inline-flex items-center pointer-events-auto">
          <Dropdown
            mode="action"
            label={t("map.settings")}
            items={displayMenuEntries}
            onSelect={handleDisplayMenuSelect}
            open={displayOpen}
            onOpenChange={setDisplayOpen}
            getAnchor={getDisplayTabAnchor}
            align="end"
            prefer="top"
            minWidth={248}
            maxHeight={420}
          />
          <TabBar
            aria-label={t("nav.homePage")}
            className="adsbao-glisse-tab-bar"
            items={mobileTabItems}
            value={activeMobileTab}
            onValueChange={handleMobileTabChange}
          />
        </div>
      ) : (
        <Toolbar
          aria-label={t("nav.homePage")}
          className="adsbao-glisse-toolbar page-nav-toolbar pointer-events-auto"
          items={toolbarItems}
        />
      )}
    </nav>
  );

  return portalTarget ? createPortal(dock, portalTarget) : dock;
}

export default memo(PageNavigationDock);
