import { useI18n } from "@/features/app-shell/i18n/useI18n";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { resolveAirspacePreviewDisplay } from "@/features/airport/openaip/airspacePreviewDisplayModel";
import AirspacePreviewPager from "./AirspacePreviewPager";
import AirspaceSwipeDeck from "./AirspaceSwipeDeck";
import { resolveAirspaceSwipeDeck } from "./airspacePagerModel";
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
  const swipe = resolveAirspaceSwipeDeck(airspace, airspaces, selectedAirspaceId, onSelectAirspace);

  return (
    <div className="mobile-preview-sign pointer-events-auto">
      <AirspaceSwipeDeck
        {...swipe}
        renderPage={(page) => <AirspaceMobilePage airspace={page} />}
      />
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

function AirspaceMobilePage({ airspace }: { airspace: Record<string, any> }) {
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
    <>
      <MobilePreviewIdentityBand icon={<Layers3 />}>
        <MobilePreviewHeader
          primary={name}
          primaryMono={false}
          secondary={typeAndClass || undefined}
        />
      </MobilePreviewIdentityBand>
      <MobilePreviewMetaLine items={items} />
    </>
  );
}
