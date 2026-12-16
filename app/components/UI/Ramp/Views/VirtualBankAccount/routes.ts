import type {
  AccountCreateErrorVariant,
  AccountCreateFailureFields,
} from './accountCreateError';
import type { KycCatalogDisclaimerLink } from '../../../KYC/hooks/useKycSessionDisclaimers';
import type { VbaOnboardingSnapshot } from './vbaOnboardingSnapshot';
import type { VbaSourceCurrency } from '../../../../../util/region/getVbaSourceCurrency';
import Routes from '../../../../../constants/navigation/Routes';
import type { NavigationBranchState } from '../../../../../core/DeeplinkManager/utils/resetToHomeNav';

export const VbaOnboardingRoutes = {
  SPLASH: 'VbaSplash',
  VENDOR_TERMS: 'VbaVendorTerms',
  LOADING: 'VbaOnboardingLoading',
  EMAIL: 'VbaEmail',
  IDENTITY_VERIFICATION: 'VbaIdentityVerification',
  KYC_PENDING: 'VbaKycPending',
  IDENTITY_VERIFIED: 'VbaIdentityVerified',
  CHOOSE_CURRENCY: 'VbaChooseCurrency',
  KYC_REJECTED: 'VbaKycRejected',
  ACCOUNT_PROVISIONING_ERROR: 'VbaAccountProvisioningError',
  ACCOUNT_CREATE_ERROR: 'VbaAccountCreateError',
  ERROR: 'VbaError',
} as const;

// React Navigation param lists must remain type aliases for strict route keys.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type VbaOnboardingParamList = {
  [VbaOnboardingRoutes.SPLASH]: undefined;
  VbaVendorTerms: undefined;
  VbaOnboardingLoading: { source?: string } | undefined;
  VbaEmail: undefined;
  VbaIdentityVerification: {
    snapshot: VbaOnboardingSnapshot;
  };
  VbaKycPending: undefined;
  VbaIdentityVerified: undefined;
  VbaChooseCurrency: undefined;
  VbaKycRejected: undefined;
  VbaAccountProvisioningError: undefined;
  VbaAccountCreateError: {
    variant: AccountCreateErrorVariant;
    failure?: AccountCreateFailureFields;
    sourceCurrency?: VbaSourceCurrency;
    retryable?: boolean;
  };
  VbaError: undefined;
};

/** Money home, where onboarding starts and where back returns to. */
export const VBA_DEFAULT_CALLER_ROUTE = {
  name: Routes.HOME_TABS,
  params: {
    screen: Routes.MONEY.ROOT,
    params: { screen: Routes.MONEY.HOME },
  },
};

/** Params of the main-stack route that hosts VBA onboarding. */
export interface VbaOnboardingRootParams {
  /** Focus the Money tab underneath once it appears. Set by a resume. */
  focusMoneyTabBelow?: boolean;
}

/**
 * Main stack state that opens onboarding on its loading screen above Money
 * home. `openAsOnlyOnboardingRoute` keeps this shape when Money home is the
 * caller, and also keeps the screens under a deeper caller, such as Card home.
 */
export const getVbaOnboardingResumeState = (
  source: string,
): NavigationBranchState => ({
  index: 1,
  routes: [
    VBA_DEFAULT_CALLER_ROUTE,
    {
      name: Routes.RAMP.VBA_ONBOARDING,
      params: { focusMoneyTabBelow: true } satisfies VbaOnboardingRootParams,
      state: {
        index: 0,
        routes: [{ name: VbaOnboardingRoutes.LOADING, params: { source } }],
      },
    },
  ],
});

export const VbaIdentityVerificationRoutes = {
  PROVIDER_TERMS: 'VbaIdentityVerificationProviderTerms',
  PARTNER_TERMS: 'VbaIdentityVerificationPartnerTerms',
  PROVIDER: 'VbaIdentityVerificationProvider',
} as const;

export type VbaIdentityVerificationRoute =
  (typeof VbaIdentityVerificationRoutes)[keyof typeof VbaIdentityVerificationRoutes];

// React Navigation param lists must remain type aliases for strict route keys.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type VbaIdentityVerificationParamList = {
  VbaIdentityVerificationProviderTerms: undefined;
  // The catalog is fetched on provider terms so this page has no loading state.
  VbaIdentityVerificationPartnerTerms: {
    disclaimers: KycCatalogDisclaimerLink[];
  };
  VbaIdentityVerificationProvider: undefined;
};
