import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ActivityIndicator, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  useSafeAreaInsets,
  SafeAreaView,
} from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import {
  Box,
  Text,
  TextVariant,
  Icon,
  IconName,
  IconSize,
  IconColor,
  Button,
  ButtonVariant,
  ButtonSize,
} from '@metamask/design-system-react-native';
import {
  useCardHeaderHandlers,
  type CardHeaderMode,
} from '../../hooks/useCardHeaderHandlers';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSelector } from 'react-redux';
import { useTheme } from '../../../../../util/theme';
import { strings } from '../../../../../../locales/i18n';
import { selectSelectedInternalAccount } from '../../../../../selectors/accountsController';
import { selectAvatarAccountType } from '../../../../../selectors/settings';
import {
  selectCardHomeDataStatus,
  selectIsCardStateResolved,
} from '../../../../../selectors/cardController';
import { useAccountGroupName } from '../../../../hooks/multichainAccounts/useAccountGroupName';
import { CardFundingToken } from '../../types';
import useSpendingLimit from '../../hooks/useSpendingLimit';
import { useCardHomeData } from '../../hooks/useCardHomeData';
import useSpendingLimitData from '../../hooks/useSpendingLimitData';
import { buildTokenIconUrl } from '../../util/buildTokenIconUrl';
import { mapCaipChainIdToChainName } from '../../util/mapCaipChainIdToChainName';
import { LINEA_CAIP_CHAIN_ID } from '../../util/buildTokenList';
import { CardEntryPoint, CardFlow, CardScreens } from '../../util/metrics';
import AccountRow from './components/AccountRow';
import TokenRow from './components/TokenRow';
import SpendAndEarnPromoCard from './components/SpendAndEarnPromoCard';
import { SpendingLimitSelectors } from './SpendingLimit.testIds';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

const ONBOARDING_LOAD_TIMEOUT_MS = 30_000;

interface SpendingLimitRouteParams {
  flow?: 'manage' | 'enable' | 'onboarding' | 'enable_card';
  selectedToken?: CardFundingToken;
}

interface SpendingLimitProps {
  route?: {
    params?: SpendingLimitRouteParams;
  };
}

/**
 * SpendingLimit Screen
 *
 * Allows users to select a token and set spending limits for their card.
 * Supports three flows: onboarding, enable, and manage.
 */
const SpendingLimit: React.FC<SpendingLimitProps> = ({ route }) => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const navigation = useNavigation<AppNavigationProp>();
  const theme = useTheme();
  const tw = useTailwind();
  const selectedAccount = useSelector(selectSelectedInternalAccount);
  const avatarAccountType = useSelector(selectAvatarAccountType);
  const accountGroupName = useAccountGroupName();
  const isCardStateResolved = useSelector(selectIsCardStateResolved);
  const cardHomeDataStatus = useSelector(selectCardHomeDataStatus);

  const flow = route?.params?.flow || 'manage';
  const isOnboardingFlow = flow === 'onboarding';
  // Onboarding flow: linear sign-up, exit resets the stack to Card Home.
  // Other flows: standard back navigation.
  const headerMode: CardHeaderMode = isOnboardingFlow
    ? 'close-reset-home'
    : 'back';
  const headerHandlers = useCardHeaderHandlers(headerMode);
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const selectedTokenFromRoute = route?.params?.selectedToken;
  const {
    primaryToken,
    availableTokens: homeAvailableTokens,
    data: cardHomeData,
    refetch: refetchCardHomeData,
  } = useCardHomeData();
  const {
    availableTokens: hookAvailableTokens,
    delegationSettings: hookDelegationSettings,
    error: hookError,
    fetchData: fetchHookData,
  } = useSpendingLimitData();

  const [loadTimedOut, setLoadTimedOut] = useState(false);
  const [fallbackStatus, setFallbackStatus] = useState<
    'idle' | 'pending' | 'settled'
  >('idle');
  const isMountedRef = useRef(true);
  const fallbackRequestIdRef = useRef(0);

  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  const homeDelegationSettings = cardHomeData?.delegationSettings ?? null;
  const cardHomeSettled =
    cardHomeDataStatus === 'success' || cardHomeDataStatus === 'error';
  // Card home data is only trusted once its fetch settles, so a stale pre-auth
  // payload cannot be mistaken for the authenticated one.
  const hasDelegationSettings =
    (cardHomeSettled && homeDelegationSettings !== null) ||
    hookDelegationSettings !== null;
  const needsFallbackFetch =
    homeDelegationSettings === null && (cardHomeSettled || isCardStateResolved);

  const runFallbackFetch = useCallback(() => {
    const requestId = ++fallbackRequestIdRef.current;
    setFallbackStatus('pending');
    fetchHookData()
      .catch(() => undefined)
      .finally(() => {
        if (
          isMountedRef.current &&
          fallbackRequestIdRef.current === requestId
        ) {
          setFallbackStatus('settled');
        }
      });
  }, [fetchHookData]);

  // Fallback only after card home settles without delegation settings.
  // Idle guard keeps this from re-firing when fetchHookData identity changes.
  useEffect(() => {
    if (!isOnboardingFlow) return;
    if (!needsFallbackFetch) return;
    if (fallbackStatus !== 'idle') return;
    runFallbackFetch();
  }, [isOnboardingFlow, needsFallbackFetch, fallbackStatus, runFallbackFetch]);

  const allTokens =
    homeAvailableTokens.length > 0
      ? homeAvailableTokens
      : isOnboardingFlow
        ? hookAvailableTokens
        : [];
  const delegationSettings =
    homeDelegationSettings ??
    (isOnboardingFlow ? hookDelegationSettings : null);

  // Waiting while card home is unsettled, or while the fallback it triggers runs.
  const isLoadInFlight =
    isOnboardingFlow &&
    !hasDelegationSettings &&
    (!needsFallbackFetch || fallbackStatus !== 'settled');

  // loadTimedOut is in the deps so Retry can start a fresh timer, but a fired
  // timeout must not schedule another one or the error UI would unlatch.
  useEffect(() => {
    if (!isLoadInFlight) {
      setLoadTimedOut(false);
      return;
    }
    if (loadTimedOut) return;
    const timer = setTimeout(() => {
      setLoadTimedOut(true);
    }, ONBOARDING_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isLoadInFlight, loadTimedOut]);

  const isOnboardingError =
    isOnboardingFlow &&
    !hasDelegationSettings &&
    (loadTimedOut ||
      Boolean(hookError) ||
      (needsFallbackFetch && fallbackStatus === 'settled'));
  const isOnboardingPending = isLoadInFlight && !isOnboardingError;

  const handleRetry = useCallback(() => {
    fallbackRequestIdRef.current += 1;
    setLoadTimedOut(false);
    setFallbackStatus('idle');
    void refetchCardHomeData();
  }, [refetchCardHomeData]);

  const {
    selectedToken,
    limitType,
    customLimit,
    isLoading,
    handleAccountSelect,
    handleOtherSelect,
    handleLimitSelect,
    submit,
    cancel,
    skip,
    isValid,
    isMoneyAccountSource,
    isMoneyAccountLocked,
    canShowMoneyAccountCta,
    selectMoneyAccountAsSource,
    moneyAccountApyPercent,
    shouldBlockNavigation,
  } = useSpendingLimit({
    flow,
    initialToken: selectedTokenFromRoute,
    priorityToken: primaryToken,
    allTokens,
    delegationSettings,
    routeParams: route?.params as Record<string, unknown> | undefined,
  });

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (!shouldBlockNavigation()) return;
      e.preventDefault();
    });
    return unsubscribe;
  }, [navigation, shouldBlockNavigation]);

  const tokenLabel = useMemo(() => {
    if (!selectedToken) return '';
    const chainId = selectedToken.caipChainId ?? LINEA_CAIP_CHAIN_ID;
    const networkName = mapCaipChainIdToChainName(chainId);
    return `${selectedToken.symbol} on ${networkName}`;
  }, [selectedToken]);

  const tokenIconUrl = useMemo(() => {
    if (!selectedToken) return null;
    const address = selectedToken.address ?? selectedToken.stagingTokenAddress;
    if (!address) return null;
    const chainId = selectedToken.caipChainId ?? LINEA_CAIP_CHAIN_ID;
    return buildTokenIconUrl(chainId, address);
  }, [selectedToken]);

  const spendingLimitLabel = useMemo(() => {
    if (limitType === 'full') {
      return strings('card.card_spending_limit.full_access_title');
    }
    return customLimit || '0';
  }, [limitType, customLimit]);

  if (isOnboardingPending) {
    return (
      <SafeAreaView
        style={tw.style('flex-1 bg-background-default')}
        edges={['bottom']}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          className="bg-background-default"
          {...headerHandlers}
        />
        <Box className="flex-1 items-center justify-center px-4">
          <ActivityIndicator
            testID={SpendingLimitSelectors.LOADING_INDICATOR}
            size="large"
            color={theme.colors.primary.default}
          />
          <Text
            variant={TextVariant.BodyMd}
            className="mt-4 text-center text-text-alternative"
          >
            {strings('card.card_spending_limit.loading')}
          </Text>
        </Box>
      </SafeAreaView>
    );
  }

  if (isOnboardingError) {
    return (
      <SafeAreaView
        style={tw.style('flex-1 bg-background-default')}
        edges={['bottom']}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          className="bg-background-default"
          {...headerHandlers}
        />
        <Box
          className="flex-1 items-center justify-center px-4"
          testID={SpendingLimitSelectors.ERROR_CONTAINER}
        >
          <Icon
            name={IconName.Danger}
            size={IconSize.Xl}
            color={IconColor.ErrorDefault}
          />
          <Text
            variant={TextVariant.BodyMd}
            className="mb-6 mt-4 text-center text-text-alternative"
          >
            {strings('card.card_spending_limit.load_error')}
          </Text>
          <Box className="w-full gap-3">
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Md}
              onPress={handleRetry}
              isFullWidth
              testID={SpendingLimitSelectors.RETRY_BUTTON}
            >
              {strings('card.card_spending_limit.retry')}
            </Button>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              onPress={skip}
              isFullWidth
            >
              {strings('card.card_spending_limit.skip')}
            </Button>
          </Box>
        </Box>
      </SafeAreaView>
    );
  }

  return (
    <Box className="flex-1 bg-background-default">
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        className="bg-background-default"
        {...headerHandlers}
      />
      <KeyboardAwareScrollView
        style={tw.style('flex-1 px-4')}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        enableOnAndroid
        enableAutomaticScroll
        contentContainerStyle={[
          tw.style('flex-grow'),
          { paddingBottom: bottomInset + 16 },
        ]}
      >
        {/* Header copy */}
        <Box className="mb-6">
          <Text
            variant={TextVariant.HeadingLg}
            className="py-4 text-text-default"
          >
            {strings('card.card_spending_limit.setup_title')}
          </Text>
          <Text variant={TextVariant.BodyMd} className="text-text-alternative">
            {strings('card.card_spending_limit.setup_description')}
          </Text>
        </Box>

        {/* Settings card */}
        <Box className="mb-6 overflow-hidden rounded-2xl bg-background-muted">
          <AccountRow
            isMoneyAccountLocked={isMoneyAccountLocked}
            isMoneyAccountSource={isMoneyAccountSource}
            selectedAccount={selectedAccount ?? null}
            avatarAccountType={avatarAccountType}
            accountGroupName={accountGroupName ?? null}
            onPress={handleAccountSelect}
          />
          <TokenRow
            isMoneyAccountLocked={isMoneyAccountLocked}
            isMoneyAccountSource={isMoneyAccountSource}
            selectedToken={selectedToken}
            tokenIconUrl={tokenIconUrl}
            tokenLabel={tokenLabel}
            onPress={handleOtherSelect}
          />

          {/* Money Account delegations always use full access. */}
          {!isMoneyAccountSource && !isMoneyAccountLocked && (
            <TouchableOpacity
              onPress={handleLimitSelect}
              activeOpacity={0.7}
              testID={SpendingLimitSelectors.SPENDING_LIMIT_ROW}
            >
              <Box className="flex-row items-center p-4">
                <Text
                  variant={TextVariant.BodyMd}
                  className="flex-1 text-text-alternative"
                >
                  {strings('card.card_spending_limit.restricted_limit_title')}
                </Text>
                <Box className="min-w-0 shrink flex-row items-center gap-2">
                  <Text
                    variant={TextVariant.BodyMd}
                    className="shrink self-center font-medium text-text-default"
                    numberOfLines={1}
                  >
                    {spendingLimitLabel}
                  </Text>
                  <Icon
                    name={IconName.ArrowDown}
                    size={IconSize.Md}
                    color={IconColor.IconDefault}
                    style={tw.style('self-center shrink-0')}
                  />
                </Box>
              </Box>
            </TouchableOpacity>
          )}
        </Box>

        {canShowMoneyAccountCta && (
          <SpendAndEarnPromoCard
            apyPercent={moneyAccountApyPercent}
            onPress={selectMoneyAccountAsSource}
            analytics={{
              screen: CardScreens.SPENDING_LIMIT,
              entrypoint: CardEntryPoint.SPENDING_LIMIT_SPEND_AND_EARN_PROMO,
              flow: CardFlow.MONEY_ACCOUNT_LINKAGE,
            }}
          />
        )}

        {/* Spacer to push buttons to bottom */}
        <Box className="flex-1" />

        {/* Footer Buttons */}
        <Box className="mt-6 gap-3">
          <Box className="flex-row gap-3">
            <Box className="flex-1">
              <Button
                variant={ButtonVariant.Secondary}
                size={ButtonSize.Lg}
                onPress={isOnboardingFlow ? skip : cancel}
                isFullWidth
                isDisabled={isLoading}
              >
                {strings('card.card_spending_limit.cancel')}
              </Button>
            </Box>
            <Box className="flex-1">
              <Button
                variant={ButtonVariant.Primary}
                size={ButtonSize.Lg}
                onPress={submit}
                isFullWidth
                isDisabled={!isValid || isLoading}
                isLoading={isLoading && !isMoneyAccountSource}
              >
                {strings('card.card_spending_limit.confirm_new_limit')}
              </Button>
            </Box>
          </Box>
        </Box>
      </KeyboardAwareScrollView>
    </Box>
  );
};

export default SpendingLimit;
