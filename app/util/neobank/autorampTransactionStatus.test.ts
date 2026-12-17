import {
  AUTORAMP_FAILED_STATUSES,
  isAutorampBelowMinimumStatus,
  isAutorampCompletedStatus,
  isAutorampFailedStatus,
  isAutorampTerminalStatus,
} from './autorampTransactionStatus';

const REJECTED_STATUSES = ['RejectedAml', 'RejectedFraud', 'RejectedMinAmount'];
const IN_FLIGHT_STATUSES = [
  'Pending',
  'FundsReviewInProgress',
  'ConversionInProgress',
  'PayoutInProgress',
];

describe('autorampTransactionStatus', () => {
  describe('isAutorampFailedStatus', () => {
    it.each(['Failed', 'Cancelled', ...REJECTED_STATUSES])(
      'treats %s as failed',
      (status) => {
        expect(isAutorampFailedStatus(status)).toBe(true);
      },
    );

    it.each(['Completed', ...IN_FLIGHT_STATUSES])(
      'does not treat %s as failed',
      (status) => {
        expect(isAutorampFailedStatus(status)).toBe(false);
      },
    );
  });

  describe('isAutorampTerminalStatus', () => {
    it.each(['Completed', 'Failed', 'Cancelled', ...REJECTED_STATUSES])(
      'treats %s as terminal',
      (status) => {
        expect(isAutorampTerminalStatus(status)).toBe(true);
      },
    );

    it.each(IN_FLIGHT_STATUSES)('treats %s as in flight', (status) => {
      expect(isAutorampTerminalStatus(status)).toBe(false);
    });
  });

  describe('isAutorampCompletedStatus', () => {
    it('matches only Completed', () => {
      expect(isAutorampCompletedStatus('Completed')).toBe(true);
      expect(isAutorampCompletedStatus('RejectedMinAmount')).toBe(false);
    });
  });

  describe('isAutorampBelowMinimumStatus', () => {
    it('matches only RejectedMinAmount', () => {
      expect(isAutorampBelowMinimumStatus('RejectedMinAmount')).toBe(true);
      expect(isAutorampBelowMinimumStatus('RejectedAml')).toBe(false);
      expect(isAutorampBelowMinimumStatus('RejectedFraud')).toBe(false);
      expect(isAutorampBelowMinimumStatus('Failed')).toBe(false);
    });
  });

  describe('AUTORAMP_FAILED_STATUSES', () => {
    it('excludes Cancelled so analytics keeps its schema', () => {
      expect([...AUTORAMP_FAILED_STATUSES].sort()).toStrictEqual(
        ['Failed', ...REJECTED_STATUSES].sort(),
      );
    });
  });
});
