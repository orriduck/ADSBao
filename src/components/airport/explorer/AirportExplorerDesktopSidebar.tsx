import AirportSidebar from "@/components/sidebar/AirportSidebar";

export default function AirportExplorerDesktopSidebar({
  open,
  width,
  sidebarProps,
}) {
  return (
    <div
      className="airport-desktop-sidebar relative isolate shrink-0"
      data-open={open ? "true" : "false"}
      aria-hidden={!open}
      inert={!open ? true : undefined}
      style={{ width }}
    >
      <div className="app-panel-transition h-full" style={{ width }}>
        <AirportSidebar {...sidebarProps} />
      </div>
    </div>
  );
}
