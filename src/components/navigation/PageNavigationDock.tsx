import { memo, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { GitBranch, History, Home, Info } from "lucide-react";
import { Toolbar } from "glisse";
import LanguageSwitch from "@/components/app-shell/LanguageSwitch";
import ThemeToggle from "@/components/app-shell/ThemeToggle";
import { buildPageNavigationHref } from "@/features/app-shell/navigationModel";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useThemePreference } from "@/features/app-shell/useThemePreference";

const PAGE_ITEMS = [
  { href: "/", labelKey: "nav.homePage", Icon: Home },
  { href: "/about", labelKey: "nav.about", Icon: Info },
  { href: "/mechanism", labelKey: "nav.mechanism", Icon: GitBranch },
  { href: "/changelog", labelKey: "nav.changelog", Icon: History },
] as const;

function resolveActiveHref(pathname: string) {
  const segment = String(pathname || "").split("/").filter(Boolean)[0] || "";
  if (segment === "about") return "/about";
  if (segment === "mechanism") return "/mechanism";
  if (segment === "changelog") return "/changelog";
  return "/";
}

function PageNavigationDock() {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const activeHref = resolveActiveHref(pathname);
  const {
    themePreference,
    themeTitle,
    themeIconKey,
    selectTheme,
  } = useThemePreference();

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

  const dock = (
    <nav className="page-nav-dock" aria-label={t("nav.homePage")}>
      <Toolbar
        aria-label={t("nav.homePage")}
        className="adsbao-glisse-toolbar page-nav-toolbar pointer-events-auto"
        items={toolbarItems}
      />
    </nav>
  );

  return portalTarget ? createPortal(dock, portalTarget) : dock;
}

export default memo(PageNavigationDock);
