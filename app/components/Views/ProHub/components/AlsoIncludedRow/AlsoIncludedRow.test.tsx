import React from 'react';
import { render } from '@testing-library/react-native';
import { IconName } from '@metamask/design-system-react-native';
import AlsoIncludedRow from './AlsoIncludedRow';
import { AlsoIncludedRowTestIds } from './AlsoIncludedRow.testIds';
import type { AlsoIncludedItem } from '../../ProHub.constants';
import { strings } from '../../../../../../locales/i18n';

const toRegex = (s: string) =>
  new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

const item: AlsoIncludedItem = {
  id: 'transaction_protection',
  iconName: IconName.SecurityTick,
  titleKey: 'pro_hub.also_included.transaction_protection.title',
};

describe('AlsoIncludedRow', () => {
  it('renders the title', () => {
    const { getByTestId } = render(<AlsoIncludedRow item={item} />);

    const row = getByTestId(AlsoIncludedRowTestIds.ROW(item.id));

    expect(row).toHaveTextContent(toRegex(strings(item.titleKey)));
  });

  it('uses the test ID passed in', () => {
    const { getByTestId } = render(
      <AlsoIncludedRow item={item} testID="custom-row" />,
    );

    expect(getByTestId('custom-row')).toBeOnTheScreen();
  });

  it('does not set accessibilityRole button', () => {
    const { getByTestId } = render(<AlsoIncludedRow item={item} />);

    const row = getByTestId(AlsoIncludedRowTestIds.ROW(item.id));

    expect(row.props.accessibilityRole).not.toBe('button');
  });
});
