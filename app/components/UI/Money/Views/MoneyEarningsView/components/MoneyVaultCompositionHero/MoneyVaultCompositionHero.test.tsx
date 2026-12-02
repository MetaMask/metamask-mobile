import React from 'react';
import { StyleSheet } from 'react-native';
import { strings } from '../../../../../../../../locales/i18n';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import { mockTheme } from '../../../../../../../util/theme';
import { createVaultCompositionComponent } from '../../../../__fixtures__/moneyVaultComposition';
import type { VaultCompositionComponent } from '../../../../types/moneyVaultComposition';
import MoneyVaultCompositionHero from './MoneyVaultCompositionHero';
import { MoneyVaultCompositionHeroTestIds } from './MoneyVaultCompositionHero.testIds';

const createComponent = (
  overrides: Partial<VaultCompositionComponent> = {},
): VaultCompositionComponent =>
  createVaultCompositionComponent({
    component_key: 'aave_v3_musd',
    protocol: 'aave_v3',
    estimated_total_annual_rate: '0.062',
    allocation_fraction: '0.6',
    ...overrides,
  });

describe('MoneyVaultCompositionHero', () => {
  it('renders static content and skeletons while loading', () => {
    const { getByTestId, getByText, queryByTestId } = renderWithProvider(
      <MoneyVaultCompositionHero components={[]} isLoading positionCount={0} />,
    );

    expect(
      getByText(strings('money.earnings.vault_composition')),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyVaultCompositionHeroTestIds.VALUE_SKELETON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(MoneyVaultCompositionHeroTestIds.SUPPORTING_TEXT_SKELETON),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
    ).not.toBeOnTheScreen();
  });

  it('renders the default vault total and singular position count', () => {
    const { getByTestId, getByText } = renderWithProvider(
      <MoneyVaultCompositionHero
        components={[createComponent()]}
        positionCount={1}
      />,
    );

    expect(
      getByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
    ).toHaveTextContent('100%');
    expect(getByText('1 position')).toBeOnTheScreen();
  });

  it('renders plural position count', () => {
    const { getByText } = renderWithProvider(
      <MoneyVaultCompositionHero
        components={[
          createComponent(),
          createComponent({
            component_key: 'direct_idle_usdc',
            protocol: 'liquidity_buffer',
            assets: [
              {
                asset_symbol: 'USDC',
                asset_id:
                  'eip155:143/erc20:0x754704bc059f8c67012fed69bc8a327a5aafb603',
                amount: '1',
                value_usd: '1',
              },
            ],
            allocation_fraction: '0.4',
          }),
        ]}
        positionCount={2}
      />,
    );

    expect(getByText('2 positions')).toBeOnTheScreen();
  });

  it('renders selected allocation, APY, protocol, and asset', () => {
    const component = createComponent({
      estimated_total_annual_rate: '0.051',
    });
    const { getByTestId, getByText } = renderWithProvider(
      <MoneyVaultCompositionHero
        components={[component]}
        activeComponentKey={component.component_key}
        positionCount={1}
      />,
    );

    expect(
      getByTestId(MoneyVaultCompositionHeroTestIds.VALUE),
    ).toHaveTextContent('60%');
    const apyText = getByText('5.1% APY');
    const marketAssetText = getByText('Aave v3 • MetaMask USD');

    expect(apyText).toBeOnTheScreen();
    expect(marketAssetText).toBeOnTheScreen();
    expect(StyleSheet.flatten(apyText.props.style).color).toBe(
      mockTheme.colors.success.default,
    );
    expect(StyleSheet.flatten(marketAssetText.props.style).color).toBe(
      mockTheme.colors.text.alternative,
    );
  });

  it.each([
    [null, 'Unavailable'],
    ['0', '0% APY'],
  ])('formats %s APY as %s', (estimatedApy, expectedApy) => {
    const component = createComponent({
      estimated_total_annual_rate: estimatedApy,
    });
    const { getByText } = renderWithProvider(
      <MoneyVaultCompositionHero
        components={[component]}
        activeComponentKey={component.component_key}
        positionCount={1}
      />,
    );

    expect(getByText(expectedApy)).toBeOnTheScreen();
    expect(getByText('Aave v3 • MetaMask USD')).toBeOnTheScreen();
  });

  it('omits APY for cash reserves', () => {
    const component = createComponent({
      component_key: 'direct_idle_musd',
      protocol: 'liquidity_buffer',
      estimated_total_annual_rate: '0',
    });
    const { getByText, queryByText } = renderWithProvider(
      <MoneyVaultCompositionHero
        components={[component]}
        activeComponentKey={component.component_key}
        positionCount={1}
      />,
    );

    expect(getByText('Cash reserve • MetaMask USD')).toBeOnTheScreen();
    expect(queryByText('0% APY')).toBeNull();
  });

  it.each([
    {
      description: 'malformed APY',
      component: createComponent({ estimated_total_annual_rate: 'invalid' }),
    },
    {
      description: 'missing asset data',
      component: createComponent({ assets: [] }),
    },
  ])('renders invalid state for $description', ({ component }) => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionHero
        components={[component]}
        activeComponentKey={component.component_key}
        positionCount={1}
      />,
    );

    expect(
      getByTestId(MoneyVaultCompositionHeroTestIds.INVALID),
    ).toBeOnTheScreen();
  });
});
