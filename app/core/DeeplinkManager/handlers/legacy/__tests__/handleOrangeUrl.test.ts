import Routes from '../../../../../constants/navigation/Routes';
import { selectProSubscriptionEnabled } from '../../../../../selectors/featureFlagController/moneyAccount';
import { handleOrangeUrl } from '../handleOrangeUrl';

const mockNavigate = jest.fn();

jest.mock('../../../../NavigationService', () => ({
  __esModule: true,
  default: {
    navigation: {
      navigate: (...args: unknown[]): unknown => mockNavigate(...args),
    },
  },
}));

jest.mock('../../../../redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: jest.fn(() => ({})),
    },
  },
}));

jest.mock(
  '../../../../../selectors/featureFlagController/moneyAccount',
  () => ({
    selectProSubscriptionEnabled: jest.fn(),
  }),
);

const mockSelectProSubscriptionEnabled = jest.mocked(
  selectProSubscriptionEnabled,
);

describe('handleOrangeUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('navigates to ProSubscription with source deeplink when Orange is enabled', () => {
    mockSelectProSubscriptionEnabled.mockReturnValue(true);

    handleOrangeUrl();

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.PRO_SUBSCRIPTION.ROOT, {
      source: 'deeplink',
    });
  });

  it('does not navigate when Orange is disabled', () => {
    mockSelectProSubscriptionEnabled.mockReturnValue(false);

    handleOrangeUrl();

    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
