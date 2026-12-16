import React from 'react';
import { render } from '@testing-library/react-native';
import {
  ButtonIcon,
  ButtonIconSize,
  IconName,
} from '@metamask/design-system-react-native';

// Guards the yarn patch on @metamask/design-system-react-native that defaults
// ButtonIcon to accessibilityRole="button". Remove this test when the fix lands
// in the published package.
describe('DesignSystem ButtonIcon accessibility role', () => {
  it('defaults to button role with an accessible name', () => {
    const { getByRole } = render(
      <ButtonIcon
        iconName={IconName.Search}
        size={ButtonIconSize.Md}
        onPress={jest.fn()}
        accessibilityLabel="Search"
        testID="design-system-search-button"
      />,
    );

    const button = getByRole('button', { name: 'Search' });
    expect(button).toHaveAccessibleName('Search');
  });

  it('allows an explicit accessibility role override', () => {
    const { getByRole } = render(
      <ButtonIcon
        iconName={IconName.Search}
        size={ButtonIconSize.Md}
        onPress={jest.fn()}
        accessibilityLabel="Search"
        accessibilityRole="tab"
        testID="design-system-search-tab"
      />,
    );

    expect(getByRole('tab', { name: 'Search' })).toBeOnTheScreen();
  });
});
