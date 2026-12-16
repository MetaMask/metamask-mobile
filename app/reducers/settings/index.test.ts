import settingsReducer from '.';
import { clearOnboarding } from '../../actions/onboarding';
import {
  dismissBasicFunctionalityMigrationNotification,
  setBasicFunctionality,
  setBasicFunctionalityConsolidatedEnabled,
  setBasicFunctionalityMigrationNotification,
  setHasLinkedSocialLoginProfile,
  setLockTime,
  setPerpsCrossMarginConfirmed,
  setPerpsChartIndicators,
  setPerpsChartShowFills,
} from '../../actions/settings';

const getInitialState = () =>
  settingsReducer(undefined, { type: 'UNKNOWN_ACTION' });

// Reached through the real actions so the state carries exactly what a
// migrated wallet leaves behind.
const getMigratedState = () =>
  settingsReducer(
    settingsReducer(
      settingsReducer(
        getInitialState(),
        setBasicFunctionalityConsolidatedEnabled(true),
      ),
      setHasLinkedSocialLoginProfile(true),
    ),
    setBasicFunctionalityMigrationNotification('toast'),
  );

describe('settingsReducer', () => {
  describe('Perps cross margin confirmation', () => {
    it('stores the confirmation per lowercase account address', () => {
      const state = settingsReducer(
        getInitialState(),
        setPerpsCrossMarginConfirmed('0xAbC'),
      );

      expect(state.perpsCrossMarginConfirmedAccounts).toStrictEqual({
        '0xabc': true,
      });
    });

    it('ignores a missing address', () => {
      const initialState = getInitialState();

      expect(
        settingsReducer(initialState, setPerpsCrossMarginConfirmed(undefined)),
      ).toBe(initialState);
    });
  });

  describe('wallet deletion', () => {
    it('forgets the Perps cross margin confirmations', () => {
      const confirmed = settingsReducer(
        getInitialState(),
        setPerpsCrossMarginConfirmed('0xabc'),
      );

      expect(
        settingsReducer(confirmed, clearOnboarding())
          .perpsCrossMarginConfirmedAccounts,
      ).toStrictEqual({});
    });

    it('clears a pending migration notice and cohort membership', () => {
      const state = settingsReducer(getMigratedState(), clearOnboarding());

      // The next wallet restored on this install is a different wallet, so it
      // has to be judged on its own preferences rather than inherit this one's
      // cohort membership and notice.
      expect(state.isBasicFunctionalityConsolidatedEnabled).toBe(false);
      expect(state.hasLinkedSocialLoginProfile).toBe(false);
      expect(state.basicFunctionalityMigrationNotification).toBeNull();
    });

    it('clears a dismissed migration notice', () => {
      const dismissedState = settingsReducer(
        getMigratedState(),
        dismissBasicFunctionalityMigrationNotification(),
      );

      const state = settingsReducer(dismissedState, clearOnboarding());

      expect(state.basicFunctionalityMigrationNotificationDismissed).toBe(
        false,
      );
      expect(state.isBasicFunctionalityConsolidatedEnabled).toBe(false);
    });

    it('leaves the remaining settings untouched', () => {
      const existingState = settingsReducer(
        settingsReducer(getMigratedState(), setBasicFunctionality(false)),
        setLockTime(30000),
      );

      const state = settingsReducer(existingState, clearOnboarding());

      expect(state.basicFunctionalityEnabled).toBe(false);
      expect(state.lockTime).toBe(30000);
    });
  });

  describe('perps chart indicators', () => {
    it('stores the indicators without touching the candle period', () => {
      const state = settingsReducer(
        undefined,
        setPerpsChartIndicators(['RSI', 'MA20']),
      );

      expect(state.perpsChartPreferences).toEqual(
        expect.objectContaining({
          indicators: ['RSI', 'MA20'],
          preferredCandlePeriod: '15m',
        }),
      );
    });
  });

  describe('perps chart fills', () => {
    it('stores the fills choice without touching the other preferences', () => {
      const state = settingsReducer(undefined, setPerpsChartShowFills(false));

      expect(state.perpsChartPreferences).toEqual(
        expect.objectContaining({
          showFills: false,
          preferredCandlePeriod: '15m',
        }),
      );
    });
  });
});
