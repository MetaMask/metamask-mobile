import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import { ProHubTestIds } from '../../ProHub.testIds';
import UnlockMoreValue from './UnlockMoreValue';

describe('UnlockMoreValue', () => {
  it('shows the title, the cashback copy, and the action', () => {
    const { getByTestId } = render(
      <UnlockMoreValue onPress={jest.fn()} cashbackRate="4%" />,
    );

    expect(
      getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE_TITLE),
    ).toHaveTextContent(strings('pro_hub.unlock_more_value.title'));
    expect(
      getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE_DESCRIPTION),
    ).toHaveTextContent(
      strings('pro_hub.unlock_more_value.description', { rate: '4%' }),
    );
    expect(getByTestId(ProHubTestIds.GET_CARD_BUTTON)).toHaveTextContent(
      strings('pro_hub.unlock_more_value.cta', { rate: '4%' }),
    );
  });

  it('calls onPress when the action is pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <UnlockMoreValue onPress={onPress} cashbackRate="4%" />,
    );

    fireEvent.press(getByTestId(ProHubTestIds.GET_CARD_BUTTON));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('explains the unlock and disables the action during a free trial', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <UnlockMoreValue
        onPress={onPress}
        isSubscriptionTrialing
        cashbackRate="4%"
      />,
    );

    const button = getByTestId(ProHubTestIds.GET_CARD_BUTTON);
    fireEvent.press(button);

    expect(
      getByTestId(ProHubTestIds.UNLOCK_MORE_VALUE_DESCRIPTION),
    ).toHaveTextContent(strings('pro_hub.unlock_more_value.trial_description'));
    expect(button.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
    expect(onPress).not.toHaveBeenCalled();
  });
});
