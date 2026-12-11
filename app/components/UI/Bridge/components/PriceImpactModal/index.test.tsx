import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { PriceImpactModal } from './index';
import { PriceImpactModalType } from './constants';
import { MetaMetricsSwapsEventSource } from '@metamask/bridge-controller';
import {
  IconColor,
  IconName,
  TextColor,
} from '@metamask/design-system-react-native';

// Mock BottomSheet from design system
jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactModule = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    ...actual,
    BottomSheet: ReactModule.forwardRef(
      (props: { children: unknown }, _ref: unknown) => (
        <View testID="bottom-sheet">{props.children as React.ReactNode}</View>
      ),
    ),
  };
});

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(() => ({ goBack: jest.fn() })),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

// Mock sub-components so we can assert on the props they receive
jest.mock('./PriceImpactHeader', () => ({
  PriceImpactHeader: jest.fn(
    ({
      onClose,
      content,
    }: {
      onClose: () => void;
      iconName?: string;
      iconColor?: string;
      content: string;
    }) => {
      const { View, TouchableOpacity, Text } =
        jest.requireActual('react-native');
      return (
        <View testID="price-impact-header">
          <Text testID="price-impact-header-content">{content}</Text>
          <TouchableOpacity
            testID="price-impact-header-close"
            onPress={onClose}
          >
            <Text>Close</Text>
          </TouchableOpacity>
        </View>
      );
    },
  ),
}));

jest.mock('./PriceImpactDescription', () => ({
  PriceImpactDescription: jest.fn(
    ({
      content,
      formattedPriceImpact,
    }: {
      content: string;
      formattedPriceImpact?: string;
      formattedPriceImpactFiat?: string;
      isDanger: boolean;
    }) => {
      const { View, Text } = jest.requireActual('react-native');
      return (
        <View testID="price-impact-description">
          <Text testID="price-impact-description-content">{content}</Text>
          {formattedPriceImpact ? (
            <Text testID="price-impact-description-value">
              {formattedPriceImpact}
            </Text>
          ) : null}
        </View>
      );
    },
  ),
}));

jest.mock('./PriceImpactFooter', () => ({
  PriceImpactFooter: jest.fn(
    ({
      type,
      onProceedThroughWarning,
      onClose,
      loading,
    }: {
      type: string;
      onProceedThroughWarning: () => Promise<void>;
      onClose: () => void;
      loading: boolean;
    }) => {
      const { View, TouchableOpacity, Text } =
        jest.requireActual('react-native');
      return (
        <View testID="price-impact-footer">
          <Text testID="price-impact-footer-type">{type}</Text>
          <Text testID="price-impact-footer-loading">{String(loading)}</Text>
          <TouchableOpacity
            testID="price-impact-footer-proceed"
            onPress={onProceedThroughWarning}
          >
            <Text>Proceed</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="price-impact-footer-close"
            onPress={onClose}
          >
            <Text>Close</Text>
          </TouchableOpacity>
        </View>
      );
    },
  ),
}));

// Mock hooks
jest.mock('../../../../../util/navigation/navUtils', () => ({
  useParams: jest.fn(),
}));

jest.mock('../../hooks/useBridgeConfirm', () => ({
  useBridgeConfirm: jest.fn(),
}));

jest.mock('../../hooks/useBridgeQuoteData/BridgeQuoteDataContext', () => ({
  useBridgeQuoteDataContext: jest.fn(),
}));

jest.mock('../../hooks/usePriceImpactViewData', () => ({
  usePriceImpactViewData: jest.fn(),
}));

import { useSelector } from 'react-redux';
import { useParams } from '../../../../../util/navigation/navUtils';
import { useBridgeConfirm } from '../../hooks/useBridgeConfirm';
import { useBridgeQuoteDataContext } from '../../hooks/useBridgeQuoteData/BridgeQuoteDataContext';
import { usePriceImpactViewData } from '../../hooks/usePriceImpactViewData';
import { PriceImpactHeader } from './PriceImpactHeader';
import { PriceImpactDescription } from './PriceImpactDescription';
import { PriceImpactFooter } from './PriceImpactFooter';

const mockUseParams = jest.mocked(useParams);
const mockUseBridgeConfirm = jest.mocked(useBridgeConfirm);
const mockUseBridgeQuoteData = jest.mocked(useBridgeQuoteDataContext);
const mockUsePriceImpactViewData = jest.mocked(usePriceImpactViewData);
const mockPriceImpactHeader = jest.mocked(PriceImpactHeader);
const mockPriceImpactDescription = jest.mocked(PriceImpactDescription);
const mockPriceImpactFooter = jest.mocked(PriceImpactFooter);
const mockUseSelector = jest.mocked(useSelector);
const mockConfirmBridge = jest.fn();

const mockToken = {
  address: '0xabc',
  decimals: 18,
  chainId: '0x1' as `0x${string}`,
  symbol: 'ETH',
  name: 'Ether',
  image: '',
};

const defaultParams = {
  type: PriceImpactModalType.Info,
  token: mockToken,
  location: MetaMetricsSwapsEventSource.MainView,
};

const defaultViewData = {
  textColor: TextColor.TextDefault,
  icon: undefined,
  title: 'bridge.price_impact_info_title',
  description: 'bridge.price_impact_info_description',
};

describe('PriceImpactModal', () => {
  beforeEach(() => {
    mockUseSelector.mockReturnValue(undefined);
    mockUseParams.mockReturnValue(defaultParams);
    mockUseBridgeConfirm.mockReturnValue(mockConfirmBridge);
    mockUseBridgeQuoteData.mockReturnValue({
      formattedQuoteData: undefined,
    } as ReturnType<typeof useBridgeQuoteDataContext>);
    mockUsePriceImpactViewData.mockReturnValue(
      defaultViewData as ReturnType<typeof usePriceImpactViewData>,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('component structure', () => {
    it('renders PriceImpactHeader', () => {
      const { getByTestId } = render(<PriceImpactModal />);

      expect(getByTestId('price-impact-header')).toBeTruthy();
    });

    it('renders PriceImpactDescription', () => {
      const { getByTestId } = render(<PriceImpactModal />);

      expect(getByTestId('price-impact-description')).toBeTruthy();
    });

    it('renders PriceImpactFooter', () => {
      const { getByTestId } = render(<PriceImpactModal />);

      expect(getByTestId('price-impact-footer')).toBeTruthy();
    });
  });

  describe('props passed to sub-components', () => {
    it('passes content (title key) from priceImpactViewData to PriceImpactHeader', () => {
      mockUsePriceImpactViewData.mockReturnValue({
        ...defaultViewData,
        title: 'bridge.price_impact_error_title',
      } as ReturnType<typeof usePriceImpactViewData>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactHeader).toHaveBeenCalledWith(
        expect.objectContaining({ content: 'bridge.price_impact_error_title' }),
        undefined,
      );
    });

    it('passes content (description key) from priceImpactViewData to PriceImpactDescription', () => {
      mockUsePriceImpactViewData.mockReturnValue({
        ...defaultViewData,
        description: 'bridge.price_impact_warning_description',
      } as ReturnType<typeof usePriceImpactViewData>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactDescription).toHaveBeenCalledWith(
        expect.objectContaining({
          content: 'bridge.price_impact_warning_description',
        }),
        undefined,
      );
    });

    it('passes type to PriceImpactFooter', () => {
      render(<PriceImpactModal />);

      expect(mockPriceImpactFooter).toHaveBeenCalledWith(
        expect.objectContaining({ type: PriceImpactModalType.Info }),
        undefined,
      );
    });

    it('passes formattedPriceImpact to PriceImpactDescription when formattedQuoteData has it', () => {
      mockUseBridgeQuoteData.mockReturnValue({
        formattedQuoteData: { priceImpact: '5%' },
      } as ReturnType<typeof useBridgeQuoteDataContext>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactDescription).toHaveBeenCalledWith(
        expect.objectContaining({ formattedPriceImpact: '5%' }),
        undefined,
      );
    });

    it('passes undefined formattedPriceImpact to PriceImpactDescription when formattedQuoteData is absent', () => {
      mockUseBridgeQuoteData.mockReturnValue({
        formattedQuoteData: undefined,
      } as ReturnType<typeof useBridgeQuoteDataContext>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactDescription).toHaveBeenCalledWith(
        expect.objectContaining({ formattedPriceImpact: undefined }),
        undefined,
      );
    });

    it('passes formattedPriceImpactFiat to PriceImpactDescription when formattedQuoteData has it', () => {
      mockUseBridgeQuoteData.mockReturnValue({
        formattedQuoteData: { priceImpact: '5%', priceImpactFiat: '$3.50' },
      } as ReturnType<typeof useBridgeQuoteDataContext>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactDescription).toHaveBeenCalledWith(
        expect.objectContaining({ formattedPriceImpactFiat: '$3.50' }),
        undefined,
      );
    });

    it('passes undefined formattedPriceImpactFiat when formattedQuoteData is absent', () => {
      mockUseBridgeQuoteData.mockReturnValue({
        formattedQuoteData: undefined,
      } as ReturnType<typeof useBridgeQuoteDataContext>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactDescription).toHaveBeenCalledWith(
        expect.objectContaining({ formattedPriceImpactFiat: undefined }),
        undefined,
      );
    });

    it('passes isDanger=true to PriceImpactDescription when shouldShowPriceImpactError is true', () => {
      mockUseBridgeQuoteData.mockReturnValue({
        activeQuote: {
          quote: { priceData: { priceImpact: { amount: '0.96' } } },
        },
        formattedQuoteData: { priceImpact: '96%', priceImpactFiat: '$7.05' },
        shouldShowPriceImpactError: true,
      } as ReturnType<typeof useBridgeQuoteDataContext>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactDescription).toHaveBeenCalledWith(
        expect.objectContaining({ isDanger: true }),
        undefined,
      );
    });

    it('passes isDanger=false to PriceImpactDescription when shouldShowPriceImpactError is false', () => {
      mockUseBridgeQuoteData.mockReturnValue({
        activeQuote: {
          quote: { priceData: { priceImpact: { amount: '0.05' } } },
        },
        formattedQuoteData: { priceImpact: '5%', priceImpactFiat: '$0.50' },
        shouldShowPriceImpactError: false,
      } as ReturnType<typeof useBridgeQuoteDataContext>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactDescription).toHaveBeenCalledWith(
        expect.objectContaining({ isDanger: false }),
        undefined,
      );
    });

    it('passes iconName and iconColor to PriceImpactHeader from view data', () => {
      mockUsePriceImpactViewData.mockReturnValue({
        ...defaultViewData,
        textColor: TextColor.WarningDefault,
        icon: { name: IconName.Warning, color: IconColor.WarningDefault },
      } as ReturnType<typeof usePriceImpactViewData>);

      render(<PriceImpactModal />);

      expect(mockPriceImpactHeader).toHaveBeenCalledWith(
        expect.objectContaining({
          iconName: IconName.Warning,
          iconColor: IconColor.WarningDefault,
        }),
        undefined,
      );
    });

    it('passes undefined iconName and iconColor when icon is absent', () => {
      render(<PriceImpactModal />);

      expect(mockPriceImpactHeader).toHaveBeenCalledWith(
        expect.objectContaining({
          iconName: undefined,
          iconColor: undefined,
        }),
        undefined,
      );
    });

    it('starts with loading false', () => {
      render(<PriceImpactModal />);

      expect(mockPriceImpactFooter).toHaveBeenCalledWith(
        expect.objectContaining({ loading: false }),
        undefined,
      );
    });
  });

  describe('handleClose', () => {
    it('does not call confirmBridge when close is pressed', () => {
      const { getByTestId } = render(<PriceImpactModal />);

      fireEvent.press(getByTestId('price-impact-header-close'));

      expect(mockConfirmBridge).not.toHaveBeenCalled();
    });
  });

  describe('handleProceed', () => {
    it('calls confirmBridge when the Proceed button is pressed', async () => {
      const { getByTestId } = render(<PriceImpactModal />);

      fireEvent.press(getByTestId('price-impact-footer-proceed'));

      await waitFor(() => {
        expect(mockConfirmBridge).toHaveBeenCalledTimes(1);
      });
    });

    it('sets loading to true while proceeding', async () => {
      const { getByTestId } = render(<PriceImpactModal />);

      fireEvent.press(getByTestId('price-impact-footer-proceed'));

      await waitFor(() => {
        expect(mockPriceImpactFooter).toHaveBeenCalledWith(
          expect.objectContaining({ loading: true }),
          undefined,
        );
      });
    });
  });

  describe('hook wiring', () => {
    it('passes location to useBridgeConfirm', () => {
      render(<PriceImpactModal />);

      expect(mockUseBridgeConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          location: MetaMetricsSwapsEventSource.MainView,
        }),
      );
    });

    it('passes transactionActiveAbTests from route params to useBridgeConfirm', () => {
      const abTests = [
        {
          key: 'testAbFlag',
          value: 'treatment',
          key_value_pair: 'testAbFlag=treatment',
        },
      ];
      mockUseParams.mockReturnValue({
        ...defaultParams,
        transactionActiveAbTests: abTests,
      });

      render(<PriceImpactModal />);

      expect(mockUseBridgeConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ transactionActiveAbTests: abTests }),
      );
    });

    const quote = { quote: { priceData: { priceImpact: { amount: '0.3' } } } };

    it.each([
      [
        'the quote has expired',
        { activeQuote: quote, needsNewQuote: true },
        true,
      ],
      ['there is no active quote', { activeQuote: undefined }, true],
      [
        'the active quote is valid',
        { activeQuote: quote, needsNewQuote: false },
        false,
      ],
    ])(
      'passes isProceedThroughWarningDisabled to PriceImpactFooter when %s',
      (_, quoteData, expected) => {
        mockUseBridgeQuoteData.mockReturnValue(
          quoteData as ReturnType<typeof useBridgeQuoteDataContext>,
        );

        render(<PriceImpactModal />);

        expect(mockPriceImpactFooter).toHaveBeenCalledWith(
          expect.objectContaining({
            isProceedThroughWarningDisabled: expected,
          }),
          undefined,
        );
      },
    );

    it('calls usePriceImpactViewData with the raw priceImpact from activeQuote', () => {
      mockUseBridgeQuoteData.mockReturnValue({
        activeQuote: {
          quote: { priceData: { priceImpact: { amount: '0.12' } } },
        },
        formattedQuoteData: { priceImpact: '12%' },
      } as ReturnType<typeof useBridgeQuoteDataContext>);

      render(<PriceImpactModal />);

      expect(mockUsePriceImpactViewData).toHaveBeenCalledWith('0.12');
    });

    it('calls usePriceImpactViewData with undefined when activeQuote is absent', () => {
      mockUseBridgeQuoteData.mockReturnValue({
        activeQuote: undefined,
        formattedQuoteData: undefined,
      } as ReturnType<typeof useBridgeQuoteDataContext>);

      render(<PriceImpactModal />);

      expect(mockUsePriceImpactViewData).toHaveBeenCalledWith(undefined);
    });
  });
});
