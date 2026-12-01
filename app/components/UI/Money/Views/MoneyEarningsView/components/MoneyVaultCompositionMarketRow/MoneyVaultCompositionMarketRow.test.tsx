import React from 'react';
import {
  AvatarToken,
  AvatarTokenSize,
  TextColor,
} from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../../../locales/i18n';
import { createVaultCompositionComponent } from '../../../../__fixtures__/moneyVaultComposition';
import aaveTokenRound from '../../../../../../../images/aave-token-round.png';
import morphoLogoRound from '../../../../../../../images/morpho-logo-round.png';
import MoneyVaultCompositionMarketRow from './MoneyVaultCompositionMarketRow';
import { MoneyVaultCompositionMarketRowTestIds } from './MoneyVaultCompositionMarketRow.testIds';

describe('MoneyVaultCompositionMarketRow', () => {
  it('renders loading placeholders without component data', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow isLoading networkLabel="Monad" />,
    );

    expect(
      getByTestId(MoneyVaultCompositionMarketRowTestIds.LOADING),
    ).toBeOnTheScreen();
  });

  it('renders market, asset, allocation, and estimated APY values', () => {
    const component = createVaultCompositionComponent({
      component_key: 'aave_v3_musd',
      label: 'Aave mUSD',
      protocol: 'aave_v3',
      allocation_value_usd: '0.38',
      allocation_fraction: '0.38',
      organic_supply_apy: '0.1234',
      estimated_total_annual_rate: '0.051',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.PRIMARY_LABEL(
          component.component_key,
        ),
      ),
    ).toHaveTextContent('Aave v3 • Monad');
    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.SECONDARY_LABEL(
          component.component_key,
        ),
      ),
    ).toHaveTextContent('MetaMask USD');
    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.ALLOCATION(
          component.component_key,
        ),
      ),
    ).toHaveTextContent('38%');
    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.APY(component.component_key),
      ),
    ).toHaveTextContent('5.1%');
  });

  it('renders the bundled Aave icon for Aave markets', () => {
    const component = createVaultCompositionComponent({
      component_key: 'aave_v3_musd',
      protocol: 'aave_v3',
    });

    const { UNSAFE_getByType: getByType } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(getByType(AvatarToken).props).toEqual(
      expect.objectContaining({
        name: 'mUSD',
        size: AvatarTokenSize.Lg,
        src: aaveTokenRound,
      }),
    );
  });

  it('renders the bundled Morpho icon for Morpho markets', () => {
    const component = createVaultCompositionComponent({
      component_key: 'morpho_v2_musd',
      protocol: 'morpho_v2',
    });

    const { UNSAFE_getByType: getByType } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(getByType(AvatarToken).props).toEqual(
      expect.objectContaining({
        name: 'mUSD',
        size: AvatarTokenSize.Lg,
        src: morphoLogoRound,
      }),
    );
  });

  it('renders the mUSD CDN icon for cash reserves', () => {
    const component = createVaultCompositionComponent({
      component_key: 'direct_idle_musd',
      protocol: 'liquidity_buffer',
    });

    const { UNSAFE_getByType: getByType } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(getByType(AvatarToken).props.src).toEqual({
      uri: 'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/143/erc20/0xaca92e438df0b2401ff60da7e4337b687a2435da.png',
    });
  });

  it('renders the USDC CDN icon for cash reserves', () => {
    const component = createVaultCompositionComponent({
      component_key: 'direct_idle_usdc',
      protocol: 'liquidity_buffer',
      assets: [{ asset_symbol: 'USDC', amount: '1', value_usd: '1' }],
    });

    const { UNSAFE_getByType: getByType } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(getByType(AvatarToken).props.src).toEqual({
      uri: 'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/143/erc20/0x754704bc059f8c67012fed69bc8a327a5aafb603.png',
    });
  });

  it('renders the asset symbol fallback when a cash reserve is unmapped', () => {
    const component = createVaultCompositionComponent({
      component_key: 'direct_idle_musd',
      protocol: 'liquidity_buffer',
      assets: [{ asset_symbol: 'USDT', amount: '1', value_usd: '1' }],
    });

    const { UNSAFE_getByType: getByType } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(getByType(AvatarToken).props).toEqual(
      expect.objectContaining({
        name: 'USDT',
        size: AvatarTokenSize.Lg,
        src: undefined,
      }),
    );
  });

  it('renders unavailable when estimated APY is null', () => {
    const component = createVaultCompositionComponent({
      estimated_total_annual_rate: null,
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.APY(component.component_key),
      ),
    ).toHaveTextContent(strings('money.earnings.unavailable'));
  });

  it('renders a dash for a zero estimated APY', () => {
    const component = createVaultCompositionComponent({
      estimated_total_annual_rate: '0',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.APY(component.component_key),
      ),
    ).toHaveTextContent('—');
  });

  it('renders cash reserve without a network suffix', () => {
    const component = createVaultCompositionComponent({
      component_key: 'direct_idle_musd',
      protocol: 'liquidity_buffer',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.PRIMARY_LABEL(
          component.component_key,
        ),
      ),
    ).toHaveTextContent('Cash reserve');
    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.SECONDARY_LABEL(
          component.component_key,
        ),
      ),
    ).toHaveTextContent('MetaMask USD');
  });

  it('uses estimated APY instead of organic supply APY', () => {
    const component = createVaultCompositionComponent({
      organic_supply_apy: '0.9',
      estimated_total_annual_rate: '0.0123',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.APY(component.component_key),
      ),
    ).toHaveTextContent('1.2%');
  });

  it('rounds allocation and APY values to one decimal place', () => {
    const component = createVaultCompositionComponent({
      allocation_fraction: '0.1235',
      estimated_total_annual_rate: '0.1235',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.ALLOCATION(
          component.component_key,
        ),
      ),
    ).toHaveTextContent('12.4%');
    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.APY(component.component_key),
      ),
    ).toHaveTextContent('12.4%');
  });

  it('marks positive APY as successful text', () => {
    const component = createVaultCompositionComponent({
      estimated_total_annual_rate: '0.051',
    });

    const { UNSAFE_getAllByProps: getAllByProps } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(
      getAllByProps({
        testID: MoneyVaultCompositionMarketRowTestIds.APY(
          component.component_key,
        ),
      }).find((node) => node.props.color !== undefined)?.props.color,
    ).toBe(TextColor.SuccessDefault);
  });
});
