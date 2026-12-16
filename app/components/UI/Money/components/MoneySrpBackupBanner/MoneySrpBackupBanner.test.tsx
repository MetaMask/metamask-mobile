import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { UserActionType } from '../../../../../actions/user';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import { GLASS_SURFACE_SHEEN_TEST_ID } from '../../../../../component-library/components-temp/BoxGlass';
import MoneySrpBackupBanner from './MoneySrpBackupBanner';
import { MoneySrpBackupBannerTestIds } from './MoneySrpBackupBanner.testIds';

const mockDispatch = jest.fn();
const mockNavigate = jest.fn();
const mockTrackButtonClicked = jest.fn();
const mockTrackComponentViewed = jest.fn();
let mockIsGlassEnabled = false;

jest.mock('react-redux', (): { useDispatch: () => typeof mockDispatch } => ({
  useDispatch: () => mockDispatch,
}));

jest.mock(
  '@react-navigation/native',
  (): { useNavigation: () => { navigate: typeof mockNavigate } } => ({
    useNavigation: () => ({ navigate: mockNavigate }),
  }),
);

jest.mock('../../hooks/useMoneyAnalytics');

jest.mock('../../../../../component-library/hooks/useLiquidGlass', () => {
  const actual = jest.requireActual(
    '../../../../../component-library/hooks/useLiquidGlass',
  );
  return {
    ...actual,
    useLiquidGlass: () => ({
      ...actual.useLiquidGlass(),
      isGlassEnabled: mockIsGlassEnabled,
    }),
  };
});

const renderBanner = (
  screenName: SCREEN_NAMES = SCREEN_NAMES.MONEY_HOME,
  isGlass = false,
): ReturnType<typeof render> =>
  render(
    <MoneySrpBackupBanner
      analyticsContext={{ screenName }}
      isGlass={isGlass}
    />,
  );

describe('MoneySrpBackupBanner', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsGlassEnabled = false;
    jest.mocked(useMoneyAnalytics).mockReturnValue({
      trackButtonClicked: mockTrackButtonClicked,
      trackComponentViewed: mockTrackComponentViewed,
    } as unknown as ReturnType<typeof useMoneyAnalytics>);
  });

  it('renders exact localized copy with stable test ids', () => {
    renderBanner();

    expect(
      screen.getByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(MoneySrpBackupBannerTestIds.TITLE),
    ).toHaveTextContent('Back up your Secret Recovery Phrase');
    expect(
      screen.getByTestId(MoneySrpBackupBannerTestIds.DESCRIPTION),
    ).toHaveTextContent(
      'You’ll need it to access MetaMask Money on new devices.',
    );
    expect(
      screen.getByTestId(MoneySrpBackupBannerTestIds.CTA_BUTTON),
    ).toHaveTextContent('Back up now');
  });

  it('draws the card on glass and keeps the primary CTA opaque when enabled', () => {
    mockIsGlassEnabled = true;

    renderBanner(SCREEN_NAMES.MONEY_HOME, true);

    expect(screen.getByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).toBeOnTheScreen();
  });

  it('keeps the card and CTA opaque by default when glass is available', () => {
    mockIsGlassEnabled = true;

    renderBanner();

    expect(screen.queryAllByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).toHaveLength(
      0,
    );
  });

  it('names the dismiss button for assistive technology', () => {
    renderBanner();

    expect(
      screen.getByLabelText(strings('navigation.close')),
    ).toBeOnTheScreen();
  });

  it('keeps the banner body non-interactive', () => {
    renderBanner();

    expect(
      screen.getByTestId(MoneySrpBackupBannerTestIds.CONTAINER).props.onPress,
    ).toBeUndefined();
  });

  it.each([SCREEN_NAMES.MONEY_HOME, SCREEN_NAMES.ASSET_DETAIL])(
    'tracks the component view with the supplied %s analytics context',
    (screenName) => {
      renderBanner(screenName);

      expect(useMoneyAnalytics).toHaveBeenCalledWith({
        screen_name: screenName,
        component_name: COMPONENT_NAMES.MONEY_BACK_UP_SRP_BANNER,
      });
      expect(mockTrackComponentViewed).toHaveBeenCalledTimes(1);
    },
  );

  it('tracks Back up now and opens primary SRP backup', () => {
    renderBanner();

    fireEvent.press(screen.getByTestId(MoneySrpBackupBannerTestIds.CTA_BUTTON));

    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.BACK_UP_MONEY_ACCOUNT_SRP,
      label_key: 'money.srp_backup_banner.cta',
      redirect_target: SCREEN_NAMES.SAVE_SECRET_RECOVERY_PHRASE,
    });
    expect(mockNavigate).toHaveBeenCalledWith(Routes.SET_PASSWORD_FLOW.ROOT, {
      screen: Routes.SET_PASSWORD_FLOW.MANUAL_BACKUP_STEP_1,
      params: {
        settingsBackup: true,
        backupFlowContext: {
          analytics: {
            referrer: COMPONENT_NAMES.MONEY_BACK_UP_SRP_BANNER,
            hdEntropyIndex: 0,
          },
          completionRoute: {
            name: Routes.HOME_TABS,
            params: {
              screen: Routes.MONEY.ROOT,
              params: {
                screen: Routes.MONEY.HOME,
              },
            },
          },
        },
      },
    });
  });

  it('tracks dismiss and dispatches persisted dismissal', () => {
    renderBanner();

    fireEvent.press(
      screen.getByTestId(MoneySrpBackupBannerTestIds.DISMISS_BUTTON),
    );

    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.ICON,
      button_intent: MONEY_BUTTON_INTENTS.DISMISS,
    });
    expect(mockDispatch).toHaveBeenCalledWith({
      type: UserActionType.SET_MONEY_ACCOUNT_SRP_BACKUP_BANNER_DISMISSED,
      payload: { dismissed: true },
    });
  });
});
