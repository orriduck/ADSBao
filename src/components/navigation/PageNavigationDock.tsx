import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { GitBranch, Home, Info, Languages, Monitor, Moon, Sun } from "lucide-react";
import { TabBar, Toolbar, type TabBarItem } from "glisse";
import Dropdown, { type DropdownEntry } from "@/components/ui/dropdown/Dropdown";
import LanguageSwitch from "@/components/app-shell/LanguageSwitch";
import ThemeToggle from "@/components/app-shell/ThemeToggle";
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
  const [languageOpen, setLanguageOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);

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
    [activeHref, locale, navigate, selectTheme, t, themeIconKey, themePreference, themeTitle],
  );

  const mobileThemeMeta = useMemo(
    () =>
      MOBILE_THEME_ITEMS.find((item) => item.value === themePreference) ??
      MOBILE_THEME_ITEMS[2],
    [themePreference],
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
          checked: value === themePreference,
        };
      }),
    [t, themePreference],
  );

  const mobileTabItems = useMemo<TabBarItem[]>(() => {
    const ThemeIcon = mobileThemeMeta.Icon;
    return [
      ...PAGE_ITEMS.map((item) => {
        const Icon = item.Icon;
        return {
          value: item.href,
          label: t(item.labelKey),
          icon: <Icon strokeWidth={1.8} aria-hidden />,
        };
      }),
      {
        value: "language",
        label: locale === "zh-CN" ? "中文" : "EN",
        icon: <Languages strokeWidth={1.8} aria-hidden />,
      },
      {
        value: "theme",
        label: t(mobileThemeMeta.labelKey),
        icon: <ThemeIcon strokeWidth={1.8} aria-hidden />,
      },
    ];
  }, [locale, mobileThemeMeta, t]);

  const activeMobileTab = languageOpen
    ? "language"
    : themeOpen
      ? "theme"
      : activeHref;

  const getMobileTabAnchor = useCallback(
    (tabValue: string) => {
      if (!dockRef.current) return null;
      const tabs = dockRef.current.querySelectorAll<HTMLElement>(".lg-tab-labels .lg-tab");
      const idx = mobileTabItems.findIndex((item) => item.value === tabValue);
      return idx >= 0 ? (tabs[idx] ?? null) : null;
    },
    [mobileTabItems],
  );

  const handleMobileTabChange = useCallback(
    (value: string) => {
      if (value === "language") {
        setThemeOpen(false);
        setLanguageOpen((open) => !open);
        return;
      }
      if (value === "theme") {
        setLanguageOpen(false);
        setThemeOpen((open) => !open);
        return;
      }
      setLanguageOpen(false);
      setThemeOpen(false);
      navigate(buildPageNavigationHref(value, locale));
    },
    [locale, navigate],
  );

  const dock = (
    <nav className="page-nav-dock" aria-label={t("nav.homePage")}>
      {isMobile ? (
        <div ref={dockRef} className="relative inline-flex items-center pointer-events-auto">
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
            onSelect={selectTheme}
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
