import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Compass, LocateFixed } from "lucide-react";
import { Glass } from "glisse";
import AirportExplorer from "@/components/airport/explorer/AirportExplorer";
import HereDebugPanel from "@/components/airport/nearby/HereDebugPanel";
import MatrixLoader from "@/components/loading/MatrixLoader";
import PageNavigationDock from "@/components/navigation/PageNavigationDock";
import { useI18n } from "@/hooks/useI18n";
import { useClientDeviceProfile } from "@/hooks/useClientDeviceProfile";
import { setLocaleSearchParam } from "@/models/app/i18nModel";
import {
  requestMotionPermission,
  useMotionPermissionStatus,
} from "@/dao/motionPermissionStore";
import {
  queryGeolocationPermission,
  shouldShowMotionEnableButton,
  shouldStartLocationWithoutAsking,
} from "@/models/app/sensorPermissionModel";
import {
  buildNearMeLocationFromCoords,
  resolveNearMeDeviceHeading,
  shouldRefreshNearMeSidebarLocation,
  shouldUpdateNearMeLocation,
  type NearMeLocation,
} from "@/models/airport/nearMeLocationModel";

const HERE_DEBUG_START: NearMeLocation = {
  lat: 42.3656,
  lon: -71.0096,
  accuracyMeters: 8,
  headingDeg: 90,
  speedMps: 0,
  altitudeMeters: 0,
  updatedAt: 0,
};

// `/here` — explorer view centered on the user's current position.
export default function NearMeScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { locale, t } = useI18n();
  const clientDeviceProfile = useClientDeviceProfile();
  const useOneShotLocation = clientDeviceProfile.deviceClass === "desktop";
  const hereDebugEnabled =
    import.meta.env.DEV &&
    new URLSearchParams(location.search).get("debug") === "here";
  const openedByTap = Boolean(
    (location.state as { nearMeRequested?: boolean } | null)?.nearMeRequested,
  );
  const motionPermissionStatus = useMotionPermissionStatus();
  const [coords, setCoords] = useState<NearMeLocation | null>(null);
  const [sidebarCoords, setSidebarCoords] = useState<NearMeLocation | null>(null);
  const [status, setStatus] = useState<
    "idle" | "requesting" | "granted" | "denied" | "unavailable"
  >("requesting");
  const [errorMessage, setErrorMessage] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [lastTime, setLastTime] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const watchRetryTimerRef = useRef<number | null>(null);
  const requestLocationRef = useRef<(() => void) | null>(null);
  const hasGrantedFixRef = useRef(false);
  const initialRequestRef = useRef(true);
  const compassHeadingRef = useRef<number | null>(null);
  const compassCleanupRef = useRef<(() => void) | null>(null);
  const applyCompassHeading = useCallback((headingDeg: number) => {
    compassHeadingRef.current = headingDeg;
    setCoords((previous) => {
      if (!previous || previous.headingDeg === headingDeg) return previous;
      return {
        ...previous,
        headingDeg,
        updatedAt: Date.now(),
      };
    });
  }, []);

  const startCompassHeading = useCallback(() => {
    if (
      typeof window === "undefined" ||
      !window.DeviceOrientationEvent ||
      compassCleanupRef.current
    ) {
      return;
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const headingDeg = resolveNearMeDeviceHeading(event);
      if (headingDeg != null) applyCompassHeading(headingDeg);
    };

    window.addEventListener("deviceorientation", handleOrientation);
    window.addEventListener(
      "deviceorientationabsolute" as keyof WindowEventMap,
      handleOrientation as EventListener,
    );
    compassCleanupRef.current = () => {
      window.removeEventListener("deviceorientation", handleOrientation);
      window.removeEventListener(
        "deviceorientationabsolute" as keyof WindowEventMap,
        handleOrientation as EventListener,
      );
      compassCleanupRef.current = null;
    };
  }, [applyCompassHeading]);

  const applyNearMeLocation = useCallback(
    (nextLocation: NearMeLocation, { updateLastTime = false } = {}) => {
      hasGrantedFixRef.current = true;
      setStatus("granted");
      setRefreshing(false);
      if (updateLastTime && useOneShotLocation) {
        setLastTime(
          new Intl.DateTimeFormat("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).format(new Date()),
        );
      }
      setCoords((previous) =>
        shouldUpdateNearMeLocation(previous, nextLocation) ? nextLocation : previous,
      );
      setSidebarCoords((previous) =>
        shouldRefreshNearMeSidebarLocation(previous, nextLocation)
          ? nextLocation
          : previous,
      );
    },
    [useOneShotLocation],
  );

  // Desktop: one-shot getCurrentPosition + manual refresh.
  // Mobile: continuous watchPosition with position filtering and live heading updates.
  const requestLocation = useCallback(() => {
    if (hereDebugEnabled) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unavailable");
      setErrorMessage(t("nearMe.unsupported"));
      return;
    }

    if (watchRetryTimerRef.current != null) {
      window.clearTimeout(watchRetryTimerRef.current);
      watchRetryTimerRef.current = null;
    }

    if (watchIdRef.current != null && typeof navigator.geolocation.clearWatch === "function") {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    // Only flip to "requesting" on the initial attempt — refreshes
    // keep the current view in place while the new fix loads.
    if (initialRequestRef.current) {
      setStatus("requesting");
      initialRequestRef.current = false;
    }
    setErrorMessage("");

    const handleSuccess = (position: GeolocationPosition) => {
      const rawLocation = buildNearMeLocationFromCoords(position.coords);
      if (!rawLocation) {
        setStatus("unavailable");
        setErrorMessage(t("nearMe.unsupported"));
        return;
      }
      const nextLocation =
        compassHeadingRef.current == null
          ? rawLocation
          : {
              ...rawLocation,
              headingDeg: compassHeadingRef.current,
            };
      applyNearMeLocation(nextLocation, { updateLastTime: true });
    };

    const handleError = (error: GeolocationPositionError) => {
      if (error?.code === error?.PERMISSION_DENIED) {
        hasGrantedFixRef.current = false;
        setStatus("denied");
        setErrorMessage(t("nearMe.denied"));
        setRefreshing(false);
        return;
      }
      // On mobile continuous watch, transient TIMEOUT / POSITION_UNAVAILABLE
      // errors (e.g. tunnel, indoor signal dip, or iOS resume) must not drop an
      // already-live session; keep the map running and re-arm watchPosition.
      if (!useOneShotLocation && hasGrantedFixRef.current) {
        setRefreshing(false);
        if (watchRetryTimerRef.current == null) {
          watchRetryTimerRef.current = window.setTimeout(() => {
            watchRetryTimerRef.current = null;
            requestLocationRef.current?.();
          }, 3_000);
        }
        return;
      }
      setStatus("unavailable");
      setErrorMessage(error?.message || t("nearMe.unsupported"));
      setRefreshing(false);
    };

    const options: PositionOptions = {
      enableHighAccuracy: true,
      timeout: 12_000,
      maximumAge: 0,
    };

    if (useOneShotLocation) {
      navigator.geolocation.getCurrentPosition(handleSuccess, handleError, options);
    } else {
      watchIdRef.current = navigator.geolocation.watchPosition(
        handleSuccess,
        handleError,
        options,
      );
    }
  }, [applyNearMeLocation, hereDebugEnabled, t, useOneShotLocation]);

  useEffect(() => {
    requestLocationRef.current = requestLocation;
  }, [requestLocation]);

  const handleRequestLocation = useCallback(() => {
    void requestMotionPermission();
    requestLocation();
  }, [requestLocation]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    requestLocation();
  }, [requestLocation]);

  useEffect(() => {
    if (hereDebugEnabled) {
      applyNearMeLocation({ ...HERE_DEBUG_START, updatedAt: Date.now() });
      return undefined;
    }
    let cancelled = false;
    startCompassHeading();
    if (openedByTap) {
      requestLocation();
    } else {
      void queryGeolocationPermission(navigator.permissions).then((state) => {
        if (cancelled) return;
        if (shouldStartLocationWithoutAsking(state)) requestLocation();
        else setStatus("idle");
      });
    }
    // Mobile browsers (especially iOS Safari) can silently suspend an active
    // watchPosition across app switches or screen locks without firing an
    // error, leaving speed/position frozen until reload. Re-arm on resume.
    const handleResume = () => {
      if (
        !useOneShotLocation &&
        hasGrantedFixRef.current &&
        document.visibilityState === "visible"
      ) {
        requestLocation();
      }
    };
    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("pageshow", handleResume);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("pageshow", handleResume);
      if (watchRetryTimerRef.current != null) {
        window.clearTimeout(watchRetryTimerRef.current);
        watchRetryTimerRef.current = null;
      }
      if (watchIdRef.current != null && typeof navigator !== "undefined" && typeof navigator.geolocation?.clearWatch === "function") {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      compassCleanupRef.current?.();
    };
  }, [applyNearMeLocation, hereDebugEnabled, openedByTap, requestLocation, startCompassHeading, useOneShotLocation]);

  const handleBack = useCallback(() => {
    navigate(setLocaleSearchParam("/", "", locale));
  }, [navigate, locale]);

  // Here has no useful workspace until the browser supplies a location. Keep
  // the map and nearby-aircraft subscriptions unmounted while permission is
  // pending, denied, or unavailable instead of showing a misleading fallback
  // airport behind the permission state.
  if (status !== "granted" || !coords) {
    return (
      <main className="app-route-transition near-me-permission-screen">
        <PageNavigationDock />
        <NearMePermissionPrompt
          status={status}
          errorMessage={errorMessage}
          onRequest={handleRequestLocation}
          onBack={handleBack}
          t={t}
        />
      </main>
    );
  }

  return (
    <div className="here-explorer relative min-h-dvh">
      <>
        <AirportExplorer
          icao=""
          airport={{
            icao: "",
            name: t("sidebar.nearMeTitle"),
            lat: coords.lat,
            lon: coords.lon,
          }}
          mode="nearMe"
          nearMeUserLocation={coords}
          nearMeSidebarLocation={sidebarCoords || coords}
          onBack={handleBack}
          nearMeRefresh={
            !hereDebugEnabled && useOneShotLocation && coords
              ? { lastTime, refreshing, onRefresh: handleRefresh }
              : undefined
          }
        />
        {shouldShowMotionEnableButton(motionPermissionStatus) ? (
          <button
            type="button"
            onClick={() => void requestMotionPermission()}
            className="soft-button near-me-compass-enable inline-flex items-center gap-2"
          >
            <Compass className="size-4" aria-hidden="true" />
            <span>{t("nearMe.enableCompass")}</span>
          </button>
        ) : null}
        {hereDebugEnabled ? (
          <HereDebugPanel location={coords} onChange={applyNearMeLocation} />
        ) : null}
      </>
    </div>
  );
}

function NearMePermissionPrompt({
  status,
  errorMessage,
  onRequest,
  onBack,
  t,
}: {
  status: "idle" | "requesting" | "granted" | "denied" | "unavailable";
  errorMessage: string;
  onRequest: () => void;
  onBack: () => void;
  t: (key: string) => string;
}) {
  const busy = status === "requesting";
  const title = busy
    ? t("nearMe.requesting")
    : status === "denied"
      ? t("nearMe.denied")
      : status === "unavailable"
        ? t("nearMe.unsupported")
        : t("nearMe.title");
  const hint = busy
    ? t("nearMe.requestingHint")
    : status === "denied"
      ? t("nearMe.deniedHint")
      : status === "unavailable"
        ? errorMessage || t("nearMe.unsupportedHint")
        : t("nearMe.hint");

  return (
    <section
      aria-live="polite"
      className="near-me-permission-screen__content"
    >
      <Glass variant="regular" role="region" aria-label={title} className="map-context-notice">
        <div className="map-context-notice__eyebrow">
          <LocateFixed className="size-3.5" aria-hidden="true" />
          <span>HERE</span>
        </div>
        <h1 className="map-context-notice__title">{title}</h1>
        <p className="map-context-notice__hint">{hint}</p>
        <div className="map-context-notice__actions">
          <button
            type="button"
            onClick={onRequest}
            disabled={busy}
            className="soft-button inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? <MatrixLoader size="sm" /> : null}
            <span>
              {busy
                ? t("nearMe.requestingCta")
                : status === "denied" || status === "unavailable"
                  ? t("nearMe.tryAgain")
                  : t("nearMe.cta")}
            </span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="soft-button"
          >
            {t("nearMe.back")}
          </button>
        </div>
      </Glass>
    </section>
  );
}
