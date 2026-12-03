import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Glass } from "glisse";
import { MECHANISM_ITEMS } from "@/config/mechanism";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { cn } from "@/lib/utils";

type MechanismItem = (typeof MECHANISM_ITEMS)[number];
type MechanismItemId = MechanismItem["id"];

export default function MechanismPanel() {
  const { t } = useI18n();

  const architectureItems = MECHANISM_ITEMS.map((item, globalIndex) => ({
    item,
    globalIndex,
  })).filter(({ item }) => item.groupKey === "mechanism.groups.architecture");

  const coreMechanismItems = MECHANISM_ITEMS.map((item, globalIndex) => ({
    item,
    globalIndex,
  })).filter(({ item }) => item.groupKey === "mechanism.groups.mechanisms");

  const [selectedDesktopId, setSelectedDesktopId] = useState<MechanismItemId>(
    coreMechanismItems[0]?.item.id ?? MECHANISM_ITEMS[0].id,
  );
  const [expandedMobileId, setExpandedMobileId] =
    useState<MechanismItemId | null>(coreMechanismItems[0]?.item.id ?? null);

  const activeDesktopEntry =
    coreMechanismItems.find(({ item }) => item.id === selectedDesktopId) ??
    coreMechanismItems[0];

  return (
    <div className="mechanism-showcase">
      {architectureItems.length > 0 ? (
        <section
          className="mechanism-band"
          aria-labelledby="mechanism-group-architecture"
        >
          <div className="home-section-head">
            <h2
              id="mechanism-group-architecture"
              className="home-section-head__title"
            >
              {t("mechanism.groups.architecture")}
            </h2>
          </div>

          <div className="mechanism-arch-grid">
            {architectureItems.map(({ item, globalIndex }) => {
              const flowLabels =
                "flowKeys" in item ? item.flowKeys.map((key) => t(key)) : [];
              return (
                <Glass
                  key={item.id}
                  variant="regular"
                  className="mechanism-arch-card"
                >
                  <div className="mechanism-arch-card__head">
                    <span className="mechanism-arch-card__index" aria-hidden="true">
                      {String(globalIndex + 1).padStart(2, "0")}
                    </span>
                    <div className="mechanism-arch-card__titles">
                      <h3 className="mechanism-arch-card__title">
                        {t(item.titleKey)}
                      </h3>
                      <p className="mechanism-arch-card__signal">
                        {t(item.signalKey)}
                      </p>
                    </div>
                  </div>

                  <p className="mechanism-item__body">{t(item.bodyKey)}</p>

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
                          {String(detailIndex + 1).padStart(2, "0")}
                        </span>
                        <span className="min-w-0">{t(key)}</span>
                      </li>
                    ))}
                  </ol>
                </Glass>
              );
            })}
          </div>
        </section>
      ) : null}

      {coreMechanismItems.length > 0 ? (
        <section
          className="mechanism-band"
          aria-labelledby="mechanism-group-mechanisms"
        >
          <div className="home-section-head">
            <h2
              id="mechanism-group-mechanisms"
              className="home-section-head__title"
            >
              {t("mechanism.groups.mechanisms")}
            </h2>
            <p className="home-section-head__desc">
              {t("mechanism.count", { count: MECHANISM_ITEMS.length })}
            </p>
          </div>

          {/* Desktop: Apple Engineering Master-Detail Inspector */}
          <div className="mechanism-inspector hidden lg:grid">
            <div
              className="apple-surface-card mechanism-inspector__rail"
              role="tablist"
              aria-orientation="vertical"
              aria-label={t("mechanism.groups.mechanisms")}
            >
              {coreMechanismItems.map(({ item, globalIndex }) => {
                const active = item.id === activeDesktopEntry?.item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`mechanism-tab-${item.id}`}
                    aria-selected={active}
                    aria-controls={`mechanism-stage-${item.id}`}
                    data-active={active ? "true" : undefined}
                    onClick={() => setSelectedDesktopId(item.id)}
                    className="mechanism-rail-item group"
                  >
                    <span className="mechanism-item__index" aria-hidden="true">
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
                      className="mechanism-rail-item__chevron"
                    />
                  </button>
                );
              })}
            </div>

            {activeDesktopEntry ? (
              <div
                role="tabpanel"
                id={`mechanism-stage-${activeDesktopEntry.item.id}`}
                aria-labelledby={`mechanism-tab-${activeDesktopEntry.item.id}`}
                className="apple-surface-card mechanism-inspector__stage"
              >
                <div className="mechanism-stage__head">
                  <span className="mechanism-stage__num" aria-hidden="true">
                    {String(activeDesktopEntry.globalIndex + 1).padStart(2, "0")}
                  </span>
                  <div className="mechanism-stage__titles">
                    <h3 className="mechanism-stage__title">
                      {t(activeDesktopEntry.item.titleKey)}
                    </h3>
                    <p className="mechanism-stage__signal">
                      {t(activeDesktopEntry.item.signalKey)}
                    </p>
                  </div>
                </div>

                <p className="mechanism-stage__body">
                  {t(activeDesktopEntry.item.bodyKey)}
                </p>

                <MechanismFlow
                  label={t("mechanism.flowLabel")}
                  steps={
                    "flowKeys" in activeDesktopEntry.item
                      ? activeDesktopEntry.item.flowKeys.map((key) => t(key))
                      : []
                  }
                />

                <ol className="mechanism-item__notes">
                  {activeDesktopEntry.item.detailKeys.map((key, detailIndex) => (
                    <li key={key}>
                      <span
                        aria-hidden="true"
                        className="mechanism-item__note-index"
                      >
                        {String(detailIndex + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0">{t(key)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </div>

          {/* Mobile & Tablet: Full-Width Natural Accordion Group */}
          <div className="apple-surface-card editorial-group-card mechanism-mobile-accordion lg:hidden">
            <ol className="editorial-list">
              {coreMechanismItems.map(({ item, globalIndex }) => {
                const expanded = item.id === expandedMobileId;
                const panelId = `mechanism-mobile-${item.id}`;
                const flowLabels =
                  "flowKeys" in item ? item.flowKeys.map((key) => t(key)) : [];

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
                        setExpandedMobileId(expanded ? null : item.id)
                      }
                      className="mechanism-item__trigger group"
                    >
                      <span className="mechanism-item__index" aria-hidden="true">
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
                          <p className="mechanism-item__body">{t(item.bodyKey)}</p>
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
                                  {String(detailIndex + 1).padStart(2, "0")}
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
      ) : null}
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
