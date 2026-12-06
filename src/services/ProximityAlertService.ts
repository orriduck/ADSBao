import { notificationPrefsDao, type NotificationPrefsDao } from "@/dao";
import {
  selectAirportProximityHit,
  selectNewlyEnteredAircraft,
} from "@/models/notifications/proximityNotificationModel";

/**
 * Domain service evaluating airport & aircraft proximity alerts against user preferences.
 */
export class ProximityAlertService {
  private readonly prefsDao: NotificationPrefsDao;

  constructor(prefsDao: NotificationPrefsDao = notificationPrefsDao) {
    this.prefsDao = prefsDao;
  }

  readPreferences() {
    return this.prefsDao.read();
  }

  savePreferences(
    ...args: Parameters<NotificationPrefsDao["save"]>
  ) {
    return this.prefsDao.save(...args);
  }

  selectAirportHit(
    ...args: Parameters<typeof selectAirportProximityHit>
  ) {
    return selectAirportProximityHit(...args);
  }

  selectEnteredAircraft(
    ...args: Parameters<typeof selectNewlyEnteredAircraft>
  ) {
    return selectNewlyEnteredAircraft(...args);
  }
}

export const proximityAlertService = new ProximityAlertService();
