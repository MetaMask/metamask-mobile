import React, { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { SolScope } from '@metamask/keyring-api';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import Routes from '../../../../../../constants/navigation/Routes';
import { RootState } from '../../../../../../reducers';
import { selectSelectedInternalAccountAddress } from '../../../../../../selectors/accountsController';
import { selectSelectedInternalAccountByScope } from '../../../../../../selectors/multichainAccounts/accounts';
import { selectDefaultEndpointByChainId } from '../../../../../../selectors/networkController';
import Logger from '../../../../../../util/Logger';
import { useConfirmNavigation } from '../../../hooks/useConfirmNavigation';
import { DeveloperButton } from '../developer-button';
import {
  enableNonEvmTargetServerStrategy,
  startNonEvmTarget,
} from './non-evm-target';

export function NonEvmTargetOption() {
  const evmAddress = useSelector(selectSelectedInternalAccountAddress);
  const solanaAccount = useSelector(selectSelectedInternalAccountByScope)(
    SolScope.Mainnet,
  );
  const { navigateToConfirmation } = useConfirmNavigation();

  const { networkClientId } =
    useSelector((state: RootState) =>
      selectDefaultEndpointByChainId(state, CHAIN_IDS.ARBITRUM),
    ) ?? {};

  const handleDeposit = useCallback(async () => {
    if (!evmAddress || !solanaAccount || !networkClientId) {
      Logger.log(
        'Developer Options: non-EVM target deposit requires EVM and Solana',
      );
      return;
    }

    try {
      enableNonEvmTargetServerStrategy(process.env.MM_PAY_SERVER_BASE_URL);

      await startNonEvmTarget({
        evmAddress: evmAddress as Hex,
        networkClientId,
        solanaAccount,
      });

      navigateToConfirmation({ stack: Routes.PREDICT.ROOT });
    } catch (error) {
      Logger.error(
        error as Error,
        'Developer Options: non-EVM target deposit failed',
      );
    }
  }, [evmAddress, navigateToConfirmation, networkClientId, solanaAccount]);

  return (
    <DeveloperButton
      label="Non-EVM Target"
      onPress={() => {
        handleDeposit().catch(() => undefined);
      }}
    />
  );
}
