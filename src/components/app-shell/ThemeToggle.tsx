import { memo, useMemo } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { Button, Menu } from "glisse";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

const THEME_ITEMS = [
  { value: "light", iconKey: "sun" },
  { value: "dark", iconKey: "moon" },
  { value: "system", iconKey: "monitor" },
] as const;

const THEME_ICONS = {
  monitor: Monitor,
  moon: Moon,
  sun: Sun,
} as const;

const THEME_LABEL_KEYS = {
  light: "ui.themeLight",
  dark: "ui.themeDark",
  system: "ui.themeSystem",
} as const;

type ThemeToggleProps = {
  className?: string;
  iconKey?: keyof typeof THEME_ICONS | string;
  menuAlign?: "left" | "center" | "right";
  menuPlacement?: "top" | "bottom";
  preference?: "light" | "dark" | "system" | string;
  showLabel?: boolean;
  title?: string;
  onClick?: (event?: any) => void;
  onSelectTheme?: (theme: string) => void;
};

function ThemeToggle({
  className = "",
  iconKey = "monitor",
  menuAlign = "right",
  preference = "system",
  showLabel = false,
  title,
  onClick,
  onSelectTheme,
}: ThemeToggleProps) {
  const { t } = useI18n();
  const ThemeIcon =
    THEME_ICONS[iconKey as keyof typeof THEME_ICONS] || Monitor;
  const labelKey =
    THEME_LABEL_KEYS[preference as keyof typeof THEME_LABEL_KEYS] ||
    THEME_LABEL_KEYS.system;
  const label = t(labelKey);
  const resolvedTitle = title?.startsWith("Theme:")
    ? t("ui.themeTitle", { label })
    : title;
  const ariaLabel = resolvedTitle || label;

  const menuItems = useMemo(() => {
    if (typeof onSelectTheme !== "function") return [];
    return THEME_ITEMS.map((item) => {
      const active = item.value === preference;
      const ItemIcon = THEME_ICONS[item.iconKey];
      const itemLabel = t(THEME_LABEL_KEYS[item.value]);
      return {
        label: (
          <span className="adsbao-glisse-menu-row">
            <span>{itemLabel}</span>
            {active ? (
              <Check
                className="adsbao-glisse-menu-check"
                strokeWidth={2}
                aria-hidden
              />
            ) : null}
          </span>
        ),
        icon: <ItemIcon strokeWidth={1.8} aria-hidden />,
        onSelect: () => onSelectTheme(item.value),
      };
    });
  }, [onSelectTheme, preference, t]);

  if (typeof onSelectTheme !== "function") {
    return (
      <Button
        className={className || undefined}
        title={ariaLabel}
        aria-label={showLabel ? undefined : ariaLabel}
        icon={<ThemeIcon strokeWidth={1.8} aria-hidden />}
        onClick={onClick}
      >
        {showLabel ? label : null}
      </Button>
    );
  }

  return (
    <Menu
      aria-label={ariaLabel}
      title={ariaLabel}
      align={menuAlign === "left" ? "start" : "end"}
      className={className || undefined}
      icon={<ThemeIcon strokeWidth={1.8} aria-hidden />}
      items={menuItems}
    />
  );
}

export default memo(ThemeToggle);
