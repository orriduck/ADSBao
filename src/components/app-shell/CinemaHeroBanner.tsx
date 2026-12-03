import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

type CinemaHeroBannerProps = {
  eyebrow: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  videoSrc: string;
  posterSrc: string;
  badgeText: string;
  footerMeta?: ReactNode;
};

export default function CinemaHeroBanner({
  eyebrow,
  title,
  subtitle,
  videoSrc,
  posterSrc,
  badgeText,
  footerMeta,
}: CinemaHeroBannerProps) {
  const { t } = useI18n();
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(() => {
    if (typeof window === "undefined") return true;
    return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  const [isInView, setIsInView] = useState(true);

  useEffect(() => {
    const node = stageRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.08 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying && isInView) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [isPlaying, isInView]);

  return (
    <section className="subpage-cinema-hero">
      <div className="cinema-section-inner subpage-cinema-hero__inner">
        <header className="subpage-cinema-hero__header">
          <div className="subpage-cinema-hero__eyebrow">{eyebrow}</div>
          <h1 className="subpage-cinema-hero__title">{title}</h1>
          {subtitle ? (
            <p className="subpage-cinema-hero__subtitle">{subtitle}</p>
          ) : null}
        </header>

        <div ref={stageRef} className="subpage-cinema-stage">
          <div className="cinema-hero__glow" aria-hidden="true" />
          <div className="subpage-cinema-frame">
            <video
              ref={videoRef}
              className="cinema-hero__video"
              src={videoSrc}
              poster={posterSrc}
              autoPlay={isPlaying}
              loop
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
            />
            <div className="cinema-hero__vignette" aria-hidden="true" />
            <div className="cinema-hero__hud-top" aria-hidden="true">
              <span className="cinema-hero__live-dot" />
              <span>{badgeText}</span>
            </div>
            {footerMeta ? (
              <div className="subpage-cinema-frame__meta">{footerMeta}</div>
            ) : null}
            <button
              type="button"
              className="cinema-hero__film-toggle"
              aria-label={
                isPlaying
                  ? t("search.discovery.cinema.pauseFilm")
                  : t("search.discovery.cinema.playFilm")
              }
              onClick={() => setIsPlaying((prev) => !prev)}
            >
              {isPlaying ? (
                <Pause className="size-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play
                  className="size-3.5 fill-current translate-x-[0.5px]"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
