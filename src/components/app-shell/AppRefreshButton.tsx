import { useCallback, useMemo } from "react";
import { RefreshCw } from "lucide-react";
import { useAppVersionUpdate } from "@/components/app-shell/AppVersionUpdateProvider";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

export function useAppRefreshToolbarItem() {
  const { t } = useI18n();
  const { update } = useAppVersionUpdate();
  const latestVersion = update?.latestVersion ?? null;
  const hasUpdate = Boolean(update);
  const label = hasUpdate
    ? t("appUpdate.refreshAvailable", {
        latestVersion,
      })
    : t("map.refreshPage");
  const handleRefresh = useCallback(() => {
    window.location.reload();
  }, []);

  return useMemo(
    () => ({
      label,
      hasUpdate,
      icon: hasUpdate ? (
        <span className="adsbao-toolbar-badge-wrap">
          <RefreshCw strokeWidth={1.8} aria-hidden />
          <span
            aria-hidden="true"
            data-ui="app-update-indicator"
            className="adsbao-toolbar-update-dot"
          />
        </span>
      ) : (
        <RefreshCw strokeWidth={1.8} aria-hidden />
      ),
      onSelect: handleRefresh,
    }),
    [handleRefresh, hasUpdate, label],
  );
}
