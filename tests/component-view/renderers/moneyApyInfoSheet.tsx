import '../mocks';
import React from 'react';
import Routes from '../../../app/constants/navigation/Routes';
import MoneyApyInfoSheet from '../../../app/components/UI/Money/components/MoneyApyInfoSheet/MoneyApyInfoSheet';
import { MoneyVaultStatus } from '../../../app/components/UI/Money/utils/moneyVaultState';
import { createRouteParamsProbe, renderScreenWithRoutes } from '../render';
import { initialStateMoney } from '../presets/money';

interface RenderMoneyApyInfoSheetOptions {
  earningsHistoryEnabled?: boolean;
  vaultStatus?: MoneyVaultStatus;
}

export const renderMoneyApyInfoSheet = ({
  earningsHistoryEnabled = true,
  vaultStatus = MoneyVaultStatus.Base,
}: RenderMoneyApyInfoSheetOptions = {}): ReturnType<
  typeof renderScreenWithRoutes
> => {
  const state = initialStateMoney({
    remoteFeatureFlags: {
      earnMoneyEarningHistoryEnabled: {
        enabled: earningsHistoryEnabled,
        minimumVersion: '0.0.0',
      },
    },
  }).build();

  return renderScreenWithRoutes(
    MoneyApyInfoSheet,
    { name: Routes.MONEY.MODALS.APY_INFO_SHEET },
    [
      {
        name: Routes.MONEY.EARNINGS,
        Component: createRouteParamsProbe(Routes.MONEY.EARNINGS),
      },
    ],
    { state },
    { apy: 6.2, vaultStatus },
  );
};
