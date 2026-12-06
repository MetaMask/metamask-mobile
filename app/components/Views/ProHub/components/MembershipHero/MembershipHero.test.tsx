import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import { ProHubTestIds } from '../../ProHub.testIds';
import MembershipHero from './MembershipHero';

describe('MembershipHero', () => {
  it('shows the title, the amount, and the membership value label', () => {
    const { getByTestId } = render(<MembershipHero amount="+$192.34" />);

    expect(getByTestId(ProHubTestIds.HERO_TITLE)).toHaveTextContent(
      strings('pro_hub.title'),
    );
    expect(getByTestId(ProHubTestIds.HERO_VALUE)).toHaveTextContent('+$192.34');
    expect(getByTestId(ProHubTestIds.HERO)).toHaveTextContent(
      strings('pro_hub.membership_value'),
      { exact: false },
    );
  });

  const getValueColor = (amount: string) => {
    const { getByTestId, unmount } = render(<MembershipHero amount={amount} />);
    const color = StyleSheet.flatten(
      getByTestId(ProHubTestIds.HERO_VALUE).props.style,
    )?.color;
    unmount();
    return color;
  };

  it('shows a zero value in the alternative text color', () => {
    const { getByTestId } = render(<MembershipHero amount="$0.00" />);
    const zeroColor = StyleSheet.flatten(
      getByTestId(ProHubTestIds.HERO_VALUE).props.style,
    )?.color;
    const labelColor = StyleSheet.flatten(
      getByTestId(ProHubTestIds.HERO_VALUE_LABEL).props.style,
    )?.color;

    expect(zeroColor).toBeDefined();
    expect(zeroColor).not.toBe(getValueColor('+$192.34'));
    expect(zeroColor).toBe(labelColor);
  });

  it('shows a value above zero in the success color', () => {
    const { getByTestId } = render(<MembershipHero amount="+$192.34" />);
    const valueColor = StyleSheet.flatten(
      getByTestId(ProHubTestIds.HERO_VALUE).props.style,
    )?.color;
    const successColor = getValueColor('+$1.00');

    expect(valueColor).toBe(successColor);
  });
});
