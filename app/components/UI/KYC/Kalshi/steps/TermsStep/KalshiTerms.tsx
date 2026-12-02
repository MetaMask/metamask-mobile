import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking, ScrollView } from 'react-native';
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
import { strings } from '../../../../../../../locales/i18n';
import { fireImpact, ImpactMoment } from '../../../../../../util/haptics';
import {
  KALSHI_PRIVACY_POLICY_URL,
  SOCURE_PRIVACY_NOTICE_URL,
  SOCURE_TERMS_OF_USE_URL,
} from '../../../constants';
import SentenceWithLinks from '../../../components/SentenceWithLinks';
import { useConsentScrollGate } from '../../../hooks/useConsentScrollGate';
import CrossfadeButton from '../../../Views/SumSub/CrossfadeButton';
import { KalshiTermsSelectorsIDs } from './KalshiTerms.testIds';

export interface KalshiTermsDocument {
  key: string;
  title: string;
  url: string;
}

/**
 * Whether a Kalshi document is the privacy policy. The `key` is the vendor
 * disclaimer id from kyc-api, so its exact format is not ours to rely on; the
 * title is matched too in case the id does not name the document.
 *
 * @param legalDocument - One Kalshi document from the catalog.
 * @returns True when the key or title mentions privacy.
 */
const isPrivacyPolicyDocument = ({ key, title }: KalshiTermsDocument) =>
  /privacy/i.test(key) || /privacy/i.test(title);

const DocumentRow = ({
  legalDocument,
}: {
  legalDocument: KalshiTermsDocument;
}) => {
  const openLink = useCallback(
    () => void Linking.openURL(legalDocument.url),
    [legalDocument.url],
  );

  return (
    <ListItem
      isInteractive
      variant={ContentVariant.OneLine}
      title={legalDocument.title}
      endAccessory={
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Md}
          color={IconColor.IconAlternative}
        />
      }
      onPress={openLink}
      accessibilityRole="link"
      testID={`${KalshiTermsSelectorsIDs.DOCUMENT_LINK}-${legalDocument.key}`}
    />
  );
};

const GroupTitle = ({ title }: { title: string }) => (
  <Text
    variant={TextVariant.BodyMd}
    fontWeight={FontWeight.Bold}
    twClassName="px-4 pb-1 pt-3"
  >
    {title}
  </Text>
);

interface KalshiTermsProps {
  /** Kalshi's documents for the user's country, or `undefined` while they load. */
  documents?: KalshiTermsDocument[];
  /** The documents failed to load. Shows a retry in the footer. */
  hasLoadError?: boolean;
  /** Loads the documents again after a failure. */
  onRetry?: () => void;
  /** Sends every acceptance in one call. */
  onAccept: () => void;
  /** True while the acceptance is submitting. */
  isSubmitting?: boolean;
  /** Why the last acceptance failed. */
  error?: string;
}

/**
 * Last Kalshi consent page: Kalshi's documents, the Socure biometric consent
 * and the footer agreement. While the documents load, the CTA spins; if they
 * fail, the footer offers a retry, as the identity-verification pages do. The
 * Socure checkbox only gates the button; it is not recorded, because
 * `submitTerms` has no field for it.
 */
const KalshiTerms = ({
  documents,
  hasLoadError = false,
  onRetry,
  onAccept,
  isSubmitting = false,
  error,
}: KalshiTermsProps) => {
  const tw = useTailwind();
  const [hasSocureConsent, setHasSocureConsent] = useState(false);
  const checkboxRef = useRef<{ toggle: () => void }>(null);
  const { ctaLabel, scrollViewProps, consentRowProps } =
    useConsentScrollGate(hasSocureConsent);
  const isLoadingDocuments = documents === undefined && !hasLoadError;

  const privacyPolicyUrl =
    documents?.find(isPrivacyPolicyDocument)?.url ?? KALSHI_PRIVACY_POLICY_URL;

  const toggleSocureConsent = useCallback(
    () => checkboxRef.current?.toggle(),
    [],
  );

  // The error sits above the button and is not announced on its own. Announce
  // it so screen reader users hear that the submit failed (WCAG 4.1.3).
  useEffect(() => {
    if (error) {
      AccessibilityInfo.announceForAccessibility(error);
    }
  }, [error]);

  const handleAccept = useCallback(() => {
    fireImpact(ImpactMoment.PrimaryCTA);
    onAccept();
  }, [onAccept]);

  return (
    <>
      <ScrollView
        contentContainerStyle={tw.style('flex-grow pb-4')}
        {...scrollViewProps}
        testID={KalshiTermsSelectorsIDs.CONTAINER}
      >
        <TitleStandard
          title={strings('kyc.kalshi_terms.title')}
          bottomLabel={strings('kyc.kalshi_terms.description')}
          twClassName="px-4 pt-2 pb-4"
        />

        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Bold}
          twClassName="px-4 pb-2 pt-2"
        >
          {strings('kyc.kalshi_terms.section_title')}
        </Text>

        <Box twClassName="mx-4 overflow-hidden rounded-xl bg-muted">
          <GroupTitle title={strings('kyc.kalshi_terms.kalshi_group_title')} />
          {documents?.map((legalDocument) => (
            <DocumentRow
              key={legalDocument.key}
              legalDocument={legalDocument}
            />
          ))}

          <Box twClassName="h-px bg-muted" />

          <GroupTitle title={strings('kyc.kalshi_terms.socure_group_title')} />
          <Box twClassName="px-4 pb-4">
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              testID={KalshiTermsSelectorsIDs.SOCURE_DESCRIPTION}
            >
              {strings('kyc.kalshi_terms.socure_description')}
            </Text>
          </Box>
        </Box>

        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Start}
          twClassName="mx-4 mt-4 gap-3"
          {...consentRowProps}
          testID={KalshiTermsSelectorsIDs.SOCURE_CONSENT_ROW}
        >
          <Checkbox
            ref={checkboxRef}
            isSelected={hasSocureConsent}
            onChange={setHasSocureConsent}
            accessibilityLabel={strings('kyc.kalshi_terms.socure_consent', {
              termsOfUse: strings('kyc.kalshi_terms.socure_terms_of_use'),
              privacyNotice: strings('kyc.kalshi_terms.socure_privacy_notice'),
            })}
            testID={KalshiTermsSelectorsIDs.SOCURE_CONSENT_CHECKBOX}
          />
          <Box twClassName="flex-1">
            <SentenceWithLinks
              i18nKey="kyc.kalshi_terms.socure_consent"
              variant={TextVariant.BodyMd}
              color={TextColor.TextDefault}
              onPress={toggleSocureConsent}
              suppressHighlighting
              testID={KalshiTermsSelectorsIDs.SOCURE_CONSENT}
              links={{
                termsOfUse: {
                  label: strings('kyc.kalshi_terms.socure_terms_of_use'),
                  url: SOCURE_TERMS_OF_USE_URL,
                  testID: KalshiTermsSelectorsIDs.SOCURE_TERMS_LINK,
                },
                privacyNotice: {
                  label: strings('kyc.kalshi_terms.socure_privacy_notice'),
                  url: SOCURE_PRIVACY_NOTICE_URL,
                  testID: KalshiTermsSelectorsIDs.SOCURE_PRIVACY_LINK,
                },
              }}
            />
          </Box>
        </Box>
      </ScrollView>

      <Box twClassName="gap-4 border-t border-muted px-4 pb-2 pt-4">
        {hasLoadError ? (
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Start}
            justifyContent={BoxJustifyContent.Center}
            twClassName="gap-2"
            testID={KalshiTermsSelectorsIDs.DOCUMENTS_ERROR}
          >
            <Box twClassName="shrink-0 pt-0.5">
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
                testID={KalshiTermsSelectorsIDs.DOCUMENTS_RETRY}
              >
                {strings('kyc.verify_identity.disclaimers_retry')}
              </TextButton>
            </Text>
          </Box>
        ) : null}
        {error ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            twClassName="text-center"
            accessibilityRole="alert"
            testID={KalshiTermsSelectorsIDs.ERROR}
          >
            {error}
          </Text>
        ) : null}
        <SentenceWithLinks
          i18nKey="kyc.kalshi_terms.agreement"
          twClassName="text-center"
          testID={KalshiTermsSelectorsIDs.AGREEMENT}
          links={{
            privacyPolicy: {
              label: strings('kyc.kalshi_terms.agreement_privacy_policy'),
              url: privacyPolicyUrl,
              testID: KalshiTermsSelectorsIDs.AGREEMENT_PRIVACY_LINK,
              color: TextColor.PrimaryDefault,
            },
          }}
        />
        <CrossfadeButton
          size={ButtonSize.Lg}
          isFullWidth
          isDisabled={
            !hasSocureConsent || isSubmitting || documents === undefined
          }
          isLoading={isSubmitting || isLoadingDocuments}
          onPress={handleAccept}
          label={ctaLabel}
          testID={KalshiTermsSelectorsIDs.AGREE_BUTTON}
        />
      </Box>
    </>
  );
};

export default KalshiTerms;
