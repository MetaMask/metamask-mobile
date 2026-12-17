import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import {
  PerpsProviderAvatar,
  PerpsSelectRow,
  type PerpsSelectRowProps,
} from './perps-select-row';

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

function setup(overrides: Partial<PerpsSelectRowProps> = {}): ReturnType<
  typeof render
> & {
  onPress: jest.Mock;
} {
  const onPress = jest.fn();
  const props: PerpsSelectRowProps = {
    balance: '$50.38',
    label: 'From',
    onPress,
    provider: 'hyperliquid',
    testID: 'perps-select-row',
    valueLabel: 'Hyperliquid balance',
    ...overrides,
  };

  return {
    onPress,
    ...render(<PerpsSelectRow {...props} />),
  };
}

describe('PerpsSelectRow', () => {
  it('renders the row label, value label, inline balance, and handles press', () => {
    const { getByLabelText, getByTestId, getByText, onPress } = setup();

    expect(getByText('From')).toBeOnTheScreen();
    expect(
      getByLabelText('From, Hyperliquid balance, $50.38'),
    ).toBeOnTheScreen();
    expect(getByText('Hyperliquid balance')).toBeOnTheScreen();
    expect(
      getByText('($50.38)', { includeHiddenElements: true }),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId('perps-select-row'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('omits the inline balance and balance accessibility text when balance is undefined', () => {
    const { getByLabelText, getByText, queryByText } = setup({
      balance: undefined,
    });

    expect(getByText('From')).toBeOnTheScreen();
    expect(getByLabelText('From, Hyperliquid balance')).toBeOnTheScreen();
    expect(getByText('Hyperliquid balance')).toBeOnTheScreen();
    expect(queryByText(/\(/, { includeHiddenElements: true })).toBeNull();
  });

  it.each([
    ['hyperliquid', 'Hyperliquid balance', '$50.38'],
    ['lighter', 'Lighter balance', '$12.34'],
  ] as const)(
    'renders %s label and balance inline with badge clearance after the avatar',
    (provider, valueLabel, balance) => {
      const { getByText } = setup({
        balance,
        provider,
        valueLabel,
      });

      const labelNode = getByText(valueLabel);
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
