import type { ClientDeviceProfile } from "@/models/app/clientDeviceModel";

export function shouldEnablePlaneHunterForClientDeviceProfile(
  profile:
    | Pick<ClientDeviceProfile, "hasCamera" | "isMobileDevice">
    | null
    | undefined,
) {
  return profile?.isMobileDevice === true && profile.hasCamera === true;
}
