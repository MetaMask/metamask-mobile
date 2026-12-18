import React, { FC, useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Hex } from '@metamask/byte-utils';
import { formatChainIdToCaip } from '@metamask/bridge-controller';
import {
  AvatarNetwork,
  AvatarNetworkSize,
  BottomSheet,
  type BottomSheetRef,
  ListItem,
  ListItemSelect,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import Networks, { getNetworkImageSource } from '../../../../util/networks';
import { strings } from '../../../../../locales/i18n';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import images from 'images/image-icons';
import hideProtocolFromUrl from '../../../../util/hideProtocolFromUrl';
import hideKeyFromUrl from '../../../../util/hideKeyFromUrl';
import { NetworkConfiguration } from '@metamask/network-controller';
import { useSelector } from 'react-redux';
import { selectIsAllNetworks } from '../../../../selectors/networkController';
import Engine from '../../../../core/Engine/Engine';
import Logger from '../../../../util/Logger';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import Routes from '../../../../constants/navigation/Routes';
import {
  NetworkType,
  useNetworksByNamespace,
} from '../../../hooks/useNetworksByNamespace/useNetworksByNamespace';
import { useNetworkSelection } from '../../../hooks/useNetworkSelection/useNetworkSelection';
import { POPULAR_NETWORK_CHAIN_IDS } from '../../../../constants/popular-networks';
import BottomSheetHeaderGlass from '../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

interface RpcSelectionModalProps {
  showMultiRpcSelectModal: {
    isVisible: boolean;
    chainId: string;
    networkName: string;
  };
  closeRpcModal: () => void;
  rpcMenuSheetRef: React.RefObject<BottomSheetRef | null>;
  networkConfigurations: Record<string, NetworkConfiguration>;
  styles: StyleSheet.NamedStyles<{
    baseHeader: unknown;
    alternativeText: unknown;
    cellBorder: unknown;
    rpcMenu: unknown;
    rpcText: unknown;
    textCentred: unknown;
  }>;
}

const RpcSelectionModal: FC<RpcSelectionModalProps> = ({
  showMultiRpcSelectModal,
  closeRpcModal,
  rpcMenuSheetRef,
  networkConfigurations,
  styles,
}) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const isAllNetwork = useSelector(selectIsAllNetworks);
  const { networks } = useNetworksByNamespace({
    networkType: NetworkType.Popular,
  });
  const { selectNetwork } = useNetworkSelection({
    networks,
  });
  const { navigate } = useNavigation<AppNavigationProp>();

  const onRpcSelect = useCallback(
    async (clientId: string, chainId: `0x${string}`) => {
      const { NetworkController, MultichainNetworkController } = Engine.context;
      const existingNetwork = networkConfigurations[chainId];

      const indexOfRpc = existingNetwork.rpcEndpoints.findIndex(
        ({ networkClientId }) => clientId === networkClientId,
      );

      if (indexOfRpc === -1) {
        Logger.error(
          new Error(
            `RPC endpoint with clientId: ${clientId} not found for chainId: ${chainId}`,
          ),
        );
        return;
      }

      // Proceed to update the network with the correct index
      await NetworkController.updateNetwork(existingNetwork.chainId, {
        ...existingNetwork,
        defaultRpcEndpointIndex: indexOfRpc,
      });

      // Set the active network
      void MultichainNetworkController.setActiveNetwork(clientId);
      // Redirect to wallet page
      navigate(Routes.WALLET.HOME);
    },
    [networkConfigurations, navigate],
  );

  const setTokenNetworkFilter = useCallback(
    (chainId: Hex) => {
      const isPopularNetwork = POPULAR_NETWORK_CHAIN_IDS.has(chainId);

      const { PreferencesController } = Engine.context;
      if (!isAllNetwork && isPopularNetwork) {
        PreferencesController.setTokenNetworkFilter({
          [chainId]: true,
        });
      }
      const caipChainId = formatChainIdToCaip(chainId);
      selectNetwork(caipChainId);
    },
    [isAllNetwork, selectNetwork],
  );
  const imageSource = useMemo(() => {
    switch (showMultiRpcSelectModal.chainId) {
      case CHAIN_IDS.MAINNET:
        return images.ETHEREUM;
      case CHAIN_IDS.LINEA_MAINNET:
        return images['LINEA-MAINNET'];
      default:
        return getNetworkImageSource({
          chainId: showMultiRpcSelectModal?.chainId?.toString(),
        });
    }
  }, [showMultiRpcSelectModal.chainId]);

  const handleRpcSelect = useCallback(
    (networkClientId: string, chainIdArg: `0x${string}`) => {
      void onRpcSelect(networkClientId, chainIdArg);
      setTokenNetworkFilter(chainIdArg);
      selectNetwork(chainIdArg);
      closeRpcModal();
    },
    [onRpcSelect, setTokenNetworkFilter, closeRpcModal, selectNetwork],
  );

  if (!showMultiRpcSelectModal.isVisible) return null;

  const chainId = showMultiRpcSelectModal.chainId;
  const rpcEndpoints =
    networkConfigurations[chainId as `0x${string}`]?.rpcEndpoints || [];

  return (
    <BottomSheet ref={rpcMenuSheetRef} onClose={closeRpcModal}>
      <BottomSheetHeaderGlass isGlass={isGlassHeader} style={styles.baseHeader}>
        <Text variant={TextVariant.HeadingMd}>
          {strings('app_settings.select_rpc_url')}{' '}
        </Text>
        <ListItem
          title={Networks.mainnet.name}
          startAccessory={
            <AvatarNetwork
              name={showMultiRpcSelectModal.networkName}
              src={imageSource}
              size={AvatarNetworkSize.Sm}
            />
          }
          value={showMultiRpcSelectModal.networkName}
          valueProps={{ color: TextColor.TextAlternative }}
          style={styles.cellBorder}
        />
      </BottomSheetHeaderGlass>
      <View style={styles.rpcMenu}>
        {rpcEndpoints.map(
          ({
            url,
            networkClientId,
          }: {
            url: string;
            networkClientId: string;
          }) => (
            <ListItemSelect
              key={networkClientId}
              isSelected={
                networkClientId ===
                rpcEndpoints[
                  networkConfigurations[chainId as `0x${string}`]
                    .defaultRpcEndpointIndex
                ].networkClientId
              }
              title={hideKeyFromUrl(hideProtocolFromUrl(url))}
              titleProps={{ style: styles.textCentred }}
              onPress={() =>
                handleRpcSelect(networkClientId, chainId as `0x${string}`)
              }
            />
          ),
        )}
      </View>
    </BottomSheet>
  );
};

export default RpcSelectionModal;
