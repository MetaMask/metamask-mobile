import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { strings } from '../../../../locales/i18n';
import CapsuleGlass from '../CapsuleGlass';
import { ShareButton } from './ShareButton';

describe('ShareButton', () => {
  it('renders a plain share icon for grouping in a parent capsule', () => {
    const { getByTestId, queryByTestId } = render(
      <ShareButton
        onPress={jest.fn()}
        testID="share"
        accessibilityLabel="Share"
      />,
    );

    expect(getByTestId('share')).toBeOnTheScreen();
    expect(queryByTestId('share-capsule')).not.toBeOnTheScreen();
  });

  it('defaults the accessibility label to browser.share', () => {
    const { getByLabelText } = render(
      <ShareButton onPress={jest.fn()} testID="share" />,
    );

    expect(getByLabelText(strings('browser.share'))).toBeOnTheScreen();
  });

  it('accepts ButtonIcon props such as a custom accessibility label', () => {
    const { getByLabelText } = render(
      <ShareButton
        onPress={jest.fn()}
        testID="share"
        accessibilityLabel="Share token"
      />,
    );

    expect(getByLabelText('Share token')).toBeOnTheScreen();
  });

  it('calls onPress when pressed inside a header capsule', () => {
    const onPress = jest.fn();
    const { getByTestId } = render(
      <CapsuleGlass testID="share-capsule">
        <ShareButton onPress={onPress} testID="share" />
      </CapsuleGlass>,
    );

    expect(getByTestId('share-capsule')).toBeOnTheScreen();
    fireEvent.press(getByTestId('share'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
