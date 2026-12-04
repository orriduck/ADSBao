import { memo, useMemo } from "react";
import { Languages } from "lucide-react";
import { Button } from "glisse";
import Dropdown from "@/components/ui/dropdown/Dropdown";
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
  menuPlacement = "bottom",
  menuAlign = "right",
}: LanguageSwitchProps) {
  const { locale, setLocale, t } = useI18n();
  const aria = t("language.selectAria");
  const items = useMemo(
    () =>
      getLocaleMenuItems().map((item) => ({
        id: item.locale,
        label: item.label,
        textValue: item.label,
        checked: item.locale === locale,
      })),
    [locale],
  );

  return (
    <Dropdown
      mode="single"
      label={aria}
      items={items}
      onSelect={setLocale}
      align={menuAlign === "left" ? "start" : "end"}
      prefer={menuPlacement}
      minWidth={168}
      renderTrigger={(trigger) => (
        <div
          className={`adsbao-dropdown-anchor ${className}`.trim()}
          data-current-locale={locale}
        >
          <Button
            {...trigger}
            ref={trigger.ref}
            aria-label={aria}
            title={aria}
            icon={<Languages strokeWidth={1.8} aria-hidden />}
          />
        </div>
      )}
    />
  );
}

const LanguageSwitch = Object.assign(memo(LanguageSwitchBase), {
  supportedLocales: SUPPORTED_LOCALES,
});

export default LanguageSwitch;
