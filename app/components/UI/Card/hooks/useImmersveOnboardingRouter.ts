import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useStore } from 'react-redux';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { navigateWithDetails } from '../../../../util/navigation/navUtils';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';
import type { RootState } from '../../../../reducers';
import { selectCardSelectedCountry } from '../../../../selectors/cardController';
import {
  immersveFundingChannelForCountry,
  isMoneyAccountFundingChannel,
  selectCardImmersveCountryFunding,
} from '../../../../selectors/featureFlagController/card';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import Engine from '../../../../core/Engine';
import { CardProviderIds } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import {
  autoOpensKycWebview,
  type ImmersveNextAction,
} from '../util/immersvePrerequisites';
import { CardActions, withCardProvider } from '../util/metrics';

interface RouteContext {
  email?: string;
  countryKey?: string;
  /** SignUp-only "already have an account" toast; sign-in re-entry passes false. Defaults to shown. */
  showAccountExistsToast?: boolean;
  /** Callers outside the OnboardingNavigator (CardAuthentication) hop via ONBOARDING.ROOT. */
  navigateFromRoot?: boolean;
  navigateFromOutsideCard?: boolean;
  /**
   * Returning users with a card and a `funding` next-action land on Card Home
   * (Enable card / transaction history) instead of onboarding funding approval.
   */
  hasExistingCard?: boolean;
  /** Authenticated SIWE / funding wallet to use for approval transactions. */
  fundingAddress?: string;
}

function isMoneyAccountFundingCountry(
  state: RootState,
  country: string | null | undefined,
): boolean {
  return isMoneyAccountFundingChannel(
    immersveFundingChannelForCountry(
      selectCardImmersveCountryFunding(state),
      country,
    ),
  );
}

function destinationForAction(
  action: ImmersveNextAction,
  skipFundingApproval?: boolean,
  hasExistingCard?: boolean,
): string {
  switch (action.type) {
    case 'contact':
      return Routes.CARD.ONBOARDING.SIGN_UP;
    case 'kyc':
      return hasExistingCard
        ? Routes.CARD.HOME
        : Routes.CARD.ONBOARDING.KYC_PROCESSING;
    case 'pending':
    case 'expected_spend':
      return Routes.CARD.ONBOARDING.KYC_PROCESSING;
    case 'funding':
      return skipFundingApproval
        ? Routes.CARD.HOME
        : Routes.CARD.ONBOARDING.FUNDING_APPROVAL;
    case 'rejected':
      return Routes.CARD.ONBOARDING.KYC_FAILED;
    case 'active':
      return Routes.CARD.HOME;
    default:
      return 'unknown';
  }
}

/**
 * Maps a derived `ImmersveNextAction` to the screen where the user resumes
 * onboarding. Shared by SignUp (post-SIWE entry) and ImmersveKYCProcessing
 * (Finish setup after an approved KYC) so the action→destination mapping
 * lives in one place.
 *
 * Note: `kyc`, `pending`, and `rejected` are handled in-screen by
 * ImmersveKYCProcessing (open the webview, keep polling, or show the
 * rejection). It must not pass `kyc` or `pending` here or it would navigate
 * to itself. From SignUp they legitimately route to KYC_PROCESSING, and
 * `rejected` routes to KYC_FAILED.
 *
 * Returning users with an existing card, and Money account countries, skip
 * the funding approval screen and land on Card Home. USDC on Base still
 * opens FUNDING_APPROVAL.
 */
export const useImmersveOnboardingRouter = () => {
  const navigation = useNavigation();
  const store = useStore<RootState>();
  const { trackEvent, createEventBuilder } = useAnalytics();

  return useCallback(
    (action: ImmersveNextAction, ctx: RouteContext = {}) => {
      const {
        countryKey,
        showAccountExistsToast,
        navigateFromRoot,
        navigateFromOutsideCard,
        hasExistingCard,
        fundingAddress,
      } = ctx;
      // Read at call time. Resume sets the selected country and then routes
      // in the same tick, before a selector captured at render would update.
      const state = store.getState();
      const country = countryKey ?? selectCardSelectedCountry(state);
      const skipFundingApproval =
        Boolean(hasExistingCard) ||
        isMoneyAccountFundingCountry(state, country);

      trackEvent(
        createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
          .addProperties(
            withCardProvider(CardProviderIds.Immersve, {
              action: CardActions.IMMERSVE_ONBOARDING_ROUTED,
              next_action: action.type,
              destination: destinationForAction(
                action,
                skipFundingApproval,
                hasExistingCard,
              ),
            }),
          )
          .build(),
      );

      const enterCardOnboarding = (
        screen: string,
        nestedParams?: Record<string, unknown>,
      ) => {
        navigation.navigate(Routes.CARD.ROOT, {
          screen: Routes.CARD.HOME,
          params: {
            screen: Routes.CARD.ONBOARDING.ROOT,
            params:
              nestedParams === undefined
                ? { screen }
                : { screen, params: nestedParams },
          },
          returnToCaller: true,
        });
      };

      const goToOnboarding = (
        screen: string,
        params: Record<string, unknown>,
      ) => {
        if (navigateFromOutsideCard) {
          enterCardOnboarding(screen, params);
        } else if (navigateFromRoot) {
          navigation.navigate(Routes.CARD.ONBOARDING.ROOT, { screen, params });
        } else {
          navigateWithDetails(navigation, [screen, params]);
        }
      };

      const goToCardHome = () => {
        if (navigateFromOutsideCard) {
          navigation.navigate(Routes.CARD.ROOT, {
            screen: Routes.CARD.HOME,
            returnToCaller: true,
          });
          return;
        }
        navigation.reset({
          index: 0,
          routes: [{ name: Routes.CARD.HOME }],
        });
      };

      switch (action.type) {
        case 'contact':
          goToOnboarding(Routes.CARD.ONBOARDING.SIGN_UP, {});
          break;
        case 'kyc':
        case 'pending':
        case 'expected_spend':
          // Card Home shows the re-verification banner for an existing card.
          if (action.type === 'kyc' && hasExistingCard) {
            goToCardHome();
            break;
          }
          Engine.context.CardController.setSignInLinkStage('identity');
          goToOnboarding(Routes.CARD.ONBOARDING.KYC_PROCESSING, {
            countryKey,
            kycUrl:
              action.type === 'kyc' && autoOpensKycWebview(action.ctaHint)
                ? action.url
                : undefined,
          });
          break;
        case 'funding':
          Engine.context.CardController.setSignInLinkStage('spending');
          if (skipFundingApproval) {
            goToCardHome();
            break;
          }
          goToOnboarding(Routes.CARD.ONBOARDING.FUNDING_APPROVAL, {
            countryKey,
            ...(fundingAddress ? { fundingAddress } : {}),
          });
          break;
        case 'rejected': {
          const params = { reasons: action.reasons };
          if (navigateFromOutsideCard) {
            enterCardOnboarding(Routes.CARD.ONBOARDING.KYC_FAILED, params);
          } else if (navigateFromRoot) {
            navigation.navigate(Routes.CARD.ONBOARDING.ROOT, {
              screen: Routes.CARD.ONBOARDING.KYC_FAILED,
              params,
            });
          } else {
            navigation.reset({
              index: 0,
              routes: [{ name: Routes.CARD.ONBOARDING.KYC_FAILED, params }],
            });
          }
          break;
        }
        case 'active': {
          const controller = Engine.context.CardController;
          const deferCompletion =
            controller.shouldDeferUsMigrationCompletion?.(
              Boolean(hasExistingCard),
            ) ?? false;
          const finishActive = () => {
            if (showAccountExistsToast !== false) {
              toast({
                title: strings(
                  'card.card_onboarding.sign_up.account_exists_toast',
                ),
                severity: ToastSeverity.Success,
                hasNoTimeout: false,
                showCloseButton: false,
              });
            }
            goToCardHome();
          };
          if (
            !deferCompletion &&
            controller.isUsMigrationAwaitingCompletion?.()
          ) {
            controller
              .completeMigrationAfterCardConfirmed()
              .catch(() => false)
              .finally(finishActive);
            break;
          }
          if (!deferCompletion) {
            controller.markMigrationCompleted().catch(() => undefined);
            controller
              .recordCardActivated({
                provider: CardProviderIds.Immersve,
                address: fundingAddress,
              })
              .catch(() => undefined);
          }
          finishActive();
          break;
        }
        default:
          break;
      }
    },
    [navigation, store, trackEvent, createEventBuilder],
  );
};
