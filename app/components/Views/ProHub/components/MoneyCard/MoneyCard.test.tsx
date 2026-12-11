import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { mockTheme, ThemeContext } from '../../../../../util/theme';
import { AppThemeKey } from '../../../../../util/theme/models';
import MoneyCard from './MoneyCard';

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (..._args: unknown[]) => ({}),
    color: (token: string) => token,
  }),
}));

const CARD_ID = 'money-card';

const DEFAULT_MESSAGE = <Text testID="default-message">Add funds</Text>;

const renderCard = (
  props: Partial<React.ComponentProps<typeof MoneyCard>>,
  themeAppearance: AppThemeKey.light | AppThemeKey.dark = AppThemeKey.dark,
) =>
  render(
    <ThemeContext.Provider value={{ ...mockTheme, themeAppearance }}>
      <MoneyCard
        title="Money"
        apyLabel="7% APY"
        balance="$948.86"
        statusLabel="+$2.81 earned"
        availableLabel="$16,384.34 available"
        message={DEFAULT_MESSAGE}
        testID={CARD_ID}
        {...props}
      />
    </ThemeContext.Provider>,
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

  it('masks the balance and available amount in privacy mode', () => {
    const { getByTestId } = renderCard({ privacyMode: true });

    expect(getByTestId(`${CARD_ID}-used`)).not.toHaveTextContent('$948.86');
    expect(getByTestId(`${CARD_ID}-available`)).not.toHaveTextContent(
      '$16,384.34 available',
    );
    expect(getByTestId(`${CARD_ID}-trailing`)).not.toHaveTextContent(
      '+$2.81 earned',
    );
  });

  it('keeps the primary status label visible in privacy mode', () => {
    const { getByTestId } = renderCard({
      privacyMode: true,
      statusLabel: 'Start earning',
      statusTone: 'primary',
      onStatusPress: jest.fn(),
    });

    expect(getByTestId(`${CARD_ID}-trailing`)).toHaveTextContent(
      'Start earning',
    );
  });

  it('renders the status label', () => {
    const { getByTestId } = renderCard({ statusLabel: 'Start earning' });

    expect(getByTestId(`${CARD_ID}-trailing`)).toHaveTextContent(
      'Start earning',
    );
  });

  it('calls onStatusPress when the status label is pressed', () => {
    const onStatusPress = jest.fn();
    const { getByTestId } = renderCard({
      statusLabel: 'Start earning',
      statusTone: 'primary',
      onStatusPress,
    });

    fireEvent.press(getByTestId(`${CARD_ID}-trailing`));

    expect(onStatusPress).toHaveBeenCalledTimes(1);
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

  it('omits the message, available line, divider, and chamfer when no message is given', () => {
    const view = renderCard({ message: undefined });
    const { getByTestId, queryByTestId } = view;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Path } = require('react-native-svg');

    expect(queryByTestId('default-message')).toBeNull();
    expect(queryByTestId(`${CARD_ID}-available`)).toBeNull();
    // No engraved line paths before layout.
    expect(view.UNSAFE_queryAllByType(Path)).toHaveLength(0);

    fireEvent(getByTestId(CARD_ID), 'layout', {
      nativeEvent: { layout: { width: 361, height: 100, x: 0, y: 0 } },
    });

    // 3 shadow paths + 1 knockout + 3 dark card paths (fill, sheen, gradient border); no engraved line.
    const paths = view.UNSAFE_queryAllByType(Path);
    expect(paths).toHaveLength(7);
    // Rounded rectangle path has no diagonal L segment.
    expect(paths[4].props.d).not.toContain('L');
  });

  it('draws the dark card background with sheen once the card has a size', () => {
    const view = renderCard({}, AppThemeKey.dark);
    const { getByTestId } = view;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Path } = require('react-native-svg');

    expect(view.UNSAFE_queryAllByType(Path)).toHaveLength(3);

    fireEvent(getByTestId(CARD_ID), 'layout', {
      nativeEvent: { layout: { width: 361, height: 214, x: 0, y: 0 } },
    });

    // 3 shadow paths + 1 knockout + 3 dark card paths (fill, sheen, gradient border) + 3 engraved line paths.
    const paths = view.UNSAFE_queryAllByType(Path);
    expect(paths).toHaveLength(10);
    expect(paths[4].props.fill).toBe('bg-muted');
    expect(paths[4].props.fillOpacity).toBe(1);
    expect(paths[6].props.stroke).toBe('url(#moneyCardBorder)');
  });

  it('draws the light card background with alternative fill, gradient border, shadow, and light groove opacities', () => {
    const view = renderCard({}, AppThemeKey.light);
    const { getByTestId } = view;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Path } = require('react-native-svg');

    fireEvent(getByTestId(CARD_ID), 'layout', {
      nativeEvent: { layout: { width: 361, height: 214, x: 0, y: 0 } },
    });

    // 3 shadow paths + 1 knockout + 2 light card paths (fill, gradient border; no sheen) + 3 engraved line paths.
    const paths = view.UNSAFE_queryAllByType(Path);
    expect(paths).toHaveLength(9);
    expect(paths[4].props.fill).toBe('bg-alternative');
    expect(paths[4].props.fillOpacity).toBe(0.5);
    expect(paths[5].props.stroke).toBe('url(#moneyCardBorder)');
    expect(paths[6].props.fillOpacity).toBe(0.07);
    expect(paths[7].props.fillOpacity).toBe(0.13);
    expect(paths[8].props.fillOpacity).toBe(0.85);
  });
});
