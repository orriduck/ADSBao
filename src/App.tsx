import { Component, Suspense, useState, type ErrorInfo, type ReactNode } from "react";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import RouteLoadingState from "@/components/loading/RouteLoadingState";
import {
  attemptChunkErrorReload,
  isChunkLoadError,
  lazyWithRetry,
} from "@/features/app-shell/lazyWithRetry";
import { normalizeCallsign } from "@/utils/callsign";

const DitherPageShell = lazyWithRetry(() => import("@/components/app-shell/DitherPageShell"));
const AboutPanel = lazyWithRetry(() => import("@/components/about/AboutPanel"));
const MechanismPanel = lazyWithRetry(() => import("@/components/mechanism/MechanismPanel"));
const FlightScreen = lazyWithRetry(() => import("@/components/screens/FlightScreen"));
const HomeScreen = lazyWithRetry(() => import("@/components/screens/HomeScreen"));
const NearMeScreen = lazyWithRetry(() => import("@/components/screens/NearMeScreen"));
const PlaneHunterStudio = lazyWithRetry(
  () => import("@/components/aircraft/preview/PlaneHunterStudioModern"),
);

const MOCK_PLANE_HUNTER_AIRCRAFT = {
  callsign: "DAL412",
  icao24: "a4d91c",
  type: "A359",
  icaoType: "A359",
  category: "A5",
  registration: "N508DN",
  origin: "BOS",
  destination: "AMS",
  velocity: 268,
  altitude: 4250,
  baroRate: 1850,
  lat: 42.3656,
  lon: -71.0096,
};

function FlightRoute() {
  const { callsign = "" } = useParams();
  return <FlightScreen callsign={normalizeCallsign(callsign)} />;
}

type RouteErrorBoundaryProps = {
  children: ReactNode;
  fallback: ReactNode;
  resetKey: string;
};

type RouteErrorBoundaryState = { hasError: boolean };

class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[route-boundary] failed to render route", error, info);
    if (isChunkLoadError(error)) {
      attemptChunkErrorReload();
    }
  }

  componentDidUpdate(previousProps: RouteErrorBoundaryProps) {
    if (
      this.state.hasError &&
      previousProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ hasError: false });
    }
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function RouteBoundary({ children }: { children: ReactNode }) {
  const location = useLocation();
  return (
    <RouteErrorBoundary
      fallback={<RouteLoadingState failed />}
      resetKey={`${location.pathname}${location.search}`}
    >
      <Suspense fallback={<RouteLoadingState />}>{children}</Suspense>
    </RouteErrorBoundary>
  );
}

function DitherRoute({ children }: { children: ReactNode }) {
  return <DitherPageShell>{children}</DitherPageShell>;
}

function NearMeRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/here${search}`} replace />;
}

export default function App() {
  const [mockCameraOpen, setMockCameraOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("mockCamera") === "open",
  );

  if (mockCameraOpen) {
    return (
      <Suspense fallback={null}>
        <PlaneHunterStudio
          aircraft={MOCK_PLANE_HUNTER_AIRCRAFT}
          open={mockCameraOpen}
          onOpenChange={setMockCameraOpen}
        />
      </Suspense>
    );
  }

  return (
    <Routes>
      <Route
        path="/"
        element={
          <RouteBoundary>
            <DitherRoute>
              <HomeScreen />
            </DitherRoute>
          </RouteBoundary>
        }
      />
      <Route
        path="/airport/:icao"
        element={
          <RouteBoundary>
            <HomeScreen />
          </RouteBoundary>
        }
      />
      <Route
        path="/aircraft/:callsign"
        element={
          <RouteBoundary>
            <FlightRoute />
          </RouteBoundary>
        }
      />
      <Route
        path="/here"
        element={
          <RouteBoundary>
            <NearMeScreen />
          </RouteBoundary>
        }
      />
      <Route path="/near-me" element={<NearMeRedirect />} />
      <Route
        path="/about"
        element={
          <RouteBoundary>
            <DitherRoute>
              <AboutPanel />
            </DitherRoute>
          </RouteBoundary>
        }
      />
      <Route
        path="/mechanism"
        element={
          <RouteBoundary>
            <DitherRoute>
              <MechanismPanel />
            </DitherRoute>
          </RouteBoundary>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
