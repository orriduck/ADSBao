import { Glass } from "glisse";

type SidebarLoadingSkeletonProps = {
  variant?: "airport" | "flight";
  section?: "header" | "content";
  surface?: "islands" | "sheet";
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
  surface = "islands",
}: Omit<SidebarLoadingSkeletonProps, "section">) {
  const inner = (
    <>
      <div className="sidebar-compact-header">
        <div className="sidebar-compact-header__top">
          <Placeholder className="h-5 w-20" />
          <Placeholder className="h-3.5 w-32" />
        </div>
      </div>

      <div className="sidebar-telemetry-strip">
        <Placeholder className="h-3.5 w-16 rounded-full" />
        <Placeholder className="h-3.5 w-10 rounded-full" />
        <Placeholder className="h-3.5 w-10 rounded-full" />
        <Placeholder className="h-3.5 w-12 rounded-full" />
      </div>
    </>
  );

  if (surface === "sheet") {
    return (
      <div
        aria-hidden="true"
        className="mobile-sheet-overview sidebar-loading-skeleton sidebar-loading-skeleton--header pointer-events-auto"
        data-skeleton-variant={variant}
      >
        {inner}
      </div>
    );
  }

  return (
    <Glass
      variant="regular"
      aria-hidden="true"
      className="floating-island sidebar-header-island sidebar-loading-skeleton sidebar-loading-skeleton--header pointer-events-auto"
      data-skeleton-variant={variant}
    >
      {inner}
    </Glass>
  );
}

export function SidebarLoadingContent({
  surface = "islands",
}: Pick<SidebarLoadingSkeletonProps, "surface">) {
  if (surface === "sheet") {
    return (
      <div
        aria-hidden="true"
        className="sidebar-loading-skeleton sidebar-loading-skeleton--content flex min-h-0 flex-1 flex-col gap-2.5"
      >
        <div className="aircraft-table-search-row pointer-events-auto flex-none">
          <Placeholder className="h-[50px] flex-1 rounded-full" />
          <Placeholder className="size-[50px] rounded-full" />
        </div>
        <div className="mobile-sheet-flight-list pointer-events-auto">
          <LoadingRows />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="sidebar-loading-skeleton sidebar-loading-skeleton--content floating-islands-stack"
    >
      <div className="aircraft-table-search-row pointer-events-auto">
        <Placeholder className="h-11 flex-1 rounded-full" />
        <Placeholder className="size-11 rounded-full" />
      </div>
      <Glass
        variant="regular"
        className="floating-island floating-island--flight-list pointer-events-auto"
      >
        <div className="floating-island__scroll">
          <LoadingRows />
        </div>
      </Glass>
    </div>
  );
}

function LoadingRows() {
  return (
    <div className="sidebar-loading-skeleton__rows">
      {Array.from({ length: 5 }, (_, index) => (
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
