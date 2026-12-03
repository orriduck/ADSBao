import { useState, type CSSProperties } from "react";
import { useI18n } from "@/features/app-shell/i18n/useI18n";

const CARD_WIDTH_PX = 280;
const PHOTO_VISIBLE_HEIGHT_RATIO = 0.9;
const DEFAULT_PHOTO_ASPECT_HEIGHT_RATIO = 2 / 3;

function resolveVisiblePhotoHeight(photo) {
  const width = Number(photo?.width);
  const height = Number(photo?.height);
  const heightRatio =
    Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
      ? height / width
      : DEFAULT_PHOTO_ASPECT_HEIGHT_RATIO;

  return Math.round(CARD_WIDTH_PX * heightRatio * PHOTO_VISIBLE_HEIGHT_RATIO);
}

export default function AircraftPreviewMediaCard({ photo, onError }) {
  const { t } = useI18n();
  const [loadedSrc, setLoadedSrc] = useState("");
  const src = String(photo?.src || "");
  const loaded = Boolean(src) && loadedSrc === src;
  const credit = photo?.photographer || photo?.source || "";
  const style = {
    "--aircraft-preview-media-height": `${resolveVisiblePhotoHeight(photo)}px`,
  } as CSSProperties;

  return (
    <div
      className="aircraft-preview-media-card aircraft-preview-media-card--photo"
      data-photo-loaded={loaded ? "true" : "false"}
      style={style}
    >
      <div className="aircraft-preview-media-card__photo">
        <img
          className="aircraft-preview-media-card__image media-photo-color"
          src={src}
          width={photo.width || CARD_WIDTH_PX}
          height={photo.height || Math.round(CARD_WIDTH_PX * DEFAULT_PHOTO_ASPECT_HEIGHT_RATIO)}
          alt=""
          draggable="false"
          onLoad={() => setLoadedSrc(src)}
          onError={onError}
        />
      </div>
      {credit ? (
        <span className="aircraft-preview-photo__credit">
          {t("preview.photoCreditPrefix")}
          {credit}
        </span>
      ) : null}
    </div>
  );
}
