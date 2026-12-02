import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import MoneyApyInfoSheet from './MoneyApyInfoSheet';
import { MoneyApyInfoSheetTestIds } from './MoneyApyInfoSheet.testIds';
import { strings } from '../../../../../../locales/i18n';
import { useParams } from '../../../../../util/navigation/navUtils';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMoneyVaultApy from '../../hooks/useMoneyVaultApy';
import Routes from '../../../../../constants/navigation/Routes';
import {
  BOTTOM_SHEET_NAMES,
  MONEY_BUTTON_INTENTS,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';
import { MoneyVaultStatus } from '../../utils/moneyVaultState';
import type { BottomSheetRef } from '@metamask/design-system-react-native';

const mockTrackBottomSheetViewed = jest.fn();
const mockTrackButtonClicked = jest.fn();

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

jest.mock('../../hooks/useMoneyVaultApy');

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockOnCloseBottomSheet = jest.fn((callback?: () => void) => callback?.());

jest.mock('react-redux', () => {
  const actualReactRedux = jest.requireActual('react-redux');
  return {
    ...actualReactRedux,
    useSelector: jest.fn(),
  };
});

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: mockNavigate,
    }),
  };
});

jest.mock('../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const actualReact = jest.requireActual<typeof React>('react');
  const { View } = jest.requireActual('react-native');

  const MockBottomSheet = actualReact.forwardRef<
    BottomSheetRef,
    { children: React.ReactNode; testID?: string }
  >(({ children, testID }, ref) => {
    actualReact.useImperativeHandle(ref, () => ({
      onCloseBottomSheet: mockOnCloseBottomSheet,
      onOpenBottomSheet: jest.fn(),
    }));

    return <View testID={testID}>{children}</View>;
  });

  return {
    ...actual,
    BottomSheet: MockBottomSheet,
  };
});

const mockUseParams = useParams as jest.MockedFunction<typeof useParams>;
const mockUseMoneyVaultApy = jest.mocked(useMoneyVaultApy);
const mockUseSelector = jest.mocked(useSelector);

const DEFAULT_APY = 6.2;

function mockVaultApy(apyPercent?: number) {
  mockUseMoneyVaultApy.mockReturnValue({
    apyDecimal: apyPercent === undefined ? undefined : apyPercent / 100,
    apyPercent,
    vaultApyQuery: { isLoading: false },
  } as unknown as ReturnType<typeof useMoneyVaultApy>);
}

describe('MoneyApyInfoSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseParams.mockReturnValue({ apy: DEFAULT_APY });
    mockVaultApy(DEFAULT_APY);
    mockUseSelector.mockReturnValue(true);
    (useMoneyAnalytics as jest.Mock).mockReturnValue({
      trackBottomSheetViewed: mockTrackBottomSheetViewed,
      trackButtonClicked: mockTrackButtonClicked,
    });
  });

  it('renders the container and scroll view', () => {
    const { getByTestId } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(getByTestId(MoneyApyInfoSheetTestIds.CONTAINER)).toBeOnTheScreen();
    expect(getByTestId(MoneyApyInfoSheetTestIds.SCROLL_VIEW)).toBeOnTheScreen();
  });

  it('renders the APY headline, subtitle, and lead', () => {
    const { getByTestId, getByText } = renderWithProvider(
      <MoneyApyInfoSheet />,
    );

    expect(getByTestId(MoneyApyInfoSheetTestIds.APY_TITLE)).toHaveTextContent(
      '6.2% APY',
    );
    expect(getByText(strings('money.apy_tooltip.subtitle'))).toBeOnTheScreen();
    expect(getByText(strings('money.apy_tooltip.lead'))).toBeOnTheScreen();
    expect(
      getByText(
        strings('money.apy_tooltip.paragraph_1', { percentage: DEFAULT_APY }),
      ),
    ).toBeOnTheScreen();
  });

  it('renders the sectioned APY copy', () => {
    const { getByText } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(
      getByText(strings('money.apy_tooltip.how_it_works_title')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.apy_tooltip.how_it_works_body')),
    ).toBeOnTheScreen();
    expect(getByText('Why it changes')).toBeOnTheScreen();
    expect(
      getByText(strings('money.apy_tooltip.why_it_changes_body')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.apy_tooltip.where_it_comes_from_title')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.apy_tooltip.where_it_comes_from_body')),
    ).toBeOnTheScreen();
  });

  it('renders paragraph_3 and paragraph_4 below the sections', () => {
    const { getByText } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(
      getByText(strings('money.apy_tooltip.paragraph_3')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.apy_tooltip.paragraph_4')),
    ).toBeOnTheScreen();
  });

  it('renders the premium lead when vaultStatus is premium', () => {
    mockUseParams.mockReturnValue({
      apy: DEFAULT_APY,
      vaultStatus: 'premium',
    });

    const { getByText, queryByText } = renderWithProvider(
      <MoneyApyInfoSheet />,
    );

    expect(
      getByText(
        strings('money.apy_tooltip.paragraph_1_premium', {
          percentage: DEFAULT_APY,
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      queryByText(
        strings('money.apy_tooltip.paragraph_1', { percentage: DEFAULT_APY }),
      ),
    ).toBeNull();
  });

  it('renders the upgrading migration line with the standard lead', () => {
    mockUseParams.mockReturnValue({
      apy: DEFAULT_APY,
      vaultStatus: 'upgrading',
    });

    const { getByText } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(
      getByText(strings('money.apy_tooltip.migration_upgrading')),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('money.apy_tooltip.paragraph_1', { percentage: DEFAULT_APY }),
      ),
    ).toBeOnTheScreen();
  });

  it('renders the downgrading migration line', () => {
    mockUseParams.mockReturnValue({
      apy: DEFAULT_APY,
      vaultStatus: 'downgrading',
    });

    const { getByText } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(
      getByText(strings('money.apy_tooltip.migration_downgrading')),
    ).toBeOnTheScreen();
  });

  it('falls back to the live APY when the route omits it', () => {
    mockUseParams.mockReturnValue({});
    mockVaultApy(4.5);

    const { getByTestId } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(mockUseMoneyVaultApy).toHaveBeenCalledWith({ enabled: true });
    expect(getByTestId(MoneyApyInfoSheetTestIds.APY_TITLE)).toHaveTextContent(
      '4.5% APY',
    );
  });

  it('omits the APY headline when APY is unavailable', () => {
    mockUseParams.mockReturnValue({});
    mockVaultApy();

    const { queryByTestId, queryByText, getByText } = renderWithProvider(
      <MoneyApyInfoSheet />,
    );

    expect(queryByTestId(MoneyApyInfoSheetTestIds.APY_TITLE)).toBeNull();
    expect(getByText(strings('money.apy_tooltip.subtitle'))).toBeOnTheScreen();
    expect(getByText(strings('money.apy_tooltip.lead'))).toBeOnTheScreen();
    expect(queryByText(/earns up to/)).toBeNull();
  });

  it('renders Learn more for the base vault when earnings history is enabled', () => {
    const { getByTestId, getByText } = renderWithProvider(
      <MoneyApyInfoSheet />,
    );

    expect(
      getByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.apy_tooltip.learn_more')),
    ).toBeOnTheScreen();
  });

  it.each([
    MoneyVaultStatus.Premium,
    MoneyVaultStatus.Upgrading,
    MoneyVaultStatus.Downgrading,
  ])('hides Learn more for the %s vault', (vaultStatus) => {
    mockUseParams.mockReturnValue({
      apy: DEFAULT_APY,
      vaultStatus,
    });

    const { queryByTestId } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(
      queryByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON),
    ).toBeNull();
  });

  it('hides Learn more when earnings history is disabled', () => {
    mockUseSelector.mockReturnValue(false);

    const { queryByTestId } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(
      queryByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON),
    ).toBeNull();
  });

  it('closes the sheet and opens the APY earnings tab from Learn more', () => {
    const { getByTestId } = renderWithProvider(<MoneyApyInfoSheet />);

    fireEvent.press(getByTestId(MoneyApyInfoSheetTestIds.LEARN_MORE_BUTTON));

    expect(mockTrackButtonClicked).toHaveBeenCalledWith({
      button_type: MONEY_BUTTON_TYPES.TEXT,
      button_intent: MONEY_BUTTON_INTENTS.LEARN_MORE,
      label_key: 'money.apy_tooltip.learn_more',
      redirect_target: SCREEN_NAMES.MONEY_EARNINGS,
    });
    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.MONEY.EARNINGS, {
      activeTab: 'apy',
    });
  });

  describe('analytics', () => {
    it('initialises useMoneyAnalytics with MONEY_APY_INFO_SHEET bottom_sheet_name', () => {
      renderWithProvider(<MoneyApyInfoSheet />);

      expect(useMoneyAnalytics).toHaveBeenCalledWith({
        bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_APY_INFO_SHEET,
      });
    });

    it('calls trackBottomSheetViewed on mount', () => {
      renderWithProvider(<MoneyApyInfoSheet />);

      expect(mockTrackBottomSheetViewed).toHaveBeenCalledTimes(1);
    });
  });
});
