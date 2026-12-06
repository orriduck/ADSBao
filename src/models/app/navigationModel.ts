import { setLocaleSearchParam } from "@/models/app/i18nModel";

export function buildPageNavigationHref(href = "/", locale = "en") {
  return setLocaleSearchParam(href, "", locale);
}
