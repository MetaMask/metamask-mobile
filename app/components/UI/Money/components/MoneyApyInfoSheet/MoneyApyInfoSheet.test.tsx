import React from 'react';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import MoneyApyInfoSheet from './MoneyApyInfoSheet';
import { MoneyApyInfoSheetTestIds } from './MoneyApyInfoSheet.testIds';
import { strings } from '../../../../../../locales/i18n';
import { useParams } from '../../../../../util/navigation/navUtils';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMoneyVaultApy from '../../hooks/useMoneyVaultApy';
import { BOTTOM_SHEET_NAMES } from '../../constants/moneyEvents';
import type { BottomSheetRef } from '@metamask/design-system-react-native';

const mockTrackBottomSheetViewed = jest.fn();

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

jest.mock('../../hooks/useMoneyVaultApy');

const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: (): {
      goBack: typeof mockGoBack;
    } => ({
      goBack: mockGoBack,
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
      onCloseBottomSheet: (callback?: () => void): void => {
        callback?.();
      },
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

const DEFAULT_APY = 6.2;

function mockVaultApy(apyPercent?: number): void {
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
    (useMoneyAnalytics as jest.Mock).mockReturnValue({
      trackBottomSheetViewed: mockTrackBottomSheetViewed,
      trackButtonClicked: jest.fn(),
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
      getByText(strings('money.apy_tooltip.why_it_changes_body_v2')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.apy_tooltip.where_it_comes_from_title')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('money.apy_tooltip.where_it_comes_from_body_v2')),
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

  it.each(['upgrading', 'downgrading'])(
    'renders the same migration line when vaultStatus is %s',
    (vaultStatus) => {
      mockUseParams.mockReturnValue({ apy: DEFAULT_APY, vaultStatus });

      const { getByText } = renderWithProvider(<MoneyApyInfoSheet />);

      expect(
        getByText(strings('money.apy_tooltip.migration_in_progress')),
      ).toBeOnTheScreen();
    },
  );

  it('keeps the standard lead while upgrading', () => {
    mockUseParams.mockReturnValue({
      apy: DEFAULT_APY,
      vaultStatus: 'upgrading',
    });

    const { getByText } = renderWithProvider(<MoneyApyInfoSheet />);

    expect(
      getByText(
        strings('money.apy_tooltip.paragraph_1', { percentage: DEFAULT_APY }),
      ),
    ).toBeOnTheScreen();
  });

  it.each(['base', 'premium'])(
    'omits the migration line when vaultStatus is %s',
    (vaultStatus) => {
      mockUseParams.mockReturnValue({ apy: DEFAULT_APY, vaultStatus });

      const { queryByText } = renderWithProvider(<MoneyApyInfoSheet />);

      expect(
        queryByText(strings('money.apy_tooltip.migration_in_progress')),
      ).toBeNull();
    },
  );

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
