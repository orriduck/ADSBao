import { RefreshCw } from "lucide-react";
import { useAppVersionUpdate } from "@/components/app-shell/AppVersionUpdateProvider";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

export function useAppRefreshToolbarItem() {
  const { t } = useI18n();
  const { update } = useAppVersionUpdate();
  const label = update
    ? t("appUpdate.refreshAvailable", {
        latestVersion: update.latestVersion,
      })
    : t("map.refreshPage");

  return {
    label,
    hasUpdate: Boolean(update),
    icon: update ? (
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
    onSelect: () => window.location.reload(),
  };
}
