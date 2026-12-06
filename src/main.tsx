import { installNewRelicClickTracking } from "@/mechanisms/observability/newRelicBrowser";
import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import AppVersionUpdateProvider from "@/components/app-shell/AppVersionUpdateProvider";
import ThemedToaster from "@/components/app-shell/ThemedToaster";
import QueryProvider from "@/providers/queryProvider";
import { registerAdsbaoServiceWorker } from "@/mechanisms/pwa/registerServiceWorker";
import { I18nProvider } from "@/providers/i18nProvider";
import {
  DEFAULT_LOCALE,
  normalizeLocaleSelection,
  resolveLocaleFromSearchParams,
} from "@/models/app/i18nModel";
import { UnitPreferencesProvider } from "@/providers/UnitPreferencesProvider";
import { NotificationPreferencesProvider } from "@/providers/NotificationPreferencesProvider";
import WebMcpProvider from "@/providers/WebMcpProvider";
import { isConcreteTheme } from "@/utils/theme";
import { startDocumentThemeColorSync } from "@/mechanisms/pwa/documentThemeColor";
import { installVitePreloadErrorRecovery } from "@/mechanisms/pwa/lazyWithRetry";
import App from "./App";
import "leaflet/dist/leaflet.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import "./soft-surfaces.css";
import { initGlassBend } from "@/components/ui/glass-solid/glassBend";

function resolveInitialTheme() {
  const raw = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("theme="))
    ?.split("=")[1];
  const decoded = raw ? decodeURIComponent(raw) : "";
  return isConcreteTheme(decoded) ? decoded : "dark";
}

function resolveInitialLocale() {
  const params = new URLSearchParams(window.location.search);
  const legacyLocale = params.get("lang");
  return (
    resolveLocaleFromSearchParams(window.location.search) ||
    (legacyLocale ? normalizeLocaleSelection(legacyLocale, DEFAULT_LOCALE) : null) ||
    navigator.language ||
    DEFAULT_LOCALE
  );
}

function applyDocumentShell() {
  const initialTheme = resolveInitialTheme();
  document.documentElement.dataset.theme = initialTheme;
  document.documentElement.dataset.glisseRefraction = "off";
  initGlassBend();
  return { initialTheme };
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element");
}

const { initialTheme } = applyDocumentShell();
installVitePreloadErrorRecovery();
startDocumentThemeColorSync();
registerAdsbaoServiceWorker();
installNewRelicClickTracking();

createRoot(root).render(
  <React.StrictMode>
    <BrowserRouter>
      <I18nProvider initialLocale={resolveInitialLocale()}>
        <QueryProvider>
          <UnitPreferencesProvider>
            <NotificationPreferencesProvider>
              <AppVersionUpdateProvider>
                <WebMcpProvider />
                <div className="min-h-dvh bg-atc-bg text-atc-text">
                  <App />
                </div>
              </AppVersionUpdateProvider>
            </NotificationPreferencesProvider>
          </UnitPreferencesProvider>
        </QueryProvider>
      </I18nProvider>
      <ThemedToaster
        initialTheme={initialTheme}
        className="atc-toaster"
        position="top-right"
        offset={{ top: 64 }}
        mobileOffset={{ top: 64 }}
        toastOptions={{ className: "atc-toast" }}
      />
    </BrowserRouter>
  </React.StrictMode>,
);
