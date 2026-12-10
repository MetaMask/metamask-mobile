import { expectSaga } from 'redux-saga-test-plan';
import { select } from 'redux-saga/effects';
import { CLEAR_ONBOARDING } from '../../actions/onboarding';
import { setDataCollectionForMarketing } from '../../actions/security';
import { clearAttribution } from '../../core/redux/slices/attribution';
import { analytics } from '../../util/analytics/analytics';
import Logger from '../../util/Logger';
import {
  selectAnalyticsOptedInToMarketing,
  selectMarketingConsent,
} from '../../selectors/analyticsController';
import { selectAttributionRecord } from '../../selectors/attribution';
import {
  INIT_BG_STATE_KEY,
  UPDATE_BG_STATE_KEY,
} from '../../core/EngineService/constants';
import {
  watchMarketingAttributionOnClearOnboarding,
  watchMarketingAttributionOnConsentChange,
  watchMarketingAttributionOnControllerConsent,
} from './marketingAttribution';

jest.mock('../../util/analytics/analytics', () => ({
  analytics: {
    setDataCollectionForMarketing: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

describe('marketingAttribution sagas', () => {
  describe('watchMarketingAttributionOnConsentChange', () => {
    it('opts the controller out when marketing is disabled', async () => {
      await expectSaga(watchMarketingAttributionOnConsentChange)
        .dispatch(setDataCollectionForMarketing(false))
        .call([analytics, analytics.setDataCollectionForMarketing], false)
        .silentRun(50);
    });

    it('opts the controller in when marketing is enabled', async () => {
      await expectSaga(watchMarketingAttributionOnConsentChange)
        .dispatch(setDataCollectionForMarketing(true))
        .call([analytics, analytics.setDataCollectionForMarketing], true)
        .not.put(clearAttribution())
        .silentRun(50);
    });

    it('restores the switch without a controller opt-in when marketing delivery is still on', async () => {
      const error = new Error('controller opt-out failed');
      jest
        .mocked(analytics.setDataCollectionForMarketing)
        .mockRejectedValueOnce(error);

      await expectSaga(watchMarketingAttributionOnConsentChange)
        .provide([[select(selectAnalyticsOptedInToMarketing), true]])
        .dispatch(setDataCollectionForMarketing(false))
        .call([analytics, analytics.setDataCollectionForMarketing], false)
        .put(setDataCollectionForMarketing(true, { skipControllerSync: true }))
        .not.call([analytics, analytics.setDataCollectionForMarketing], true)
        .not.put(clearAttribution())
        .silentRun(50);

      expect(jest.mocked(Logger.error)).toHaveBeenCalledWith(
        error,
        'Failed to copy marketing preference into AnalyticsController',
      );
    });

    it('keeps a failed opt-out from granting consent when the controller is not opted in', async () => {
      jest
        .mocked(analytics.setDataCollectionForMarketing)
        .mockRejectedValueOnce(new Error('controller opt-out failed'));

      await expectSaga(watchMarketingAttributionOnConsentChange)
        .provide([[select(selectAnalyticsOptedInToMarketing), false]])
        .dispatch(setDataCollectionForMarketing(false))
        .call([analytics, analytics.setDataCollectionForMarketing], false)
        .not.put(
          setDataCollectionForMarketing(true, { skipControllerSync: true }),
        )
        .not.call([analytics, analytics.setDataCollectionForMarketing], true)
        .not.put(clearAttribution())
        .silentRun(50);
    });
  });

  describe('watchMarketingAttributionOnControllerConsent', () => {
    const attribution = { utm_source: 'source', capturedAt: 1 };
    const appStart = { type: INIT_BG_STATE_KEY };
    const bgStateUpdate = {
      type: UPDATE_BG_STATE_KEY,
      payload: { key: 'AnalyticsController' },
    };

    it.each([
      ['undecided on app start', appStart, null],
      ['opted out on app start', appStart, false],
      ['opted out during the session', bgStateUpdate, false],
    ])('clears attribution when %s', async (_, action, consent) => {
      await expectSaga(watchMarketingAttributionOnControllerConsent)
        .provide([
          [select(selectMarketingConsent), consent],
          [select(selectAttributionRecord), attribution],
        ])
        .dispatch(action)
        .put(clearAttribution())
        .silentRun(50);
    });

    it.each([
      ['opted in on app start', appStart, true],
      ['opted in during the session', bgStateUpdate, true],
      ['undecided during the session', bgStateUpdate, null],
    ])('keeps attribution when %s', async (_, action, consent) => {
      await expectSaga(watchMarketingAttributionOnControllerConsent)
        .provide([
          [select(selectMarketingConsent), consent],
          [select(selectAttributionRecord), attribution],
        ])
        .dispatch(action)
        .not.put(clearAttribution())
        .silentRun(50);
    });

    it('ignores UPDATE_BG_STATE_KEY actions for other controllers', async () => {
      await expectSaga(watchMarketingAttributionOnControllerConsent)
        .dispatch({
          type: UPDATE_BG_STATE_KEY,
          payload: { key: 'TransactionController' },
        })
        .not.select(selectMarketingConsent)
        .not.select(selectAttributionRecord)
        .not.put(clearAttribution())
        .silentRun(50);
    });
  });

  describe('watchMarketingAttributionOnClearOnboarding', () => {
    it('puts clearAttribution when onboarding is cleared', async () => {
      await expectSaga(watchMarketingAttributionOnClearOnboarding)
        .dispatch({ type: CLEAR_ONBOARDING })
        .put(clearAttribution())
        .silentRun(50);
    });
  });
});
