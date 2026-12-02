import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import { useLocation } from "react-router-dom";
import { Glass } from "glisse";
import PageNavigationDock from "@/components/navigation/PageNavigationDock";
import { ADSBAO_LATEST_CHANGELOG_VERSION } from "@/config/changelog";
import { SITE_DESCRIPTION } from "@/config/site";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { resolveClientDeviceLayoutProfile } from "@/features/app-shell/device/clientDeviceModel";
import { useClientDeviceProfile } from "@/features/app-shell/device/useClientDeviceProfile";
import { scheduleViewportScrollReset } from "@/features/app-shell/viewportScroll";
import PageMotionGrid from "@/components/app-shell/PageMotionGrid";

export default function DitherPageShell({
  className = "",
  title = undefined,
  description = undefined,
  children,
}) {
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
        {isHomeRoute ? (
          <>
            <h1 className="sr-only">{resolvedTitle}</h1>
            <div className="dither-page-body flex flex-none flex-col">
              {children}
            </div>
          </>
        ) : isPlaneHunter ? (
          <>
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
          </>
        ) : (
          <>
            <Glass
              variant="regular"
              className="floating-island floating-island--header pointer-events-auto flex-none px-4 py-3"
            >
              <h1
                className="atc-page-title min-w-0 text-[18px] font-semibold leading-tight tracking-[-0.025em] text-atc-text"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {resolvedTitle}
              </h1>
              {hasDescription ? (
                <p className="dither-page-description mt-0.5 text-[11.5px] leading-snug text-atc-dim">
                  {resolvedDescription}
                </p>
              ) : null}
            </Glass>
            <Glass
              variant="regular"
              className="floating-island floating-island--reading pointer-events-auto flex flex-none flex-col"
            >
              <div className="floating-island__scroll dither-page-body flex flex-col">
                {children}
              </div>
            </Glass>
          </>
        )}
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

function resolveRouteChrome(pathname, t) {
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

  if (segment === "changelog") {
    const current = ADSBAO_LATEST_CHANGELOG_VERSION;
    return {
      key: "changelog",
      className: "changelog-screen",
      title: t("changelog.title"),
      description: current
        ? t("changelog.description", { version: current })
        : t("changelog.descriptionFallback"),
    };
  }

  return {
    key: "home",
    className: "search-screen",
    title: t("search.discovery.pageTitle"),
    description: t("search.discovery.pageDescription"),
  };
}
