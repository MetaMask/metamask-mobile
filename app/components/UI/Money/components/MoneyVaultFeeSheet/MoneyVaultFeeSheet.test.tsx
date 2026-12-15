import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import type { BottomSheetRef } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import { BOTTOM_SHEET_NAMES } from '../../constants/moneyEvents';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { useParams } from '../../../../../util/navigation/navUtils';
import MoneyVaultFeeSheet from './MoneyVaultFeeSheet';
import { MoneyVaultFeeSheetTestIds } from './MoneyVaultFeeSheet.testIds';

const mockGoBack = jest.fn();
const mockOnCloseBottomSheet = jest.fn();
const mockTrackBottomSheetViewed = jest.fn();
const MOCK_BOTTOM_SHEET_DISMISS = 'bottom-sheet-dismiss';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: (): { goBack: typeof mockGoBack } => ({
    goBack: mockGoBack,
  }),
}));

jest.mock('../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(),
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

describe('MoneyVaultFeeSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useMoneyAnalytics).mockReturnValue({
      trackBottomSheetViewed: mockTrackBottomSheetViewed,
    } as unknown as ReturnType<typeof useMoneyAnalytics>);
  });

  it.each([
    {
      variant: 'platform' as const,
      titleKey: 'money.earnings.allocation_details.platform_fee',
      descriptionKey:
        'money.earnings.allocation_details.platform_fee_description',
      bottomSheetName: BOTTOM_SHEET_NAMES.MONEY_VAULT_PLATFORM_FEE_SHEET,
    },
    {
      variant: 'performance' as const,
      titleKey: 'money.earnings.allocation_details.performance_fee',
      descriptionKey:
        'money.earnings.allocation_details.performance_fee_description',
      bottomSheetName: BOTTOM_SHEET_NAMES.MONEY_VAULT_PERFORMANCE_FEE_SHEET,
    },
  ])(
    'renders and tracks the $variant fee variant',
    ({ variant, titleKey, descriptionKey, bottomSheetName }) => {
      jest.mocked(useParams).mockReturnValue({ variant });

      const { getByTestId } = renderWithProvider(<MoneyVaultFeeSheet />);

      expect(getByTestId(MoneyVaultFeeSheetTestIds.TITLE)).toHaveTextContent(
        strings(titleKey),
      );
      expect(
        getByTestId(MoneyVaultFeeSheetTestIds.DESCRIPTION),
      ).toHaveTextContent(strings(descriptionKey));
      expect(
        getByTestId(MoneyVaultFeeSheetTestIds.GOT_IT_BUTTON),
      ).toHaveTextContent(
        strings('money.earnings.allocation_details.fee_tooltip_got_it'),
      );
      expect(useMoneyAnalytics).toHaveBeenCalledWith({
        bottom_sheet_name: bottomSheetName,
      });
      expect(mockTrackBottomSheetViewed).toHaveBeenCalledTimes(1);
    },
  );

  it('closes the sheet on acknowledgement', () => {
    jest.mocked(useParams).mockReturnValue({ variant: 'platform' });
    const { getByTestId } = renderWithProvider(<MoneyVaultFeeSheet />);

    fireEvent.press(getByTestId(MoneyVaultFeeSheetTestIds.GOT_IT_BUTTON));

    expect(mockOnCloseBottomSheet).toHaveBeenCalledTimes(1);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('navigates back when dismissed', () => {
    jest.mocked(useParams).mockReturnValue({ variant: 'performance' });
    const { getByTestId } = renderWithProvider(<MoneyVaultFeeSheet />);

    fireEvent.press(getByTestId(MOCK_BOTTOM_SHEET_DISMISS));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
