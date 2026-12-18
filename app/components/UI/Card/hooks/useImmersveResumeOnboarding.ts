import { useCallback, useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useDispatch, useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { setImmersveFundingSourceId } from '../../../../core/redux/slices/card';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { safeToChecksumAddress } from '../../../../util/address';
import {
  immersveFundingChannelForCountry,
  isMoneyAccountFundingChannel,
  selectCardImmersveConfig,
  selectCardImmersveCountryFunding,
} from '../../../../selectors/featureFlagController/card';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { CardOrangeWork } from '../../../../core/Engine/controllers/card-controller/cardOrangeWork';
import { CardProviderIds } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { KYC_REDIRECT_URL } from '../constants';
import { deriveNextImmersveAction } from '../util/immersvePrerequisites';
import { resolveImmersveFundingSourceId } from '../util/immersveResume';
import { selectAdmittedMoneyAccountLink } from '../util/selectAdmittedMoneyAccountLink';
import { CardActions, CardEntryPoint, withCardProvider } from '../util/metrics';
import { getSiweErrorType, useImmersveSiweAuth } from './useImmersveSiweAuth';
import { useImmersveMfaHandoff } from './useImmersveMfaHandoff';
import { useImmersveOnboardingRouter } from './useImmersveOnboardingRouter';

interface ResumeParams {
  country: string;
  address: string;
  email?: string;
  phone?: string;
  showAccountExistsToast?: boolean;
  navigateFromRoot?: boolean;
  /** Analytics entrypoint for the resume funnel (SIGN_UP | AUTHENTICATION). */
  entrypoint?: CardEntryPoint.SIGN_UP | CardEntryPoint.AUTHENTICATION;
  alreadyAuthenticated?: boolean;
}

export const useImmersveResumeOnboarding = () => {
  const dispatch = useDispatch();
  const { signIn } = useImmersveSiweAuth();
  const handoffMfa = useImmersveMfaHandoff();
  const route = useImmersveOnboardingRouter();
  const immersveConfig = useSelector(selectCardImmersveConfig);
  const countryFunding = useSelector(selectCardImmersveCountryFunding);
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);
  const moneyAccountAddress = safeToChecksumAddress(
    primaryMoneyAccount?.address,
  );
  const queryClient = useContext(QueryClientContext);
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const premiumVaultConfig = useSelector(selectMoneyAccountPremiumVaultConfig);
  const { trackEvent, createEventBuilder } = useAnalytics();

  return useCallback(
    async ({
      country,
      address,
      email,
      phone,
      showAccountExistsToast,
      navigateFromRoot,
      entrypoint = CardEntryPoint.SIGN_UP,
      alreadyAuthenticated = false,
    }: ResumeParams): Promise<void> => {
      trackEvent(
        createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
          .addProperties(
            withCardProvider(CardProviderIds.Immersve, {
              action: CardActions.IMMERSVE_RESUME_ONBOARDING,
              entrypoint,
            }),
          )
          .build(),
      );

      try {
        const controller = Engine.context.CardController;

        controller.setSelectedCountry(country);

        if (!alreadyAuthenticated) {
          const authResult = await signIn({ country, address });
          if (
            handoffMfa(authResult, {
              country,
              address,
              continuation: {
                entrypoint,
                email,
                phone,
                showAccountExistsToast,
                navigateFromRoot,
              },
            })
          ) {
            return;
          }
        }

        const resume = await controller.getResumeCardInfo();
        if (resume) {
          controller
            .recordCardActivated({
              provider: CardProviderIds.Immersve,
              address,
            })
            .catch(() => undefined);
        } else {
          controller
            .recordProviderOnboardingStarted({
              provider: CardProviderIds.Immersve,
              address,
            })
            .catch(() => undefined);
        }

        const fundingChannel = immersveFundingChannelForCountry(
          countryFunding,
          country,
        );
        const isMoneyAccountChannel =
          isMoneyAccountFundingChannel(fundingChannel);
        if (isMoneyAccountChannel && !moneyAccountAddress) {
          Logger.error(
            new Error(
              'useImmersveResumeOnboarding: Money account address is missing',
            ),
            {
              tags: { feature: 'card', provider: 'immersve' },
              context: {
                name: 'useImmersveResumeOnboarding',
                data: { method: 'resume' },
              },
            },
          );
          return;
        }
        const activeSourceId = resume?.fundingSourceIds?.[0];
        let fundedVault: 'standard' | 'premium' | undefined;
        let reuseOnly = false;
        if (isMoneyAccountChannel && moneyAccountAddress && !activeSourceId) {
          const plan = await selectAdmittedMoneyAccountLink({
            address: moneyAccountAddress,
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
            Logger.error(
              new Error('Money Account funding source is ambiguous'),
              {
                tags: { feature: 'card', provider: 'immersve' },
                context: {
                  name: 'useImmersveResumeOnboarding',
                  data: { method: 'resume' },
                },
              },
            );
            return;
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
            fundingChannel?.fundingChannelId || immersveConfig.fundingChannelId,
          existingId: activeSourceId,
          moneyAccountAddress: isMoneyAccountChannel
            ? moneyAccountAddress
            : undefined,
          ...(fundedVault ? { fundedVault } : {}),
          ...(reuseOnly ? { reuseOnly: true } : {}),
        });
        dispatch(setImmersveFundingSourceId(id));

        const prerequisitesParams = {
          kycRegion: country,
          kycRedirectUrl: KYC_REDIRECT_URL,
        };

        let { prerequisites } = await controller.getSpendingPrerequisites(
          id,
          prerequisitesParams,
        );
        let nextAction = deriveNextImmersveAction(prerequisites);

        if (nextAction.type === 'contact' && (email || phone)) {
          await controller.patchContactDetails({ email, phone });
          ({ prerequisites } = await controller.getSpendingPrerequisites(
            id,
            prerequisitesParams,
          ));
          nextAction = deriveNextImmersveAction(prerequisites);
        }

        route(nextAction, {
          email,
          countryKey: country,
          showAccountExistsToast,
          navigateFromRoot,
          hasExistingCard: Boolean(resume),
          fundingAddress: address,
        });
      } catch (error) {
        // SIWE already emits CARD_SIWE_AUTH_FAILED (incl. user_cancelled).
        // Only mark resume as failed for non-cancel errors.
        if (getSiweErrorType(error) !== 'user_cancelled') {
          trackEvent(
            createEventBuilder(MetaMetricsEvents.CARD_BUTTON_CLICKED)
              .addProperties(
                withCardProvider(CardProviderIds.Immersve, {
                  action: CardActions.IMMERSVE_RESUME_ONBOARDING,
                  entrypoint,
                  status: 'failed',
                }),
              )
              .build(),
          );
        }
        throw error;
      }
    },
    [
      dispatch,
      signIn,
      handoffMfa,
      route,
      immersveConfig,
      countryFunding,
      moneyAccountAddress,
      premiumVaultConfig?.boringVault,
      queryClient,
      trackEvent,
      vaultConfig?.boringVault,
      createEventBuilder,
    ],
  );
};
