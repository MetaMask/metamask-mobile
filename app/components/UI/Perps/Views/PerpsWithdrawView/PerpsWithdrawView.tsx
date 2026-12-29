import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { PerpsWithdrawViewSelectorsIDs } from '../../Perps.testIds';
import { AnimatedAmountDisplay } from '../../../../../component-library/components-temp/AnimatedAmountDisplay';
import { strings } from '../../../../../../locales/i18n';
import KeyValueRow from '../../../../../component-library/components-temp/KeyValueRow';
import Engine from '../../../../../core/Engine';
import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';
import Logger from '../../../../../util/Logger';
import { ensureError } from '../../../../../util/errorUtils';
import Keypad from '../../../../Base/Keypad';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import PerpsBottomSheetTooltip from '../../components/PerpsBottomSheetTooltip';
import { PerpsTooltipContentKey } from '../../components/PerpsBottomSheetTooltip/PerpsBottomSheetTooltip.types';
import {
  PERPS_CONSTANTS,
  USDC_DECIMALS,
  USDC_SYMBOL,
  USDC_TOKEN_ICON_URL,
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import {
  usePerpsMeasurement,
  usePerpsNetwork,
  usePerpsWithdrawQuote,
} from '../../hooks';
import { TraceName } from '../../../../../util/trace';
import { usePerpsLiveAccount } from '../../hooks/stream';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { usePerpsLighterAvailable } from '../../hooks/usePerpsLighterAvailable';
import { useWithdrawValidation } from '../../hooks/useWithdrawValidation';
import {
  formatPerpsFiat,
  parseCurrencyString,
  truncateToTwoDecimals,
} from '../../utils/formatUtils';

import { parseCaipChainId } from '@metamask/utils';
import { toHex } from '@metamask/controller-utils';
import { AvatarSize } from '../../../../../component-library/components/Avatars/Avatar/Avatar.types';
import AvatarToken from '../../../../../component-library/components/Avatars/Avatar/variants/AvatarToken';
import Badge, {
  BadgeVariant,
} from '../../../../../component-library/components/Badges/Badge';
import BadgeWrapper from '../../../../../component-library/components/Badges/BadgeWrapper';
import { BadgePosition } from '../../../../../component-library/components/Badges/BadgeWrapper/BadgeWrapper.types';
import { NetworkBadgeSource } from '../../../../UI/AssetOverview/Balance/Balance';
import usePerpsToasts from '../../hooks/usePerpsToasts';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';
import {
  selectPerpsDefaultProvider,
  selectPerpsProvider,
} from '../../selectors/perpsController';
import { PROVIDER_CONFIG } from '../../constants/perpsConfig';
import { resolveDepositOrderProvider } from '../../utils/prewarmedDepositOrder';

// Constants
const MAX_INPUT_LENGTH = 20;

const PerpsWithdrawView: React.FC = () => {
  const isBrandRefresh = useSelector(selectPerpsBrandRefreshEnabled) === true;
  const activeProvider = useSelector(selectPerpsProvider);
  const defaultProvider = useSelector(selectPerpsDefaultProvider);
  const isLighterAvailable = usePerpsLighterAvailable();
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();

  // State
  const [withdrawAmount, setWithdrawAmount] = useState<string>(''); // Start with empty string for keypad
  const [isSubmittingTx, setIsSubmittingTx] = useState(false);
  const [selectedTooltip, setSelectedTooltip] =
    useState<PerpsTooltipContentKey | null>(null);
  const [isInputFocused, setIsInputFocused] = useState(true); // Start with keypad open
  const [showPercentageButtons, setShowPercentageButtons] = useState(true); // Show percentage buttons initially
  const [withdrawAmountDetailed, setWithdrawAmountDetailed] =
    useState<string>('');

  // Hooks
  const { showToast, PerpsToastOptions } = usePerpsToasts();
  // One venue for the balance, limits, route and submission.
  const resolvedProvider = resolveDepositOrderProvider(
    activeProvider,
    defaultProvider,
    isLighterAvailable,
  );
  const providerId: PerpsProviderType | undefined =
    resolvedProvider === PROVIDER_CONFIG.DefaultProvider ||
    resolvedProvider === PROVIDER_CONFIG.LighterProvider
      ? resolvedProvider
      : undefined;
  const { account, isInitialLoading: isAccountLoading } = usePerpsLiveAccount({
    providerId,
  });

  const perpsNetwork = usePerpsNetwork();
  const isTestnet = perpsNetwork === 'testnet';

  // Truncate to 2 decimals so the user can withdraw exactly what they see.
  const withdrawableBalance = useMemo(() => {
    if (account?.withdrawableBalance === undefined) return undefined;
    return truncateToTwoDecimals(
      parseCurrencyString(account.withdrawableBalance),
    );
  }, [account?.withdrawableBalance]);

  const formattedBalance = useMemo(
    () => formatPerpsFiat(withdrawableBalance),
    [withdrawableBalance],
  );

  const hasPositiveBalance =
    withdrawableBalance !== undefined && withdrawableBalance > 0;

  // Get withdrawal validation
  const {
    hasAmount,
    isBelowMinimum,
    hasInsufficientBalance,
    getMinimumAmount,
    withdrawalRoute,
    isLoadingRoute,
  } = useWithdrawValidation({
    withdrawAmount: withdrawAmountDetailed,
    providerId,
  });
  const destinationChainId = withdrawalRoute
    ? toHex(Number(parseCaipChainId(withdrawalRoute.chainId).reference))
    : undefined;
  const isRouteUnavailable = !isLoadingRoute && !withdrawalRoute;

  // Check if inputs are valid
  const hasValidInputs =
    Boolean(withdrawalRoute) &&
    hasAmount &&
    !isBelowMinimum &&
    !hasInsufficientBalance &&
    hasPositiveBalance;

  // Get withdrawal quote
  const { formattedQuoteData, networkFeeAmount } = usePerpsWithdrawQuote({
    amount: withdrawAmountDetailed,
    withdrawalRoute,
  });

  // Calculate destination amount (for now, same as withdrawal amount minus fees).
  // Uses the numeric fee: the display string is localized and grouped.
  const destAmount = useMemo(() => {
    if (!withdrawalRoute || !withdrawAmountDetailed) return '';
    const amount = parseFloat(withdrawAmountDetailed) || 0;
    const result = Math.max(0, amount - networkFeeAmount);
    return result.toFixed(2);
  }, [withdrawalRoute, withdrawAmountDetailed, networkFeeAmount]);

  // Performance tracking: Measure withdrawal screen load time until core data is ready
  usePerpsMeasurement({
    traceName: TraceName.PerpsWithdrawView,
    conditions: [
      !!account?.withdrawableBalance,
      withdrawableBalance !== undefined,
    ],
  });

  // Track withdrawal input screen viewed - declarative (main's consolidated event)
  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
        PERPS_EVENT_VALUE.SCREEN_TYPE.WITHDRAWAL,
      [PERPS_EVENT_PROPERTY.SOURCE]: PERPS_EVENT_VALUE.SOURCE.WITHDRAW_BUTTON,
    },
  });

  const { track } = usePerpsEventTracking();
  // Before the account loads, validation compares against a zero balance; the
  // event latches, so judging then would record `withdrawable` as 0.
  const isWithdrawBlocked =
    !isAccountLoading && Boolean(hasAmount) && hasInsufficientBalance;
  const wasWithdrawBlockedRef = useRef(false);
  useEffect(() => {
    if (isWithdrawBlocked && !wasWithdrawBlockedRef.current) {
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE
            .WITHDRAW_BLOCKED_INSUFFICIENT_WITHDRAWABLE,
        [PERPS_EVENT_PROPERTY.REQUESTED]: Number.parseFloat(
          withdrawAmountDetailed,
        ),
        [PERPS_EVENT_PROPERTY.WITHDRAWABLE]: withdrawableBalance,
      });
    }
    wasWithdrawBlockedRef.current = isWithdrawBlocked;
  }, [isWithdrawBlocked, track, withdrawAmountDetailed, withdrawableBalance]);

  const handleKeypadChange = useCallback(
    ({ value }: { value: string; valueAsNumber: number }) => {
      // Limit total length
      if (value.length > MAX_INPUT_LENGTH) return;

      // Preserve trailing zeros by storing the raw string value
      setWithdrawAmount(value);
      setWithdrawAmountDetailed(value);
      // Hide percentage buttons when user types a value > 0
      const numValue = parseFloat(value) || 0;
      if (numValue > 0) {
        setShowPercentageButtons(false);
      } else {
        setShowPercentageButtons(true);
      }
    },
    [],
  );

  const handleAmountPress = useCallback(() => {
    setIsInputFocused(true);
  }, []);

  const handlePercentagePress = useCallback(
    (percentage: number) => {
      if (!hasPositiveBalance) return;

      const amount = withdrawableBalance * percentage;
      // Format to 2 or 6 decimal places for USDC
      let formattedAmount = '0';
      if (amount < 0.01) {
        formattedAmount = amount.toFixed(6);
      } else {
        formattedAmount = amount.toFixed(2);
      }
      setWithdrawAmount(formattedAmount);
      setWithdrawAmountDetailed(amount.toFixed(6));

      // Hide percentage buttons after selection and show withdrawal button
      if (amount > 0) {
        setShowPercentageButtons(false);
      }

      // Log for debugging
      DevLogger.log(
        `Percentage selected: ${
          percentage * 100
        }%, Amount: ${formattedAmount}, Withdrawable Balance: ${withdrawableBalance}`,
      );
    },
    [withdrawableBalance, hasPositiveBalance],
  );

  const handleMaxPress = useCallback(() => {
    handlePercentagePress(1);
  }, [handlePercentagePress]);

  const handleContinue = useCallback(async () => {
    if (!withdrawalRoute || !hasValidInputs || isSubmittingTx) return;

    setIsSubmittingTx(true);

    // Show processing toast immediately
    showToast(
      PerpsToastOptions.accountManagement.withdrawal.withdrawalInProgress,
    );

    // Navigate back immediately to close the withdrawal screen
    navigation.goBack();

    const { assetId, chainId } = withdrawalRoute;
    const withdrawalProviderId = withdrawalRoute.providerId ?? providerId;

    try {
      // Execute withdrawal directly using controller
      const controller = Engine.context.PerpsController;

      DevLogger.log('Initiating withdrawal with params:', {
        amount: withdrawAmountDetailed,
        assetId,
        chainId,
      });

      const result = await controller.withdraw({
        amount: withdrawAmountDetailed,
        assetId,
        ...(withdrawalProviderId && { providerId: withdrawalProviderId }),
      });

      if (result.success) {
        DevLogger.log('Withdrawal successful');
      } else {
        DevLogger.log('Withdrawal failed:', result.error);
      }
      // Success/error toast will be shown by usePerpsWithdrawStatus hook
    } catch (error) {
      Logger.error(ensureError(error, 'PerpsWithdrawView.handleWithdraw'), {
        tags: {
          feature: PERPS_CONSTANTS.FeatureName,
          component: 'PerpsWithdrawView',
          action: 'financial_withdrawal',
          operation: 'financial_operations',
        },
        context: {
          name: 'PerpsWithdrawView',
          data: {
            amount: withdrawAmountDetailed,
            assetId,
            chainId,
            isTestnet,
            rawError:
              error instanceof Error
                ? undefined
                : error === undefined
                  ? 'undefined'
                  : String(error),
          },
        },
      });

      DevLogger.log('Error preparing withdrawal:', error);
    } finally {
      setIsSubmittingTx(false);
    }
  }, [
    hasValidInputs,
    isSubmittingTx,
    showToast,
    PerpsToastOptions.accountManagement.withdrawal.withdrawalInProgress,
    navigation,
    withdrawalRoute,
    isTestnet,
    providerId,
    withdrawAmountDetailed,
  ]);

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const formatDisplayAmount = useMemo(() => {
    if (!withdrawAmount || withdrawAmount === '0') {
      return '$0';
    }
    // Show full decimals when keypad is active, formatted when not
    if (isInputFocused) {
      return `$${withdrawAmount}`;
    }
    return formatPerpsFiat(withdrawAmount);
  }, [withdrawAmount, isInputFocused]);

  const formatReceiveAmount = useMemo(() => {
    if (!destAmount) return '-';
    const amount = parseFloat(destAmount);
    if (isNaN(amount) || amount === 0) return '-';
    return formatPerpsFiat(destAmount);
  }, [destAmount]);

  // Tooltip handlers
  const handleTooltipPress = useCallback(
    (contentKey: PerpsTooltipContentKey) => {
      setSelectedTooltip(contentKey);
    },
    [],
  );

  const handleTooltipClose = useCallback(() => {
    setSelectedTooltip(null);
  }, []);

  return (
    <SafeAreaView style={tw.style('flex-1 bg-default')}>
      <Box className="flex-1 bg-default">
        {/* Header */}
        <HeaderStandardGlass
          isGlass={isBrandRefresh}
          isFloating={false}
          title={strings('perps.withdrawal.title')}
          onBack={handleBack}
          backButtonProps={{
            testID: PerpsWithdrawViewSelectorsIDs.BACK_BUTTON,
          }}
        />

        {/* Amount Display */}
        <Pressable onPress={handleAmountPress}>
          <Box alignItems={BoxAlignItems.Center} className="px-4 py-12">
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              marginBottom={2}
            >
              <AnimatedAmountDisplay
                cursor={{
                  testID: 'cursor',
                  style: tw.style('w-0.5 h-14 bg-text-default ml-1'),
                }}
                style={tw.style(
                  'text-[54px] leading-[70px] font-medium mb-2 text-default',
                  withdrawAmount === '0' && 'text-alternative',
                )}
                value={formatDisplayAmount}
              />
            </Box>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              testID={PerpsWithdrawViewSelectorsIDs.AVAILABLE_BALANCE_TEXT}
            >
              {strings('perps.withdrawal.available_balance', {
                amount: formattedBalance,
              })}
            </Text>
          </Box>
        </Pressable>

        {/* Receive Section */}
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.Between}
          alignItems={BoxAlignItems.Center}
          className="px-5 py-2"
        >
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            className="gap-2"
          >
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('perps.withdrawal.receive')}
            </Text>
            <Pressable
              onPress={() =>
                handleTooltipPress('receive' as PerpsTooltipContentKey)
              }
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Icon
                name={IconName.Info}
                size={IconSize.Md}
                color={IconColor.IconAlternative}
              />
            </Pressable>
          </Box>
          {destinationChainId && (
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="gap-2"
            >
              <BadgeWrapper
                badgePosition={BadgePosition.BottomRight}
                badgeElement={
                  <Badge
                    variant={BadgeVariant.Network}
                    imageSource={NetworkBadgeSource(destinationChainId)}
                  />
                }
              >
                <AvatarToken
                  name={USDC_SYMBOL}
                  // hardcoding usdc token image url until we support other withdrawal token types
                  imageSource={{ uri: USDC_TOKEN_ICON_URL }}
                  size={AvatarSize.Sm}
                />
              </BadgeWrapper>
              <Text variant={TextVariant.BodyMd}>{USDC_SYMBOL}</Text>
            </Box>
          )}
        </Box>

        {/* Provider Fee */}
        <Box className="px-5 py-2">
          <KeyValueRow
            field={{
              label: (
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  className="gap-2"
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    {strings('perps.withdrawal.provider_fee')}
                  </Text>
                  <Pressable
                    onPress={() => handleTooltipPress('withdrawal_fees')}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Icon
                      name={IconName.Info}
                      size={IconSize.Md}
                      color={IconColor.IconAlternative}
                    />
                  </Pressable>
                </Box>
              ),
            }}
            value={{
              label: (
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                  testID={PerpsWithdrawViewSelectorsIDs.FEE_VALUE}
                >
                  {withdrawalRoute
                    ? formattedQuoteData.networkFee
                    : formatPerpsFiat(undefined)}
                </Text>
              ),
            }}
          />
        </Box>

        {/* Estimated Time */}
        <Box className="px-5 py-2">
          <KeyValueRow
            field={{
              label: (
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  className="gap-2"
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    {strings('perps.withdrawal.estimated_time')}
                  </Text>
                </Box>
              ),
            }}
            value={{
              label: (
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.TextAlternative}
                  testID={PerpsWithdrawViewSelectorsIDs.TIME_VALUE}
                >
                  {withdrawalRoute && formattedQuoteData.estimatedTime}
                </Text>
              ),
            }}
          />
        </Box>

        {/* You'll Receive */}
        <Box className="px-5 py-2">
          <KeyValueRow
            field={{
              label: (
                <Text variant={TextVariant.BodyMd}>
                  {strings('perps.withdrawal.you_will_receive')}
                </Text>
              ),
            }}
            value={{
              label: (
                <Text
                  variant={TextVariant.BodyMd}
                  testID={PerpsWithdrawViewSelectorsIDs.RECEIVE_VALUE}
                >
                  {formatReceiveAmount}
                </Text>
              ),
            }}
          />
        </Box>

        {/* Spacer to push content to bottom */}
        <Box className="flex-1" />

        {/* Bottom Section - Always at bottom */}
        <Box className="px-4 pb-6">
          {/* Error Message - Always present, visibility controlled */}
          <Box className="mb-4">
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.ErrorDefault}
              style={tw.style(
                'text-center',
                // Control visibility - opacity 0 when no error
                !(
                  isRouteUnavailable ||
                  (isBelowMinimum && hasAmount) ||
                  (hasInsufficientBalance && hasAmount)
                ) && 'opacity-0',
              )}
            >
              {isRouteUnavailable
                ? strings('perps.withdrawal.route_unavailable')
                : hasInsufficientBalance
                  ? strings('perps.withdrawal.insufficient_funds')
                  : strings('perps.withdrawal.minimum_amount_error', {
                      amount: getMinimumAmount(),
                    })}
            </Text>
          </Box>
          {/* Dynamic action row - either percentage buttons or withdrawal button */}
          <Box className="mb-4">
            {showPercentageButtons && isInputFocused ? (
              /* Show percentage buttons */
              <Box className="flex-row justify-between gap-2 pt-1">
                <Pressable
                  style={({ pressed }) =>
                    tw.style(
                      'flex-1 h-11 rounded-lg justify-center items-center',
                      pressed ? 'bg-pressed' : 'bg-muted',
                    )
                  }
                  onPress={() => handlePercentagePress(0.1)}
                  disabled={!hasPositiveBalance}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    style={tw.style(!hasPositiveBalance && 'text-disabled')}
                  >
                    10%
                  </Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) =>
                    tw.style(
                      'flex-1 h-11 rounded-lg justify-center items-center',
                      pressed ? 'bg-pressed' : 'bg-muted',
                    )
                  }
                  onPress={() => handlePercentagePress(0.25)}
                  disabled={!hasPositiveBalance}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    style={tw.style(!hasPositiveBalance && 'text-disabled')}
                  >
                    25%
                  </Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) =>
                    tw.style(
                      'flex-1 h-11 rounded-lg justify-center items-center',
                      pressed ? 'bg-pressed' : 'bg-muted',
                    )
                  }
                  onPress={() => handlePercentagePress(0.5)}
                  disabled={!hasPositiveBalance}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    style={tw.style(!hasPositiveBalance && 'text-disabled')}
                  >
                    50%
                  </Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) =>
                    tw.style(
                      'flex-1 h-11 rounded-lg justify-center items-center',
                      pressed ? 'bg-pressed' : 'bg-muted',
                    )
                  }
                  onPress={handleMaxPress}
                  disabled={!hasPositiveBalance}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    style={tw.style(!hasPositiveBalance && 'text-disabled')}
                  >
                    Max
                  </Text>
                </Pressable>
              </Box>
            ) : (
              <Button
                variant={ButtonVariant.Primary}
                size={ButtonSize.Lg}
                onPress={handleContinue}
                isLoading={isSubmittingTx}
                isDisabled={!hasValidInputs || isSubmittingTx}
                testID={PerpsWithdrawViewSelectorsIDs.CONTINUE_BUTTON}
                isFullWidth
              >
                {strings('perps.withdrawal.withdraw')}
              </Button>
            )}
          </Box>

          {/* Numeric Keypad - Always visible */}
          {isInputFocused && (
            <Keypad
              value={withdrawAmount}
              onChange={handleKeypadChange}
              currency={USDC_SYMBOL}
              decimals={USDC_DECIMALS}
            />
          )}
        </Box>
      </Box>

      {/* Tooltip Bottom Sheet */}
      {selectedTooltip && (
        <PerpsBottomSheetTooltip
          isVisible
          onClose={handleTooltipClose}
          contentKey={selectedTooltip}
          testID={PerpsWithdrawViewSelectorsIDs.BOTTOM_SHEET_TOOLTIP}
          key={selectedTooltip}
        />
      )}
    </SafeAreaView>
  );
};

export default PerpsWithdrawView;
