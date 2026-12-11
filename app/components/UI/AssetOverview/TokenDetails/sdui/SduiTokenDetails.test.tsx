import React from 'react';
import { act, fireEvent } from '@testing-library/react-native';
import type { Spec } from '@json-render/core';
import { toast } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import ClipboardManager from '../../../../../core/ClipboardManager';
import SduiTokenDetails from './SduiTokenDetails';

jest.mock('../../../../../core/ClipboardManager', () => ({
  setString: jest.fn(),
}));

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: jest.fn(),
}));

const DAI_SPEC: Spec = {
  root: 'root',
  elements: {
    root: {
      type: 'Stack',
      props: { gap: 16 },
      children: ['section-token-details', 'section-market-details'],
    },
    'section-token-details': {
      type: 'Section',
      props: { titleKey: 'token.token_details' },
      children: ['token-contract-address', 'token-decimals', 'token-list'],
    },
    'token-contract-address': {
      type: 'Row',
      props: {
        labelKey: 'token.contract_address',
        value: '0x6b175474e89094c44da98b954eedeac495271d0f',
        displayFormat: 'shortAddress',
        position: 'first',
        action: 'copyToClipboard',
        actionParams: {
          text: '0x6b175474e89094c44da98b954eedeac495271d0f',
        },
      },
    },
    'token-decimals': {
      type: 'Row',
      props: {
        labelKey: 'token.token_decimal',
        value: '18',
        displayFormat: 'plain',
        position: 'middle',
      },
    },
    'token-list': {
      type: 'Row',
      props: {
        labelKey: 'token.token_list',
        value: 'coingecko, coinmarketcap',
        displayFormat: 'plain',
        stacked: true,
        position: 'last',
      },
    },
    'section-market-details': {
      type: 'Section',
      props: { titleKey: 'token.market_details' },
      children: ['market-cap', 'market-volume-to-market-cap'],
    },
    'market-cap': {
      type: 'MarketStatRow',
      props: {
        labelKey: 'token.market_cap',
        rawValue: 5_000_000_000,
        format: 'currency',
        currency: 'USD',
        position: 'first',
      },
    },
    'market-volume-to-market-cap': {
      type: 'MarketStatRow',
      props: {
        labelKey: 'token.volume_to_marketcap',
        rawValue: 0.05,
        format: 'percent',
        currency: 'USD',
        position: 'last',
      },
    },
  },
};

describe('SduiTokenDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders Token Details and Market Details sections from a json-render spec', () => {
    const { getByText } = renderWithProvider(
      <SduiTokenDetails spec={DAI_SPEC} />,
    );

    expect(getByText('18')).toBeTruthy();
    expect(getByText('coingecko, coinmarketcap')).toBeTruthy();
    expect(getByText('5.00%')).toBeTruthy();
  });

  it('copies the contract address and triggers callback and toast on press', async () => {
    const onCopyAddress = jest.fn();
    const { getByText } = renderWithProvider(
      <SduiTokenDetails spec={DAI_SPEC} onCopyAddress={onCopyAddress} />,
    );

    const addressButton = getByText(/0x6b17/i);
    await act(async () => {
      fireEvent.press(addressButton);
    });

    expect(ClipboardManager.setString).toHaveBeenCalledWith(
      '0x6b175474e89094c44da98b954eedeac495271d0f',
    );
    expect(onCopyAddress).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledTimes(1);
  });
});
