import userReducer, { userInitialState } from './index';
import {
  UserActionType,
  type SetTokenOverviewChartTypeAction,
  type SetTokenOverviewChartIntervalAction,
  type SetTokenIndicatorsAction,
  type SetMoneySplashSeenAction,
  type SetVbaSplashSeenAction,
  type SetMoneyEarnBannerDismissedAction,
  type ClearMoneyEarnBannerDismissedTokensAction,
  type SetOnboardingStepperStepAction,
  type SetBridgeLimitTabSeenAction,
  type SetBridgeRecurringTabSeenAction,
  type SrpBackedUpAction,
  type SrpNotBackedUpAction,
} from '../../actions/user/types';
import { ChartType } from '../../components/UI/Charts/AdvancedChart/AdvancedChart.types';
import { DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL } from '../../components/UI/AssetOverview/Price/tokenOverviewChart.constants';
import { setMoneyAccountSrpBackupBannerDismissed } from '../../actions/user';
import { clearOnboarding } from '../../actions/onboarding';

describe('user reducer', () => {
  describe('initial state', () => {
    it('has ChartType.Line as default tokenOverviewChartType', () => {
      expect(userInitialState.tokenOverviewChartType).toBe(ChartType.Line);
    });

    it('has moneySplashSeen as false', () => {
      expect(userInitialState.moneySplashSeen).toBe(false);
    });

    it('has bridgeLimitTabSeen as false', () => {
      expect(userInitialState.bridgeLimitTabSeen).toBe(false);
    });

    it('has bridgeRecurringTabSeen as false', () => {
      expect(userInitialState.bridgeRecurringTabSeen).toBe(false);
    });

    it('has onboardingStepperProgress as empty object', () => {
      expect(userInitialState.onboardingStepperProgress).toEqual({});
    });

    it('has moneyEarnBannerDismissedTokens as empty object', () => {
      expect(userInitialState.moneyEarnBannerDismissedTokens).toEqual({});
    });

    it('has tokenIndicators as empty array', () => {
      expect(userInitialState.tokenIndicators).toEqual([]);
    });

    it('has default tokenOverviewChartInterval', () => {
      expect(userInitialState.tokenOverviewChartInterval).toBe(
        DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL,
      );
    });

    it('has srpBackupState as empty object', () => {
      expect(userInitialState.srpBackupState).toEqual({});
    });

    it('has moneyAccountSrpBackupBannerDismissed as false', () => {
      expect(userInitialState.moneyAccountSrpBackupBannerDismissed).toBe(false);
    });
  });

  describe('SET_MONEY_ACCOUNT_SRP_BACKUP_BANNER_DISMISSED', () => {
    it('creates a typed dismissal action', () => {
      const action = setMoneyAccountSrpBackupBannerDismissed(true);

      expect(action).toEqual({
        type: UserActionType.SET_MONEY_ACCOUNT_SRP_BACKUP_BANNER_DISMISSED,
        payload: { dismissed: true },
      });
    });

    it.each([true, false])(
      'sets moneyAccountSrpBackupBannerDismissed to %s',
      (dismissed) => {
        const action = setMoneyAccountSrpBackupBannerDismissed(dismissed);

        const newState = userReducer(userInitialState, action);

        expect(newState.moneyAccountSrpBackupBannerDismissed).toBe(dismissed);
      },
    );
  });

  describe('CLEAR_ONBOARDING', () => {
    it('resets wallet-scoped Money state', () => {
      const currentState = {
        ...userInitialState,
        moneySplashSeen: true,
        vbaSplashSeen: true,
        moneyAccountSrpBackupBannerDismissed: true,
      };

      const newState = userReducer(currentState, clearOnboarding());

      expect(newState).toEqual({
        ...currentState,
        moneySplashSeen: false,
        vbaSplashSeen: false,
        moneyAccountSrpBackupBannerDismissed: false,
      });
    });
  });

  describe('SRP_NOT_BACKED_UP', () => {
    it('marks a generated SRP as not backed up keyed by keyring id', () => {
      const action: SrpNotBackedUpAction = {
        type: UserActionType.SRP_NOT_BACKED_UP,
        payload: { keyringId: 'keyring:2' },
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.srpBackupState).toEqual({ 'keyring:2': false });
    });

    it('merges without overwriting other SRP entries', () => {
      const currentState = {
        ...userInitialState,
        srpBackupState: { 'keyring:1': true },
      };
      const action: SrpNotBackedUpAction = {
        type: UserActionType.SRP_NOT_BACKED_UP,
        payload: { keyringId: 'keyring:2' },
      };

      const newState = userReducer(currentState, action);

      expect(newState.srpBackupState).toEqual({
        'keyring:1': true,
        'keyring:2': false,
      });
    });

    it('does not change the global seedphraseBackedUp flag', () => {
      const currentState = {
        ...userInitialState,
        seedphraseBackedUp: true,
      };
      const action: SrpNotBackedUpAction = {
        type: UserActionType.SRP_NOT_BACKED_UP,
        payload: { keyringId: 'keyring:2' },
      };

      const newState = userReducer(currentState, action);

      expect(newState.seedphraseBackedUp).toBe(true);
    });
  });

  describe('SRP_BACKED_UP', () => {
    it('marks a generated SRP as backed up keyed by keyring id', () => {
      const currentState = {
        ...userInitialState,
        srpBackupState: { 'keyring:2': false },
      };
      const action: SrpBackedUpAction = {
        type: UserActionType.SRP_BACKED_UP,
        payload: { keyringId: 'keyring:2' },
      };

      const newState = userReducer(currentState, action);

      expect(newState.srpBackupState).toEqual({ 'keyring:2': true });
    });

    it('merges without overwriting other SRP entries', () => {
      const currentState = {
        ...userInitialState,
        srpBackupState: { 'keyring:1': false },
      };
      const action: SrpBackedUpAction = {
        type: UserActionType.SRP_BACKED_UP,
        payload: { keyringId: 'keyring:2' },
      };

      const newState = userReducer(currentState, action);

      expect(newState.srpBackupState).toEqual({
        'keyring:1': false,
        'keyring:2': true,
      });
    });
  });

  describe('SET_MONEY_SPLASH_SEEN', () => {
    it('sets moneySplashSeen to true', () => {
      const action: SetMoneySplashSeenAction = {
        type: UserActionType.SET_MONEY_SPLASH_SEEN,
        payload: { seen: true },
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.moneySplashSeen).toBe(true);
    });

    it('sets moneySplashSeen back to false', () => {
      const currentState = {
        ...userInitialState,
        moneySplashSeen: true,
      };
      const action: SetMoneySplashSeenAction = {
        type: UserActionType.SET_MONEY_SPLASH_SEEN,
        payload: { seen: false },
      };

      const newState = userReducer(currentState, action);

      expect(newState.moneySplashSeen).toBe(false);
    });
  });

  describe('SET_VBA_SPLASH_SEEN', () => {
    it('starts as false', () => {
      expect(userInitialState.vbaSplashSeen).toBe(false);
    });

    it('sets vbaSplashSeen to true without touching moneySplashSeen', () => {
      const action: SetVbaSplashSeenAction = {
        type: UserActionType.SET_VBA_SPLASH_SEEN,
        payload: { seen: true },
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.vbaSplashSeen).toBe(true);
      expect(newState.moneySplashSeen).toBe(false);
    });

    it('sets vbaSplashSeen back to false', () => {
      const action: SetVbaSplashSeenAction = {
        type: UserActionType.SET_VBA_SPLASH_SEEN,
        payload: { seen: false },
      };

      const newState = userReducer(
        { ...userInitialState, vbaSplashSeen: true },
        action,
      );

      expect(newState.vbaSplashSeen).toBe(false);
    });
  });

  describe('SET_BRIDGE_LIMIT_TAB_SEEN', () => {
    it('sets bridgeLimitTabSeen to true', () => {
      const action: SetBridgeLimitTabSeenAction = {
        type: UserActionType.SET_BRIDGE_LIMIT_TAB_SEEN,
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.bridgeLimitTabSeen).toBe(true);
    });
  });

  describe('SET_BRIDGE_RECURRING_TAB_SEEN', () => {
    it('sets bridgeRecurringTabSeen to true', () => {
      const action: SetBridgeRecurringTabSeenAction = {
        type: UserActionType.SET_BRIDGE_RECURRING_TAB_SEEN,
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.bridgeRecurringTabSeen).toBe(true);
    });
  });

  describe('SET_MONEY_EARN_BANNER_DISMISSED', () => {
    it('sets the dismissed key to true', () => {
      const action: SetMoneyEarnBannerDismissedAction = {
        type: UserActionType.SET_MONEY_EARN_BANNER_DISMISSED,
        payload: { key: '0x1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.moneyEarnBannerDismissedTokens).toEqual({
        '0x1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': true,
      });
    });

    it('merges a new key without overwriting existing ones', () => {
      const currentState = {
        ...userInitialState,
        moneyEarnBannerDismissedTokens: {
          '0x1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': true,
        },
      };
      const action: SetMoneyEarnBannerDismissedAction = {
        type: UserActionType.SET_MONEY_EARN_BANNER_DISMISSED,
        payload: { key: '0xe708-0xdac17f958d2ee523a2206206994597c13d831ec7' },
      };

      const newState = userReducer(currentState, action);

      expect(newState.moneyEarnBannerDismissedTokens).toEqual({
        '0x1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': true,
        '0xe708-0xdac17f958d2ee523a2206206994597c13d831ec7': true,
      });
    });

    it('does not modify other state properties', () => {
      const currentState = {
        ...userInitialState,
        userLoggedIn: true,
      };
      const action: SetMoneyEarnBannerDismissedAction = {
        type: UserActionType.SET_MONEY_EARN_BANNER_DISMISSED,
        payload: { key: '0x1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
      };

      const newState = userReducer(currentState, action);

      expect(newState.userLoggedIn).toBe(true);
      expect(newState.moneyEarnBannerDismissedTokens).toEqual({
        '0x1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': true,
      });
    });
  });

  describe('CLEAR_MONEY_EARN_BANNER_DISMISSED_TOKENS', () => {
    it('clears all dismissed tokens', () => {
      const currentState = {
        ...userInitialState,
        moneyEarnBannerDismissedTokens: {
          '0x1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': true,
          '0xe708-0xdac17f958d2ee523a2206206994597c13d831ec7': true,
        },
      };
      const action: ClearMoneyEarnBannerDismissedTokensAction = {
        type: UserActionType.CLEAR_MONEY_EARN_BANNER_DISMISSED_TOKENS,
      };

      const newState = userReducer(currentState, action);

      expect(newState.moneyEarnBannerDismissedTokens).toEqual({});
    });
  });

  describe('SET_ONBOARDING_STEPPER_STEP', () => {
    it('sets step for a new stepperId', () => {
      const action: SetOnboardingStepperStepAction = {
        type: UserActionType.SET_ONBOARDING_STEPPER_STEP,
        payload: { stepperId: 'money', step: 1 },
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.onboardingStepperProgress).toEqual({ money: 1 });
    });

    it('updates step for an existing stepperId', () => {
      const currentState = {
        ...userInitialState,
        onboardingStepperProgress: { money: 0 },
      };
      const action: SetOnboardingStepperStepAction = {
        type: UserActionType.SET_ONBOARDING_STEPPER_STEP,
        payload: { stepperId: 'money', step: 2 },
      };

      const newState = userReducer(currentState, action);

      expect(newState.onboardingStepperProgress.money).toBe(2);
    });

    it('merges a new stepperId without overwriting existing ones', () => {
      const currentState = {
        ...userInitialState,
        onboardingStepperProgress: { money: 1 },
      };
      const action: SetOnboardingStepperStepAction = {
        type: UserActionType.SET_ONBOARDING_STEPPER_STEP,
        payload: { stepperId: 'earn', step: 3 },
      };

      const newState = userReducer(currentState, action);

      expect(newState.onboardingStepperProgress).toEqual({ money: 1, earn: 3 });
    });

    it('does not modify other state properties', () => {
      const currentState = {
        ...userInitialState,
        userLoggedIn: true,
      };
      const action: SetOnboardingStepperStepAction = {
        type: UserActionType.SET_ONBOARDING_STEPPER_STEP,
        payload: { stepperId: 'money', step: 1 },
      };

      const newState = userReducer(currentState, action);

      expect(newState.userLoggedIn).toBe(true);
      expect(newState.onboardingStepperProgress.money).toBe(1);
    });
  });

  describe('SET_TOKEN_OVERVIEW_CHART_TYPE', () => {
    it('updates tokenOverviewChartType to Candles', () => {
      const action: SetTokenOverviewChartTypeAction = {
        type: UserActionType.SET_TOKEN_OVERVIEW_CHART_TYPE,
        payload: { chartType: ChartType.Candles },
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.tokenOverviewChartType).toBe(ChartType.Candles);
    });

    it('updates tokenOverviewChartType to Line', () => {
      const currentState = {
        ...userInitialState,
        tokenOverviewChartType: ChartType.Candles,
      };

      const action: SetTokenOverviewChartTypeAction = {
        type: UserActionType.SET_TOKEN_OVERVIEW_CHART_TYPE,
        payload: { chartType: ChartType.Line },
      };

      const newState = userReducer(currentState, action);

      expect(newState.tokenOverviewChartType).toBe(ChartType.Line);
    });

    it('does not modify other state properties', () => {
      const currentState = {
        ...userInitialState,
        userLoggedIn: true,
        seedphraseBackedUp: true,
        tokenOverviewChartType: ChartType.Line,
      };

      const action: SetTokenOverviewChartTypeAction = {
        type: UserActionType.SET_TOKEN_OVERVIEW_CHART_TYPE,
        payload: { chartType: ChartType.Candles },
      };

      const newState = userReducer(currentState, action);

      expect(newState.userLoggedIn).toBe(true);
      expect(newState.seedphraseBackedUp).toBe(true);
      expect(newState.tokenOverviewChartType).toBe(ChartType.Candles);
    });
  });

  describe('SET_TOKEN_OVERVIEW_CHART_INTERVAL', () => {
    it('updates tokenOverviewChartInterval', () => {
      const action: SetTokenOverviewChartIntervalAction = {
        type: UserActionType.SET_TOKEN_OVERVIEW_CHART_INTERVAL,
        payload: { interval: '1h' },
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.tokenOverviewChartInterval).toBe('1h');
    });
  });

  describe('SET_TOKEN_INDICATORS', () => {
    it('sets tokenIndicators from empty to active indicators', () => {
      const action: SetTokenIndicatorsAction = {
        type: UserActionType.SET_TOKEN_INDICATORS,
        payload: { indicators: ['RSI', 'MACD'] },
      };

      const newState = userReducer(userInitialState, action);

      expect(newState.tokenIndicators).toEqual(['RSI', 'MACD']);
    });

    it('replaces existing tokenIndicators', () => {
      const currentState = {
        ...userInitialState,
        tokenIndicators: ['RSI', 'MA5'],
      };
      const action: SetTokenIndicatorsAction = {
        type: UserActionType.SET_TOKEN_INDICATORS,
        payload: { indicators: ['MACD'] },
      };

      const newState = userReducer(currentState, action);

      expect(newState.tokenIndicators).toEqual(['MACD']);
    });

    it('clears tokenIndicators when payload is empty', () => {
      const currentState = {
        ...userInitialState,
        tokenIndicators: ['RSI'],
      };
      const action: SetTokenIndicatorsAction = {
        type: UserActionType.SET_TOKEN_INDICATORS,
        payload: { indicators: [] },
      };

      const newState = userReducer(currentState, action);

      expect(newState.tokenIndicators).toEqual([]);
    });

    it('does not modify other state properties', () => {
      const currentState = {
        ...userInitialState,
        userLoggedIn: true,
        tokenOverviewChartType: ChartType.Candles,
        tokenIndicators: ['RSI'],
      };
      const action: SetTokenIndicatorsAction = {
        type: UserActionType.SET_TOKEN_INDICATORS,
        payload: { indicators: ['MACD', 'MA20'] },
      };

      const newState = userReducer(currentState, action);

      expect(newState.tokenIndicators).toEqual(['MACD', 'MA20']);
      expect(newState.userLoggedIn).toBe(true);
      expect(newState.tokenOverviewChartType).toBe(ChartType.Candles);
    });
  });
});
