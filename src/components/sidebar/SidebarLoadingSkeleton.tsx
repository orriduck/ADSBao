type SidebarLoadingSkeletonProps = {
  variant?: "airport" | "flight";
  section?: "header" | "content";
};

function Placeholder({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`sidebar-loading-skeleton__bar ${className}`}
    />
  );
}

export function SidebarLoadingHeader({
  variant = "airport",
}: Omit<SidebarLoadingSkeletonProps, "section">) {
  return (
    <div
      aria-hidden="true"
      className="sidebar-loading-skeleton sidebar-loading-skeleton--header"
      data-variant={variant}
    >
      <div className="sidebar-compact-header">
        <div className="sidebar-compact-header__top">
          <Placeholder className="h-6 w-20" />
        </div>
        <div className="mt-2">
          <Placeholder className="h-3.5 w-44" />
        </div>
      </div>

      <div className="sidebar-telemetry-strip">
        <Placeholder className="h-6 w-16 rounded-full" />
        <Placeholder className="h-6 w-12 rounded-full" />
        <Placeholder className="h-6 w-11 rounded-full" />
        <Placeholder className="h-6 w-12 rounded-full" />
      </div>
    </div>
  );
}

export function SidebarLoadingContent() {
  return (
    <div
      aria-hidden="true"
      className="sidebar-loading-skeleton sidebar-loading-skeleton--content"
    >
      <div className="aircraft-table-search-row">
        <Placeholder className="h-8 flex-1 rounded-full" />
        <Placeholder className="size-8 rounded-full" />
      </div>
      <LoadingRows />
    </div>
  );
}

function LoadingRows() {
  return (
    <div className="sidebar-loading-skeleton__rows">
      {Array.from({ length: 7 }, (_, index) => (
        <div className="sidebar-loading-skeleton__row" key={index}>
          <Placeholder className="size-3.5 rounded" />
          <span className="sidebar-loading-skeleton__row-copy">
            <Placeholder className={index % 3 === 0 ? "h-3.5 w-16" : "h-3.5 w-20"} />
            <Placeholder className="ml-auto h-3 w-10" />
            <Placeholder className="h-3 w-12" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function SidebarLoadingRows() {
  return (
    <div
      aria-hidden="true"
      className="sidebar-loading-skeleton sidebar-loading-skeleton--content"
    >
      <LoadingRows />
    </div>
  );
}

export default function SidebarLoadingSkeleton({
  variant = "airport",
  section,
}: SidebarLoadingSkeletonProps) {
  if (section === "header") return <SidebarLoadingHeader variant={variant} />;
  if (section === "content") return <SidebarLoadingContent />;
  return (
    <>
      <SidebarLoadingHeader variant={variant} />
      <SidebarLoadingContent />
    </>
  );
}
