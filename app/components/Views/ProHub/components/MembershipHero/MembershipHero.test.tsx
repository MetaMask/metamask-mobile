import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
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

  it('calls onPress when the membership value row is pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <MembershipHero amount="+$192.34" onPress={onPress} />,
    );

    fireEvent.press(getByTestId(ProHubTestIds.HERO_VALUE_LINK));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('makes the row a button only when onPress is passed', () => {
    const { getByTestId, rerender } = render(
      <MembershipHero amount="+$192.34" />,
    );

    expect(
      getByTestId(ProHubTestIds.HERO_VALUE_LINK).props.accessibilityRole,
    ).toBeUndefined();

    rerender(<MembershipHero amount="+$192.34" onPress={jest.fn()} />);

    expect(
      getByTestId(ProHubTestIds.HERO_VALUE_LINK).props.accessibilityRole,
    ).toBe('button');
  });
});
