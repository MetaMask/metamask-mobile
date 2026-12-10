import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import MoneyUpsellMessage from './MoneyUpsellMessage';
import { MoneyUpsellKind } from './MoneyUpsellMessage.utils';

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (..._args: unknown[]) => ({}),
  }),
}));

const TEST_ID = 'upsell';

describe('MoneyUpsellMessage', () => {
  it('shows the pay for itself message with the amount', () => {
    const { getByTestId } = render(
      <MoneyUpsellMessage
        model={{ kind: MoneyUpsellKind.PayForItself, amount: '+$885' }}
        onPress={jest.fn()}
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(TEST_ID)).toHaveTextContent(
      'Your membership could pay for itself if you add +$885 to your Money account',
    );
    expect(getByTestId(`${TEST_ID}-amount`)).toHaveTextContent('+$885');
  });

  it('masks the amount in privacy mode', () => {
    const { getByTestId } = render(
      <MoneyUpsellMessage
        model={{ kind: MoneyUpsellKind.PayForItself, amount: '+$885' }}
        privacyMode
        onPress={jest.fn()}
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(`${TEST_ID}-amount`)).not.toHaveTextContent('+$885');
  });

  it('shows the yearly earnings message', () => {
    const { getByTestId } = render(
      <MoneyUpsellMessage
        model={{ kind: MoneyUpsellKind.EarnMore, amount: '+$1,146.90/y' }}
        onPress={jest.fn()}
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(TEST_ID)).toHaveTextContent(
      'You could earn +$1,146.90/y if you add your idle assets',
    );
  });

  it('shows the add funds message without an amount', () => {
    const { getByTestId, queryByTestId } = render(
      <MoneyUpsellMessage
        model={{ kind: MoneyUpsellKind.AddFunds }}
        onPress={jest.fn()}
        testID={TEST_ID}
      />,
    );

    expect(getByTestId(TEST_ID)).toHaveTextContent(
      'Add funds to your Money account to start earning',
    );
    expect(queryByTestId(`${TEST_ID}-amount`)).toBeNull();
  });

  it('extends the tap target to 44 px tall around the one-line text', () => {
    const { getByTestId } = render(
      <MoneyUpsellMessage
        model={{ kind: MoneyUpsellKind.AddFunds }}
        onPress={jest.fn()}
        testID={TEST_ID}
      />,
    );

    const { hitSlop } = getByTestId(TEST_ID).props;

    expect(hitSlop.top + hitSlop.bottom + 22).toBe(44);
  });

  it('calls onPress when the message is pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <MoneyUpsellMessage
        model={{ kind: MoneyUpsellKind.AddFunds }}
        onPress={onPress}
        testID={TEST_ID}
      />,
    );

    fireEvent.press(getByTestId(TEST_ID));

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
