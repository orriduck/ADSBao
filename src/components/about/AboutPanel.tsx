import {
  ArrowUpRight,
  BookOpen,
  Camera,
  Clapperboard,
  CloudSun,
  Github,
  Layers3,
  Map,
  Network,
  Plane,
  PlaneLanding,
  RadioTower,
  TowerControl,
} from "lucide-react";
import { Glass } from "glisse";
import {
  ABOUT_BUILD_META,
  ABOUT_DATA_SOURCES,
  ABOUT_REPOSITORY,
} from "../../config/about";
import { APP_VERSION_TAG } from "@/config/version";
import { getExternalLinkOpenTarget } from "@/features/about/aboutModel";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

const resolveCopy = (entry, t) => {
  if (!entry || typeof entry === "string") return entry;
  return entry.valueKey ? t(entry.valueKey) : entry.value;
};

const SOURCE_CATEGORY: Record<string, string> = {
  "ADS-B": "traffic",
  ICONS: "traffic",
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
const CATEGORY_ORDER = ["traffic", "weather", "airport", "context"];
const CATEGORY_LABEL: Record<string, { en: string; zh: string }> = {
  traffic: { en: "Tracks", zh: "航迹" },
  weather: { en: "Weather", zh: "天气" },
  airport: { en: "Airports", zh: "机场" },
  context: { en: "Context", zh: "背景" },
};
const SOURCE_ICON = {
  "ADS-B": RadioTower,
  ICONS: Plane,
  ROUTE: Map,
  METAR: CloudSun,
  WX: CloudSun,
  DIR: TowerControl,
  RWY: PlaneLanding,
  SPOT: Camera,
  WIKI: BookOpen,
  MAP: Map,
  VIDEO: Clapperboard,
};

export default function AboutPanel() {
  const { locale, t } = useI18n();

  const openExternalLink = (event, href) => {
    const opened = window.open(href, "_blank");
    if (!opened) return;
    opened.opener = null;
    event.preventDefault();
  };

  const sections = Array.isArray(ABOUT_BUILD_META?.sections)
    ? ABOUT_BUILD_META.sections
    : [];
  const stackSection = sections[0];
  const archSection = sections[1];

  return (
    <div className="about-showcase">
      <section className="about-story-bento" aria-label={t("about.meta.architecture")}>
        <Glass variant="regular" className="about-story-card about-story-card--primary">
          <div className="about-story-card__top">
            <div className="about-story-card__eyebrow">
              <Network className="size-4" aria-hidden="true" />
              <span>
                {archSection?.labelKey ? t(archSection.labelKey) : archSection?.label}
              </span>
            </div>

            <h2 className="about-story-card__title">
              {t("about.story.architectureTitle")}
            </h2>
            <p className="about-story-card__body">
              {t("about.story.architectureBody")}
            </p>
          </div>

          {archSection?.items?.length ? (
            <ul className="about-pillar-list">
              {archSection.items.map((item) => {
                const label = resolveCopy(item, t);
                return (
                  <li key={label} className="about-pillar-chip">
                    {label}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </Glass>

        <div className="about-story-side">
          <div className="apple-surface-card about-story-card about-story-card--stack">
            <div className="about-story-card__eyebrow">
              <Layers3 className="size-4" aria-hidden="true" />
              <span>
                {stackSection?.labelKey ? t(stackSection.labelKey) : stackSection?.label}
              </span>
            </div>

            <h2 className="about-story-card__title about-story-card__title--compact">
              {t("about.story.interfaceTitle")}
            </h2>
            <p className="about-story-card__body">
              {t("about.story.interfaceBody")}
            </p>

            {stackSection?.items?.length ? (
              <p className="about-stack-line">
                {stackSection.items.map((item) => resolveCopy(item, t)).join(" · ")}
              </p>
            ) : null}
          </div>

          <div className="apple-surface-card about-story-card about-story-card--release">
            <div className="about-release-plate">
              <div className="about-release-plate__meta">
                <span className="about-release-plate__label">
                  {t("about.meta.version")}
                </span>
                <span className="about-release-plate__version">{APP_VERSION_TAG}</span>
              </div>
              <span className="about-release-plate__runtime">
                {t("about.meta.webRuntime")}
              </span>
            </div>

            <a
              {...getExternalLinkOpenTarget(ABOUT_REPOSITORY.href)}
              onClick={(event) => openExternalLink(event, ABOUT_REPOSITORY.href)}
              className="about-source-row about-repo-row group"
            >
              <span className="about-source-row__icon" aria-hidden="true">
                <Github className="size-4" />
              </span>
              <span className="about-source-row__copy">
                <strong className="about-source-row__title">
                  {ABOUT_REPOSITORY.name}
                </strong>
                <span className="about-source-row__desc">
                  {ABOUT_REPOSITORY.licenseKey
                    ? t(ABOUT_REPOSITORY.licenseKey)
                    : ABOUT_REPOSITORY.license}
                </span>
              </span>
              <ArrowUpRight className="about-source-row__arrow" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      <section
        className="about-provenance"
        aria-labelledby="about-provenance-heading"
      >
        <div className="home-section-head">
          <h2 id="about-provenance-heading" className="home-section-head__title">
            {t("about.story.provenanceHeading")}
          </h2>
          <p className="home-section-head__desc">
            {t("about.story.provenanceSubtitle")}
          </p>
        </div>

        <div className="about-sources-grid">
          {CATEGORY_ORDER.map((category) => {
            const sources = ABOUT_DATA_SOURCES.filter(
              (source) => (SOURCE_CATEGORY[source.glyph] || "context") === category,
            );
            if (!sources.length) return null;
            const label = CATEGORY_LABEL[category][locale === "zh-CN" ? "zh" : "en"];
            return (
              <section
                key={category}
                className="apple-surface-card about-source-group"
                aria-labelledby={`about-category-${category}`}
              >
                <div className="about-source-group__head">
                  <h3
                    id={`about-category-${category}`}
                    className="about-source-group__title"
                  >
                    {label}
                  </h3>
                  <span className="about-source-group__count">
                    {t(
                      sources.length === 1
                        ? "about.feedCount"
                        : "about.feedsCount",
                      { count: sources.length },
                    )}
                  </span>
                </div>
                <ol className="editorial-list">
                  {sources.map((source) => {
                    const SourceIcon = SOURCE_ICON[source.glyph];
                    return (
                      <li key={source.host || source.title || source.glyph}>
                        <a
                          {...getExternalLinkOpenTarget(source.href)}
                          onClick={(event) => openExternalLink(event, source.href)}
                          className="about-source-row group"
                        >
                          <span className="about-source-row__icon" aria-hidden="true">
                            {SourceIcon ? <SourceIcon className="size-4" /> : null}
                          </span>
                          <span className="about-source-row__copy">
                            <strong className="about-source-row__title">
                              {source.titleKey ? t(source.titleKey) : source.title}
                            </strong>
                            <span className="about-source-row__desc">
                              {source.descriptionKey
                                ? t(source.descriptionKey)
                                : source.description}
                            </span>
                          </span>
                          <ArrowUpRight
                            className="about-source-row__arrow"
                            aria-hidden="true"
                          />
                        </a>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}
