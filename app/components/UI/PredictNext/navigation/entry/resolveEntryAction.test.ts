import Routes from '../../../../../constants/navigation/Routes';
import ReduxService from '../../../../../core/redux';
import type { RootState } from '../../../../../reducers';
import { DEFAULT_PREDICT_SPORTS_FEED_FLAG } from '../../../Predict/constants/flags';
import {
  selectPredictHomeRedesignEnabledFlag,
  selectPredictSportsFeedConfig,
} from '../../../Predict/selectors/featureFlags';
import type { PredictVenueId } from '../../types';
import { resolveEntryAction } from './resolveEntryAction';

jest.mock('../../../../../core/redux', () => ({
  store: { getState: jest.fn(() => ({})) },
}));
jest.mock('../../../Predict/selectors/featureFlags', () => ({
  selectPredictHomeRedesignEnabledFlag: jest.fn(),
  selectPredictSportsFeedConfig: jest.fn(),
  selectPredictHomeCategoriesConfig: jest.fn(),
}));

const intent = {
  type: 'sport',
  sport: { id: 'football' },
  entryPoint: 'explore',
} as const;
const legacy = { status: 'ready', implementation: 'legacy' } as const;
beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(ReduxService.store.getState).mockReturnValue({} as RootState);
});
it.each([
  ['football', Routes.PREDICT.FEED],
  ['soccer', Routes.PREDICT.MARKET_LIST],
] as const)('routes football with only the %s remote tab', (id, screen) => {
  jest.mocked(selectPredictHomeRedesignEnabledFlag).mockReturnValue(true);
  jest.mocked(selectPredictSportsFeedConfig).mockReturnValue({
    ...DEFAULT_PREDICT_SPORTS_FEED_FLAG,
    tabs: DEFAULT_PREDICT_SPORTS_FEED_FLAG.tabs.filter((tab) => tab.id === id),
  });
  expect(resolveEntryAction(intent, legacy)).toMatchObject({
    target: { params: { screen } },
  });
  expect(selectPredictSportsFeedConfig).toHaveBeenCalledWith(
    jest.mocked(ReduxService.store.getState).mock.results[0].value,
  );
});
it('falls back when the redesign flag cannot be read', () => {
  jest
    .mocked(selectPredictHomeRedesignEnabledFlag)
    .mockImplementationOnce(() => {
      throw new Error('unavailable');
    });
  expect(resolveEntryAction(intent, legacy)).toMatchObject({
    target: { params: { screen: Routes.PREDICT.MARKET_LIST } },
  });
});
it('skips legacy store reads for Kalshi', () => {
  expect(
    resolveEntryAction(intent, {
      status: 'ready',
      implementation: 'next',
      venueId: 'kalshi' as PredictVenueId,
    }),
  ).toMatchObject({ status: 'ready' });
  expect(ReduxService.store.getState).not.toHaveBeenCalled();
});
it('falls back to the market list when the store is unavailable', () => {
  jest.mocked(ReduxService.store.getState).mockImplementationOnce(() => {
    throw new Error('Redux store does not exist!');
  });
  expect(resolveEntryAction(intent, legacy)).toMatchObject({
    target: { params: { screen: Routes.PREDICT.MARKET_LIST } },
  });
  expect(selectPredictHomeRedesignEnabledFlag).not.toHaveBeenCalled();
});
