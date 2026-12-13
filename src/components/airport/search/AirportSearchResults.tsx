import { useCallback, useRef } from "react";
import MatrixLoader from "@/components/loading/MatrixLoader";
import { ChevronRight, Radar, SearchX } from "lucide-react";
import AirportRow from "./AirportRow";
import { AirportListRow } from "./AirportListRow";
import { useI18n } from "@/hooks/useI18n";

function SearchState({ icon, title, detail = null }) {
  return (
    <div role="status" className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
      <span
        aria-hidden="true"
        className="flex size-9 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--atc-text)_6%,transparent)] text-atc-faint"
      >
        {icon}
      </span>
      <span className="fs-title max-w-[24ch] text-atc-dim">{title}</span>
      {detail ? (
        <span className="fs-desc max-w-[28ch] text-atc-faint">{detail}</span>
      ) : null}
    </div>
  );
}

export function AirportSearchResults({
  query,
  rows,
  loading,
  error,
  countLabel,
  onRetry,
  onClear,
  onOpen,
  onPrefetch,
  trackingCallsign = "",
  onTrackFlight,
}) {
  const { t } = useI18n();
  const hasResults = Boolean(trackingCallsign || rows.length);
  const listRef = useRef<HTMLUListElement>(null);
  const plateRef = useRef<HTMLSpanElement>(null);
  const plateLitRef = useRef(false);

  const movePlateTo = useCallback((target: EventTarget | null) => {
    const list = listRef.current;
    const plate = plateRef.current;
    if (!list || !plate || !(target instanceof HTMLElement)) return;
    const row = target.closest<HTMLElement>("[data-search-result]");
    if (!row || !list.contains(row)) return;
    const listRect = list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const y = rowRect.top - listRect.top + list.scrollTop;
    const h = rowRect.height;
    if (!plateLitRef.current) {
      plate.style.transition = "none";
      plate.style.transform = `translate3d(0, ${y}px, 0)`;
      plate.style.height = `${h}px`;
      void plate.offsetHeight;
      plate.style.transition = "";
      plateLitRef.current = true;
    } else {
      plate.style.transform = `translate3d(0, ${y}px, 0)`;
      plate.style.height = `${h}px`;
    }
    plate.setAttribute("data-visible", "true");
  }, []);

  const hidePlate = useCallback(() => {
    plateLitRef.current = false;
    plateRef.current?.removeAttribute("data-visible");
  }, []);

  return (
    <div className="apple-surface-card home-discovery-card home-search-results-card pointer-events-auto">
      <div className="dither-content-stack flex flex-col">
        <section
          className="airport-search-results dither-section-flow min-w-0"
          aria-labelledby="airport-search-results-heading"
        >
          <div className="flex items-center justify-between px-2.5 pb-2 pt-1 text-[12px] text-atc-dim">
            <span id="airport-search-results-heading" className="font-medium">
              {t("search.searchResults")}
            </span>
            <span
              id="home-search-status"
              role="status"
              aria-live="polite"
              className="tabular-nums text-atc-faint"
            >
              {error ? t("search.searchAirportsError") : countLabel}
            </span>
          </div>

          {loading && !hasResults ? (
            <SearchState
              icon={<MatrixLoader size="md" />}
              title={t("search.searchingAirports")}
            />
          ) : error && !hasResults ? (
            <SearchState
              icon={<SearchX size={17} strokeWidth={2} />}
              title={t("search.searchAirportsError")}
              detail={t("search.errorHint")}
            />
          ) : !hasResults ? (
            <SearchState
              icon={<Radar size={17} strokeWidth={2} />}
              title={t("search.noAirportMatched", { query: query.trim() })}
              detail={t("search.emptyHint")}
            />
          ) : (
            <ul
              ref={listRef}
              className="app-list-motion dither-list adsbao-search-results-list relative flex flex-col gap-0"
              onPointerOver={(event) => movePlateTo(event.target)}
              onFocus={(event) => movePlateTo(event.target)}
              onPointerLeave={hidePlate}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  hidePlate();
                }
              }}
            >
              <span
                ref={plateRef}
                aria-hidden="true"
                className="adsbao-search-results-plate"
              />
              {trackingCallsign ? (
                <li>
                  <AirportListRow
                    as="button"
                    data-search-result="true"
                    pill={t("search.trackFlightPill")}
                    railMotionKind="code"
                    title={t("search.trackFlight", { callsign: trackingCallsign })}
                    subtitle={t("search.trackFlightHint")}
                    trailing={<ChevronRight className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => onTrackFlight?.(trackingCallsign)}
                  />
                </li>
              ) : null}
              {rows.map((airport, index) => (
                <AirportRow
                  key={airport.icao || airport.code || airport.name}
                  airport={airport}
                  motionOrder={Math.min(index, 5)}
                  searchResult
                  onOpen={onOpen}
                  onPrefetch={onPrefetch}
                />
              ))}
            </ul>
          )}
          {!loading && (error || !hasResults) ? (
            <div className="soft-search-recovery">
              {error ? (
                <button type="button" className="soft-button" onClick={onRetry}>
                  {t("search.retry")}
                </button>
              ) : null}
              <button type="button" className="soft-button" onClick={onClear}>
                {t("search.browse")}
              </button>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
