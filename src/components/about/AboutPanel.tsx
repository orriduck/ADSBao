import type { MouseEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import BrandLogo from "@/components/brand/BrandLogo";
import {
  ABOUT_BUILD_META,
  ABOUT_DATA_SOURCES,
  ABOUT_REPOSITORY,
  type AboutDataSource,
} from "../../config/about";
import { getExternalLinkOpenTarget } from "@/models/app/aboutModel";
import { buildPageNavigationHref } from "@/models/app/navigationModel";
import { useI18n } from "@/hooks/useI18n";

const resolveCopy = (entry: any, t: (key: string) => string) => {
  if (!entry || typeof entry === "string") return entry;
  return entry.valueKey ? t(entry.valueKey) : entry.value;
};

const SOURCE_CATEGORY: Record<string, string> = {
  "ADS-B": "traffic",
  ICONS: "traffic",
  PHOTO: "traffic",
  ROUTE: "traffic",
  METAR: "weather",
  WX: "weather",
  DIR: "airport",
  RWY: "airport",
  SPOT: "airport",
  WIKI: "context",
  MAP: "context",
  VIDEO: "context",
};

const CATEGORY_ORDER = ["traffic", "weather", "airport", "context"] as const;

const CATEGORY_LABEL: Record<string, { en: string; zh: string }> = {
  traffic: { en: "Live Traffic & Imagery", zh: "实时航迹与影像" },
  weather: { en: "Weather & Observations", zh: "气象与实况观测" },
  airport: { en: "Airports & Runways", zh: "机场与跑道数据" },
  context: { en: "Maps & Context", zh: "地图与地理背景" },
};

export default function AboutPanel() {
  const { locale, t } = useI18n();
  const isZh = locale === "zh-CN";

  const openExternalLink = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    const opened = window.open(href, "_blank");
    if (!opened) return;
    opened.opener = null;
    event.preventDefault();
  };

  const version = ABOUT_BUILD_META?.version;
  const versionText = version ? resolveCopy(version, t) : "";
  const sections = Array.isArray(ABOUT_BUILD_META?.sections)
    ? ABOUT_BUILD_META.sections
    : [];

  const groupedSources: Array<{
    key: string;
    label: string;
    items: AboutDataSource[];
  }> = CATEGORY_ORDER.map((category) => ({
    key: category,
    label: CATEGORY_LABEL[category][isZh ? "zh" : "en"],
    items: ABOUT_DATA_SOURCES.filter(
      (source) => (SOURCE_CATEGORY[source.glyph] || "context") === category,
    ),
  })).filter((group) => group.items.length > 0);

  return (
    <article className="adsbao-doc">
      <header className="adsbao-doc__header">
        <div className="adsbao-doc__kicker">
          <BrandLogo size={20} className="adsbao-doc__logo" />
          <span className="adsbao-doc__brand">ADSBao</span>
          {versionText ? (
            <span className="subpage-version-pill">{versionText}</span>
          ) : null}
          <span className="adsbao-doc__kicker-sep" aria-hidden="true">
            ·
          </span>
          <span className="adsbao-doc__kicker-note">
            {isZh ? "公开航空数据与归属" : "Open Aviation Data & Attributions"}
          </span>
        </div>

        <h1 className="adsbao-doc__title">{t("app.aboutTitle")}</h1>
        <p className="adsbao-doc__lead">{t("app.aboutSubtitle")}</p>
      </header>

      <section className="adsbao-doc__section" aria-labelledby="about-build-heading">
        <h2 id="about-build-heading" className="adsbao-doc__h2">
          {isZh ? "构建与架构" : "Build & Architecture"}
        </h2>
        <ul className="adsbao-doc__list">
          {version ? (
            <li>
              <strong>
                {version.labelKey ? t(version.labelKey) : version.label}:
              </strong>{" "}
              <code className="adsbao-doc__code">{versionText}</code>
            </li>
          ) : null}
          {sections.map((section) => (
            <li key={section.label}>
              <strong>
                {section.labelKey ? t(section.labelKey) : section.label}:
              </strong>{" "}
              {section.items.map((item) => resolveCopy(item, t)).join(" · ")}
            </li>
          ))}
        </ul>
      </section>

      <hr className="adsbao-doc__rule" />

      <section
        className="adsbao-doc__section"
        aria-labelledby="about-attributions-heading"
      >
        <h2 id="about-attributions-heading" className="adsbao-doc__h2">
          {isZh ? "数据与第三方归属" : "Data & Third-Party Attributions"}
        </h2>
        <p className="adsbao-doc__p">
          {isZh
            ? `ADSBao 汇聚 ${ABOUT_DATA_SOURCES.length} 个公开航空、气象与地图数据源，所有上游来源与许可条款全部展开列示如下。`
            : `ADSBao aggregates ${ABOUT_DATA_SOURCES.length} open aviation, weather, and mapping feeds. Every upstream source and license is listed in full below.`}
        </p>

        {groupedSources.map((group) => (
          <div key={group.key} className="adsbao-doc__group">
            <h3 className="adsbao-doc__h3">{group.label}</h3>
            <ul className="adsbao-doc__list adsbao-doc__list--sources">
              {group.items.map((source) => {
                const title = source.titleKey ? t(source.titleKey) : source.title;
                const description = source.descriptionKey
                  ? t(source.descriptionKey)
                  : source.description;
                return (
                  <li
                    key={source.host || source.title || source.glyph}
                    className="adsbao-doc__source-item"
                  >
                    <div className="adsbao-doc__source-head">
                      <a
                        {...getExternalLinkOpenTarget(source.href)}
                        onClick={(event) => openExternalLink(event, source.href)}
                        className="adsbao-doc__link adsbao-doc__link--strong"
                      >
                        <span>{title}</span>
                        <ArrowUpRight
                          className="adsbao-doc__ext-icon"
                          aria-hidden="true"
                        />
                      </a>
                      <code className="adsbao-doc__code">{source.glyph}</code>
                      {source.host || (source.licenseHref && source.licenseLabel) ? (
                        <span className="adsbao-doc__meta-inline">
                          {source.host ? (
                            <span className="adsbao-doc__host">{source.host}</span>
                          ) : null}
                          {source.host && source.licenseHref && source.licenseLabel ? (
                            <span aria-hidden="true"> · </span>
                          ) : null}
                          {source.licenseHref && source.licenseLabel ? (
                            <a
                              {...getExternalLinkOpenTarget(source.licenseHref)}
                              onClick={(event) =>
                                openExternalLink(event, source.licenseHref!)
                              }
                              className="adsbao-doc__link adsbao-doc__link--meta"
                            >
                              {source.licenseLabel}
                            </a>
                          ) : null}
                        </span>
                      ) : null}
                    </div>
                    <p className="adsbao-doc__source-desc">{description}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      <hr className="adsbao-doc__rule" />

      <section className="adsbao-doc__section" aria-labelledby="about-source-heading">
        <h2 id="about-source-heading" className="adsbao-doc__h2">
          {isZh ? "开源代码" : "Open Source"}
        </h2>
        <p className="adsbao-doc__p">
          <a
            {...getExternalLinkOpenTarget(ABOUT_REPOSITORY.href)}
            onClick={(event) => openExternalLink(event, ABOUT_REPOSITORY.href)}
            className="adsbao-doc__link adsbao-doc__link--strong"
          >
            <span>{ABOUT_REPOSITORY.name}</span>
            <ArrowUpRight className="adsbao-doc__ext-icon" aria-hidden="true" />
          </a>
          {" — "}
          {ABOUT_REPOSITORY.licenseKey
            ? t(ABOUT_REPOSITORY.licenseKey)
            : ABOUT_REPOSITORY.license}
        </p>
      </section>

      <footer className="adsbao-doc__footer">
        <span>
          ADSBao{versionText ? ` · v${versionText}` : ""}
        </span>
        <nav className="adsbao-doc__footer-links" aria-label={t("nav.home")}>
          <Link to={buildPageNavigationHref("/", locale)} className="adsbao-doc__link">
            {t("nav.homePage")}
          </Link>
          <Link
            to={buildPageNavigationHref("/mechanism", locale)}
            className="adsbao-doc__link"
          >
            {t("nav.mechanism")}
          </Link>
        </nav>
      </footer>
    </article>
  );
}
