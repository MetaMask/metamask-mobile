import type { NeobankBankTransferActivity } from '../types/moneyActivity';
import {
  isNeobankFailedStatus,
  isNeobankPendingStatus,
  isNeobankVisibleActivityStatus,
  mapAutorampTransactionToNeobankActivity,
  neobankActivityDisplayInfo,
  resolveNeobankDetailsActivity,
} from './neobankActivity';

const REJECTED_STATUSES = ['RejectedAml', 'RejectedFraud', 'RejectedMinAmount'];

const buildActivity = (status: string): NeobankBankTransferActivity => ({
  id: 'tx-1',
  autorampId: 'ar-1',
  status,
  time: Date.parse('2026-10-14T00:12:00.000Z'),
  destinationAmount: '15',
});

describe('neobankActivity', () => {
  describe('isNeobankPendingStatus', () => {
    it('treats non-terminal statuses as pending', () => {
      expect(isNeobankPendingStatus('Pending')).toBe(true);
      expect(isNeobankPendingStatus('Processing')).toBe(true);
      expect(isNeobankPendingStatus('Completed')).toBe(false);
      expect(isNeobankPendingStatus('Failed')).toBe(false);
      expect(isNeobankPendingStatus('Cancelled')).toBe(false);
      expect(isNeobankVisibleActivityStatus('Completed')).toBe(false);
      expect(isNeobankVisibleActivityStatus('Pending')).toBe(true);
      expect(isNeobankVisibleActivityStatus('Failed')).toBe(true);
    });
  });

  describe('rejected statuses', () => {
    it.each(REJECTED_STATUSES)(
      'treats %s as failed and not pending',
      (status) => {
        expect(isNeobankFailedStatus(status)).toBe(true);
        expect(isNeobankPendingStatus(status)).toBe(false);
        expect(isNeobankVisibleActivityStatus(status)).toBe(true);
      },
    );

    it.each(['RejectedAml', 'RejectedFraud'])(
      'labels a %s deposit as failed',
      (status) => {
        const display = neobankActivityDisplayInfo(buildActivity(status));

        expect(display.label).toBe('Deposit failed');
        expect(display.status).toBe('failed');
        expect(display.fiatAmount).toBe('+$0.00');
      },
    );

    it('labels a RejectedMinAmount deposit as Below minimum', () => {
      const display = neobankActivityDisplayInfo(
        buildActivity('RejectedMinAmount'),
      );

      expect(display.label).toBe('Below minimum');
      expect(display.status).toBe('failed');
      expect(display.fiatAmount).toBe('+$0.00');
    });
  });

  describe('resolveNeobankDetailsActivity', () => {
    it('returns the route row when there is no live row', () => {
      const route = buildActivity('Pending');

      expect(resolveNeobankDetailsActivity(route, undefined)).toBe(route);
    });

    it('prefers the live row while the route row is pending', () => {
      const live = buildActivity('RejectedMinAmount');

      expect(
        resolveNeobankDetailsActivity(buildActivity('Pending'), live),
      ).toBe(live);
    });

    it.each(['Failed', 'RejectedMinAmount', 'Completed'])(
      'keeps a %s route row when the live row is non-terminal',
      (status) => {
        const route = buildActivity(status);

        expect(
          resolveNeobankDetailsActivity(route, buildActivity('Pending')),
        ).toBe(route);
      },
    );

    it('uses a terminal live row over a terminal route row', () => {
      const live = buildActivity('Completed');

      expect(resolveNeobankDetailsActivity(buildActivity('Failed'), live)).toBe(
        live,
      );
    });
  });

  describe('mapAutorampTransactionToNeobankActivity', () => {
    it('maps amounts, status, and createdAt', () => {
      const mapped = mapAutorampTransactionToNeobankActivity({
        id: 'tx-1',
        autorampId: 'ar-1',
        status: 'Pending',
        sourceAmount: '75.23',
        destinationAmount: '15',
        createdAt: '2026-10-14T00:12:31.127Z',
      });

      expect(mapped).toMatchObject({
        id: 'tx-1',
        autorampId: 'ar-1',
        status: 'Pending',
        sourceAmount: '75.23',
        destinationAmount: '15',
        time: Date.parse('2026-10-14T00:12:31.127Z'),
      });
    });
  });

  describe('neobankActivityDisplayInfo', () => {
    it('labels pending deposits as Depositing with pending status', () => {
      const display = neobankActivityDisplayInfo(
        mapAutorampTransactionToNeobankActivity({
          id: 'p1',
          autorampId: 'ar-1',
          status: 'Pending',
          destinationAmount: '15',
          createdAt: '2026-10-14T00:12:00.000Z',
        }),
      );

      expect(display.label).toBe('Depositing');
      expect(display.description).toBe('Bank transfer');
      expect(display.status).toBe('pending');
      expect(display.isIncoming).toBe(true);
      expect(display.fiatAmount).toBe('+$15.00');
      expect(display.showPrimaryAmount).toBeUndefined();
      expect(display.pendingStatusLabel).toBeUndefined();
      expect(display.isPrimaryAmountPending).toBeUndefined();
      expect(display.isFiatAmountMuted).toBeUndefined();
    });

    it('shows the amount while MoonPay is completed but Money settlement is pending', () => {
      const display = neobankActivityDisplayInfo(
        mapAutorampTransactionToNeobankActivity({
          id: 'c1',
          autorampId: 'ar-1',
          status: 'Completed',
          destinationAmount: '15',
          createdAt: '2026-10-14T00:12:00.000Z',
        }),
      );

      expect(display.label).toBe('Depositing');
      expect(display.status).toBe('pending');
      expect(display.isIncoming).toBe(true);
      expect(display.fiatAmount).toBe('+$15.00');
      expect(display.showPrimaryAmount).toBeUndefined();
    });

    it('shows a failed deposit as a signed zero dollar amount', () => {
      const display = neobankActivityDisplayInfo(
        mapAutorampTransactionToNeobankActivity({
          id: 'f1',
          autorampId: 'ar-1',
          status: 'Failed',
          destinationAmount: '15',
          createdAt: '2026-10-14T00:12:00.000Z',
        }),
      );

      expect(display.label).toBe('Deposit failed');
      expect(display.status).toBe('failed');
      expect(display.isIncoming).toBe(true);
      expect(display.fiatAmount).toBe('+$0.00');
      expect(display.showPrimaryAmount).toBeUndefined();
    });
  });
});
