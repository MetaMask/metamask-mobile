import { generateApprovalData } from '../../../../util/transactions';
import { ParseOutput } from 'eth-url-parser';
import { strings } from '../../../../../locales/i18n';
import { getAddress } from '../../../../util/address';
import { validateWithPPOM } from '../../../../components/Views/confirmations/utils/deeplink';
import { addTransaction } from '../../../../util/transaction-controller';
import Engine from '../../../Engine';
import NotificationManager from '../../../NotificationManager';
import { WalletDevice } from '@metamask/transaction-controller';
import { toChecksumHexAddress, toHex } from '@metamask/controller-utils';
import { Hex } from '@metamask/utils';
import NavigationService from '../../../NavigationService';
import Routes from '../../../../constants/navigation/Routes';

const toHexOrFallback = (value: string) => {
  try {
    return toHex(value);
  } catch {
    return value as Hex;
  }
};

async function handleApproveUrl({
  ethUrl,
  origin,
}: {
  ethUrl: ParseOutput;
  origin: string;
}) {
  const { parameters, target_address, chain_id } = ethUrl;
  const { AccountsController, NetworkController } = Engine.context;

  // The approval runs on the requested chain through its network client, so
  // the wallet's selected network must not change. The lookup throws when the
  // chain is not in the wallet, before anything else happens.
  const { selectedNetworkClientId } = NetworkController.state;
  const chainId = chain_id
    ? toHexOrFallback(chain_id)
    : NetworkController.getNetworkClientById(selectedNetworkClientId)
        .configuration.chainId;
  const networkClientId = chain_id
    ? NetworkController.findNetworkClientIdByChainId(chainId)
    : selectedNetworkClientId;

  const uint256Number = Number(parameters?.uint256);

  if (Number.isNaN(uint256Number))
    throw new Error('The parameter uint256 should be a number');
  if (!Number.isInteger(uint256Number))
    throw new Error('The parameter uint256 should be an integer');

  const value = uint256Number.toString(16);

  const spenderAddress = await getAddress(parameters?.address || '', chainId);

  if (!spenderAddress) {
    NotificationManager.showSimpleNotification({
      status: 'simple_notification_rejected',
      duration: 5000,
      title: strings('transaction.invalid_recipient'),
      description: strings('transaction.invalid_recipient_description'),
    });
    NavigationService.navigation.navigate(Routes.WALLET.HOME);
    return;
  }

  const selectedAccount = AccountsController.getSelectedAccount();

  const txParams = {
    to: target_address.toString(),
    from: toChecksumHexAddress(selectedAccount.address),
    value: '0x0',
    data: generateApprovalData({ spender: spenderAddress, value }),
  };

  const securityAlertResponse = validateWithPPOM({
    txParams,
    origin,
    chainId,
    networkClientId,
  });

  addTransaction(txParams, {
    deviceConfirmedOn: WalletDevice.MM_MOBILE,
    networkClientId,
    origin,
    securityAlertResponse,
  });
}

export default handleApproveUrl;
