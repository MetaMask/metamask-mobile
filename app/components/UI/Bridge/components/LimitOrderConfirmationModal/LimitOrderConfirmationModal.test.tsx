import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import { Hex } from '@metamask/byte-utils';
import { LimitOrderConfirmationModal } from './LimitOrderConfirmationModal';
import { LimitOrderConfirmationModalSelectorsIDs } from './testIds';
import { TokenAmountValueSelectorsIDs } from './TokenAmountValue/testIds';
import type { LimitOrderConfirmationModalProps } from './types';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { LimitOrderPriceComparisonDirection } from '../../constants/limitOrders';

const mockNavigate = jest.fn();
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
  }),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const ReactModule = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    ...actual,
    BottomSheet: ReactModule.forwardRef(
      (
        props: {
          children: unknown;
          testID?: string;
          onClose?: () => void;
        },
        ref: React.Ref<{ onCloseBottomSheet: () => void }>,
      ) => {
        ReactModule.useImperativeHandle(ref, () => ({
          onCloseBottomSheet: () => props.onClose?.(),
        }));

        return (
          <View testID={props.testID}>{props.children as React.ReactNode}</View>
        );
      },
    ),
  };
});

const mockSourceToken = {
  address: '0x0000000000000000000000000000000000000000',
  chainId: '0x1' as Hex,
  decimals: 18,
  image: '',
  name: 'Ether',
  symbol: 'ETH',
};

const mockDestToken = {
  address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
  chainId: '0xa' as Hex,
  decimals: 6,
  image: '',
  name: 'USD Coin',
  symbol: 'USDC',
};

function buildProps(
  overrides: Partial<LimitOrderConfirmationModalProps> = {},
): LimitOrderConfirmationModalProps {
  return {
    sourceToken: mockSourceToken,
    destToken: mockDestToken,
    payingAmount: '0.1 ETH',
    estReceivingAmount: '341.22 USDC',
    triggerPrice: '$3,412.20',
    triggerDirection: LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
    expiry: '7 days',
    costTolerance: '2%',
    delegationFee: {
      status: 'ready',
      displayFee: '$1.69',
      preciseNativeFeeInHex: '0x1',
      retry: jest.fn(),
    },
    feeToken: mockSourceToken,
    primaryButton: {
      onPress: jest.fn(),
      label: 'Confirm order',
    },
    onClose: jest.fn(),
    ...overrides,
  };
}

describe('LimitOrderConfirmationModal', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('does not close when re-rendered with the same cost tolerance', () => {
    const onClose = jest.fn();
    const props = buildProps({ costTolerance: '2%', onClose });
    const { rerender } = render(<LimitOrderConfirmationModal {...props} />);

    rerender(<LimitOrderConfirmationModal {...props} costTolerance="2%" />);

    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes the sheet when the cost tolerance changes after mount', () => {
    const onClose = jest.fn();
    const props = buildProps({ costTolerance: '2%', onClose });
    const { rerender } = render(<LimitOrderConfirmationModal {...props} />);

    expect(onClose).not.toHaveBeenCalled();

    rerender(<LimitOrderConfirmationModal {...props} costTolerance="0.5%" />);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('displays the estimated receiving amount', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal {...buildProps()} />,
    );

    const receivingRow = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.RECEIVING,
    );

    expect(
      within(receivingRow).getByText(strings('bridge.limit.est_receiving')),
    ).toBeOnTheScreen();
    expect(within(receivingRow).getByText('341.22 USDC')).toBeOnTheScreen();
  });

  it('displays an at or above trigger price after a greater than or equal sign', () => {
    const { getByTestId, getByText } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          triggerDirection: LimitOrderPriceComparisonDirection.AT_OR_ABOVE,
        })}
      />,
    );

    expect(getByTestId(TokenAmountValueSelectorsIDs.PREFIX)).toHaveTextContent(
      strings('bridge.limit.trigger_condition_at_or_above'),
    );
    expect(getByText('$3,412.20')).toBeOnTheScreen();
  });

  it('displays an at or below trigger price after a less than or equal sign', () => {
    const { getByTestId, getByText } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          triggerDirection: LimitOrderPriceComparisonDirection.AT_OR_BELOW,
        })}
      />,
    );

    expect(getByTestId(TokenAmountValueSelectorsIDs.PREFIX)).toHaveTextContent(
      strings('bridge.limit.trigger_condition_at_or_below'),
    );
    expect(getByText('$3,412.20')).toBeOnTheScreen();
  });

  it('displays the account upgrade fee as the estimated network fee', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          delegationFee: {
            status: 'ready',
            displayFee: '$1.69',
            preciseNativeFeeInHex: '0x1',
            retry: jest.fn(),
          },
        })}
      />,
    );

    const networkFeeRow = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE,
    );

    expect(within(networkFeeRow).getByText('$1.69')).toBeOnTheScreen();
    expect(within(networkFeeRow).getByText('ETH')).toBeOnTheScreen();
  });

  it('omits the network fee row while checking whether an upgrade is required', () => {
    const { queryByTestId } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          delegationFee: { status: 'checking', retry: jest.fn() },
        })}
      />,
    );

    expect(
      queryByTestId(LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE),
    ).toBeNull();
  });

  it('omits the network fee row while the upgrade fee is being estimated', () => {
    const { queryByTestId } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          delegationFee: { status: 'loading', retry: jest.fn() },
        })}
      />,
    );

    expect(
      queryByTestId(LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE),
    ).toBeNull();
  });

  it('displays a placeholder when the upgrade fee cannot be estimated', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          delegationFee: { status: 'error', retry: jest.fn() },
        })}
      />,
    );

    const networkFeeRow = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE,
    );

    expect(within(networkFeeRow).getByText('--')).toBeOnTheScreen();
    expect(within(networkFeeRow).queryByText('ETH')).toBeNull();
  });

  // An already delegated account pays nothing to place the order, so there is
  // no fee to show at all.
  it('omits the network fee row when the account is already delegated', () => {
    const { queryByTestId } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          delegationFee: { status: 'not-required', retry: jest.fn() },
        })}
      />,
    );

    expect(
      queryByTestId(LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE),
    ).toBeNull();
  });

  it('does not display an error banner by default', () => {
    const { queryByText } = render(
      <LimitOrderConfirmationModal {...buildProps()} />,
    );

    expect(queryByText('Something went wrong')).toBeNull();
  });

  it('displays an error banner when an error message is provided', () => {
    const { getByText } = render(
      <LimitOrderConfirmationModal
        {...buildProps({ error: 'Something went wrong' })}
      />,
    );

    expect(getByText('Something went wrong')).toBeOnTheScreen();
  });

  it('does not display the USD price notice without a USD exchange rate', () => {
    const { queryByTestId } = render(
      <LimitOrderConfirmationModal {...buildProps()} />,
    );

    expect(
      queryByTestId(LimitOrderConfirmationModalSelectorsIDs.USD_PRICE_NOTICE),
    ).toBeNull();
  });

  it('displays the USD price notice with the USD exchange rate', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          usdExchangeRate: { rate: '85.05', currency: 'RUB' },
        })}
      />,
    );

    expect(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.USD_PRICE_NOTICE),
    ).toHaveTextContent(
      'Prices are shown in your selected currency, but your order is placed in USD based on the exchange rate at order creation. Current rate: 1 USD = 85.05 RUB.',
    );
  });

  it('fires the primary button onPress handler when pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <LimitOrderConfirmationModal
        {...buildProps({ primaryButton: { onPress, label: 'Confirm order' } })}
      />,
    );

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.PRIMARY_BUTTON),
    );

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('displays the primary button label from props', () => {
    const { getByText } = render(
      <LimitOrderConfirmationModal
        {...buildProps({
          primaryButton: { onPress: jest.fn(), label: 'Try again' },
        })}
      />,
    );

    expect(getByText('Try again')).toBeOnTheScreen();
  });

  it('opens the cost tolerance tooltip when the cost tolerance label is pressed', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal {...buildProps({ costTolerance: '2%' })} />,
    );

    fireEvent.press(
      getByTestId(
        LimitOrderConfirmationModalSelectorsIDs.COST_TOLERANCE_TOOLTIP,
      ),
    );

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
      screen: Routes.BRIDGE.MODALS.LIMIT_ORDER_COST_TOLERANCE_INFO_MODAL,
    });
  });

  it('displays the account upgrade fee label', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal {...buildProps()} />,
    );

    const networkFeeRow = getByTestId(
      LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE,
    );

    expect(
      within(networkFeeRow).getByText('Account upgrade fee'),
    ).toBeOnTheScreen();
  });

  it('opens the account upgrade fee info sheet when the fee tooltip is pressed', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal {...buildProps()} />,
    );

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.NETWORK_FEE_TOOLTIP),
    );

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
      screen: Routes.BRIDGE.MODALS.LIMIT_ORDER_ACCOUNT_UPGRADE_FEE_INFO_MODAL,
    });
  });

  it('displays the MetaMask fee disclaimer', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal {...buildProps()} />,
    );

    expect(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.FEE_DISCLAIMER),
    ).toHaveTextContent(strings('bridge.limit.includes_metamask_fee'));
  });

  it('opens the MetaMask fee info sheet when the fee disclaimer is pressed', () => {
    const { getByTestId } = render(
      <LimitOrderConfirmationModal {...buildProps()} />,
    );

    fireEvent.press(
      getByTestId(LimitOrderConfirmationModalSelectorsIDs.FEE_DISCLAIMER),
    );

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
      screen: Routes.BRIDGE.MODALS.LIMIT_ORDER_METAMASK_FEE_INFO_MODAL,
    });
  });
});
