import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import type { BottomSheetRef } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import { BOTTOM_SHEET_NAMES } from '../../constants/moneyEvents';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import MoneyVaultPerformanceFeeSheet from './MoneyVaultPerformanceFeeSheet';
import { MoneyVaultPerformanceFeeSheetTestIds } from './MoneyVaultPerformanceFeeSheet.testIds';

const mockGoBack = jest.fn();
const mockOnCloseBottomSheet = jest.fn();
const mockTrackBottomSheetViewed = jest.fn();
const MOCK_BOTTOM_SHEET_DISMISS = 'bottom-sheet-dismiss';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
  }),
}));

jest.mock('../../hooks/useMoneyAnalytics', () => ({
  useMoneyAnalytics: jest.fn(),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const actualReact = jest.requireActual<typeof React>('react');
  const { Pressable, Text, View } = jest.requireActual('react-native');

  const MockBottomSheet = actualReact.forwardRef<
    BottomSheetRef,
    {
      children: React.ReactNode;
      goBack?: () => void;
      testID?: string;
    }
  >(({ children, goBack, testID }, ref) => {
    actualReact.useImperativeHandle(ref, () => ({
      onCloseBottomSheet: mockOnCloseBottomSheet,
      onOpenBottomSheet: jest.fn(),
    }));

    return (
      <View testID={testID}>
        <Pressable testID={MOCK_BOTTOM_SHEET_DISMISS} onPress={goBack}>
          <Text>Dismiss</Text>
        </Pressable>
        {children}
      </View>
    );
  });

  return {
    ...actual,
    BottomSheet: MockBottomSheet,
  };
});

describe('MoneyVaultPerformanceFeeSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useMoneyAnalytics).mockReturnValue({
      trackBottomSheetViewed: mockTrackBottomSheetViewed,
    } as unknown as ReturnType<typeof useMoneyAnalytics>);
  });

  it('renders the performance fee content and acknowledgement button', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultPerformanceFeeSheet />,
    );

    expect(
      getByTestId(MoneyVaultPerformanceFeeSheetTestIds.TITLE),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.performance_fee'),
    );
    expect(
      getByTestId(MoneyVaultPerformanceFeeSheetTestIds.DESCRIPTION),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.performance_fee_description'),
    );
    expect(
      getByTestId(MoneyVaultPerformanceFeeSheetTestIds.GOT_IT_BUTTON),
    ).toHaveTextContent(
      strings('money.earnings.allocation_details.fee_tooltip_got_it'),
    );
  });

  it('closes the sheet without a second navigation callback on acknowledgement', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultPerformanceFeeSheet />,
    );

    fireEvent.press(
      getByTestId(MoneyVaultPerformanceFeeSheetTestIds.GOT_IT_BUTTON),
    );

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockOnCloseBottomSheet).toHaveBeenCalledWith();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('navigates back when the sheet is dismissed', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultPerformanceFeeSheet />,
    );

    fireEvent.press(getByTestId(MOCK_BOTTOM_SHEET_DISMISS));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('tracks the performance fee sheet view on mount', () => {
    renderWithProvider(<MoneyVaultPerformanceFeeSheet />);

    expect(useMoneyAnalytics).toHaveBeenCalledWith({
      bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_VAULT_PERFORMANCE_FEE_SHEET,
    });
    expect(mockTrackBottomSheetViewed).toHaveBeenCalledTimes(1);
  });
});
