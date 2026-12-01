import React, { useMemo } from 'react';
import {
  Box,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';
import { parseApy } from '../../../../utils/apy';
import {
  formatVaultCompositionProtocolName,
  getVaultCompositionPrimaryAssetSymbol,
} from '../../../../utils/moneyVaultComposition';
import { formatPercentage } from '../../../../utils/formatPercentage';
import EarningsMetricHero, {
  type SupportingTextPart,
} from '../../EarningsMetricHero';
import type { VaultCompositionComponent } from '../../../../types/moneyVaultComposition';
import { buildVaultCompositionChartModel } from '../MoneyVaultCompositionChart/MoneyVaultCompositionChart.utils';
import type { MoneyVaultCompositionHeroProps } from './MoneyVaultCompositionHero.types';
import { MoneyVaultCompositionHeroTestIds } from './MoneyVaultCompositionHero.testIds';

const formatMarketAssetSymbol = (assetSymbol: string): string =>
  assetSymbol === 'mUSD' ? 'MetaMask USD' : assetSymbol;

const formatApy = (estimatedApy: string | null): string => {
  if (estimatedApy === null) {
    return strings('money.earnings.unavailable');
  }

  if (parseApy(estimatedApy) === 0) {
    return '0% APY';
  }

  return `${formatPercentage(estimatedApy)} APY`;
};

const formatSupportingText = (
  component: VaultCompositionComponent,
): readonly SupportingTextPart[] => {
  const marketAssetLabel = `${formatVaultCompositionProtocolName(
    component.protocol,
  )} • ${formatMarketAssetSymbol(
    getVaultCompositionPrimaryAssetSymbol(component),
  )}`;

  if (component.protocol === 'liquidity_buffer') {
    return [{ text: marketAssetLabel, color: TextColor.TextAlternative }];
  }

  return [
    {
      text: formatApy(component.estimated_total_annual_rate),
      color: TextColor.SuccessDefault,
    },
    { text: marketAssetLabel, color: TextColor.TextAlternative },
  ];
};

const MoneyVaultCompositionHero = ({
  components,
  activeComponentKey = null,
  positionCount,
}: MoneyVaultCompositionHeroProps): React.ReactElement => {
  const compositionModel = useMemo(
    () => buildVaultCompositionChartModel(components),
    [components],
  );
  const activeComponent = useMemo(
    () =>
      activeComponentKey === null
        ? undefined
        : components.find(
            ({ component_key: componentKey }) =>
              componentKey === activeComponentKey,
          ),
    [activeComponentKey, components],
  );

  if (
    compositionModel.status === 'invalid' ||
    (activeComponentKey !== null && !activeComponent)
  ) {
    return (
      <Box
        testID={MoneyVaultCompositionHeroTestIds.INVALID}
        accessibilityRole="alert"
      >
        <Text variant={TextVariant.BodyMd}>
          {strings('money.earnings.chart_invalid')}
        </Text>
      </Box>
    );
  }

  if (!activeComponent) {
    const positionLabel =
      positionCount === 1
        ? strings('money.earnings.vault_composition_position_one', {
            count: positionCount,
          })
        : strings('money.earnings.vault_composition_positions_other', {
            count: positionCount,
          });

    return (
      <EarningsMetricHero
        testID={MoneyVaultCompositionHeroTestIds.HERO}
        label={strings('money.earnings.vault_composition')}
        value="100%"
        valueColor={TextColor.SuccessDefault}
        valueTestID={MoneyVaultCompositionHeroTestIds.VALUE}
        supportingText={positionLabel}
      />
    );
  }

  return (
    <EarningsMetricHero
      testID={MoneyVaultCompositionHeroTestIds.HERO}
      label={strings('money.earnings.vault_composition')}
      value={formatPercentage(activeComponent.allocation_fraction)}
      valueColor={TextColor.SuccessDefault}
      valueTestID={MoneyVaultCompositionHeroTestIds.VALUE}
      supportingText={formatSupportingText(activeComponent)}
    />
  );
};

export default MoneyVaultCompositionHero;
