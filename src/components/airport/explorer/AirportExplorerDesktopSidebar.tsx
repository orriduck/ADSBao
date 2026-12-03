import AirportSidebar from "@/components/sidebar/AirportSidebar";

export default function AirportExplorerDesktopSidebar({
  open,
  width,
  compactLandscape = false,
  sidebarProps,
}) {
  return (
    <div
      className="airport-desktop-sidebar relative isolate shrink-0"
      data-open={open ? "true" : "false"}
      data-compact-landscape={compactLandscape ? "true" : undefined}
      aria-hidden={!open}
      inert={!open ? true : undefined}
      style={{ width }}
    >
      <div className="app-panel-transition h-full" style={{ width }}>
        <AirportSidebar {...sidebarProps} compactLandscape={compactLandscape} />
      </div>
    </div>
  );
}
