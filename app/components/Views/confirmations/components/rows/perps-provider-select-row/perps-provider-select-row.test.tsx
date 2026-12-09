import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import {
  PerpsProviderAvatar,
  PerpsProviderSelectRow,
  type PerpsProviderSelectRowProps,
} from './perps-provider-select-row';

const HOST_VIEW_TYPE: string = 'View';

type TestNode = ReturnType<ReturnType<typeof render>['getByText']>;

function findParentView(node: TestNode | null): TestNode | null {
  let current = node?.parent ?? null;
  while (current && current.type !== HOST_VIEW_TYPE) {
    current = current.parent;
  }
  return current;
}

function findChildView(
  node: TestNode | string | undefined,
): TestNode | undefined {
  if (!node || typeof node === 'string') {
    return undefined;
  }
  if (node.type === HOST_VIEW_TYPE) {
    return node;
  }
  return node.children
    .map((child) => findChildView(child))
    .find((view): view is TestNode => view !== undefined);
}

function setup(
  overrides: Partial<PerpsProviderSelectRowProps> = {},
): ReturnType<typeof render> & {
  onPress: jest.Mock;
} {
  const onPress = jest.fn();
  const props: PerpsProviderSelectRowProps = {
    accessibilityLabel: 'From, Hyperliquid balance, $50.38',
    balance: '$50.38',
    onPress,
    provider: 'hyperliquid',
    rowLabel: 'From',
    testID: 'perps-provider-row',
    venueLabel: 'Hyperliquid balance',
    ...overrides,
  };

  return {
    onPress,
    ...render(<PerpsProviderSelectRow {...props} />),
  };
}

describe('PerpsProviderSelectRow', () => {
  it('renders the row label, venue label, inline balance, and handles press', () => {
    const { getByLabelText, getByTestId, getByText, onPress } = setup();

    expect(getByText('From')).toBeOnTheScreen();
    expect(
      getByLabelText('From, Hyperliquid balance, $50.38'),
    ).toBeOnTheScreen();
    expect(getByText('Hyperliquid balance')).toBeOnTheScreen();
    expect(
      getByText('($50.38)', { includeHiddenElements: true }),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId('perps-provider-row'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['hyperliquid', 'Hyperliquid balance', '$50.38'],
    ['lighter', 'Lighter balance', '$12.34'],
  ] as const)(
    'renders %s label and balance inline with badge clearance after the avatar',
    (provider, venueLabel, balance) => {
      const { getByText } = setup({
        accessibilityLabel: `From, ${venueLabel}, ${balance}`,
        balance,
        provider,
        venueLabel,
      });

      const labelNode = getByText(venueLabel);
      const balanceNode = getByText(`(${balance})`, {
        includeHiddenElements: true,
      });

      const inlineGroupView = findParentView(labelNode);
      expect(findParentView(balanceNode) === inlineGroupView).toBe(true);
      expect(inlineGroupView).toHaveStyle({ flexDirection: 'row' });
      expect(labelNode.props.numberOfLines).toBe(1);
      expect(labelNode.props.ellipsizeMode).toBe('tail');

      const valueRowView = findParentView(inlineGroupView);
      expect(valueRowView).toHaveStyle({ flexDirection: 'row', gap: 8 });
      expect(findChildView(valueRowView?.children[0])).toHaveStyle({
        marginRight: 4,
      });
    },
  );
});

describe('PerpsProviderAvatar', () => {
  it.each(['hyperliquid', 'lighter'] as const)(
    'wraps the %s avatar with trailing clearance',
    (provider) => {
      const { toJSON } = render(<PerpsProviderAvatar provider={provider} />);
      const root = toJSON();

      expect(root).not.toBeNull();
      expect(root).not.toBeInstanceOf(Array);
      expect(root).toHaveStyle({ marginRight: 4 });
    },
  );
});
