import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import NavigationService from '../../../core/NavigationService';
import { showImportFailedSheet } from './showImportFailedSheet';

const mockNavigate = jest.fn();

describe('showImportFailedSheet', () => {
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

  it('opens the shared success/error sheet with import-failed copy and close', () => {
    showImportFailedSheet();

    expect(mockNavigate).toHaveBeenCalledWith(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.SHEET.SUCCESS_ERROR_SHEET,
      params: {
        type: 'error',
        title: strings('app_settings.add_device.import_failed_title'),
        description: strings(
          'app_settings.add_device.import_failed_description',
        ),
        descriptionAlign: 'center',
        primaryButtonLabel: strings(
          'app_settings.add_device.import_failed_button',
        ),
        closeOnPrimaryButtonPress: true,
      },
    });
  });
});
