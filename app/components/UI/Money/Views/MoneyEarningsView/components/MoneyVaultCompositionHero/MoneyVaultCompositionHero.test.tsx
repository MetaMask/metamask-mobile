import React from 'react';
import { Skeleton, TextColor } from '@metamask/design-system-react-native';
import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import { createVaultCompositionComponent } from '../../../../__fixtures__/moneyVaultComposition';
import MoneyVaultCompositionHero from './MoneyVaultCompositionHero';
import { MoneyVaultCompositionHeroTestIds } from './MoneyVaultCompositionHero.testIds';

type VaultCompositionComponent = VaultCompositionResponse['components'][number];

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
  it('disables loading skeleton animations when animations are disabled', () => {
    const { UNSAFE_getAllByType: getAllByType } = renderWithProvider(
      <MoneyVaultCompositionHero
        components={[]}
        isLoading
        animationsEnabled={false}
        positionCount={0}
      />,
    );

    expect(getAllByType(Skeleton).map(({ props }) => props.autoPlay)).toEqual([
      false,
      false,
    ]);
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
  });

  it.each([
    [null, 'Unavailable'],
    ['0', '—'],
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

  it('renders unavailable APY with neutral text color', () => {
    const component = createComponent({
      estimated_total_annual_rate: null,
    });
    const { UNSAFE_getAllByProps: getAllByProps } = renderWithProvider(
      <MoneyVaultCompositionHero
        components={[component]}
        activeComponentKey={component.component_key}
        positionCount={1}
      />,
    );

    expect(
      getAllByProps({ children: 'Unavailable' }).find(
        (node) => node.props.color !== undefined,
      )?.props.color,
    ).toBe(TextColor.TextDefault);
  });

  it('renders zero APY as a dash with neutral text color', () => {
    const component = createComponent({
      estimated_total_annual_rate: '0',
    });
    const { getByText, UNSAFE_getAllByProps: getAllByProps } =
      renderWithProvider(
        <MoneyVaultCompositionHero
          components={[component]}
          activeComponentKey={component.component_key}
          positionCount={1}
        />,
      );

    expect(getByText('—')).toBeOnTheScreen();
    expect(
      getAllByProps({ children: '—' }).find(
        (node) => node.props.color !== undefined,
      )?.props.color,
    ).toBe(TextColor.TextDefault);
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
