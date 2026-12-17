import { CHAIN_IDS } from '@metamask/transaction-controller';
import { getNativeTokenAddress } from '@metamask/assets-controllers';
import { toHex } from '@metamask/controller-utils';
import { CaipChainId } from '@metamask/utils';
import { Hex, hexToBigInt } from '@metamask/byte-utils';
import { ParseOutput, parse } from 'eth-url-parser';
import { Alert } from 'react-native';
import { strings } from '../../../../locales/i18n';
import { ETH_ACTIONS } from '../../../constants/deeplinks';
import formattedDeeplinkParsedValue from '../../../util/formattedDeeplinkParsedValue';
import { getDecimalChainId } from '../../../util/networks';
import { getAddress } from '../../../util/address';
import Engine from '../../Engine';
import ReduxService from '../../redux';
import Routes from '../../../constants/navigation/Routes';
import {
  addTransactionForDeeplink,
  getDeeplinkChainId,
} from '../../../components/Views/confirmations/utils/deeplink';
import { handleSendPageNavigation } from '../../../components/Views/confirmations/utils/send';
import { derivePredefinedRecipientParams } from '../../../components/Views/confirmations/utils/address';
import { AssetType } from '../../../components/Views/confirmations/types/token';
import { selectAssetsBySelectedAccountGroup } from '../../../selectors/assets/assets-list';
import NavigationService from '../../NavigationService';
import { mapDeeplinkOriginToInitSendLocation } from './handleSolanaUrl';
import AppConstants from '../../AppConstants';
import NotificationManager from '../../NotificationManager';
import { getPermittedAccounts } from '../../Permissions';
import Logger from '../../../util/Logger';

/**
 * Whether the request came from a page in the in-app browser, either with the
 * page origin or with the placeholder used when the page cannot be verified.
 */
const isInAppBrowserOrigin = (origin: string) =>
  origin === AppConstants.DEEPLINKS.ORIGIN_IN_APP_BROWSER ||
  /^https?:\/\//i.test(origin);

/**
 * Transactions from deeplinks are sent from the selected account, so a page
 * may only request one when that account is connected to it on the request
 * chain.
 */
const isSelectedAccountPermittedForOrigin = (
  origin: string,
  ethUrl: ParseOutput,
) => {
  try {
    const { address } = Engine.context.AccountsController.getSelectedAccount();
    const scope: CaipChainId = `eip155:${hexToBigInt(
      getDeeplinkChainId(ethUrl),
    ).toString(10)}`;
    return getPermittedAccounts(origin, { scope }).some(
      (account) => account.toLowerCase() === address.toLowerCase(),
    );
  } catch (error) {
    Logger.error(error as Error, 'handleEthereumUrl: permission check failed');
    return false;
  }
};

/**
 * ERC-681: "With no indicated amount, the user should be prompted to enter the
 * amount to be paid." Covers plain sends without `value` and ERC-20 transfers
 * without `uint256`; other function calls keep their existing handling.
 */
const isAmountlessSendUrl = ({ function_name, parameters }: ParseOutput) => {
  if (function_name === ETH_ACTIONS.TRANSFER) {
    return !parameters?.uint256;
  }
  return !function_name && !parameters?.value;
};

/**
 * Opens the Send flow with the recipient prefilled and the amount left for the
 * user, mirroring how `handleSolanaUrl` treats Solana Pay URIs without an amount.
 * The asset is preselected when the selected account group holds it; otherwise
 * the flow starts at asset selection.
 */
const navigateToAmountlessSend = (ethUrl: ParseOutput, origin: string) => {
  // Deeplinks fall back to mainnet rather than the selected network
  const chainId: Hex = ethUrl.chain_id
    ? toHex(ethUrl.chain_id)
    : CHAIN_IDS.MAINNET;

  const { NetworkController } = Engine.context;
  if (!NetworkController.findNetworkClientIdByChainId(chainId)) {
    throw new Error(`Unable to find network with chain id ${chainId}`);
  }

  const isErc20Transfer = ethUrl.function_name === ETH_ACTIONS.TRANSFER;
  const assetAddress = isErc20Transfer
    ? ethUrl.target_address
    : getNativeTokenAddress(chainId);
  const recipient = isErc20Transfer
    ? ethUrl.parameters?.address
    : ethUrl.target_address;

  const ownedAssets = selectAssetsBySelectedAccountGroup(
    ReduxService.store.getState(),
  );
  const asset = ownedAssets[chainId]?.find(
    ({ assetId }) => assetId.toLowerCase() === assetAddress.toLowerCase(),
  ) as AssetType | undefined;

  handleSendPageNavigation(NavigationService.navigation.navigate, {
    location: mapDeeplinkOriginToInitSendLocation(origin),
    asset,
    predefinedRecipient: recipient
      ? derivePredefinedRecipientParams(recipient)
      : undefined,
  });
};

/**
 * Resolves the spender of an approve request, which may be an ENS name.
 * Returns null when it is not a valid address. Throws when the chain is not in
 * the wallet, before any lookup on it.
 */
const resolveApproveSpender = async (ethUrl: ParseOutput) => {
  const chainId = getDeeplinkChainId(ethUrl);
  Engine.context.NetworkController.findNetworkClientIdByChainId(chainId);
  return await getAddress(ethUrl.parameters?.address ?? '', chainId);
};

async function handleEthereumUrl({
  url,
  origin,
}: {
  url: string;
  origin: string;
}) {
  let ethUrl: ParseOutput;
  try {
    ethUrl = parse(url);
  } catch (e) {
    if (e) Alert.alert(strings('deeplink.invalid'), e.toString());
    return;
  }

  // A link without a chain can run on the selected network, which may change
  // during the async steps below, so every step must use the chain read here.
  if (!ethUrl.chain_id) {
    ethUrl = {
      ...ethUrl,
      chain_id: hexToBigInt(getDeeplinkChainId(ethUrl)).toString(
        10,
      ) as `${number}`,
    };
  }

  if (isInAppBrowserOrigin(origin)) {
    // Permitted accounts are empty while locked, so a connected site would be
    // reported as not connected.
    if (!Engine.context.KeyringController.isUnlocked()) {
      Logger.log('handleEthereumUrl: ignored in-app request while locked');
      return;
    }

    if (!isSelectedAccountPermittedForOrigin(origin, ethUrl)) {
      NotificationManager.showSimpleNotification({
        status: 'simple_notification_rejected',
        duration: 5000,
        title: strings('deeplink.site_not_connected_title'),
        description: strings('deeplink.site_not_connected_description'),
      });
      return;
    }
  }

  try {
    // If the deeplink has a goerli chainId, show deprecation modal and return
    if (
      ethUrl.chain_id === getDecimalChainId(CHAIN_IDS.GOERLI) ||
      ethUrl.chain_id === CHAIN_IDS.GOERLI
    ) {
      NavigationService.navigation.navigate('DeprecatedNetworkDetails', {});
      return;
    }

    // eth-url-parser serialises large uint256 values in scientific notation
    // (e.g. "1e+21"). Convert to a plain decimal string so that downstream
    // toHex calls don't throw. See issue #23672.
    if (ethUrl.parameters?.uint256) {
      ethUrl.parameters.uint256 = formattedDeeplinkParsedValue(
        ethUrl.parameters.uint256,
      );
    }

    if (isAmountlessSendUrl(ethUrl)) {
      navigateToAmountlessSend(ethUrl, origin);
      return;
    }

    let { parameters } = ethUrl;

    if (ethUrl.function_name === ETH_ACTIONS.APPROVE) {
      const spender = await resolveApproveSpender(ethUrl);

      if (!spender) {
        NotificationManager.showSimpleNotification({
          status: 'simple_notification_rejected',
          duration: 5000,
          title: strings('transaction.invalid_recipient'),
          description: strings('transaction.invalid_recipient_description'),
        });
        NavigationService.navigation.navigate(Routes.WALLET.HOME);
        return;
      }

      parameters = { ...parameters, address: spender };
    }

    await addTransactionForDeeplink({ ...ethUrl, parameters, origin });
  } catch {
    Alert.alert(
      strings('send.network_not_found_title'),
      strings('send.network_not_found_description', {
        chain_id: getDecimalChainId(ethUrl.chain_id),
      }),
    );
  }
}

export default handleEthereumUrl;
