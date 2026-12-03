import { memo, useMemo } from "react";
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

function LanguageSwitchBase({
  className = "",
  menuAlign = "right",
}: LanguageSwitchProps) {
  const { locale, setLocale, t } = useI18n();
  const aria = t("language.selectAria");
  const items = useMemo(
    () =>
      getLocaleMenuItems().map((item) => {
        const active = item.locale === locale;
        return {
          label: (
            <span className="adsbao-glisse-menu-row">
              <span>{item.label}</span>
              {active ? (
                <Check
                  className="adsbao-glisse-menu-check"
                  strokeWidth={2.2}
                  aria-hidden
                />
              ) : null}
            </span>
          ),
          onSelect: () => setLocale(item.locale),
        };
      }),
    [locale, setLocale],
  );

  return (
    <Menu
      aria-label={aria}
      title={aria}
      align={menuAlign === "left" ? "start" : "end"}
      className={className || undefined}
      data-current-locale={locale}
      icon={<Languages strokeWidth={1.8} aria-hidden />}
      items={items}
    />
  );
}

const LanguageSwitch = Object.assign(memo(LanguageSwitchBase), {
  supportedLocales: SUPPORTED_LOCALES,
});

export default LanguageSwitch;
