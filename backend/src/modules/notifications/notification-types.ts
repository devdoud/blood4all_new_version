/** Types de notification du MVP (EF-M6-01). Codes stables — contrat client. */
export const NotificationTypes = {
  RESERVATION_REQUESTED: 'RESERVATION_REQUESTED', // → banque
  RESERVATION_CONFIRMED: 'RESERVATION_CONFIRMED', // → médecin (critique : repli SMS)
  RESERVATION_REFUSED: 'RESERVATION_REFUSED', // → médecin
  RESERVATION_CANCELLED: 'RESERVATION_CANCELLED', // → banque
  RESERVATION_EXPIRED: 'RESERVATION_EXPIRED', // → médecin + banque
  RESERVATION_WITHDRAWN: 'RESERVATION_WITHDRAWN', // → médecin
  LOT_EXPIRED: 'LOT_EXPIRED', // → banque (EF-M2-06)
  STOCK_BELOW_THRESHOLD: 'STOCK_BELOW_THRESHOLD', // → gestionnaire (EF-M2-04)
  ACCOUNT_APPROVED: 'ACCOUNT_APPROVED', // → lot B6
  ACCOUNT_REJECTED: 'ACCOUNT_REJECTED', // → lot B6
  DONOR_ELIGIBLE_AGAIN: 'DONOR_ELIGIBLE_AGAIN', // → donneur (EF-M7-03, lot B7)
  APPOINTMENT_REMINDER: 'APPOINTMENT_REMINDER', // → donneur, J-2 et J0 (EF-M7-05)
  TENSION_ALERT: 'TENSION_ALERT', // → donneur, via le moteur de sollicitation (EF-M9-01/02)
  DONOR_REACTIVATION: 'DONOR_REACTIVATION', // → donneur inactif (EF-M9-07)
  TENSION_ALERT_RESOLVED: 'TENSION_ALERT_RESOLVED', // → donneurs sollicités, remerciement (EF-M9-06)
} as const;

export type NotificationType = (typeof NotificationTypes)[keyof typeof NotificationTypes];

/** Types critiques : si le push échoue, repli SMS (EF-M6-02). */
export const CRITICAL_TYPES: NotificationType[] = [
  NotificationTypes.RESERVATION_CONFIRMED,
  NotificationTypes.RESERVATION_EXPIRED,
];
