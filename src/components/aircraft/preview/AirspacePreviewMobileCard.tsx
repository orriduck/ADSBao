import { useI18n } from "@/features/app-shell/i18n/useI18n";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { resolveAirspacePreviewDisplay } from "@/features/airport/openaip/airspacePreviewDisplayModel";
import AirspacePreviewPager from "./AirspacePreviewPager";
import AirspaceStackBar from "./AirspaceStackBar";
import {
  MobilePreviewHeader,
  MobilePreviewIdentityBand,
  MobilePreviewMetaLine,
} from "./previewCardChrome";
import { Layers3 } from "lucide-react";

type AirspacePreviewMobileCardProps = {
  airspace?: Record<string, any> | null;
  airspaces?: Record<string, any>[] | null;
  selectedAirspaceId?: string;
  onSelectAirspace?: ((airspaceId: string) => void) | null;
};

export default function AirspacePreviewMobileCard({
  airspace,
  airspaces = null,
  selectedAirspaceId = "",
  onSelectAirspace = null,
}: AirspacePreviewMobileCardProps) {
  const { locale } = useI18n();
  const name = String(airspace?.name || "Airspace").trim();
  const display = resolveAirspacePreviewDisplay(airspace, locale);
  const typeAndClass = [display.type, display.classLabel]
    .filter(Boolean)
    .join(" / ");
  const items = [
    display.access ? <span key="access">{display.access}</span> : null,
    display.vertical ? <AnimatedNumber key="vertical" value={display.vertical} /> : null,
  ].filter(Boolean);

  return (
    <div className="mobile-preview-sign pointer-events-auto">
      <MobilePreviewIdentityBand icon={<Layers3 />}>
        <MobilePreviewHeader
          primary={name}
          primaryMono={false}
          secondary={typeAndClass || undefined}
        />
      </MobilePreviewIdentityBand>
      <div className="mobile-preview-stack-row">
        <MobilePreviewMetaLine items={items} />
        <AirspaceStackBar
          airspaces={airspaces?.length ? airspaces : airspace ? [airspace] : []}
          selectedAirspaceId={selectedAirspaceId}
          onSelectAirspace={onSelectAirspace}
          compact
        />
      </div>
      <div className="mobile-preview-selector-row">
        <AirspacePreviewPager
          airspaces={airspaces}
          selectedAirspaceId={selectedAirspaceId}
          onSelectAirspace={onSelectAirspace}
          compact
        />
      </div>
    </div>
  );
}
