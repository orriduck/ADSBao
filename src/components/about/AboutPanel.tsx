import type { ReactNode } from "react";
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
  Tag,
  TowerControl,
} from "lucide-react";
import { Glass } from "glisse";
import {
  ABOUT_BUILD_META,
  ABOUT_DATA_SOURCES,
  ABOUT_REPOSITORY,
} from "../../config/about";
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

  const version = ABOUT_BUILD_META?.version;
  const sections = Array.isArray(ABOUT_BUILD_META?.sections)
    ? ABOUT_BUILD_META.sections
    : [];

  return (
    <div className="editorial-section-stack">
      <Glass
        variant="regular"
        className="floating-island editorial-group-card about-spec-card"
      >
        <div className="about-spec-grid">
          {version ? (
            <InfoSpecTile
              icon={<Tag className="size-4" aria-hidden="true" />}
              label={version.labelKey ? t(version.labelKey) : version.label}
              value={<span className="font-code">{resolveCopy(version, t)}</span>}
            />
          ) : null}
          {sections.map((section, index) => (
            <InfoSpecTile
              key={section.label}
              icon={
                index === 0 ? (
                  <Layers3 className="size-4" aria-hidden="true" />
                ) : (
                  <Network className="size-4" aria-hidden="true" />
                )
              }
              label={section.labelKey ? t(section.labelKey) : section.label}
              value={section.items.map((item) => resolveCopy(item, t)).join(" · ")}
            />
          ))}
        </div>
      </Glass>

      {CATEGORY_ORDER.map((category) => {
        const sources = ABOUT_DATA_SOURCES.filter(
          (source) => (SOURCE_CATEGORY[source.glyph] || "context") === category,
        );
        if (!sources.length) return null;
        const label = CATEGORY_LABEL[category][locale === "zh-CN" ? "zh" : "en"];
        return (
          <section
            key={category}
            className="editorial-section"
            aria-labelledby={`about-category-${category}`}
          >
            <h2
              id={`about-category-${category}`}
              className="editorial-section__heading"
            >
              {label}
            </h2>
            <Glass
              variant="regular"
              className="floating-island editorial-group-card"
            >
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
            </Glass>
          </section>
        );
      })}

      <Glass
        variant="regular"
        className="floating-island editorial-group-card editorial-group-card--compact"
      >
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
      </Glass>
    </div>
  );
}

function InfoSpecTile({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: ReactNode;
  value: ReactNode;
}) {
  return (
    <div className="about-spec-tile">
      <span className="about-spec-tile__icon" aria-hidden="true">
        {icon}
      </span>
      <div className="about-spec-tile__copy">
        <span className="about-spec-tile__label">{label}</span>
        <strong className="about-spec-tile__value">{value}</strong>
      </div>
    </div>
  );
}
