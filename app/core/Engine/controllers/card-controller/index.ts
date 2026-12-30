import { Platform } from 'react-native';
import { getBuildNumber, getVersion } from 'react-native-device-info';
import QuickCrypto from 'react-native-quick-crypto';
import type { MessengerClientInitFunction } from '../../types';
import { CardController, defaultCardControllerState } from './CardController';
import type {
  CardClientInfo,
  CardControllerMessenger,
  CardSha256,
} from './types';
import { BaanxService } from './services/BaanxService';
import {
  BaanxProvider,
  type PremiumFirstReorderStore,
} from './providers/BaanxProvider';
import { resolveBaanxConfig } from './services/baanx-config';
import { ImmersveService } from './services/ImmersveService';
import { ImmersveProvider } from './providers/ImmersveProvider';
import { resolveImmersveConfig } from './services/immersve-config';
import { CardService } from './services/CardService';
import { CardProviderIds } from './provider-types';
import { getMoneyAccountPremiumVaultConfig } from '@metamask/money-account-utils';
import { getDefaultCardApiBaseUrlForMetaMaskEnv } from '../../../../components/UI/Card/util/mapCardApiUrl';
import { getMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { matchMoneyAccountVaultChannels } from './utils/moneyAccountVaultApprovals';
import { selectBasicFunctionalityEnabled } from '../../../../selectors/settings';
import {
  findImmersveFundingChannelById,
  readCardFeatureFlag,
  readCardImmersveMfaEnabled,
  readCardProviderConfig,
  readImmersveFundingChannels,
  resolveImmersveFundingChannel,
  type CardFeatureFlag,
  type ImmersveFundingChannel,
  type ImmersveProgramConfig,
} from '../../../../selectors/featureFlagController/card';

const getMobileClientInfo = (): CardClientInfo => ({
  product: 'metamask-mobile',
  version: getVersion(),
  build: getBuildNumber(),
  platform: Platform.OS,
});

const mobileSha256: CardSha256 = async (text) =>
  new Uint8Array(
    await QuickCrypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
  );

/**
 * Initialize the CardController.
 *
 * @param request - The request object.
 * @returns The CardController.
 */
export const cardControllerInit: MessengerClientInitFunction<
  CardController,
  CardControllerMessenger
> = (request) => {
  const { controllerMessenger, persistedState, getState } = request;

  const getRemoteFeatureFlags = () =>
    controllerMessenger.call('RemoteFeatureFlagController:getState')
      .remoteFeatureFlags;

  const getCardFeatureFlag = (): CardFeatureFlag =>
    readCardFeatureFlag(getRemoteFeatureFlags());

  const getImmersveConfig = (): ImmersveProgramConfig =>
    readCardProviderConfig<ImmersveProgramConfig>(
      getRemoteFeatureFlags(),
      CardProviderIds.Immersve,
    );

  const baanxConfig = resolveBaanxConfig();
  let readPremiumFirstPending: (address: string) => boolean = () => false;
  let writePremiumFirstPending: (
    address: string,
    pending: boolean,
  ) => void = () => undefined;
  const premiumFirstReorder: PremiumFirstReorderStore = {
    isPending: (address) => readPremiumFirstPending(address),
    markPending: (address) => writePremiumFirstPending(address, true),
    clearPending: (address) => writePremiumFirstPending(address, false),
  };
  const baanxProvider = new BaanxProvider({
    service: new BaanxService(baanxConfig),
    getCardFeatureFlag,
    premiumFirstReorder,
  });

  let readSelectedCountry: () => string | null = () => null;
  const immersveConfig = resolveImmersveConfig();
  const immersveProvider = new ImmersveProvider({
    service: new ImmersveService({
      getBaseUrl: () =>
        getImmersveConfig().apiBaseUrl || immersveConfig.baseUrl,
    }),
    config: immersveConfig,
    getProgramConfig: getImmersveConfig,
    getSelectedCountry: () => readSelectedCountry(),
    getFundingChannel: () =>
      resolveImmersveFundingChannel(
        getRemoteFeatureFlags(),
        readSelectedCountry(),
      ),
    findFundingChannelById: (channelId) =>
      findImmersveFundingChannelById(getRemoteFeatureFlags(), channelId),
    getMoneyAccountVaultChannels: (): ReturnType<
      typeof matchMoneyAccountVaultChannels<ImmersveFundingChannel>
    > =>
      matchMoneyAccountVaultChannels(
        Object.values(readImmersveFundingChannels(getRemoteFeatureFlags())),
        {
          standard: getMoneyAccountVaultConfig(getRemoteFeatureFlags()),
          premium: getMoneyAccountPremiumVaultConfig(getRemoteFeatureFlags()),
        },
      ),
    isMfaEnabled: () => readCardImmersveMfaEnabled(getRemoteFeatureFlags()),
  });

  const cardService = new CardService({
    getBaseUrl: () =>
      getDefaultCardApiBaseUrlForMetaMaskEnv(process.env.METAMASK_ENVIRONMENT),
    getClientInfo: getMobileClientInfo,
  });

  const controller = new CardController({
    messenger: controllerMessenger,
    state: {
      ...(persistedState.CardController ?? defaultCardControllerState),
    },
    providers: {
      [CardProviderIds.Baanx]: baanxProvider,
      [CardProviderIds.Immersve]: immersveProvider,
    },
    cardService,
    sha256: mobileSha256,
    isBasicFunctionalityEnabled: () =>
      selectBasicFunctionalityEnabled(getState()),
  });

  readSelectedCountry = () => controller.state.selectedCountry;
  readPremiumFirstPending = (address) =>
    controller.isPremiumFirstReorderPending(address);
  writePremiumFirstPending = (address, pending) => {
    if (pending) {
      controller.markPremiumFirstReorderPending(address);
    } else {
      controller.clearPremiumFirstReorderPending(address);
    }
  };

  return { controller };
};

export { CardController };
export type { CardControllerMessenger };
