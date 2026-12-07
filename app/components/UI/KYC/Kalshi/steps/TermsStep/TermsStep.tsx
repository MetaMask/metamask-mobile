import React, { useCallback, useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import Engine from '../../../../../../core/Engine';
import { strings } from '../../../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../../selectors/featureFlagController/glassHeaders';
import {
  useKycSessionDisclaimers,
  type KycCatalogDisclaimerLink,
} from '../../../hooks/useKycSessionDisclaimers';
import { resolveGeoCountry } from '../../../utils/resolveGeoCountry';
import KycVerifyIdentityV2 from '../../../Views/SumSub/VerifyIdentityV2';
import KycPartnerTermsV2 from '../../../Views/SumSub/PartnerTermsV2';
import { groupDisclaimers } from '../../../Views/SumSub/partnerDisclaimers';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';
import KalshiTerms, { type KalshiTermsDocument } from './KalshiTerms';
import { TermsStepSelectorsIDs } from './TermsStep.testIds';

/** The terms step's pages, as the step indicator counts them. */
const TERMS_PAGE = {
  metamask: 1,
  partners: 2,
  kalshi: 3,
} as const;

type TermsPage = (typeof TERMS_PAGE)[keyof typeof TERMS_PAGE];

const TOTAL_PAGES = 3;

interface KalshiVendorTerms {
  documents: KalshiTermsDocument[];
  disclaimerIds: string[];
}

const getKycService = () => {
  const { KycService } = Engine.context;
  if (!KycService) {
    throw new Error('KYC service is unavailable');
  }
  return KycService;
};

interface TermsStepProps {
  /** Leaves the flow from the first page's back button. */
  onBack: () => void;
}

/**
 * Kalshi consent is three pages: MetaMask, the verification partners, then
 * Kalshi. Nothing is sent until the Kalshi page, the last one.
 *
 * This step owns the header: the back button and the step indicator. The
 * pages render only their content and footer.
 *
 * TODO: as Iron does in app/components/UI/KYC/utils/identityTermsAnalytics.ts,
 * Predict needs its own terms tracking for these pages.
 */
const TermsStep = ({ onBack }: TermsStepProps) => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const { run, busy, error } = useKalshiAction();
  // The idOS / SumSub catalog belongs to the flow: page two shows it and the
  // Kalshi submit sends its keys. Page one does not wait on it.
  const catalog = useKycSessionDisclaimers();
  const [page, setPage] = useState<TermsPage>(TERMS_PAGE.metamask);
  const [vendorTerms, setVendorTerms] = useState<KalshiVendorTerms>();

  // Kalshi's own agreements load while the user reads the shared pages. The
  // country catalog needs no session, so this can load before one exists.
  const loadVendorTerms = useCallback(
    () =>
      run(async () => {
        // Same country as the shared pages, since one submitTerms sends both.
        const country = await resolveGeoCountry();
        const documents = await getKycService().fetchVendorDisclaimers({
          vendor: KALSHI_VENDOR,
          country,
        });
        setVendorTerms({
          documents: documents.map(
            ({ id, display_name: displayName, url }) => ({
              key: id,
              title: displayName,
              url,
            }),
          ),
          disclaimerIds: documents.map(({ id }) => id),
        });
      }),
    [run],
  );

  useEffect(() => {
    loadVendorTerms();
  }, [loadVendorTerms]);

  const submit = (
    terms: KalshiVendorTerms,
    partners: KycCatalogDisclaimerLink[],
  ) => {
    const { idos, kycProvider } = groupDisclaimers(partners);
    run(async () =>
      Engine.context.VendorOnboardingController.submitTerms({
        vendor: KALSHI_VENDOR,
        disclaimerIds: terms.disclaimerIds,
        idOS: idos.map(({ key, version }) => ({ key, version })),
        kycProvider: kycProvider.map(({ key, version }) => ({ key, version })),
        // Demo choice. Whether the user is asked is a product decision.
        credentialReusabilityConsentGiven: false,
      }),
    );
  };

  const handleBack = () => {
    if (page === TERMS_PAGE.kalshi) {
      setPage(TERMS_PAGE.partners);
    } else if (page === TERMS_PAGE.partners) {
      setPage(TERMS_PAGE.metamask);
    } else {
      onBack();
    }
  };

  const stepIndicator = (
    <Text
      variant={TextVariant.BodySm}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextAlternative}
      accessibilityLabel={strings(
        'wallet.home_onboarding_steps.progress_a11y',
        { current: page, total: TOTAL_PAGES },
      )}
      testID={TermsStepSelectorsIDs.STEP_INDICATOR}
    >
      {strings('kyc.verify_identity.step_indicator', {
        current: page,
        total: TOTAL_PAGES,
      })}
    </Text>
  );

  const renderPage = () => {
    if (page === TERMS_PAGE.metamask) {
      return (
        <KycVerifyIdentityV2
          onContinue={() => setPage(TERMS_PAGE.partners)}
          dataRecipient="kalshi"
        />
      );
    }

    if (page === TERMS_PAGE.partners) {
      return (
        <KycPartnerTermsV2
          disclaimers={catalog.disclaimers ?? undefined}
          hasLoadError={Boolean(catalog.error)}
          onRetry={catalog.retry}
          onAgree={() => setPage(TERMS_PAGE.kalshi)}
          dataRecipient="kalshi"
        />
      );
    }

    // Until the documents load, `vendorTerms` is undefined. A failed load
    // leaves `error` set, so it shows as a retry rather than a submit error.
    return (
      <KalshiTerms
        documents={vendorTerms?.documents}
        hasLoadError={!vendorTerms && Boolean(error)}
        onRetry={loadVendorTerms}
        onAccept={() => {
          if (vendorTerms && catalog.disclaimers) {
            submit(vendorTerms, catalog.disclaimers);
          }
        }}
        isSubmitting={busy}
        error={vendorTerms ? error : undefined}
      />
    );
  };

  return (
    <Box twClassName="flex-1 bg-default">
      <SafeAreaView
        edges={['right', 'bottom', 'left']}
        style={tw.style('flex-1')}
      >
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          onBack={handleBack}
          title={stepIndicator}
          backButtonProps={{ testID: TermsStepSelectorsIDs.BACK_BUTTON }}
          includesTopInset
        />
        {renderPage()}
      </SafeAreaView>
    </Box>
  );
};

export default TermsStep;
