import React, { useMemo } from 'react';
import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';
import {
  Box,
  FontFamily,
  FontWeight,
  Skeleton,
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
import { buildVaultCompositionChartModel } from '../MoneyVaultCompositionChart/MoneyVaultCompositionChart.utils';
import { formatMarketAssetSymbol } from '../MoneyVaultCompositionMarketRow/MoneyVaultCompositionMarketRow.utils';
import type { MoneyVaultCompositionHeroProps } from './MoneyVaultCompositionHero.types';
import { MoneyVaultCompositionHeroTestIds } from './MoneyVaultCompositionHero.testIds';

const isZeroApy = (estimatedApy: string | null): boolean =>
  estimatedApy !== null && parseApy(estimatedApy) === 0;

const formatApy = (estimatedApy: string | null): string => {
  if (estimatedApy === null) {
    return strings('money.earnings.unavailable');
  }

  if (isZeroApy(estimatedApy)) {
    return '—';
  }

  return `${formatPercentage(estimatedApy)} APY`;
};

const formatSupportingText = (
  component: VaultCompositionResponse['components'][number],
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
      color:
        component.estimated_total_annual_rate === null ||
        isZeroApy(component.estimated_total_annual_rate)
          ? TextColor.TextDefault
          : TextColor.SuccessDefault,
    },
    { text: marketAssetLabel, color: TextColor.TextAlternative },
  ];
};

const MoneyVaultCompositionHero = ({
  components,
  activeComponentKey = null,
  positionCount,
  isLoading = false,
  animationsEnabled = true,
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

  if (isLoading) {
    return (
      <Box testID={MoneyVaultCompositionHeroTestIds.HERO} className="gap-1">
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('money.earnings.vault_composition')}
        </Text>
        <Skeleton
          testID={MoneyVaultCompositionHeroTestIds.VALUE_SKELETON}
          hideChildren
          className="self-start rounded-md"
          autoPlay={animationsEnabled}
        >
          <Text
            variant={TextVariant.AmountDisplayLg}
            fontFamily={FontFamily.Hero}
            fontWeight={FontWeight.Bold}
          >
            100%
          </Text>
        </Skeleton>
        <Skeleton
          testID={MoneyVaultCompositionHeroTestIds.SUPPORTING_TEXT_SKELETON}
          hideChildren
          className="self-start rounded-md"
          autoPlay={animationsEnabled}
        >
          <Text variant={TextVariant.BodyMd}>2 positions</Text>
        </Skeleton>
      </Box>
    );
  }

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
