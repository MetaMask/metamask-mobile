import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import MoneyCard from './MoneyCard';

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (..._args: unknown[]) => ({}),
    color: (..._args: unknown[]) => 'white',
  }),
}));

const CARD_ID = 'money-card';

const renderCard = (props: Partial<React.ComponentProps<typeof MoneyCard>>) =>
  render(
    <MoneyCard
      title="Money"
      apyLabel="7% APY"
      balance="$948.86"
      statusLabel="+$2.81 earned"
      availableLabel="$16,384.34 available"
      testID={CARD_ID}
      {...props}
    />,
  );

describe('MoneyCard', () => {
  it('renders the title, the APY, the balance and the available amount', () => {
    const { getByTestId } = renderCard({});

    expect(getByTestId(`${CARD_ID}-title`)).toHaveTextContent('Money');
    expect(getByTestId(`${CARD_ID}-header-label`)).toHaveTextContent('7% APY');
    expect(getByTestId(`${CARD_ID}-used`)).toHaveTextContent('$948.86');
    expect(getByTestId(`${CARD_ID}-available`)).toHaveTextContent(
      '$16,384.34 available',
    );
  });

  it('hides the available line when there is no label', () => {
    const { queryByTestId } = renderCard({ availableLabel: undefined });

    expect(queryByTestId(`${CARD_ID}-available`)).toBeNull();
  });

  it('renders the status label', () => {
    const { getByTestId } = renderCard({ statusLabel: 'Start earning' });

    expect(getByTestId(`${CARD_ID}-trailing`)).toHaveTextContent(
      'Start earning',
    );
  });

  it('omits the status label when none is given', () => {
    const { queryByTestId } = renderCard({ statusLabel: undefined });

    expect(queryByTestId(`${CARD_ID}-trailing`)).toBeNull();
  });

  it('calls onPress when the title row is pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = renderCard({ onPress });

    fireEvent.press(getByTestId(`${CARD_ID}-link`));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders the message and keeps it pressable', () => {
    const onPress = jest.fn();
    const { getByTestId } = renderCard({
      message: (
        <Text testID="message" onPress={onPress}>
          Add funds
        </Text>
      ),
    });

    fireEvent.press(getByTestId('message'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('omits the message when none is given', () => {
    const { queryByTestId } = renderCard({});

    expect(queryByTestId('message')).toBeNull();
  });

  it('draws the card background once the card has a size', () => {
    const view = renderCard({});
    const { getByTestId } = view;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Path } = require('react-native-svg');

    expect(view.UNSAFE_queryAllByType(Path)).toHaveLength(3);

    fireEvent(getByTestId(CARD_ID), 'layout', {
      nativeEvent: { layout: { width: 361, height: 214, x: 0, y: 0 } },
    });

    // Three paths for the card and three for the engraved line.
    expect(view.UNSAFE_queryAllByType(Path)).toHaveLength(6);
  });
});
