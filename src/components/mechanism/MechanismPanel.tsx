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
  const [expandedId, setExpandedId] = useState<MechanismItemId | null>(
    MECHANISM_ITEMS[0]?.id ?? null,
  );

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

  return (
    <div className="editorial-section-stack">
      {groups.map((group) => (
        <section
          key={group.groupKey}
          className="editorial-section"
          aria-label={t(group.groupKey)}
        >
          <h2 className="editorial-section__heading">{t(group.groupKey)}</h2>
          <Glass
            variant="regular"
            className="floating-island editorial-group-card"
          >
            <ol className="editorial-list">
              {group.items.map(({ item, globalIndex }) => {
                const expanded = item.id === expandedId;
                const panelId = `mechanism-${item.id}`;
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
                      onClick={() => setExpandedId(expanded ? null : item.id)}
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
          </Glass>
        </section>
      ))}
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
