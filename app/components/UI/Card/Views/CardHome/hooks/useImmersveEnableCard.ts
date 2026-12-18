import { useCallback, useContext, useRef } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { safeToChecksumAddress } from '../../../../../../util/address';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import Routes from '../../../../../../constants/navigation/Routes';
import {
  CardProviderIds,
  type CardHomeData,
} from '../../../../../../core/Engine/controllers/card-controller/provider-types';
import {
  selectCardActiveProviderId,
  selectCardSelectedCountry,
  selectImmersveMoneyAccountMode,
} from '../../../../../../selectors/cardController';
import {
  selectImmersveFundingSettling,
  selectImmersveLastSetupStep,
  setImmersveFundingSourceId,
} from '../../../../../../core/redux/slices/card';
import {
  isMoneyAccountFundingChannel,
  selectCardImmersveConfig,
} from '../../../../../../selectors/featureFlagController/card';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../../../selectors/featureFlagController/moneyAccount';
import type { CardOrangeWork } from '../../../../../../core/Engine/controllers/card-controller/cardOrangeWork';
import { selectPrimaryMoneyAccount } from '../../../../../../selectors/moneyAccountController';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { useAnalytics } from '../../../../../hooks/useAnalytics/useAnalytics';
import { BAANX_MAX_LIMIT } from '../../../constants';
import { useMoneyAccountCardLinkage } from '../../../hooks/useMoneyAccountCardLinkage';
import { useImmersveMoneyAccountFundingApproval } from '../../../hooks/useImmersveMoneyAccountFundingApproval';
import { useImmersveFundingChannel } from '../../../hooks/useImmersveFundingChannel';
import { useImmersveOnboardingRouter } from '../../../hooks/useImmersveOnboardingRouter';
import { resolveImmersveFundingSourceId } from '../../../util/immersveResume';
import { selectAdmittedMoneyAccountLink } from '../../../util/selectAdmittedMoneyAccountLink';
import {
  CardActions,
  CardEntryPoint,
  withCardProvider,
} from '../../../util/metrics';
import type { CardProvisioningView, CardSetupStep } from '../../../types';
import type { ImmersveNextAction } from '../../../util/immersvePrerequisites';
import {
  useImmersveCardProvisioning,
  type CardProvisioningOptions,
} from './useImmersveCardProvisioning';

const ACTIONABLE_ACTIONS = new Set<CardSetupStep>([
  'contact',
  'kyc',
  'expected_spend',
  'funding',
  'rejected',
]);

function isCardSetupStep(
  type: ImmersveNextAction['type'] | null,
): type is CardSetupStep {
  return type !== null && ACTIONABLE_ACTIONS.has(type as CardSetupStep);
}

/**
 * Centralizes Immersve Card Home "pending action" UX behind the shared
 * Enable card button (same surface Baanx uses for delegation setup).
 *
 * - `allowance_revoked` → navigate to FUNDING_APPROVAL in reapprove mode
 * - actionable `pendingAction` from provisioning reconcile → resume via router
 * - `pending` (KYC under review) / no pending action → passive banners only
 */
export function useImmersveEnableCard(
  data: CardHomeData | null | undefined,
  options?: CardProvisioningOptions,
) {
  const navigation = useNavigation<AppNavigationProp>();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const kycRegion = useSelector(selectCardSelectedCountry) ?? undefined;
  const providerId = useSelector(selectCardActiveProviderId);
  const isImmersve = providerId === CardProviderIds.Immersve;
  const isMoneyAccountMode = useSelector(selectImmersveMoneyAccountMode);
  const isFundingSettling = useSelector(selectImmersveFundingSettling);
  const lastSetupStep = useSelector(selectImmersveLastSetupStep);
  const { confirmLinkInBackground } = useMoneyAccountCardLinkage({
    consumesPendingLink: false,
  });
  const { approveFunding, isApproving } =
    useImmersveMoneyAccountFundingApproval();
  const dispatch = useDispatch();
  const route = useImmersveOnboardingRouter();
  const immersveConfig = useSelector(selectCardImmersveConfig);
  const fundingChannel = useImmersveFundingChannel(kycRegion);
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);
  const queryClient = useContext(QueryClientContext);
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const premiumVaultConfig = useSelector(selectMoneyAccountPremiumVaultConfig);
  const continueVerificationLock = useRef(false);

  const {
    isReconciling,
    pendingAction,
    resumePendingAction,
    recheck,
    isProvisioning,
    markCardFlowOpened,
    isProvisioningPollActive,
  } = useImmersveCardProvisioning(data, options);

  const isAllowanceRevoked =
    isImmersve &&
    (data?.alerts ?? []).some(
      (cardAlert) => cardAlert.type === 'allowance_revoked',
    );

  const needsKycReverify =
    isImmersve &&
    !isProvisioning &&
    (data?.alerts ?? []).some(
      (cardAlert) => cardAlert.type === 'kyc_action_required',
    );

  const verifyAgain = useCallback(async () => {
    if (continueVerificationLock.current) {
      return;
    }
    continueVerificationLock.current = true;
    trackEvent(
      createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
        .addProperties(
          withCardProvider(CardProviderIds.Immersve, {
            action: CardActions.IMMERSVE_PROVISIONING_RESUME,
            next_action: 'kyc_reverify',
          }),
        )
        .build(),
    );
    try {
      const isMoneyAccountChannel =
        isMoneyAccountFundingChannel(fundingChannel);
      const resume = await Engine.context.CardController.getResumeCardInfo();
      const activeSourceId = resume?.fundingSourceIds?.[0];
      const accountAddress = isMoneyAccountChannel
        ? safeToChecksumAddress(primaryMoneyAccount?.address)
        : undefined;
      let fundedVault: 'standard' | 'premium' | undefined;
      let reuseOnly = false;
      if (accountAddress && !activeSourceId) {
        const plan = await selectAdmittedMoneyAccountLink({
          address: accountAddress,
          queryClient,
          baseVaultAddress: vaultConfig?.boringVault,
          premiumVaultAddress: premiumVaultConfig?.boringVault,
          resolveCardOrangeWork: Engine.context.CardController
            .resolveCardOrangeWork
            ? async (request) =>
                Engine.context.CardController.resolveCardOrangeWork({
                  work: request.work as CardOrangeWork,
                })
            : undefined,
        });
        if (plan.kind === 'defer' && plan.reason === 'both_funded') {
          throw new Error('Money account funding source is ambiguous');
        }
        if (plan.kind === 'defer') {
          reuseOnly = true;
        }
        if (plan.kind === 'both') {
          fundedVault = plan.fundedVault;
        }
      }
      const id = await resolveImmersveFundingSourceId({
        fundingChannelId:
          fundingChannel?.fundingChannelId ?? immersveConfig.fundingChannelId,
        existingId: activeSourceId,
        moneyAccountAddress: accountAddress,
        ...(fundedVault ? { fundedVault } : {}),
        ...(reuseOnly ? { reuseOnly: true } : {}),
      });
      dispatch(setImmersveFundingSourceId(id));
      markCardFlowOpened();
      route(
        { type: 'kyc' },
        {
          navigateFromRoot: true,
          countryKey: kycRegion,
          ...(options?.navigateFromOutsideCard
            ? { navigateFromOutsideCard: true }
            : {}),
        },
      );
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'card', provider: CardProviderIds.Immersve },
        context: {
          name: 'useImmersveEnableCard',
          data: { method: 'continueVerification' },
        },
      });
    } finally {
      continueVerificationLock.current = false;
    }
  }, [
    trackEvent,
    createEventBuilder,
    fundingChannel,
    immersveConfig,
    premiumVaultConfig?.boringVault,
    primaryMoneyAccount?.address,
    queryClient,
    vaultConfig?.boringVault,
    dispatch,
    markCardFlowOpened,
    route,
    kycRegion,
    options?.navigateFromOutsideCard,
  ]);

  const continueVerification = useCallback(() => {
    verifyAgain().catch(() => undefined);
  }, [verifyAgain]);

  // A screen that mounts mid-setup has no action of its own until its first
  // check lands. Use the step the last check resolved (on Money home, or on
  // an earlier visit), so a card that still needs enabling opens on Enable
  // card instead of flashing the "Checking your card" waiting view. The
  // button stays disabled until this screen's own check lands.
  const setupStepType =
    pendingAction?.type ?? (isReconciling ? lastSetupStep : null);
  const setupStep: CardSetupStep | null = isCardSetupStep(setupStepType)
    ? setupStepType
    : null;

  const canEnableCard = isAllowanceRevoked || setupStep !== null;

  const isKycUnderReview = pendingAction?.type === 'pending';

  const provisioningView: CardProvisioningView = (() => {
    if (!isProvisioning) {
      return 'hidden';
    }
    if (isReconciling) {
      return 'reconciling';
    }
    if (setupStep) {
      return 'hidden';
    }
    if (isKycUnderReview) {
      return 'kyc_under_review';
    }
    return 'provisioning';
  })();

  const enableCard = useCallback(() => {
    if (isAllowanceRevoked) {
      trackEvent(
        createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
          .addProperties(
            withCardProvider(CardProviderIds.Immersve, {
              action: CardActions.SET_SPENDING_ALLOWANCE_BUTTON,
            }),
          )
          .build(),
      );
      if (isMoneyAccountMode) {
        confirmLinkInBackground({
          delegationAmountHuman: BAANX_MAX_LIMIT,
          entrypoint: CardEntryPoint.CARD_HOME_MONEY_ACCOUNT_CARD,
        }).catch(() => undefined);
        return;
      }
      navigation.navigate(Routes.CARD.ONBOARDING.ROOT, {
        screen: Routes.CARD.ONBOARDING.FUNDING_APPROVAL,
        params: {
          mode: 'reapprove',
          countryKey: kycRegion,
          ...(data?.primaryFundingAsset?.walletAddress
            ? { fundingAddress: data.primaryFundingAsset.walletAddress }
            : {}),
        },
      });
      return;
    }
    if (isMoneyAccountMode && pendingAction?.type === 'funding') {
      // A focus recheck keeps the funding step visible. Ignore the press until
      // it finishes so a second approval cannot start underneath it.
      if (isReconciling) {
        return;
      }
      trackEvent(
        createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
          .addProperties(
            withCardProvider(CardProviderIds.Immersve, {
              action: CardActions.IMMERSVE_PROVISIONING_RESUME,
              next_action: pendingAction.type,
            }),
          )
          .build(),
      );
      approveFunding(
        options?.navigateFromOutsideCard
          ? CardEntryPoint.MONEY_HOME_METAMASK_CARD
          : CardEntryPoint.CARD_HOME_MONEY_ACCOUNT_CARD,
      ).catch(() => undefined);
      return;
    }
    resumePendingAction();
  }, [
    isAllowanceRevoked,
    isMoneyAccountMode,
    isReconciling,
    confirmLinkInBackground,
    pendingAction,
    approveFunding,
    options?.navigateFromOutsideCard,
    trackEvent,
    createEventBuilder,
    navigation,
    kycRegion,
    data?.primaryFundingAsset?.walletAddress,
    resumePendingAction,
  ]);

  return {
    canEnableCard,
    enableCard,
    isReconciling,
    isKycUnderReview,
    hasPendingAction: Boolean(pendingAction),
    needsKycReverify,
    /**
     * Opens identity verification for a cardholder asked to verify again.
     * Kept apart from `enableCard`, which re-approves a revoked allowance
     * first when both apply.
     */
    continueVerification,
    provisioningView,
    setupStep,
    isProvisioningPollActive,
    /** Re-runs the provisioning reconcile (waiting-view pull to refresh). */
    recheck,
    // The link flag clears before the effect drops this funding step. Keep the
    // button disabled through that commit so a second press cannot submit
    // another allowance.
    isEnableCardPending: Boolean(
      isMoneyAccountMode &&
        (isApproving ||
          (isFundingSettling && pendingAction?.type === 'funding')),
    ),
    markCardFlowOpened,
  };
}
