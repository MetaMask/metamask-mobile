import Routes from '../../../../../constants/navigation/Routes';
import NavigationService from '../../../../NavigationService';
import DevLogger from '../../../../SDKConnect/utils/DevLogger';
import { executeDeeplinkIntent } from '../../../utils/executeDeeplinkIntent';
import {
  createPerpsOutreachDeeplinkIntent,
  handlePerpsOutreachUrl,
} from '../handlePerpsOutreachUrl';

jest.mock('../../../../NavigationService', () => ({
  navigation: { navigate: jest.fn() },
}));

jest.mock('../../../../SDKConnect/utils/DevLogger', () => ({
  log: jest.fn(),
}));

jest.mock('../../../utils/executeDeeplinkIntent', () => ({
  executeDeeplinkIntent: jest.fn(),
}));

const mockNavigate = NavigationService.navigation.navigate as jest.Mock;
const mockExecuteDeeplinkIntent = jest.mocked(executeDeeplinkIntent);
const mockLog = DevLogger.log as jest.Mock;

const mockSelectPerpsEnabledFlag = jest.fn(() => true);
jest.mock('../../../../../components/UI/Perps/selectors/featureFlags', () => ({
  ...jest.requireActual(
    '../../../../../components/UI/Perps/selectors/featureFlags',
  ),
  selectPerpsEnabledFlag: () => mockSelectPerpsEnabledFlag(),
}));

jest.mock('../../../../redux', () => ({
  __esModule: true,
  default: { store: { getState: jest.fn() } },
}));

describe('handlePerpsOutreachUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectPerpsEnabledFlag.mockReturnValue(true);
  });

  describe('createPerpsOutreachDeeplinkIntent', () => {
    it('targets the outreach details modal inside the Perps modal stack', () => {
      // Startup resolution reuses this intent, so it must always route into
      // the modal stack regardless of the current navigator state.
      expect(createPerpsOutreachDeeplinkIntent()).toEqual({
        target: {
          type: 'main-stack',
          routeName: Routes.PERPS.MODALS.ROOT,
          params: {
            screen: Routes.PERPS.MODALS.OUTREACH_DETAILS,
          },
        },
      });
    });
  });

  it('opens wallet home when Perps is disabled', async () => {
    mockSelectPerpsEnabledFlag.mockReturnValue(false);

    await handlePerpsOutreachUrl();

    expect(mockExecuteDeeplinkIntent).toHaveBeenCalledWith({
      target: { type: 'home-tab', routeName: Routes.WALLET.HOME },
    });
  });

  describe('handlePerpsOutreachUrl', () => {
    it('executes the intent to open the outreach details modal', async () => {
      mockExecuteDeeplinkIntent.mockResolvedValueOnce(undefined);

      await handlePerpsOutreachUrl();

      expect(mockExecuteDeeplinkIntent).toHaveBeenCalledTimes(1);
      expect(mockExecuteDeeplinkIntent).toHaveBeenCalledWith(
        createPerpsOutreachDeeplinkIntent(),
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('falls back to wallet home when navigation throws', async () => {
      const error = new Error('nav rejected');
      mockExecuteDeeplinkIntent.mockRejectedValueOnce(error);

      await handlePerpsOutreachUrl();

      expect(mockNavigate).toHaveBeenCalledWith(Routes.WALLET.HOME);
      expect(mockLog).toHaveBeenCalledWith(
        'Failed to handle perps outreach deeplink:',
        error,
      );
    });
  });
});
