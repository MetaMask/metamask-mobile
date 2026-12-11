import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import MoneyBalanceSummary from './MoneyBalanceSummary';
import { MoneyBalanceSummaryTestIds } from './MoneyBalanceSummary.testIds';
import { strings } from '../../../../../../locales/i18n';
import type { MoneyBalanceDisplayState } from '../../types';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: jest.fn(() => false),
}));

const mockUseReducedMotion = jest.mocked(useReducedMotion);

const balanceState = (value = '$0.00'): MoneyBalanceDisplayState => ({
  kind: 'balance',
  value,
});
const unavailableState = (
  lastKnownValue?: string,
): MoneyBalanceDisplayState => ({
  kind: 'unavailable',
  lastKnownValue,
});

describe('MoneyBalanceSummary', () => {
  it('renders the APY label with "• mUSD" suffix', () => {
    const { getByTestId } = render(
      <MoneyBalanceSummary apy={5.5} displayState={balanceState()} />,
    );

    expect(getByTestId(MoneyBalanceSummaryTestIds.APY)).toHaveTextContent(
      '5.5% APY • mUSD',
    );
  });

  it('renders the provided balance value', () => {
    const { getByTestId } = render(
      <MoneyBalanceSummary apy={4} displayState={balanceState('$123.45')} />,
    );

    expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toHaveTextContent(
      '$123.45',
    );
  });

  it('renders the dotted APY label as a pressable target without a callback', () => {
    const { getByTestId } = render(
      <MoneyBalanceSummary apy={4} displayState={balanceState()} />,
    );

    expect(
      getByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE).props.onPress,
    ).toBeUndefined();
  });

  it('calls onApyInfoPress when the dotted APY label is pressed', () => {
    const mockInfoPress = jest.fn();
    const { getByTestId } = render(
      <MoneyBalanceSummary
        apy={4}
        displayState={balanceState()}
        onApyInfoPress={mockInfoPress}
      />,
    );

    fireEvent.press(getByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE));

    expect(mockInfoPress).toHaveBeenCalledTimes(1);
  });

  it('hides the APY row when apy is undefined', () => {
    const mockInfoPress = jest.fn();
    const { queryByTestId } = render(
      <MoneyBalanceSummary
        apy={undefined}
        displayState={balanceState()}
        onApyInfoPress={mockInfoPress}
      />,
    );

    expect(queryByTestId(MoneyBalanceSummaryTestIds.APY)).not.toBeOnTheScreen();
    expect(
      queryByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE),
    ).not.toBeOnTheScreen();
  });

  it('shows the APY row when apy is zero', () => {
    const mockInfoPress = jest.fn();
    const { getByTestId } = render(
      <MoneyBalanceSummary
        apy={0}
        displayState={balanceState()}
        onApyInfoPress={mockInfoPress}
      />,
    );

    expect(getByTestId(MoneyBalanceSummaryTestIds.APY)).toBeOnTheScreen();
    expect(
      getByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE),
    ).toBeOnTheScreen();
  });

  it('renders the Member badge when isPremium is true', () => {
    const { getByTestId } = render(
      <MoneyBalanceSummary apy={7.1} displayState={balanceState()} isPremium />,
    );

    expect(
      getByTestId(MoneyBalanceSummaryTestIds.PREMIUM_TAG),
    ).toHaveTextContent('Member');
  });

  it('hides the Member badge when isPremium is false', () => {
    const { queryByTestId } = render(
      <MoneyBalanceSummary apy={5} displayState={balanceState()} />,
    );

    expect(
      queryByTestId(MoneyBalanceSummaryTestIds.PREMIUM_TAG),
    ).not.toBeOnTheScreen();
  });

  it('renders the upgrading pill when pendingVaultTransition is upgrading', () => {
    const { getByTestId } = render(
      <MoneyBalanceSummary
        apy={5}
        displayState={balanceState()}
        pendingVaultTransition="upgrading"
      />,
    );

    expect(
      getByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
    ).toHaveTextContent('Upgrading to Premium APY');
  });

  it('renders the downgrading pill when pendingVaultTransition is downgrading', () => {
    const { getByTestId } = render(
      <MoneyBalanceSummary
        apy={7.1}
        displayState={balanceState()}
        pendingVaultTransition="downgrading"
      />,
    );

    expect(
      getByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
    ).toHaveTextContent('Moving to standard APY');
  });

  it('hides the pending pill when pendingVaultTransition is omitted', () => {
    const { queryByTestId } = render(
      <MoneyBalanceSummary apy={5} displayState={balanceState()} />,
    );

    expect(
      queryByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
    ).not.toBeOnTheScreen();
  });

  it('renders the upgrading pill when the vault rate has not resolved', () => {
    const { getByTestId, queryByTestId } = render(
      <MoneyBalanceSummary
        apy={undefined}
        displayState={balanceState()}
        pendingVaultTransition="upgrading"
      />,
    );

    expect(
      getByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
    ).toHaveTextContent('Upgrading to Premium APY');
    expect(queryByTestId(MoneyBalanceSummaryTestIds.APY)).not.toBeOnTheScreen();
  });

  it('renders the downgrading pill when the vault rate has not resolved', () => {
    const { getByTestId, queryByTestId } = render(
      <MoneyBalanceSummary
        apy={undefined}
        displayState={unavailableState('$2,384.34')}
        pendingVaultTransition="downgrading"
      />,
    );

    expect(
      getByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
    ).toHaveTextContent('Moving to standard APY');
    expect(queryByTestId(MoneyBalanceSummaryTestIds.APY)).not.toBeOnTheScreen();
  });

  it('hides the pending pill in the no-account state', () => {
    const { queryByTestId } = render(
      <MoneyBalanceSummary
        apy={undefined}
        displayState={{ kind: 'noAccount' }}
        pendingVaultTransition="upgrading"
      />,
    );

    expect(
      queryByTestId(MoneyBalanceSummaryTestIds.UPGRADE_PILL),
    ).not.toBeOnTheScreen();
  });

  it('hides the APY row when apy is negative', () => {
    const mockInfoPress = jest.fn();
    const { queryByTestId } = render(
      <MoneyBalanceSummary
        apy={-1}
        displayState={balanceState()}
        onApyInfoPress={mockInfoPress}
      />,
    );

    expect(queryByTestId(MoneyBalanceSummaryTestIds.APY)).not.toBeOnTheScreen();
    expect(
      queryByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE),
    ).not.toBeOnTheScreen();
  });

  describe('noAccount state', () => {
    const noAccountState: MoneyBalanceDisplayState = { kind: 'noAccount' };

    it('renders the no-account message', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary apy={4} displayState={noAccountState} />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_NO_ACCOUNT),
      ).toHaveTextContent(strings('money.balance_no_account'));
    });

    it('does not render the balance text', () => {
      const { queryByTestId } = render(
        <MoneyBalanceSummary apy={4} displayState={noAccountState} />,
      );

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE),
      ).not.toBeOnTheScreen();
    });

    it('hides the APY row', () => {
      const { queryByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={noAccountState}
          onApyInfoPress={jest.fn()}
        />,
      );

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.APY),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE),
      ).not.toBeOnTheScreen();
    });
  });

  describe('unavailable state', () => {
    it('renders a dash when there is no last known balance', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary apy={4} displayState={unavailableState()} />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
      ).toHaveTextContent(strings('money.balance_unavailable_value'));
    });

    it('renders the last known balance when one is available', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={unavailableState('$2,384.34')}
        />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
      ).toHaveTextContent('$2,384.34');
    });

    it('calls onBalancePress when the unavailable balance is pressed', () => {
      const onBalancePress = jest.fn();
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={unavailableState('$2,384.34')}
          onBalancePress={onBalancePress}
        />,
      );

      fireEvent.press(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      );

      expect(onBalancePress).toHaveBeenCalledTimes(1);
    });

    it('does not render the regular balance text', () => {
      const { queryByTestId } = render(
        <MoneyBalanceSummary apy={4} displayState={unavailableState()} />,
      );

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE),
      ).not.toBeOnTheScreen();
    });

    it('keeps the APY row visible', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={unavailableState('$2,384.34')}
          onApyInfoPress={jest.fn()}
        />,
      );

      expect(getByTestId(MoneyBalanceSummaryTestIds.APY)).toBeOnTheScreen();
      expect(
        getByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE),
      ).toBeOnTheScreen();
    });
  });

  describe('loading state', () => {
    it('renders a skeleton instead of the balance', () => {
      const { getByTestId, queryByTestId } = render(
        <MoneyBalanceSummary apy={4} displayState={{ kind: 'loading' }} />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_LOADING),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
      ).not.toBeOnTheScreen();
    });

    it('keeps the APY row visible while loading', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary apy={4} displayState={{ kind: 'loading' }} />,
      );

      expect(getByTestId(MoneyBalanceSummaryTestIds.APY)).toBeOnTheScreen();
    });

    it('does not render a pressable balance even when onBalancePress is provided', () => {
      const { queryByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={{ kind: 'loading' }}
          onBalancePress={jest.fn()}
        />,
      );

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      ).not.toBeOnTheScreen();
    });
  });

  describe('animated balance (Money home)', () => {
    beforeEach(() => {
      mockUseReducedMotion.mockReturnValue(false);
    });

    it('renders the muted zero placeholder while loading', () => {
      const { getByTestId, queryByTestId } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={{ kind: 'loading' }}
        />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_LOADING),
      ).toHaveTextContent('$0.00');
      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE),
      ).not.toBeOnTheScreen();
    });

    it('shows bullets instead of the placeholder while loading in privacy mode', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={{ kind: 'loading' }}
          privacyMode
        />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_LOADING),
      ).toHaveTextContent('•'.repeat(12));
    });

    it('rolls from the loading placeholder to the balance', () => {
      const onBalancePress = jest.fn();
      const { getByTestId, getByText, queryByText, rerender } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={{ kind: 'loading' }}
          onBalancePress={onBalancePress}
        />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      ).toBeOnTheScreen();

      rerender(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={balanceState('$123.45')}
          onBalancePress={onBalancePress}
        />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      ).toBeOnTheScreen();
      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toHaveTextContent(
        '$123.45',
      );
      expect(getByText('123.45')).toBeOnTheScreen();
      expect(queryByText('$123.45')).toBeNull();
    });

    it('labels the pressable balance with the amount', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={balanceState('$123.45')}
          onBalancePress={jest.fn()}
        />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      ).toHaveProp('accessibilityLabel', '$123.45');
    });

    it('keeps the loading placeholder out of the accessibility tree', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={{ kind: 'loading' }}
          onBalancePress={jest.fn()}
        />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      ).toHaveProp('accessible', false);
      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE).props
          .accessibilityRole,
      ).toBeUndefined();
    });

    it('rolls to a later balance change', () => {
      const { getByTestId, rerender } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={balanceState('$123.45')}
        />,
      );

      rerender(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={balanceState('$456.78')}
        />,
      );

      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toHaveTextContent(
        '$456.78',
      );
    });

    it('reveals the balance without replaying the roll when privacy mode turns off', () => {
      const { getByTestId, getByText, queryByText, rerender } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={balanceState('$123.45')}
          privacyMode
        />,
      );

      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toHaveTextContent(
        '•'.repeat(12),
      );

      rerender(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={balanceState('$123.45')}
          privacyMode={false}
        />,
      );

      expect(getByText('$123.45')).toBeOnTheScreen();
      expect(queryByText('123.45')).toBeNull();
    });

    it('swaps the balance with no roll when reduced motion is on', () => {
      mockUseReducedMotion.mockReturnValue(true);

      const { getByText, queryByText } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={balanceState('$123.45')}
        />,
      );

      expect(getByText('$123.45')).toBeOnTheScreen();
      expect(queryByText('123.45')).toBeNull();
    });

    it('shows a fresh balance directly after the unavailable state', () => {
      const { getByText, queryByText, rerender } = render(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={unavailableState('$2,384.34')}
        />,
      );

      rerender(
        <MoneyBalanceSummary
          animateBalance
          apy={4}
          displayState={balanceState('$123.45')}
        />,
      );

      expect(getByText('$123.45')).toBeOnTheScreen();
      expect(queryByText('123.45')).toBeNull();
    });
  });

  describe('privacy mode', () => {
    it('shows the real balance when privacyMode is false', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={balanceState('$123.45')}
          privacyMode={false}
        />,
      );

      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toHaveTextContent(
        '$123.45',
      );
    });

    it('masks the balance when privacyMode is true', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={balanceState('$123.45')}
          privacyMode
        />,
      );

      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toHaveTextContent(
        '•'.repeat(12),
      );
    });

    it('calls onBalancePress when the balance is pressed', () => {
      const mockBalancePress = jest.fn();
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={balanceState('$123.45')}
          onBalancePress={mockBalancePress}
        />,
      );

      fireEvent.press(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      );

      expect(mockBalancePress).toHaveBeenCalledTimes(1);
    });

    it.each([
      [false, 'money.balance_hide_hint'],
      [true, 'money.balance_show_hint'],
    ])(
      'announces the balance as a privacy button (privacyMode %s)',
      (privacyMode, hintKey) => {
        const { getByRole } = render(
          <MoneyBalanceSummary
            apy={4}
            displayState={balanceState('$123.45')}
            privacyMode={privacyMode}
            onBalancePress={jest.fn()}
          />,
        );

        expect(getByRole('button')).toHaveProp(
          'accessibilityHint',
          strings(hintKey),
        );
      },
    );

    it('does not render a pressable balance when onBalancePress is not provided', () => {
      const { queryByTestId } = render(
        <MoneyBalanceSummary apy={4} displayState={balanceState('$123.45')} />,
      );

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      ).not.toBeOnTheScreen();
    });

    it('does not render a pressable balance in the noAccount state even when onBalancePress is provided', () => {
      const { queryByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={{ kind: 'noAccount' }}
          onBalancePress={jest.fn()}
        />,
      );

      expect(
        queryByTestId(MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE),
      ).not.toBeOnTheScreen();
    });

    it('masks the last known balance when privacy mode is enabled', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={unavailableState('$2,384.34')}
          privacyMode
        />,
      );

      expect(
        getByTestId(MoneyBalanceSummaryTestIds.BALANCE_UNAVAILABLE),
      ).toHaveTextContent('•'.repeat(12));
    });
  });

  describe('on the pushed Money screen', () => {
    it('renders the Money title, which the tab leaves in the header', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={4}
          displayState={balanceState('$123.45')}
          showTitle
        />,
      );

      expect(getByTestId(MoneyBalanceSummaryTestIds.TITLE)).toHaveTextContent(
        strings('money.title'),
      );
    });

    it('keeps the balance and the APY line under that title', () => {
      const { getByTestId } = render(
        <MoneyBalanceSummary
          apy={5.5}
          displayState={balanceState('$123.45')}
          onApyInfoPress={jest.fn()}
          showTitle
        />,
      );

      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toHaveTextContent(
        '$123.45',
      );
      expect(getByTestId(MoneyBalanceSummaryTestIds.APY)).toHaveTextContent(
        '5.5% APY • mUSD',
      );
      expect(
        getByTestId(MoneyBalanceSummaryTestIds.APY_PRESSABLE),
      ).toBeOnTheScreen();
    });
  });

  it('renders no title as the Money tab, which has one in its header', () => {
    const { queryByTestId } = render(
      <MoneyBalanceSummary apy={4} displayState={balanceState()} />,
    );

    expect(
      queryByTestId(MoneyBalanceSummaryTestIds.TITLE),
    ).not.toBeOnTheScreen();
  });
});
