import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import BrandLogo from "@/components/brand/BrandLogo";
import CinemaHeroBanner from "@/components/app-shell/CinemaHeroBanner";
import GlassLens from "@/components/ui/glass-lens/GlassLens";
import { MECHANISM_ITEMS } from "@/config/mechanism";
import { ADSBAO_SITE_VERSION } from "@/config/siteMeta";
import { useI18n } from "@/hooks/useI18n";
import { cn } from "@/lib/utils";

type MechanismItem = (typeof MECHANISM_ITEMS)[number];
type MechanismItemId = MechanismItem["id"];

export default function MechanismPanel() {
  const { locale, t } = useI18n();
  const isZh = locale === "zh-CN";
  const [selectedId, setSelectedId] = useState<MechanismItemId>(
    MECHANISM_ITEMS[0].id,
  );
  const [mobileExpandedId, setMobileExpandedId] =
    useState<MechanismItemId | null>(MECHANISM_ITEMS[0]?.id ?? null);

  const groups: Array<{
    groupKey: string;
    items: Array<{ item: MechanismItem; globalIndex: number }>;
  }> = [];

  MECHANISM_ITEMS.forEach((item, index) => {
    const existing = groups[groups.length - 1];
    if (existing && existing.groupKey === item.groupKey) {
      existing.items.push({ item, globalIndex: index });
    } else {
      groups.push({
        groupKey: item.groupKey,
        items: [{ item, globalIndex: index }],
      });
    }
  });

  const activeEntry =
    MECHANISM_ITEMS.find((item) => item.id === selectedId) ??
    MECHANISM_ITEMS[0];
  const activeGlobalIndex = Math.max(
    0,
    MECHANISM_ITEMS.findIndex((item) => item.id === activeEntry.id),
  );
  const activeFlowLabels =
    "flowKeys" in activeEntry ? activeEntry.flowKeys.map((key) => t(key)) : [];

  return (
    <div className="cinema-showcase mechanism-cinema-page">
      <CinemaHeroBanner
        eyebrow={
          <span className="cinema-brand-lockup" style={{ marginBottom: 0 }}>
            <BrandLogo size={24} className="cinema-brand-lockup__logo" />
            <span className="cinema-brand-lockup__name">ADSBao</span>
            <span className="subpage-version-pill">{ADSBAO_SITE_VERSION}</span>
          </span>
        }
        title={t("app.mechanismTitle")}
        subtitle={t("app.mechanismSubtitle")}
        videoSrc="/media/reel-cockpit.mp4"
        posterSrc="/media/reel-cockpit.jpg"
        badgeText="1090 MHz · SSE · EDGE"
        footerMeta={
          <span>
            {MECHANISM_ITEMS.length}{" "}
            {isZh ? "项核心实时管线与视觉机制" : "real-time pipeline & visual systems"}
          </span>
        }
      />

      {/* ACT II (Desktop): Apple PROLED-Style Interactive Split-Stage Architecture Explorer */}
      <section className="mechanism-cinema-stage">
        <div className="cinema-section-inner">
          <div className="mechanism-split-desktop">
            <div
              className="mechanism-pill-rail glass-lens-host"
              role="tablist"
              aria-orientation="vertical"
              aria-label={t("app.mechanismTitle")}
            >
              <GlassLens activeKey={activeEntry.id} layoutKey={locale} />
              {groups.map((group) => (
                <div key={group.groupKey} className="mechanism-pill-group">
                  <h2 className="mechanism-pill-group__label">
                    {t(group.groupKey)}
                  </h2>
                  <div className="mechanism-pill-group__list">
                    {group.items.map(({ item, globalIndex }) => {
                      const active = item.id === activeEntry.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          className={`mechanism-topic-pill${active ? " is-active" : ""}`}
                          onClick={() => setSelectedId(item.id)}
                        >
                          <span
                            className="mechanism-topic-pill__plus"
                            aria-hidden="true"
                          >
                            <Plus className="size-3.5" />
                          </span>
                          <span className="mechanism-topic-pill__copy">
                            <span className="mechanism-topic-pill__title">
                              {t(item.titleKey)}
                            </span>
                            <span className="mechanism-topic-pill__signal">
                              {String(globalIndex + 1).padStart(2, "0")} ·{" "}
                              {t(item.signalKey)}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mechanism-detail-stage-wrap">
              <article
                key={activeEntry.id}
                role="tabpanel"
                className="mechanism-detail-stage apple-surface-card adsbao-panel-swap"
              >
                <div className="mechanism-detail-stage__top">
                  <span className="mechanism-detail-stage__index">
                    {String(activeGlobalIndex + 1).padStart(2, "0")} /{" "}
                    {String(MECHANISM_ITEMS.length).padStart(2, "0")}
                  </span>
                  <span className="mechanism-detail-stage__group">
                    {t(activeEntry.groupKey)}
                  </span>
                </div>

                <h3 className="mechanism-detail-stage__title">
                  {t(activeEntry.titleKey)}
                </h3>
                <p className="mechanism-detail-stage__signal">
                  {t(activeEntry.signalKey)}
                </p>

                <p className="mechanism-detail-stage__body">
                  {t(activeEntry.bodyKey)}
                </p>

                <MechanismFlow
                  label={t("mechanism.flowLabel")}
                  steps={activeFlowLabels}
                />

                <ol className="mechanism-detail-notes">
                  {activeEntry.detailKeys.map((key, detailIndex) => (
                    <li key={key} className="mechanism-detail-note">
                      <span
                        aria-hidden="true"
                        className="mechanism-detail-note__idx"
                      >
                        {String(detailIndex + 1).padStart(2, "0")}
                      </span>
                      <span className="mechanism-detail-note__text">
                        {t(key)}
                      </span>
                    </li>
                  ))}
                </ol>
              </article>
            </div>
          </div>

          {/* ACT II (Mobile): Touch-friendly Grouped Accordion */}
          <div className="mechanism-mobile-stack">
            {groups.map((group) => (
              <section
                key={group.groupKey}
                className="editorial-section"
                aria-label={t(group.groupKey)}
              >
                <h2 className="editorial-section__heading">
                  {t(group.groupKey)}
                </h2>
                <div className="apple-surface-card editorial-group-card">
                  <ol className="editorial-list">
                    {group.items.map(({ item, globalIndex }) => {
                      const expanded = item.id === mobileExpandedId;
                      const panelId = `mechanism-m-${item.id}`;
                      const flowLabels =
                        "flowKeys" in item
                          ? item.flowKeys.map((key) => t(key))
                          : [];

                      return (
                        <li
                          key={item.id}
                          className="mechanism-item"
                          data-expanded={expanded ? "true" : undefined}
                        >
                          <button
                            type="button"
                            aria-expanded={expanded}
                            aria-controls={panelId}
                            onClick={() =>
                              setMobileExpandedId(expanded ? null : item.id)
                            }
                            className="mechanism-item__trigger group"
                          >
                            <span
                              className="mechanism-item__index"
                              aria-hidden="true"
                            >
                              {String(globalIndex + 1).padStart(2, "0")}
                            </span>
                            <span className="mechanism-item__copy">
                              <strong className="mechanism-item__title">
                                {t(item.titleKey)}
                              </strong>
                              <span className="mechanism-item__signal">
                                {t(item.signalKey)}
                              </span>
                            </span>
                            <ChevronRight
                              aria-hidden="true"
                              className="mechanism-item__chevron group-aria-expanded:rotate-90"
                            />
                          </button>

                          <div
                            id={panelId}
                            className={cn(
                              "mechanism-item__detail-grid grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                              expanded
                                ? "grid-rows-[1fr] opacity-100"
                                : "grid-rows-[0fr] opacity-0",
                            )}
                          >
                            <div className="min-h-0 overflow-hidden">
                              <div className="mechanism-item__detail">
                                <p className="mechanism-item__body">
                                  {t(item.bodyKey)}
                                </p>
                                <MechanismFlow
                                  label={t("mechanism.flowLabel")}
                                  steps={flowLabels}
                                />
                                <ol className="mechanism-item__notes">
                                  {item.detailKeys.map((key, detailIndex) => (
                                    <li key={key}>
                                      <span
                                        aria-hidden="true"
                                        className="mechanism-item__note-index"
                                      >
                                        {String(detailIndex + 1).padStart(
                                          2,
                                          "0",
                                        )}
                                      </span>
                                      <span className="min-w-0">{t(key)}</span>
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </section>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function MechanismFlow({ label, steps }: { label: string; steps: string[] }) {
  if (!steps.length) return null;

  return (
    <div className="mechanism-flow">
      <span className="mechanism-flow__label">{label}</span>
      <ol className="mechanism-flow__steps">
        {steps.map((step, index) => (
          <li key={`${step}-${index}`} className="mechanism-flow__step">
            <span className="mechanism-flow__pill">{step}</span>
            {index < steps.length - 1 ? (
              <span aria-hidden="true" className="mechanism-flow__arrow">
                →
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
