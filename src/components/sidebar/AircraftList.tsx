import { useRef } from "react";
import { useListReorderMotion } from "@/hooks/useListReorderMotion";
import { getAircraftIdentity } from "@/models/airport/airportContextUiModel";
import AircraftRow from "./AircraftRow";

export default function AircraftList({
  aircraft = [],
  resetKey,
  selectedAircraftId = "",
  onSelectAircraft,
  altimInHg = null,
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const order = aircraft
    .map((item, index) => getAircraftIdentity(item) || `aircraft:${index}`)
    .join("|");
  useListReorderMotion(listRef, order, { resetKey });

  return (
    <ul ref={listRef} key={resetKey} className="app-list-motion">
      {aircraft.map((item, index) => {
        const aircraftId = getAircraftIdentity(item);
        const key = aircraftId || `aircraft:${index}`;
        return (
          <li key={key} data-gsap-reorder-key={key} className="relative list-none">
            <AircraftRow
              aircraft={item}
              aircraftId={aircraftId}
              selected={Boolean(aircraftId) && aircraftId === selectedAircraftId}
              onSelectAircraft={onSelectAircraft}
              altimInHg={altimInHg}
            />
          </li>
        );
      })}
    </ul>
  );
}
