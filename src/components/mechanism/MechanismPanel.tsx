import { Fragment } from "react";
import { Link } from "react-router-dom";
import BrandLogo from "@/components/brand/BrandLogo";
import { MECHANISM_ITEMS } from "@/config/mechanism";
import { ADSBAO_SITE_VERSION } from "@/config/siteMeta";
import { buildPageNavigationHref } from "@/models/app/navigationModel";
import { useI18n } from "@/hooks/useI18n";

type MechanismItem = (typeof MECHANISM_ITEMS)[number];

export default function MechanismPanel() {
  const { locale, t } = useI18n();
  const isZh = locale === "zh-CN";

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
    <article className="adsbao-doc">
      <header className="adsbao-doc__header">
        <div className="adsbao-doc__kicker">
          <BrandLogo size={20} className="adsbao-doc__logo" />
          <span className="adsbao-doc__brand">ADSBao</span>
          <span className="subpage-version-pill">{ADSBAO_SITE_VERSION}</span>
          <span className="adsbao-doc__kicker-sep" aria-hidden="true">
            ·
          </span>
          <span className="adsbao-doc__kicker-note">
            1090 MHz · SSE · Edge
          </span>
        </div>

        <h1 className="adsbao-doc__title">{t("app.mechanismTitle")}</h1>
        <p className="adsbao-doc__lead">{t("app.mechanismSubtitle")}</p>
      </header>

      {groups.map((group, groupIndex) => (
        <Fragment key={group.groupKey}>
          {groupIndex > 0 ? <hr className="adsbao-doc__rule" /> : null}
          <section className="adsbao-doc__section" aria-label={t(group.groupKey)}>
            <h2 className="adsbao-doc__h2">{t(group.groupKey)}</h2>

            <div className="adsbao-doc__entries">
              {group.items.map(({ item, globalIndex }) => {
                const flowLabels =
                  "flowKeys" in item ? item.flowKeys.map((key) => t(key)) : [];
                return (
                  <section key={item.id} className="adsbao-doc__entry">
                    <h3 className="adsbao-doc__entry-title">
                      <span className="adsbao-doc__entry-index" aria-hidden="true">
                        {String(globalIndex + 1).padStart(2, "0")}
                      </span>
                      <span>{t(item.titleKey)}</span>
                    </h3>
                    <p className="adsbao-doc__signal">{t(item.signalKey)}</p>
                    <p className="adsbao-doc__p">{t(item.bodyKey)}</p>

                    {flowLabels.length > 0 ? (
                      <div
                        className="adsbao-doc__flow"
                        aria-label={t("mechanism.flowLabel")}
                      >
                        <span className="adsbao-doc__flow-label">
                          {t("mechanism.flowLabel")}:
                        </span>
                        <ol className="adsbao-doc__flow-steps">
                          {flowLabels.map((step, stepIndex) => (
                            <li
                              key={`${step}-${stepIndex}`}
                              className="adsbao-doc__flow-step"
                            >
                              <code className="adsbao-doc__code">{step}</code>
                              {stepIndex < flowLabels.length - 1 ? (
                                <span
                                  aria-hidden="true"
                                  className="adsbao-doc__flow-arrow"
                                >
                                  →
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : null}

                    <ul className="adsbao-doc__list">
                      {item.detailKeys.map((key) => (
                        <li key={key}>{t(key)}</li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          </section>
        </Fragment>
      ))}

      <footer className="adsbao-doc__footer">
        <span>
          {isZh
            ? `ADSBao · ${MECHANISM_ITEMS.length} 项核心实时机制`
            : `ADSBao · ${MECHANISM_ITEMS.length} core real-time systems`}
        </span>
        <nav className="adsbao-doc__footer-links" aria-label={t("nav.home")}>
          <Link to={buildPageNavigationHref("/", locale)} className="adsbao-doc__link">
            {t("nav.homePage")}
          </Link>
          <Link
            to={buildPageNavigationHref("/about", locale)}
            className="adsbao-doc__link"
          >
            {t("nav.about")}
          </Link>
        </nav>
      </footer>
    </article>
  );
}
