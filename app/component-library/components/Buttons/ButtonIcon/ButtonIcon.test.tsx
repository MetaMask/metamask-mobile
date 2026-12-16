// Third party dependencies.
import React from 'react';
import { render } from '@testing-library/react-native';

// Internal dependencies.
import ButtonIcon from './ButtonIcon';
import {
  DEFAULT_BUTTONICON_SIZE,
  DEFAULT_BUTTONICON_ICONCOLOR,
  DEFAULT_BUTTONICON_ICONNAME,
} from './ButtonIcon.constants';

describe('ButtonIcon', () => {
  it('should render correctly', () => {
    const { toJSON } = render(
      <ButtonIcon
        iconColor={DEFAULT_BUTTONICON_ICONCOLOR}
        iconName={DEFAULT_BUTTONICON_ICONNAME}
        size={DEFAULT_BUTTONICON_SIZE}
        onPress={jest.fn}
      />,
    );
    expect(toJSON()).toBeDefined();
  });

  it('defaults to accessibility role button with accessible name', () => {
    const { getByRole } = render(
      <ButtonIcon
        iconName={DEFAULT_BUTTONICON_ICONNAME}
        onPress={jest.fn()}
        accessibilityLabel="Close"
      />,
    );

    const button = getByRole('button', { name: 'Close' });
    expect(button).toHaveAccessibleName('Close');
  });

  it('allows accessibility role override', () => {
    const { getByRole } = render(
      <ButtonIcon
        iconName={DEFAULT_BUTTONICON_ICONNAME}
        onPress={jest.fn()}
        accessibilityLabel="Close"
        accessibilityRole="tab"
      />,
    );

    expect(getByRole('tab', { name: 'Close' })).toBeTruthy();
  });
});
