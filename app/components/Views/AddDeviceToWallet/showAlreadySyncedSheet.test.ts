import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import NavigationService from '../../../core/NavigationService';
import { showAlreadySyncedSheet } from './showAlreadySyncedSheet';

const mockNavigate = jest.fn();

describe('showAlreadySyncedSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 0;
      });
    NavigationService.resetForTesting();
    NavigationService.navigation = {
      navigate: mockNavigate,
    } as unknown as typeof NavigationService.navigation;
  });

  afterEach(() => {
    NavigationService.resetForTesting();
    jest.restoreAllMocks();
  });

  it('opens the shared success/error sheet with already-synced copy and close', () => {
    showAlreadySyncedSheet();

    expect(mockNavigate).toHaveBeenCalledWith(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.SUCCESS_ERROR_SHEET,
      params: {
        type: 'success',
        title: strings('app_settings.add_device.already_synced_title'),
        description: strings(
          'app_settings.add_device.already_synced_description',
        ),
        descriptionAlign: 'center',
        primaryButtonLabel: strings(
          'app_settings.add_device.already_synced_button',
        ),
        closeOnPrimaryButtonPress: true,
      },
    });
  });
});
