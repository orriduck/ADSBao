import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useLocation } from "react-router-dom";
import BrandLogo from "@/components/brand/BrandLogo";
import PageNavigationDock from "@/components/navigation/PageNavigationDock";
import {
  ADSBAO_LATEST_CHANGELOG_VERSION,
  CHANGELOG_TOTAL_COUNT,
} from "@/config/changelog";
import { SITE_DESCRIPTION } from "@/config/site";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { resolveClientDeviceLayoutProfile } from "@/features/app-shell/device/clientDeviceModel";
import { useClientDeviceProfile } from "@/features/app-shell/device/useClientDeviceProfile";
import { scheduleViewportScrollReset } from "@/features/app-shell/viewportScroll";
import PageMotionGrid from "@/components/app-shell/PageMotionGrid";

type DitherPageShellProps = {
  className?: string;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
};

export default function DitherPageShell({
  className = "",
  title = undefined,
  description = undefined,
  children,
}: DitherPageShellProps) {
  const { locale, t } = useI18n();
  const { pathname } = useLocation();
  const clientDeviceProfile = useClientDeviceProfile({
    includeSafeAreaInsets: true,
  });
  const clientDeviceLayout = resolveClientDeviceLayoutProfile({
    profile: clientDeviceProfile,
  });
  const shellStyle =
    clientDeviceLayout.safeAreaCssVariables as CSSProperties | undefined;
  const routeChrome = resolveRouteChrome(pathname, t);
  const routeKey = `${routeChrome.key}:${locale}`;
  const shellRef = useRef<HTMLDivElement | null>(null);
  const viewportHeight = clientDeviceProfile.viewport?.height ?? 0;

  useEffect(() => {
    return scheduleViewportScrollReset(() => shellRef.current);
  }, [clientDeviceLayout.orientation, routeKey, shellRef, viewportHeight]);

  const resolvedTitle = title ?? routeChrome.title;
  const resolvedDescription =
    description === undefined
      ? routeChrome.description
      : description === SITE_DESCRIPTION
        ? t("app.siteDescription")
        : description;
  const resolvedClassName = [routeChrome.className, className]
    .filter(Boolean)
    .join(" ");
  const hasDescription =
    typeof resolvedDescription === "string"
      ? resolvedDescription.trim().length > 0
      : Boolean(resolvedDescription);
  const isHomeRoute = routeChrome.key === "home" && title === undefined;
  const isPlaneHunter = resolvedClassName.includes("plane-hunter-shell");

  if (isPlaneHunter) {
    return (
      <div
        data-client-orientation={clientDeviceLayout.orientation}
        data-client-mobile-device={
          clientDeviceLayout.isMobileDevice ? "true" : "false"
        }
        data-client-horizontal-obstruction={
          clientDeviceLayout.hasHorizontalViewportObstruction ? "true" : "false"
        }
        style={shellStyle}
        className={`dither-page-shell flex h-screen text-atc-text ${resolvedClassName}`.trim()}
      >
        <PageNavigationDock />
        <div
          ref={shellRef}
          className="dither-page-panel relative isolate flex w-[var(--app-sidebar-width)] flex-none flex-col transition-[width] duration-300 ease-in-out"
        >
          <div className="dither-page-header flex-none px-4 pb-3 pt-4">
            <h1
              className="atc-page-title min-w-0 text-[20px] font-semibold leading-tight tracking-[-0.025em] text-atc-text"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {resolvedTitle}
            </h1>
            {hasDescription ? (
              <p className="dither-page-description mt-1 text-[12px] leading-relaxed text-atc-dim">
                {resolvedDescription}
              </p>
            ) : null}
          </div>
          <div className="dither-page-body flex flex-none flex-col">
            {children}
          </div>
        </div>
        <div
          className="dither-page-background relative isolate flex-1 overflow-hidden"
          aria-hidden="true"
        >
          <PageMotionGrid key={routeKey} />
        </div>
      </div>
    );
  }

  return (
    <div
      data-client-orientation={clientDeviceLayout.orientation}
      data-client-mobile-device={
        clientDeviceLayout.isMobileDevice ? "true" : "false"
      }
      data-client-horizontal-obstruction={
        clientDeviceLayout.hasHorizontalViewportObstruction ? "true" : "false"
      }
      data-page-archetype={isHomeRoute ? "discovery" : "editorial"}
      style={shellStyle}
      className={`dither-page-shell min-h-dvh text-atc-text ${resolvedClassName}`.trim()}
    >
      <PageNavigationDock />

      <div
        data-glisse-backdrop=""
        className="dither-page-background"
        aria-hidden="true"
      >
        <PageMotionGrid key={routeKey} />
      </div>

      <main
        ref={shellRef}
        data-page-archetype={isHomeRoute ? "discovery" : "editorial"}
        className="dither-page-panel app-route-transition"
      >
        {isHomeRoute ? (
          <>
            <header className="home-brand-header">
              <BrandLogo size={26} className="home-brand-header__logo" />
              <div className="home-brand-header__copy">
                <span className="home-brand-header__wordmark">ADSBao</span>
                <span className="home-brand-header__dot" aria-hidden="true">
                  ·
                </span>
                <h1 className="home-brand-header__title">{resolvedTitle}</h1>
              </div>
            </header>
            <div className="dither-page-body home-discovery-body">
              {children}
            </div>
          </>
        ) : (
          <>
            <header className="editorial-page-header">
              <div className="editorial-page-header__title-row">
                <h1
                  className="atc-page-title editorial-page-header__title"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {resolvedTitle}
                </h1>
                {routeChrome.versionBadge ? (
                  <span className="editorial-page-header__badge">
                    {routeChrome.versionBadge}
                  </span>
                ) : null}
              </div>
              {hasDescription ? (
                <p className="dither-page-description editorial-page-header__subtitle">
                  {resolvedDescription}
                </p>
              ) : null}
            </header>
            <div className="dither-page-body editorial-page-body">
              {children}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function resolveRouteChrome(
  pathname: string,
  t: (key: string, params?: Record<string, unknown>) => string,
) {
  const segment = String(pathname || "").split("/").filter(Boolean)[0] || "";

  if (segment === "about") {
    return {
      key: "about",
      className: "about-screen",
      title: t("app.aboutTitle"),
      description: t("app.aboutSubtitle"),
      versionBadge: "",
    };
  }

  if (segment === "mechanism") {
    return {
      key: "mechanism",
      className: "mechanism-screen",
      title: t("app.mechanismTitle"),
      description: t("app.mechanismSubtitle"),
      versionBadge: "",
    };
  }

  if (segment === "changelog") {
    const current = ADSBAO_LATEST_CHANGELOG_VERSION;
    return {
      key: "changelog",
      className: "changelog-screen",
      title: t("changelog.title"),
      description: `${t("changelog.releases")} · ${t("changelog.total", {
        count: CHANGELOG_TOTAL_COUNT,
      })}`,
      versionBadge: current || "",
    };
  }

  return {
    key: "home",
    className: "search-screen",
    title: t("search.discovery.pageTitle"),
    description: t("search.discovery.pageDescription"),
    versionBadge: "",
  };
}
