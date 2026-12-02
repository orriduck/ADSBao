import { Check, Languages } from "lucide-react";
import { Menu } from "glisse";
import {
  SUPPORTED_LOCALES,
  getLocaleMenuItems,
} from "@/features/app-shell/i18n/i18nModel";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

type LanguageSwitchProps = {
  className?: string;
  menuPlacement?: "top" | "bottom";
  menuAlign?: "left" | "center" | "right";
};

export default function LanguageSwitch({
  className = "",
  menuAlign = "right",
}: LanguageSwitchProps) {
  const { locale, setLocale, t } = useI18n();
  const languageItems = getLocaleMenuItems();
  const aria = t("language.selectAria");

  return (
    <Menu
      aria-label={aria}
      title={aria}
      align={menuAlign === "left" ? "start" : "end"}
      className={className || undefined}
      data-current-locale={locale}
      icon={<Languages strokeWidth={1.8} aria-hidden />}
      items={languageItems.map((item) => {
        const active = item.locale === locale;
        return {
          label: item.label,
          icon: active ? <Check strokeWidth={2} aria-hidden /> : undefined,
          onSelect: () => setLocale(item.locale),
        };
      })}
    />
  );
}

LanguageSwitch.supportedLocales = SUPPORTED_LOCALES;
