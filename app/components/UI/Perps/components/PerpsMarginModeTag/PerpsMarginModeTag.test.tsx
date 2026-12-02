import React from 'react';
import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { PERPS_CONSTANTS } from '@metamask/perps-controller';
import PerpsMarginModeTag from './PerpsMarginModeTag';

describe('PerpsMarginModeTag', () => {
  it.each([
    ['cross', 'Cross'],
    ['isolated', 'Isolated'],
  ] as const)('names %s margin', (marginMode, label) => {
    render(<PerpsMarginModeTag marginMode={marginMode} testID="margin-mode" />);

    expect(screen.getByTestId('margin-mode')).toHaveTextContent(label);
  });

  it('shows the fallback while the mode is unresolved', () => {
    render(<PerpsMarginModeTag marginMode={undefined} testID="margin-mode" />);

    expect(screen.getByTestId('margin-mode')).toHaveTextContent(
      PERPS_CONSTANTS.FallbackDataDisplay,
    );
    expect(screen.queryByText('Isolated')).not.toBeOnTheScreen();
    expect(screen.queryByText('Cross')).not.toBeOnTheScreen();
  });

  it.each([
    [undefined, 'flex-start'],
    ['self-center', 'center'],
  ])('aligns the tag with twClassName %s', (twClassName, expectedAlignSelf) => {
    render(
      <PerpsMarginModeTag
        marginMode="isolated"
        testID="margin-mode"
        twClassName={twClassName}
      />,
    );

    const alignSelfValues: unknown[] = [];
    let node = screen.getByTestId('margin-mode').parent;
    while (node) {
      if (typeof node.type === 'string') {
        alignSelfValues.push(StyleSheet.flatten(node.props.style)?.alignSelf);
      }
      node = node.parent;
    }

    expect(alignSelfValues).toContain(expectedAlignSelf);
  });
});
