import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

const SLIDE_DURATION_MS = 6500;

const HIGHLIGHT_SLIDES = [
  {
    id: "tracks",
    tagKey: "search.discovery.cinema.slides.tracksTag",
    copyKey: "search.discovery.cinema.slides.tracksCopy",
    videoSrc: "/media/reel-tracks.mp4",
    posterSrc: "/media/reel-tracks.jpg",
    code: "FL360 · 462 KT",
  },
  {
    id: "approach",
    tagKey: "search.discovery.cinema.slides.approachTag",
    copyKey: "search.discovery.cinema.slides.approachCopy",
    videoSrc: "/media/reel-approach.mp4",
    posterSrc: "/media/reel-approach.jpg",
    code: "METAR · RWY 28R",
  },
  {
    id: "cockpit",
    tagKey: "search.discovery.cinema.slides.cockpitTag",
    copyKey: "search.discovery.cinema.slides.cockpitCopy",
    videoSrc: "/media/reel-cockpit.mp4",
    posterSrc: "/media/reel-cockpit.jpg",
    code: "LIVEATC · TWR",
  },
  {
    id: "spotter",
    tagKey: "search.discovery.cinema.slides.spotterTag",
    copyKey: "search.discovery.cinema.slides.spotterCopy",
    videoSrc: "/media/reel-spotter.mp4",
    posterSrc: "/media/reel-spotter.jpg",
    code: "30 NM · NEAR ME",
  },
] as const;

export default function HomeCinemaHighlights({
  onOpenNearMe,
}: {
  onOpenNearMe: () => void;
}) {
  const { t } = useI18n();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(() => {
    if (typeof window === "undefined") return true;
    return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  const [isInView, setIsInView] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  // Only decode/play video when section is near viewport (0% off-screen GPU cost)
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setIsInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: "140px 0px", threshold: 0.1 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Auto-advance slides smoothly while playing & visible
  useEffect(() => {
    if (!isPlaying || !isInView) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HIGHLIGHT_SLIDES.length);
    }, SLIDE_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [isPlaying, isInView, activeIndex]);

  // Sync HTMLVideoElement play/pause state cleanly
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying && isInView) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [isPlaying, isInView, activeIndex]);

  const activeSlide = HIGHLIGHT_SLIDES[activeIndex] ?? HIGHLIGHT_SLIDES[0];

  return (
    <section
      ref={sectionRef}
      className="cinema-highlights"
      aria-labelledby="cinema-highlights-heading"
    >
      <div className="cinema-section-inner">
        <div className="cinema-highlights__header">
          <h2
            id="cinema-highlights-heading"
            className="cinema-highlights__title"
          >
            {t("search.discovery.cinema.highlightsTitle")}
          </h2>
          <button
            type="button"
            onClick={onOpenNearMe}
            className="cinema-highlights__cta"
          >
            <span>{t("search.discovery.cinema.highlightsCta")}</span>
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div
          className="cinema-reel-stage"
          onTouchStart={(event) => {
            touchStartXRef.current = event.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(event) => {
            const startX = touchStartXRef.current;
            touchStartXRef.current = null;
            if (startX == null) return;
            const endX = event.changedTouches[0]?.clientX ?? startX;
            const delta = endX - startX;
            if (Math.abs(delta) < 42) return;
            setActiveIndex((prev) =>
              delta < 0
                ? (prev + 1) % HIGHLIGHT_SLIDES.length
                : (prev - 1 + HIGHLIGHT_SLIDES.length) %
                  HIGHLIGHT_SLIDES.length,
            );
          }}
        >
          <video
            key={activeSlide.id}
            ref={videoRef}
            className="cinema-reel-stage__video"
            src={activeSlide.videoSrc}
            poster={activeSlide.posterSrc}
            autoPlay={isPlaying && isInView}
            loop
            muted
            playsInline
            preload={isInView ? "auto" : "metadata"}
            aria-hidden="true"
          />

          <div className="cinema-reel-stage__scrim" aria-hidden="true" />

          <div className="cinema-reel-stage__copy" key={`copy-${activeSlide.id}`}>
            <span className="cinema-reel-stage__eyebrow">
              {t(activeSlide.tagKey)}
            </span>
            <p className="cinema-reel-stage__headline">
              {t(activeSlide.copyKey)}
            </p>
          </div>

          <span className="cinema-reel-stage__telemetry" aria-hidden="true">
            {activeSlide.code}
          </span>
        </div>

        <div className="cinema-reel-controls">
          <div
            className="cinema-reel-dots"
            role="tablist"
            aria-label={t("search.discovery.cinema.highlightsTitle")}
          >
            {HIGHLIGHT_SLIDES.map((slide, index) => {
              const selected = index === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={t(slide.tagKey)}
                  className={`cinema-reel-dot${selected ? " is-active" : ""}`}
                  onClick={() => setActiveIndex(index)}
                >
                  {selected ? (
                    <span
                      key={`${slide.id}-${isPlaying && isInView ? "play" : "pause"}`}
                      className={`cinema-reel-dot__fill${isPlaying && isInView ? " is-running" : ""}`}
                      style={{ animationDuration: `${SLIDE_DURATION_MS}ms` }}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="cinema-reel-toggle"
            aria-label={
              isPlaying
                ? t("search.discovery.cinema.pauseFilm")
                : t("search.discovery.cinema.playFilm")
            }
            onClick={() => setIsPlaying((prev) => !prev)}
          >
            {isPlaying ? (
              <Pause className="size-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="size-4 fill-current translate-x-[1px]" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
