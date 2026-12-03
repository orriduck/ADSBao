import { useCallback, useEffect, useRef, useState } from "react";
import { Glass } from "glisse";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import {
  CHANGELOG_PAGE_SIZE,
  CHANGELOG_RECENT,
  CHANGELOG_TOTAL_COUNT,
  loadChangelogHistory,
  resolveChangelogText,
  type ChangelogEntry as ProductChangelogEntry,
  type ChangelogLocalizedReleaseCopy,
} from "@/config/changelog";

export default function ChangelogPanel() {
  const { locale } = useI18n();
  const [historyReleases, setHistoryReleases] = useState<
    ProductChangelogEntry[]
  >([]);
  const [historyReleaseCopy, setHistoryReleaseCopy] = useState<
    Record<string, ChangelogLocalizedReleaseCopy>
  >({});
  const [historyLoadFailed, setHistoryLoadFailed] = useState(false);
  const [visibleCount, setVisibleCount] = useState(CHANGELOG_RECENT.length);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const historyRequestRef = useRef<Promise<unknown> | null>(null);

  const allLoadedReleases = [...CHANGELOG_RECENT, ...historyReleases];
  const visibleReleases = allLoadedReleases.slice(0, visibleCount);
  const featuredReleases = visibleReleases.slice(0, CHANGELOG_RECENT.length);
  const archiveReleases = visibleReleases.slice(CHANGELOG_RECENT.length);
  const hasMoreReleases = visibleCount < CHANGELOG_TOTAL_COUNT;

  const loadNextPage = useCallback(() => {
    const loadedCount = CHANGELOG_RECENT.length + historyReleases.length;
    if (visibleCount < loadedCount) {
      setVisibleCount((current) =>
        Math.min(
          current + CHANGELOG_PAGE_SIZE,
          loadedCount,
          CHANGELOG_TOTAL_COUNT,
        ),
      );
      return;
    }

    if (
      historyLoadFailed ||
      historyReleases.length > 0 ||
      historyRequestRef.current
    ) {
      return;
    }

    const request = loadChangelogHistory()
      .then((history) => {
        setHistoryReleases(history.releases);
        setHistoryReleaseCopy(history.localizedReleaseCopy);
        setVisibleCount((current) =>
          Math.min(
            current + CHANGELOG_PAGE_SIZE,
            CHANGELOG_RECENT.length + history.releases.length,
            CHANGELOG_TOTAL_COUNT,
          ),
        );
      })
      .catch(() => {
        setHistoryLoadFailed(true);
      })
      .finally(() => {
        historyRequestRef.current = null;
      });

    historyRequestRef.current = request;
  }, [historyLoadFailed, historyReleases.length, visibleCount]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMoreReleases) return;

    if (typeof IntersectionObserver === "undefined") {
      loadNextPage();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadNextPage();
      },
      { root: null, rootMargin: "480px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreReleases, loadNextPage]);

  return (
    <div className="changelog-editorial">
      <div className="changelog-editorial__featured">
        {featuredReleases.map((release, index) => (
          <Glass
            key={release.version}
            variant="regular"
            className={
              index === 0
                ? "floating-island changelog-release-card changelog-release-card--latest"
                : "floating-island changelog-release-card"
            }
          >
            <ChangelogReleaseRow
              release={release}
              locale={locale}
              isLatest={index === 0}
              localizedCopy={historyReleaseCopy[release.version]}
            />
          </Glass>
        ))}
      </div>

      {archiveReleases.length > 0 ? (
        <div className="changelog-archive-surface">
          <ol className="changelog-archive-list">
            {archiveReleases.map((release) => (
              <li key={release.version} className="changelog-archive-item">
                <ChangelogReleaseRow
                  release={release}
                  locale={locale}
                  isLatest={false}
                  localizedCopy={historyReleaseCopy[release.version]}
                />
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {hasMoreReleases ? (
        <div ref={sentinelRef} aria-hidden="true" className="h-2 w-full" />
      ) : null}
    </div>
  );
}

function resolveKindLabel(
  kind: ProductChangelogEntry["kind"],
  t: (key: string) => string,
) {
  if (kind === "patch") return t("changelog.kindPatch");
  if (kind === "breaking") return t("changelog.kindBreaking");
  return t("changelog.kindFeat");
}

function ChangelogReleaseRow({
  release,
  isLatest,
  locale,
  localizedCopy,
}: {
  release: ProductChangelogEntry;
  isLatest: boolean;
  locale: string;
  localizedCopy?: ChangelogLocalizedReleaseCopy;
}) {
  const { t } = useI18n();
  const localizedRelease = locale === "zh-CN" ? localizedCopy : null;
  const title =
    localizedRelease?.title || resolveChangelogText(release.title, locale);
  const summary =
    localizedRelease?.summary || resolveChangelogText(release.summary, locale);
  const highlights =
    localizedRelease?.highlights ||
    release.highlights.map((item) => resolveChangelogText(item, locale));

  return (
    <article
      className="changelog-entry"
      data-current={isLatest ? "true" : undefined}
    >
      <div className="changelog-entry__rail">
        <span className="changelog-entry__version">{release.version}</span>
        <div className="changelog-entry__badges">
          {isLatest ? (
            <span className="changelog-entry__badge changelog-entry__badge--current">
              {t("changelog.current")}
            </span>
          ) : null}
          {release.kind ? (
            <span className="changelog-entry__badge">
              {resolveKindLabel(release.kind, t)}
            </span>
          ) : null}
        </div>
      </div>

      <div className="changelog-entry__body">
        {title ? <h2 className="changelog-entry__title">{title}</h2> : null}
        {summary ? <p className="changelog-entry__summary">{summary}</p> : null}
        {Array.isArray(highlights) && highlights.length > 0 ? (
          <ul className="changelog-entry__highlights">
            {highlights.map((item, index) => (
              <li key={index}>
                <span
                  aria-hidden="true"
                  className="changelog-entry__highlight-index"
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0">{item}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}
