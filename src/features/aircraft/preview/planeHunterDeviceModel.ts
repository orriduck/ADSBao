import type { ClientDeviceProfile } from "@/features/app-shell/device/clientDeviceModel";

export function shouldEnablePlaneHunterForClientDeviceProfile(
  profile:
    | Pick<ClientDeviceProfile, "hasCamera" | "isMobileDevice">
    | null
    | undefined,
) {
  return profile?.isMobileDevice === true && profile.hasCamera === true;
}
