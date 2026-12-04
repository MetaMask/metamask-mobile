import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useNavigation } from '@react-navigation/native';
import type { CaipChainId } from '@metamask/utils';
import {
  AvatarIcon,
  AvatarIconSize,
  AvatarNetwork,
  AvatarNetworkSize,
  BottomSheet,
  type BottomSheetRef,
  IconName,
  ListItemSelect,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import {
  createNavigationDetails,
  useParams,
} from '../../../../../util/navigation/navUtils';
import { useNetworkFilterOptions } from '../../hooks/useNetworkFilterOptions';
import type { ProcessedNetwork } from '../../../../hooks/useNetworksByNamespace/useNetworksByNamespace';
import { ActivityScreenSelectorsIDs } from '../../ActivityScreen.testIds';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

enum NetworkOption {
  AllNetworks = 'all',
}

export interface ActivityNetworkFilterSheetParams {
  selectedNetwork?: CaipChainId[] | null;
  onNetworkSelect: (chainIds: CaipChainId[] | null) => void;
  /** Only these networks are offered when given. */
  enabledChainIds?: CaipChainId[];
}

export const createActivityNetworkFilterNavDetails =
  createNavigationDetails<ActivityNetworkFilterSheetParams>(
    Routes.MODAL.ROOT_MODAL_FLOW,
    Routes.SHEET.ACTIVITY_NETWORK_FILTER,
  );

const styles = StyleSheet.create({ optionsList: { paddingBottom: 16 } });

/** ROOT_MODAL_FLOW network filter; writes via onNetworkSelect. */
const ActivityNetworkFilterSheet: React.FC = () => {
  const navigation = useNavigation();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const sheetRef = useRef<BottomSheetRef>(null);
  const {
    selectedNetwork: initialSelectedNetwork,
    onNetworkSelect,
    enabledChainIds,
  } = useParams<ActivityNetworkFilterSheetParams>();
  const networks = useNetworkFilterOptions(enabledChainIds);

  const [selectedNetwork, setSelectedNetwork] = useState<
    CaipChainId[] | null | NetworkOption
  >(initialSelectedNetwork ?? NetworkOption.AllNetworks);
  // Defer overlay presses until open (ROOT_MODAL_FLOW has animation: 'none').
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (initialSelectedNetwork !== undefined) {
      setSelectedNetwork(initialSelectedNetwork);
    }
  }, [initialSelectedNetwork]);

  const handleSheetOpen = useCallback(() => {
    setIsReady(true);
  }, []);

  const isAllNetworksSelected =
    selectedNetwork === NetworkOption.AllNetworks || selectedNetwork === null;

  const onNetworkOptionPress = useCallback(
    (network: ProcessedNetwork | NetworkOption.AllNetworks) => {
      const chainIds =
        network === NetworkOption.AllNetworks
          ? null
          : [(network as ProcessedNetwork).caipChainId];

      setSelectedNetwork(
        chainIds === null ? NetworkOption.AllNetworks : chainIds,
      );
      onNetworkSelect(chainIds);
      sheetRef.current?.onCloseBottomSheet();
    },
    [onNetworkSelect],
  );

  const handleHeaderClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const isNetworkSelected = (network: ProcessedNetwork) =>
    !isAllNetworksSelected &&
    Array.isArray(selectedNetwork) &&
    selectedNetwork.includes(network.caipChainId);

  return (
    <BottomSheet
      ref={sheetRef}
      onClose={() => undefined}
      onOpen={handleSheetOpen}
      isInteractable={isReady}
      goBack={navigation.goBack}
      testID={ActivityScreenSelectorsIDs.NETWORK_FILTER_SHEET}
    >
      <HeaderStandardGlass
        isFloating={false}
        isGlass={isGlassHeader}
        title={strings('trending.networks')}
        onClose={handleHeaderClose}
        closeButtonProps={{ testID: 'close-button' }}
      />
      <ScrollView style={styles.optionsList}>
        <ListItemSelect
          title={strings('trending.all_networks')}
          isSelected={isAllNetworksSelected}
          showSelectedIcon
          onPress={() => onNetworkOptionPress(NetworkOption.AllNetworks)}
          startAccessory={
            <AvatarIcon iconName={IconName.Global} size={AvatarIconSize.Sm} />
          }
        />
        {networks.map((network) => {
          const isSelected = isNetworkSelected(network);
          return (
            <ListItemSelect
              testID={`${ActivityScreenSelectorsIDs.NETWORK_FILTER_OPTION_PREFIX}${network.caipChainId}`}
              key={network.caipChainId}
              title={network.name}
              isSelected={isSelected}
              showSelectedIcon
              onPress={() => onNetworkOptionPress(network)}
              startAccessory={
                <AvatarNetwork
                  name={network.name}
                  src={
                    Array.isArray(network.imageSource)
                      ? network.imageSource[0]
                      : network.imageSource
                  }
                  size={AvatarNetworkSize.Sm}
                />
              }
            />
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
};

export default ActivityNetworkFilterSheet;
