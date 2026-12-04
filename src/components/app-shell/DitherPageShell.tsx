import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useLocation } from "react-router-dom";
import PageNavigationDock from "@/components/navigation/PageNavigationDock";
import { SITE_DESCRIPTION } from "@/config/site";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { resolveClientDeviceLayoutProfile } from "@/features/app-shell/device/clientDeviceModel";
import { useClientDeviceProfile } from "@/features/app-shell/device/useClientDeviceProfile";
import { scheduleViewportScrollReset } from "@/features/app-shell/viewportScroll";
import PageMotionGrid from "@/components/app-shell/PageMotionGrid";
import { useGlassEntrance } from "@/animations/useGlassEntrance";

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
  useGlassEntrance(true);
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

  useEffect(() => {
    return scheduleViewportScrollReset(() => shellRef.current);
  }, [clientDeviceLayout.orientation, routeKey, shellRef]);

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
  const isShowcaseRoute =
    (routeChrome.key === "home" ||
      routeChrome.key === "about" ||
      routeChrome.key === "mechanism") &&
    title === undefined;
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
      data-page-archetype={isShowcaseRoute ? "discovery" : "editorial"}
      style={shellStyle}
      className={`dither-page-shell min-h-dvh text-atc-text ${resolvedClassName}`.trim()}
    >
      <PageNavigationDock />

      <div className="dither-page-background" aria-hidden="true">
        <PageMotionGrid key={routeKey} />
      </div>

      <main
        ref={shellRef}
        data-page-archetype={isShowcaseRoute ? "discovery" : "editorial"}
        className="dither-page-panel app-route-transition"
      >
        {isShowcaseRoute ? (
          <div className="dither-page-body home-discovery-body">
            {children}
          </div>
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
    };
  }

  if (segment === "mechanism") {
    return {
      key: "mechanism",
      className: "mechanism-screen",
      title: t("app.mechanismTitle"),
      description: t("app.mechanismSubtitle"),
    };
  }

  return {
    key: "home",
    className: "search-screen",
    title: t("search.discovery.pageTitle"),
    description: t("search.discovery.pageDescription"),
  };
}
