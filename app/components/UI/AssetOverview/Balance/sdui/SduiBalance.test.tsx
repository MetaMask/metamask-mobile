import React from 'react';
import type { Spec } from '@json-render/core';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { TextColor } from '../../../../../component-library/components/Texts/Text';
import SduiBalance from './SduiBalance';

const YOUR_BALANCE_SPEC: Spec = {
  root: 'root',
  elements: {
    'balance-card': {
      type: 'BalanceCard',
      props: {
        tokenName: { $state: '/tokenName' },
        mainBalance: { $state: '/mainBalance' },
        secondaryBalance: { $state: '/secondaryBalance' },
        priceChange: { $state: '/priceChange' },
      },
    },
    root: {
      type: 'BalanceSection',
      props: {
        titleKey: 'asset_overview.your_balance',
      },
      children: ['balance-card'],
    },
  },
};

describe('SduiBalance', () => {
  it('resolves $state bindings from on-device wallet balance data', () => {
    const { getByText } = renderWithProvider(
      <SduiBalance
        spec={YOUR_BALANCE_SPEC}
        balanceState={{
          tokenName: 'Dai Stablecoin',
          mainBalance: '$100.00',
          secondaryBalance: '100 DAI',
          priceChange: '+0.12%',
          priceChangeColor: TextColor.Success,
          privacyMode: false,
        }}
      />,
    );

    expect(getByText('Dai Stablecoin')).toBeTruthy();
    expect(getByText('$100.00')).toBeTruthy();
    expect(getByText('100 DAI')).toBeTruthy();
    expect(getByText('+0.12%')).toBeTruthy();
  });
});
