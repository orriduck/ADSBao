
import { useState, type ReactNode } from "react";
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
import BrandLogo from "@/components/brand/BrandLogo";
import GlassLens from "@/components/ui/glass-lens/GlassLens";
import CinemaHeroBanner from "@/components/app-shell/CinemaHeroBanner";
import {
  ABOUT_BUILD_META,
  ABOUT_DATA_SOURCES,
  ABOUT_REPOSITORY,
} from "../../config/about";
import { getExternalLinkOpenTarget } from "@/models/app/aboutModel";
import { useI18n } from "@/hooks/useI18n";

const resolveCopy = (entry, t) => {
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
  all: { en: "All sources", zh: "全部来源" },
  traffic: { en: "Tracks", zh: "航迹" },
  weather: { en: "Weather", zh: "天气" },
  airport: { en: "Airports", zh: "机场" },
  context: { en: "Context", zh: "背景" },
};
const SOURCE_ICON = {
  "ADS-B": RadioTower,
  ICONS: Plane,
  PHOTO: Camera,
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
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const isZh = locale === "zh-CN";

  const openExternalLink = (event, href) => {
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

  const filteredSources =
    activeCategory === "all"
      ? ABOUT_DATA_SOURCES
      : ABOUT_DATA_SOURCES.filter(
          (source) =>
            (SOURCE_CATEGORY[source.glyph] || "context") === activeCategory,
        );

  return (
    <div className="cinema-showcase about-cinema-page">
      <CinemaHeroBanner
        eyebrow={
          <span className="cinema-brand-lockup" style={{ marginBottom: 0 }}>
            <BrandLogo size={24} className="cinema-brand-lockup__logo" />
            <span className="cinema-brand-lockup__name">ADSBao</span>
            {versionText ? (
              <span className="subpage-version-pill">{versionText}</span>
            ) : null}
          </span>
        }
        title={t("app.aboutTitle")}
        subtitle={t("app.aboutSubtitle")}
        videoSrc="/media/about-jetbridge.mp4"
        posterSrc="/media/about-jetbridge.jpg"
        badgeText="OPEN AVIATION DATA"
        footerMeta={
          <span>
            {ABOUT_DATA_SOURCES.length} {isZh ? "个公开航空与地图数据源" : "open aviation & map sources"}
          </span>
        }
      />

      {/* ACT II: Build & Architecture Spec Triptych */}
      <section className="about-cinema-specs">
        <div className="cinema-section-inner">
          <div className="about-cinema-spec-grid">
            {version ? (
              <InfoSpecCard
                icon={<Tag className="size-4" aria-hidden="true" />}
                label={version.labelKey ? t(version.labelKey) : version.label}
                value={<span className="font-code">{versionText}</span>}
              />
            ) : null}
            {sections.map((section, index) => (
              <InfoSpecCard
                key={section.label}
                icon={
                  index === 0 ? (
                    <Layers3 className="size-4" aria-hidden="true" />
                  ) : (
                    <Network className="size-4" aria-hidden="true" />
                  )
                }
                label={section.labelKey ? t(section.labelKey) : section.label}
                value={section.items
                  .map((item) => resolveCopy(item, t))
                  .join(" · ")}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ACT III: Stylized Data Sources Stage with Interactive Category Pills */}
      <section className="about-cinema-sources">
        <div className="cinema-section-inner">
          <header className="cinema-explore__header">
            <span className="cinema-explore__eyebrow">
              {isZh ? "数据与信号源" : "Data & Signals"}
            </span>
            <h2 className="cinema-explore__title">
              {isZh
                ? "每一条航迹背后的公开网络。"
                : "Open feeds behind every track."}
            </h2>

            <div
              className="cinema-explore__pills glass-lens-host"
              role="tablist"
              aria-label={isZh ? "数据源分类" : "Source categories"}
            >
              <GlassLens activeKey={activeCategory} layoutKey={locale} />
              {(["all", ...CATEGORY_ORDER] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === cat}
                  className={`cinema-filter-pill${activeCategory === cat ? " is-active" : ""}`}
                  onClick={() => setActiveCategory(cat)}
                >
                  {CATEGORY_LABEL[cat][isZh ? "zh" : "en"]}
                </button>
              ))}
            </div>
          </header>

          <div key={activeCategory} className="about-sources-grid adsbao-panel-swap">
            {filteredSources.map((source) => {
              const SourceIcon = SOURCE_ICON[source.glyph];
              const categoryKey = SOURCE_CATEGORY[source.glyph] || "context";
              return (
                <article
                  key={source.host || source.title || source.glyph}
                  className="about-source-tile apple-surface-card group relative"
                >
                  <a
                    {...getExternalLinkOpenTarget(source.href)}
                    onClick={(event) => openExternalLink(event, source.href)}
                    aria-label={`${source.titleKey ? t(source.titleKey) : source.title} (${source.host})`}
                    className="absolute inset-0 z-0 rounded-[inherit]"
                  />
                  <div className="about-source-tile__top relative z-10 pointer-events-none">
                    <span
                      className="about-source-tile__icon"
                      aria-hidden="true"
                    >
                      {SourceIcon ? <SourceIcon className="size-[18px]" /> : null}
                    </span>
                    <span className="about-source-tile__glyph">
                      {source.glyph}
                    </span>
                    <ArrowUpRight
                      className="about-source-tile__arrow"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="about-source-tile__body relative z-10 pointer-events-none">
                    <strong className="about-source-tile__title">
                      {source.titleKey ? t(source.titleKey) : source.title}
                    </strong>
                    <p className="about-source-tile__desc">
                      {source.descriptionKey
                        ? t(source.descriptionKey)
                        : source.description}
                    </p>
                  </div>

                  <div className="about-source-tile__footer relative z-10 pointer-events-none">
                    <span className="inline-flex items-center gap-2">
                      <span>
                        {CATEGORY_LABEL[categoryKey][isZh ? "zh" : "en"]}
                      </span>
                      {source.licenseHref && source.licenseLabel ? (
                        <a
                          {...getExternalLinkOpenTarget(source.licenseHref)}
                          onClick={(event) => {
                            event.stopPropagation();
                            openExternalLink(event, source.licenseHref);
                          }}
                          className="pointer-events-auto underline decoration-current/40 underline-offset-2 hover:decoration-current"
                        >
                          {source.licenseLabel}
                        </a>
                      ) : null}
                    </span>
                    {source.host ? (
                      <span className="about-source-tile__host">
                        {source.host}
                      </span>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* ACT IV: Open-Source Closing Card */}
      <section className="about-cinema-repo">
        <div className="cinema-section-inner">
          <a
            {...getExternalLinkOpenTarget(ABOUT_REPOSITORY.href)}
            onClick={(event) => openExternalLink(event, ABOUT_REPOSITORY.href)}
            className="about-repo-banner apple-surface-card group"
          >
            <span className="about-repo-banner__icon" aria-hidden="true">
              <Github className="size-6" />
            </span>
            <div className="about-repo-banner__copy">
              <strong className="about-repo-banner__title">
                {ABOUT_REPOSITORY.name}
              </strong>
              <span className="about-repo-banner__desc">
                {ABOUT_REPOSITORY.licenseKey
                  ? t(ABOUT_REPOSITORY.licenseKey)
                  : ABOUT_REPOSITORY.license}
              </span>
            </div>
            <span className="about-repo-banner__pill">
              <span>GitHub</span>
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </span>
          </a>
        </div>
      </section>
    </div>
  );
}

function InfoSpecCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: ReactNode;
  value: ReactNode;
}) {
  return (
    <div className="about-cinema-spec-card apple-surface-card">
      <div className="about-cinema-spec-card__head">
        <span className="about-source-tile__icon" aria-hidden="true">
          {icon}
        </span>
        <span className="about-cinema-spec-card__label">{label}</span>
      </div>
      <strong className="about-cinema-spec-card__value">{value}</strong>
    </div>
  );
}
