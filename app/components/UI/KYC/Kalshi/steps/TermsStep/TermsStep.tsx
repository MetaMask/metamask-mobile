import React, { useCallback, useEffect, useState } from 'react';
import Engine from '../../../../../../core/Engine';
import type { KycCatalogDisclaimerLink } from '../../../hooks/useKycSessionDisclaimers';
import { resolveGeoCountry } from '../../../utils/resolveGeoCountry';
import KycVerifyIdentityV2 from '../../../Views/SumSub/VerifyIdentityV2';
import KycPartnerTermsV2 from '../../../Views/SumSub/PartnerTermsV2';
import { groupDisclaimers } from '../../../Views/SumSub/partnerDisclaimers';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { KALSHI_VENDOR } from '../../kalshiFlow';
import KalshiTermsPage, { type KalshiTermsDocument } from './KalshiTermsPage';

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
  onBack: () => void;
}

/**
 * Kalshi consent is three pages: MetaMask, the verification partners, then
 * Kalshi. Nothing is sent until the Kalshi page, the last one.
 *
 * TODO: as Iron does in app/components/UI/KYC/utils/identityTermsAnalytics.ts,
 * Predict needs its own terms tracking for these pages.
 */
const TermsStep = ({ onBack }: TermsStepProps) => {
  const { run, busy, error } = useKalshiAction();
  const [page, setPage] = useState<TermsPage>(TERMS_PAGE.metamask);
  /** idOS and SumSub documents from the MetaMask page, shown on page two. */
  const [partnerDisclaimers, setPartnerDisclaimers] =
    useState<KycCatalogDisclaimerLink[]>();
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

  if (page === TERMS_PAGE.metamask || !partnerDisclaimers) {
    return (
      <KycVerifyIdentityV2
        onContinue={(disclaimers) => {
          setPartnerDisclaimers(disclaimers);
          setPage(TERMS_PAGE.partners);
        }}
        onExit={onBack}
        totalSteps={TOTAL_PAGES}
        dataRecipient="kalshi"
      />
    );
  }

  if (page === TERMS_PAGE.partners) {
    return (
      <KycPartnerTermsV2
        disclaimers={partnerDisclaimers}
        onAgree={() => setPage(TERMS_PAGE.kalshi)}
        onBack={() => setPage(TERMS_PAGE.metamask)}
        totalSteps={TOTAL_PAGES}
      />
    );
  }

  return (
    <KalshiTermsPage
      documents={vendorTerms?.documents}
      pageNumber={TERMS_PAGE.kalshi}
      totalPages={TOTAL_PAGES}
      busy={busy}
      error={error}
      onAccept={() => {
        if (vendorTerms) {
          submit(vendorTerms, partnerDisclaimers);
        }
      }}
      onRetry={loadVendorTerms}
      onPrevious={() => setPage(TERMS_PAGE.partners)}
      onBack={onBack}
    />
  );
};

export default TermsStep;
