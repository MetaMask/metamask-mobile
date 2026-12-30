import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Linking, ScrollView } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonSize,
  Checkbox,
  ContentVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  ListItem,
  Text,
  TextButton,
  TextColor,
  TextVariant,
  TitleStandard,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../locales/i18n';
import {
  IDOS_TERMS_AND_CONDITIONS_URL,
  SUMSUB_BIOMETRICS_CONSENT_URL,
  SUMSUB_PERSONAL_DATA_PROCESSING_URL,
  SUMSUB_PRIVACY_NOTICE_URL,
} from '../../constants';
import { KycPartnerTermsV2SelectorsIDs } from './VerifyIdentityV2.testIds';
import type { KycCatalogDisclaimerLink } from '../../hooks/useKycSessionDisclaimers';
import type { KycIdentityTermsStatus } from '../../utils/identityTermsAnalytics';
import { useConsentScrollGate } from '../../hooks/useConsentScrollGate';
import { useScreenPerformance } from '../../../../../hooks/useScreenPerformance';
import {
  KYC_SCREEN_ID,
  KYC_SCREEN_PERFORMANCE_CONFIG,
} from '../../kycScreenPerformance';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import { selectGeolocationLocation } from '../../../../../selectors/geolocationController';
import CrossfadeButton from './CrossfadeButton';
import SentenceWithLinks, {
  type SentenceLink,
} from '../../components/SentenceWithLinks';
import {
  findDisclaimerByKeyword,
  getIdosPrivacyNoticeUrl,
  groupDisclaimers,
  isListedIdosDocument,
} from './partnerDisclaimers';

const isUnitedStatesLocation = (location: string | undefined) =>
  location?.toUpperCase().split('-')[0] === 'US';

const DisclaimerRow = ({
  disclaimer,
}: {
  disclaimer: KycCatalogDisclaimerLink;
}) => {
  const openLink = useCallback(() => {
    void Linking.openURL(disclaimer.url);
  }, [disclaimer.url]);

  return (
    <ListItem
      isInteractive
      variant={ContentVariant.OneLine}
      title={disclaimer.title}
      endAccessory={
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Md}
          color={IconColor.IconAlternative}
        />
      }
      onPress={openLink}
      accessibilityRole="link"
      testID={`${KycPartnerTermsV2SelectorsIDs.DISCLAIMER_LINK}-${disclaimer.id}`}
    />
  );
};

const GroupTitle = ({ title }: { title: string }) => (
  <Text
    variant={TextVariant.BodyMd}
    fontWeight={FontWeight.Bold}
    className="px-4 pb-1 pt-3"
  >
    {title}
  </Text>
);

interface KycPartnerTermsV2Props {
  /** idOS and SumSub documents. Undefined while they load. */
  disclaimers?: KycCatalogDisclaimerLink[];
  /** The documents failed to load. Shows a retry in the footer. */
  hasLoadError?: boolean;
  /** Loads the documents again after a failure. */
  onRetry?: () => void;
  onAgree: () => void | Promise<void>;
  /**
   * Who else MetaMask passes the user's details to, besides idOS. Omitted:
   * idOS only (VBA). 'kalshi' names Kalshi too.
   */
  dataRecipient?: 'kalshi';
  /**
   * Reports terms progress. Nothing is reported without it, so each product
   * passes its own reporter (VBA passes `trackIdentityTerms`).
   */
  onTermsProgress?: (status: KycIdentityTermsStatus) => void;
}

/**
 * Page 2 of identity verification: who the verification partners are, their
 * legal documents, and the explicit biometric consent idOS requires.
 *
 * The document rows come from the catalog rather than a fixed list, because it
 * is country-dependent and legal publishes new versions into it. The biometric
 * checkbox gates this page's CTA only: the KYC controller has no field for a
 * separate biometric consent, so the consent recorded downstream is the idOS
 * catalog documents (see `useLaunchSumSub`).
 */
const KycPartnerTermsV2 = ({
  disclaimers,
  hasLoadError = false,
  onRetry,
  onAgree,
  dataRecipient,
  onTermsProgress,
}: KycPartnerTermsV2Props) => {
  const isUsResident = isUnitedStatesLocation(
    useSelector(selectGeolocationLocation),
  );
  const tw = useTailwind();
  const [hasBiometricConsent, setHasBiometricConsent] = useState(false);
  const checkboxRef = useRef<{ toggle: () => void }>(null);
  const { ctaLabel, scrollViewProps, consentRowProps } =
    useConsentScrollGate(hasBiometricConsent);

  useScreenPerformance({
    config: KYC_SCREEN_PERFORMANCE_CONFIG,
    screenId: KYC_SCREEN_ID.PROVIDER_TERMS_MODAL,
    contentReady: disclaimers !== undefined,
    // That trace is the VBA funnel's. Another recipient does not report it
    // until that flow has its own trace config.
    enabled: dataRecipient === undefined,
  });

  useEffect(() => {
    onTermsProgress?.('page2_viewed');
  }, [onTermsProgress]);

  const { idos, kycProvider } = useMemo(
    () => groupDisclaimers(disclaimers ?? []),
    [disclaimers],
  );
  const listedIdosDocuments = useMemo(
    () => idos.filter(isListedIdosDocument),
    [idos],
  );

  const sumsubBiometrics = findDisclaimerByKeyword(kycProvider, 'biometric');
  const sumsubPrivacy = kycProvider.find(
    (disclaimer) =>
      disclaimer !== sumsubBiometrics &&
      disclaimer.key.toLowerCase().includes('privacy'),
  );
  const sumsubNotice =
    kycProvider.find(
      (disclaimer) =>
        disclaimer !== sumsubBiometrics &&
        disclaimer !== sumsubPrivacy &&
        disclaimer.key.toLowerCase().includes('notice'),
    ) ?? kycProvider.find((disclaimer) => disclaimer !== sumsubBiometrics);
  // Privacy and biometrics are only linked in the US-residents sentence. For
  // everyone else they must stay in the extra rows — otherwise they vanish
  // from the page while `recordSessionDisclaimers` still records them.
  const linkedProviderIds = new Set(
    [sumsubNotice, ...(isUsResident ? [sumsubPrivacy, sumsubBiometrics] : [])]
      .filter((disclaimer) => disclaimer !== undefined)
      .map((disclaimer) => disclaimer.id),
  );
  const extraProviderDocuments = kycProvider.filter(
    (disclaimer) => !linkedProviderIds.has(disclaimer.id),
  );

  const toSentenceLink = useCallback(
    (
      label: string,
      disclaimer: KycCatalogDisclaimerLink | undefined,
      testID: string,
      fallbackUrl?: string,
    ): SentenceLink => ({
      label,
      url: disclaimer?.url ?? fallbackUrl,
      testID,
    }),
    [],
  );

  const toggleBiometricConsent = useCallback(
    () => checkboxRef.current?.toggle(),
    [],
  );

  const handleAgree = useCallback(async () => {
    fireImpact(ImpactMoment.PrimaryCTA);
    onTermsProgress?.('page2_accepted');
    await onAgree();
  }, [onAgree, onTermsProgress]);

  return (
    <>
      <ScrollView
        contentContainerStyle={tw.style('flex-grow pb-4')}
        {...scrollViewProps}
        testID={KycPartnerTermsV2SelectorsIDs.CONTAINER}
      >
        <TitleStandard
          title={strings('kyc.partner_terms.title')}
          bottomLabel={strings('kyc.partner_terms.description')}
          className="px-4 pb-4 pt-2"
        />

        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Bold}
          className="px-4 py-2"
        >
          {strings('kyc.partner_terms.section_title')}
        </Text>

        <Box className="mx-4 overflow-hidden rounded-xl bg-muted">
          <GroupTitle title={strings('kyc.partner_terms.idos_group_title')} />
          {listedIdosDocuments.map((disclaimer) => (
            <DisclaimerRow key={disclaimer.id} disclaimer={disclaimer} />
          ))}

          <Box className="h-px bg-muted" />

          <GroupTitle title={strings('kyc.partner_terms.sumsub_group_title')} />
          <Box className="px-4 pb-4">
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              testID={KycPartnerTermsV2SelectorsIDs.SUMSUB_ACKNOWLEDGEMENT}
            >
              <SentenceWithLinks
                i18nKey="kyc.partner_terms.sumsub_acknowledgement"
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                links={{
                  notice: toSentenceLink(
                    strings('kyc.partner_terms.sumsub_notice'),
                    sumsubNotice,
                    KycPartnerTermsV2SelectorsIDs.SUMSUB_NOTICE_LINK,
                    SUMSUB_PERSONAL_DATA_PROCESSING_URL,
                  ),
                }}
              />
              {isUsResident ? (
                <SentenceWithLinks
                  i18nKey="kyc.partner_terms.sumsub_acknowledgement_us_residents"
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                  links={{
                    privacyNotice: toSentenceLink(
                      strings('kyc.partner_terms.sumsub_privacy_notice'),
                      sumsubPrivacy,
                      KycPartnerTermsV2SelectorsIDs.SUMSUB_PRIVACY_NOTICE_LINK,
                      SUMSUB_PRIVACY_NOTICE_URL,
                    ),
                    biometricsConsent: toSentenceLink(
                      strings('kyc.partner_terms.sumsub_biometrics_consent'),
                      sumsubBiometrics,
                      KycPartnerTermsV2SelectorsIDs.SUMSUB_BIOMETRICS_LINK,
                      SUMSUB_BIOMETRICS_CONSENT_URL,
                    ),
                  }}
                />
              ) : null}
            </Text>
          </Box>
          {extraProviderDocuments.map((disclaimer) => (
            <DisclaimerRow key={disclaimer.id} disclaimer={disclaimer} />
          ))}
        </Box>

        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Start}
          className="mx-4 mt-4 gap-3"
          {...consentRowProps}
          testID={KycPartnerTermsV2SelectorsIDs.BIOMETRIC_CONSENT_ROW}
        >
          <Checkbox
            ref={checkboxRef}
            isSelected={hasBiometricConsent}
            onChange={setHasBiometricConsent}
            testID={KycPartnerTermsV2SelectorsIDs.BIOMETRIC_CONSENT_CHECKBOX}
          />
          <Box className="flex-1">
            <SentenceWithLinks
              i18nKey="kyc.partner_terms.biometric_consent"
              variant={TextVariant.BodyMd}
              color={TextColor.TextDefault}
              onPress={toggleBiometricConsent}
              suppressHighlighting
              testID={KycPartnerTermsV2SelectorsIDs.BIOMETRIC_CONSENT}
              links={{
                privacyNotice: {
                  label: strings(
                    'kyc.partner_terms.biometric_consent_privacy_notice',
                  ),
                  url: getIdosPrivacyNoticeUrl(idos),
                  testID: KycPartnerTermsV2SelectorsIDs.BIOMETRIC_CONSENT_LINK,
                },
              }}
            />
          </Box>
        </Box>
      </ScrollView>

      <Box className="gap-4 border-t border-muted px-4 pb-2 pt-4">
        {hasLoadError ? (
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Start}
            justifyContent={BoxJustifyContent.Center}
            className="gap-2"
            testID={KycPartnerTermsV2SelectorsIDs.DISCLAIMERS_ERROR}
          >
            <Box className="shrink-0 pt-0.5">
              <Icon
                name={IconName.Danger}
                size={IconSize.Sm}
                color={IconColor.ErrorDefault}
              />
            </Box>
            <Text variant={TextVariant.BodySm} color={TextColor.ErrorDefault}>
              {strings('kyc.verify_identity.disclaimers_error')}{' '}
              <TextButton
                variant={TextVariant.BodySm}
                onPress={onRetry}
                testID={KycPartnerTermsV2SelectorsIDs.DISCLAIMERS_RETRY}
              >
                {strings('kyc.verify_identity.disclaimers_retry')}
              </TextButton>
            </Text>
          </Box>
        ) : null}
        <SentenceWithLinks
          i18nKey="kyc.partner_terms.agreement"
          className="text-center"
          testID={KycPartnerTermsV2SelectorsIDs.AGREEMENT}
          links={{
            termsAndConditions: {
              ...toSentenceLink(
                strings('kyc.partner_terms.agreement_terms'),
                findDisclaimerByKeyword(idos, 'terms'),
                KycPartnerTermsV2SelectorsIDs.AGREEMENT_TERMS_LINK,
                IDOS_TERMS_AND_CONDITIONS_URL,
              ),
              color: TextColor.PrimaryDefault,
            },
          }}
        />
        <CrossfadeButton
          size={ButtonSize.Lg}
          isFullWidth
          isDisabled={!hasBiometricConsent || disclaimers === undefined}
          isLoading={disclaimers === undefined && !hasLoadError}
          onPress={() => {
            void handleAgree();
          }}
          label={ctaLabel}
          testID={KycPartnerTermsV2SelectorsIDs.AGREE_BUTTON}
        />
      </Box>
    </>
  );
};

export default KycPartnerTermsV2;
