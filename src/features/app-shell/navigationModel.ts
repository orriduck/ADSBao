import { setLocaleSearchParam } from "./i18n/i18nModel";

export function buildPageNavigationHref(href = "/", locale = "en") {
  return setLocaleSearchParam(href, "", locale);
}
