import React from 'react';
import { Skeleton, TextColor } from '@metamask/design-system-react-native';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../../../locales/i18n';
import { createVaultCompositionComponent } from '../../../../__fixtures__/moneyVaultComposition';
import MoneyVaultCompositionMarketRow from './MoneyVaultCompositionMarketRow';
import { MoneyVaultCompositionMarketRowTestIds } from './MoneyVaultCompositionMarketRow.testIds';

describe('MoneyVaultCompositionMarketRow', () => {
  it('disables loading skeleton animations when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        isLoading
        animationsEnabled={false}
        networkLabel="Monad"
      />,
    );

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('renders loading placeholders without component data', () => {
    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow isLoading networkLabel="Monad" />,
    );

    expect(
      getByTestId(MoneyVaultCompositionMarketRowTestIds.LOADING),
    ).toBeOnTheScreen();
  });

  it('renders the resolved market icon', () => {
    const component = createVaultCompositionComponent({
      component_key: 'aave_v3_musd',
      protocol: 'aave_v3',
    });

    const { getByTestId } = renderWithProvider(
      <MoneyVaultCompositionMarketRow
        component={component}
        networkLabel="Monad"
      />,
    );

    expect(
      getByTestId(
        MoneyVaultCompositionMarketRowTestIds.ICON(component.component_key),
      ),
    ).toBeOnTheScreen();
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
