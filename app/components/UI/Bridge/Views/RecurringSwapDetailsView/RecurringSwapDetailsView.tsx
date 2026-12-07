import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  isCaipAccountId,
  isCaipAssetType,
  parseCaipAccountId,
  parseCaipAssetType,
  type CaipChainId,
} from '@metamask/utils';
import { MetaMetricsSwapsEventSource } from '@metamask/bridge-controller';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  SectionDivider,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type {
  Status,
  TokenAmount,
} from '../../../../../util/activity-adapters';
import { formatTimestampToDateTime } from '../../../../../util/date';
import { useParams } from '../../../../../util/navigation/navUtils';
/* eslint-disable import-x/no-restricted-paths -- reuse the shared Activity Details presentation and transaction enrichment */
import {
  ActivityDetailRow,
  ActivityDetailSection,
  ActivityDetailsAccountValue,
  ActivityDetailsBlockExplorerButton,
  ActivityDetailsDoItAgainButton,
  ActivityDetailsDualAmountHeader,
  ActivityDetailsFeesAndTotal,
  ActivityDetailsNetworkValue,
  ActivityDetailsStatus,
  ActivityDetailsTemplateFrame,
  ActivityDetailsTransactionId,
} from '../../../../Views/ActivityDetails/components';
import { useActivityDetailsItem } from '../../../../Views/ActivityDetails/hooks/useActivityDetailsItem';
import { useActivityNetworkName } from '../../../../Views/ActivityDetails/hooks/useActivityNetworkName';
/* eslint-enable import-x/no-restricted-paths */
import {
  RecurringSwapStatus,
  type RecurringSwap,
} from '../../api/recurringOrders.types';
import { useAutoUpgradeEIP7702Account } from '../../hooks/useAutoUpgradeEIP7702Account';
import { useBridgeSession } from '../../hooks/useBridgeSession';
import { type BridgeToken } from '../../types';
import {
  getRecurringOrderTokens,
  getRecurringSwapSkipReasonLabel,
} from '../../utils/recurringOrders';
import { showGenericErrorToast } from '../../utils/showGenericErrorToast';
import { BridgeTabKey } from '../BridgeView/BridgeView.constants';
import { RecurringSwapDetailsViewSelectorsIDs } from './RecurringSwapDetailsView.testIds';
import type { RecurringSwapDetailsRouteParams } from './RecurringSwapDetailsView.types';
import {
  SwapBridgeNavigationLocation,
  useSwapBridgeNavigation,
} from '../../hooks/useSwapBridgeNavigation';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { useRampNavigation } from '../../../Ramp/hooks/useRampNavigation';
import { RAMPS_BUY_CUF_SURFACE } from '../../../Ramp/constants/rampsBuyCufTags';

interface RecurringSwapStatusDisplay {
  status: Status;
  label?: string;
}

function getRecurringSwapStatusDisplay(
  swap: RecurringSwap,
): RecurringSwapStatusDisplay {
  if (swap.status === RecurringSwapStatus.Filled) {
    return { status: 'success' };
  }

  if (swap.status === RecurringSwapStatus.Failed) {
    return { status: 'failed' };
  }

  if (swap.status === RecurringSwapStatus.Submitted) {
    return {
      status: 'pending',
      label: strings('bridge.limit.submitted'),
    };
  }

  return {
    status: 'pending',
    label: strings('bridge.recurring.skipped'),
  };
}

function getReason(swap: RecurringSwap): string | undefined {
  if (swap.status === RecurringSwapStatus.Failed) {
    return swap.failureReason;
  }

  if (swap.status === RecurringSwapStatus.Skipped && swap.skipReason) {
    return getRecurringSwapSkipReasonLabel(swap.skipReason);
  }

  return undefined;
}

function RecurringSwapFeesAndTotal({
  chainId,
  txHash,
  sourceToken,
}: {
  chainId: CaipChainId;
  txHash: string;
  sourceToken: TokenAmount;
}) {
  const { item } = useActivityDetailsItem(txHash, chainId);

  if (!item) {
    return null;
  }

  return (
    <>
      <SectionDivider marginVertical={0} />
      <Box testID={RecurringSwapDetailsViewSelectorsIDs.FEES_AND_TOTAL}>
        <ActivityDetailsFeesAndTotal item={item} token={sourceToken} fiatOnly />
      </Box>
    </>
  );
}

type DelegationStatus = 'checking' | 'required' | 'upgrading' | 'hidden';

export function RecurringSwapDelegationButton({
  address,
  chainId,
}: {
  address: string;
  chainId: string | undefined;
}) {
  const { autoUpgradeEIP7702Account, getUpgradeStatus } =
    useAutoUpgradeEIP7702Account({ address, chainId });
  const [delegationStatus, setDelegationStatus] =
    useState<DelegationStatus>('checking');
  const isDelegatingRef = useRef(false);

  useEffect(() => {
    let isActive = true;

    setDelegationStatus('checking');
    getUpgradeStatus()
      .then((upgradeStatus) => {
        if (!isActive) return;

        setDelegationStatus(
          upgradeStatus.isUpgradeRequired ? 'required' : 'hidden',
        );
      })
      .catch(() => {
        if (!isActive) return;

        showGenericErrorToast();
        setDelegationStatus('hidden');
      });

    return () => {
      isActive = false;
    };
  }, [getUpgradeStatus]);

  const handleDelegateAccount = useCallback(async () => {
    if (isDelegatingRef.current) return;

    isDelegatingRef.current = true;
    setDelegationStatus('upgrading');

    try {
      await autoUpgradeEIP7702Account();
      setDelegationStatus('hidden');
    } catch {
      showGenericErrorToast();
      setDelegationStatus('required');
    } finally {
      isDelegatingRef.current = false;
    }
  }, [autoUpgradeEIP7702Account]);

  if (delegationStatus === 'hidden') return null;

  const isLoading =
    delegationStatus === 'checking' || delegationStatus === 'upgrading';

  return (
    <Button
      variant={ButtonVariant.Primary}
      size={ButtonSize.Lg}
      isFullWidth
      isDisabled={isLoading}
      isLoading={isLoading}
      onPress={handleDelegateAccount}
      testID={RecurringSwapDetailsViewSelectorsIDs.DELEGATE_ACCOUNT_BUTTON}
    >
      {strings('bridge.recurring.delegate_your_account')}
    </Button>
  );
}

export function RecurringSwapAgainButton({
  sourceToken,
  destinationToken,
}: {
  sourceToken: BridgeToken;
  destinationToken: BridgeToken;
}) {
  const dispatch = useDispatch();
  const { setSelectedTab, setRenderedTab } = useBridgeSession();

  const { goToSwaps } = useSwapBridgeNavigation({
    sourcePage: 'RecurringSwapDetails',
    sourceToken,
    destToken: destinationToken,
    // TODO: Add a recurring source to MetaMetricsSwapsEventSource in @metamask/bridge-controller.
    location: SwapBridgeNavigationLocation.TransactionDetails,
  });

  const handleSwapAgain = useCallback(() => {
    setSelectedTab(BridgeTabKey.Market);
    setRenderedTab(BridgeTabKey.Market);
    goToSwaps(undefined, undefined, undefined, true);
  }, [setRenderedTab, setSelectedTab, goToSwaps]);

  return (
    <ActivityDetailsDoItAgainButton
      label={strings('activity_details.swap_again')}
      onPress={handleSwapAgain}
    />
  );
}

function RecurringSwapDetailsView() {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const { goToBuy } = useRampNavigation();
  const {
    order,
    swap,
    showAddFundsCta = false,
  } = useParams<RecurringSwapDetailsRouteParams>();
  const { sourceToken, destinationToken } = getRecurringOrderTokens(order);
  const sourceAssetId = order.src.asset.assetId;
  const chainId = isCaipAssetType(sourceAssetId)
    ? parseCaipAssetType(sourceAssetId).chainId
    : undefined;
  const displayChainId = chainId ?? sourceAssetId;
  const networkName = useActivityNetworkName(displayChainId);
  const hasZeroAmounts = swap.status !== RecurringSwapStatus.Filled;
  const statusDisplay = getRecurringSwapStatusDisplay(swap);
  const sourceTokenAmount: TokenAmount = {
    amount: hasZeroAmounts ? '0' : swap.src.amount,
    decimals: sourceToken.decimals,
    symbol: sourceToken.symbol,
    assetId: order.src.asset.assetId,
    direction: 'out',
  };
  const destinationTokenAmount: TokenAmount = {
    amount: hasZeroAmounts ? '0' : swap.dest.amount,
    decimals: destinationToken.decimals,
    symbol: destinationToken.symbol,
    assetId: order.dest.asset.assetId,
    direction: 'in',
  };
  const executionTimestamp = Date.parse(
    swap.timingData.executedAt ?? swap.timingData.scheduledAt,
  );
  const accountAddress = isCaipAccountId(order.account)
    ? parseCaipAccountId(order.account).address
    : order.account;
  const reason = getReason(swap);
  const shouldOfferDelegation =
    swap.status === RecurringSwapStatus.Skipped &&
    swap.skipReason === 'needs_smart_account';
  const shouldOfferSwapAgain =
    swap.status === RecurringSwapStatus.Failed && Boolean(swap.txHash);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleAddFunds = useCallback(() => {
    goToBuy(
      { assetId: sourceAssetId },
      { surface: RAMPS_BUY_CUF_SURFACE.RECURRING_SWAPS },
    ).catch(() => {
      showGenericErrorToast();
    });
  }, [goToBuy, sourceAssetId]);

  return (
    <View
      style={tw.style('flex-1 bg-default')}
      testID={RecurringSwapDetailsViewSelectorsIDs.SCREEN}
    >
      <Box className="flex-1 bg-default">
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          title={strings('bridge.recurring.swap_details_title', {
            source: sourceToken.symbol,
            dest: destinationToken.symbol,
          })}
          onBack={handleBack}
          backButtonProps={{
            testID: RecurringSwapDetailsViewSelectorsIDs.BACK_BUTTON,
          }}
        />
        <ScrollView
          style={tw.style('flex-1')}
          contentContainerStyle={[
            tw.style('grow px-4 pt-4'),
            { paddingBottom: bottomInset + 16 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <ActivityDetailsTemplateFrame
            hero={
              <ActivityDetailsDualAmountHeader
                sentToken={sourceTokenAmount}
                receivedToken={destinationTokenAmount}
              />
            }
            metadata={
              <>
                <ActivityDetailSection>
                  <ActivityDetailRow
                    label={strings('activity_details.status')}
                    value={
                      <ActivityDetailsStatus
                        status={statusDisplay.status}
                        label={statusDisplay.label}
                      />
                    }
                    testID={RecurringSwapDetailsViewSelectorsIDs.STATUS_ROW}
                  />
                  <ActivityDetailRow
                    label={strings('bridge.recurring.reason')}
                    value={reason}
                    testID={RecurringSwapDetailsViewSelectorsIDs.REASON_ROW}
                  />
                  <ActivityDetailRow
                    label={strings('activity_details.date')}
                    value={formatTimestampToDateTime(executionTimestamp)}
                    testID={RecurringSwapDetailsViewSelectorsIDs.DATE_ROW}
                  />
                  <ActivityDetailRow
                    label={strings('activity_details.account')}
                    value={
                      <ActivityDetailsAccountValue
                        address={accountAddress}
                        chainId={displayChainId}
                      />
                    }
                    testID={RecurringSwapDetailsViewSelectorsIDs.ACCOUNT_ROW}
                  />
                  <ActivityDetailRow
                    label={strings('activity_details.network')}
                    value={
                      <ActivityDetailsNetworkValue
                        chainId={displayChainId}
                        name={networkName}
                      />
                    }
                    testID={RecurringSwapDetailsViewSelectorsIDs.NETWORK_ROW}
                  />
                  <ActivityDetailRow
                    label={strings('activity_details.transaction_id')}
                    value={
                      swap.txHash ? (
                        <ActivityDetailsTransactionId hash={swap.txHash} />
                      ) : undefined
                    }
                    testID={
                      RecurringSwapDetailsViewSelectorsIDs.TRANSACTION_ID_ROW
                    }
                  />
                </ActivityDetailSection>
                {swap.txHash && chainId ? (
                  <RecurringSwapFeesAndTotal
                    chainId={chainId}
                    txHash={swap.txHash}
                    sourceToken={sourceTokenAmount}
                  />
                ) : null}
              </>
            }
            footer={
              swap.txHash ? (
                <>
                  {chainId ? (
                    <ActivityDetailsBlockExplorerButton
                      chainId={chainId}
                      hash={swap.txHash}
                    />
                  ) : null}
                  {shouldOfferSwapAgain ? (
                    <RecurringSwapAgainButton
                      sourceToken={sourceToken}
                      destinationToken={destinationToken}
                    />
                  ) : null}
                </>
              ) : shouldOfferDelegation ? (
                <RecurringSwapDelegationButton
                  address={accountAddress}
                  chainId={chainId}
                />
              ) : showAddFundsCta ? (
                <Button
                  variant={ButtonVariant.Primary}
                  size={ButtonSize.Lg}
                  isFullWidth
                  onPress={handleAddFunds}
                >
                  {strings('wallet.add_funds')}
                </Button>
              ) : null
            }
          />
        </ScrollView>
      </Box>
    </View>
  );
}

export default RecurringSwapDetailsView;
