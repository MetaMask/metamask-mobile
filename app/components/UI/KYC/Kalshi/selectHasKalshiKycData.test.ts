import type { RootState } from '../../../../reducers';
import { selectHasKalshiKycData } from './selectHasKalshiKycData';

const stateWith = (vendors: unknown): RootState =>
  ({
    engine: { backgroundState: { VendorOnboardingController: { vendors } } },
  }) as unknown as RootState;

describe('selectHasKalshiKycData', () => {
  it('reports data only for Kalshi KYC states past the terms', () => {
    const cases = {
      noController: {
        engine: { backgroundState: {} },
      } as unknown as RootState,
      noVendor: stateWith({}),
      noStatus: stateWith({ kalshi: { status: null } }),
      beforeTerms: stateWith({
        kalshi: { status: 'none', step: { id: 'terms' } },
      }),
      beforeMfa: stateWith({
        kalshi: { status: 'none', step: { id: 'mfa' } },
      }),
      startedAndUnfinished: stateWith({
        kalshi: { status: 'none', step: { id: 'kalshi_email_link' } },
      }),
      pending: stateWith({ kalshi: { status: 'pending' } }),
      retry: stateWith({ kalshi: { status: 'retry', reasons: [] } }),
      approved: stateWith({ kalshi: { status: 'approved' } }),
      rejected: stateWith({ kalshi: { status: 'rejected' } }),
      onlyAnotherVendor: stateWith({ iron: { status: 'approved' } }),
    };

    const namesWithData = Object.entries(cases)
      .filter(([, state]) => selectHasKalshiKycData(state))
      .map(([name]) => name);

    expect(namesWithData).toEqual([
      'startedAndUnfinished',
      'pending',
      'retry',
      'approved',
      'rejected',
    ]);
  });
});
