export default function MapAttribution({ color, shadowColor, hidden = false }) {
  return (
    <div
      className="map-attribution pointer-events-none absolute bottom-[calc(var(--app-bottom-dock-offset,max(14px,env(safe-area-inset-bottom)))+86px)] right-3 whitespace-nowrap font-sans text-[9px] md:bottom-3"
      style={{
        color,
        opacity: hidden ? 0 : 1,
        textShadow: `0 0 6px ${shadowColor}`,
      }}
    >
      OpenFreeMap / OpenMapTiles / OpenStreetMap
    </div>
  );
}
