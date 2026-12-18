import React, { useCallback, useEffect } from 'react';
import { ScrollView } from 'react-native';
import {
  AvatarIcon,
  AvatarIconSeverity,
  AvatarIconSize,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  ListItem,
  ListItemVariant,
  SectionDivider,
  Text,
  TextButton,
  TextColor,
  TextVariant,
  TitleStandard,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import { KycVerifyIdentityV2SelectorsIDs } from './VerifyIdentityV2.testIds';
import type { KycIdentityTermsStatus } from '../../utils/identityTermsAnalytics';
import { useScreenPerformance } from '../../../../../hooks/useScreenPerformance';
import {
  KYC_SCREEN_CONTENT_STATE,
  KYC_SCREEN_ID,
  KYC_SCREEN_PERFORMANCE_CONFIG,
} from '../../kycScreenPerformance';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import { useOpenKycLink } from '../../hooks/useOpenKycLink';
import {
  IDENTITY_VERIFICATION_LEARN_MORE_URL,
  METAMASK_PRIVACY_POLICY_URL,
  METAMASK_TERMS_URL,
} from '../../constants';
import SentenceWithLinks from '../../components/SentenceWithLinks';

/**
 * Pages the identity-verification terms are split across ("1 of 2"). A flow
 * that adds its own terms page after them passes a larger total.
 */
const DEFAULT_TOTAL_PAGES = 2;

const VERIFICATION_STEPS = [
  {
    id: 'photograph-id',
    icon: IconName.Card,
    title: 'kyc.verify_identity.step_photograph_id',
  },
  {
    id: 'take-selfie',
    icon: IconName.FaceId,
    title: 'kyc.verify_identity.step_take_selfie',
  },
  {
    id: 'confirm-details',
    icon: IconName.Details,
    title: 'kyc.verify_identity.step_confirm_details',
  },
  {
    id: 'answer-questions',
    icon: IconName.Question,
    title: 'kyc.verify_identity.step_answer_questions',
  },
] as const;

const BENEFITS = [
  {
    id: 'reuse',
    icon: IconName.Flash,
    title: 'kyc.verify_identity.benefit_reuse_title',
    description: 'kyc.verify_identity.benefit_reuse_description',
  },
  {
    id: 'control',
    icon: IconName.Key,
    title: 'kyc.verify_identity.benefit_control_title',
    description: 'kyc.verify_identity.benefit_control_description',
  },
  {
    id: 'delete',
    icon: IconName.Trash,
    title: 'kyc.verify_identity.benefit_delete_title',
    description: 'kyc.verify_identity.benefit_delete_description',
  },
] as const;

interface KycVerifyIdentityV2Props {
  /** Moves to the verification-partners page. */
  onContinue: () => void;
  /**
   * Who else MetaMask passes the user's details to, besides idOS. Omitted:
   * idOS only (VBA). 'kalshi' names Kalshi too, since each new recipient
   * needs its own consent.
   */
  dataRecipient?: 'kalshi';
  /**
   * Reports terms progress. Nothing is reported without it, so each product
   * passes its own reporter (VBA passes `trackIdentityTerms`).
   */
  onTermsProgress?: (status: KycIdentityTermsStatus) => void;
}

/**
 * Page 1 of identity verification: what the user is about to do, who verifies
 * it, and the MetaMask consent needed to pass their details to idOS.
 *
 * Continue is never gated on the pages after it. The partner page loads its own
 * documents and shows its own loading and retry state.
 */
const KycVerifyIdentityV2 = ({
  onContinue,
  dataRecipient,
  onTermsProgress,
}: KycVerifyIdentityV2Props) => {
  const tw = useTailwind();

  useScreenPerformance({
    config: KYC_SCREEN_PERFORMANCE_CONFIG,
    screenId: KYC_SCREEN_ID.IDENTITY_VERIFICATION_TERMS,
    contentReady: true,
    contentState: KYC_SCREEN_CONTENT_STATE.POPULATED,
    // That trace is the VBA funnel's. Another recipient does not report it
    // until that flow has its own trace config.
    enabled: dataRecipient === undefined,
  });

  useEffect(() => {
    onTermsProgress?.('page1_viewed');
  }, [onTermsProgress]);

  const handleContinue = useCallback(() => {
    fireImpact(ImpactMoment.PrimaryCTA);
    onTermsProgress?.('page1_accepted');
    onContinue();
  }, [onContinue, onTermsProgress]);

  const openKycLink = useOpenKycLink();

  return (
    <>
      <ScrollView
        contentContainerStyle={tw.style('flex-grow pb-4')}
        testID={KycVerifyIdentityV2SelectorsIDs.CONTAINER}
      >
        <TitleStandard
          title={strings('kyc.verify_identity.title')}
          bottomLabel={
            <Text
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
            >
              <Text
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Medium}
                color={TextColor.TextAlternative}
              >
                {strings('kyc.verify_identity.subtitle')}
              </Text>{' '}
              <TextButton
                variant={TextVariant.BodySm}
                onPress={() =>
                  void openKycLink(IDENTITY_VERIFICATION_LEARN_MORE_URL)
                }
                testID={KycVerifyIdentityV2SelectorsIDs.LEARN_MORE_LINK}
              >
                {strings('kyc.verify_identity.learn_more')}
              </TextButton>
            </Text>
          }
          className="px-4 pb-4 pt-2"
        />
        <Box>
          {VERIFICATION_STEPS.map((step) => (
            <ListItem
              key={step.id}
              variant={ListItemVariant.OneLine}
              avatar={
                <AvatarIcon
                  iconName={step.icon}
                  severity={AvatarIconSeverity.Neutral}
                  size={AvatarIconSize.Lg}
                />
              }
              title={strings(step.title)}
              testID={`${KycVerifyIdentityV2SelectorsIDs.STEP}-${step.id}`}
            />
          ))}
        </Box>

        {/* Inset to the content margin. 8px margin each side plus the last
              row's 12px bottom padding and the heading's 12px top padding:
              20px above and below. */}
        <Box className="px-4">
          <SectionDivider
            marginVertical={2}
            testID={KycVerifyIdentityV2SelectorsIDs.PARTNER_DIVIDER}
          />
        </Box>

        {/* 6px below plus the first row's 8px top padding: a 14px gap, tighter
              than the 20px above so the heading reads with its rows. */}
        <Text
          variant={TextVariant.BodyLg}
          fontWeight={FontWeight.Bold}
          className="px-4 pb-1.5 pt-3"
        >
          {strings('kyc.verify_identity.partner_title')}
        </Text>
        <Box>
          {BENEFITS.map((benefit) => (
            <ListItem
              key={benefit.id}
              variant={ListItemVariant.MultiLine}
              className="min-h-0 justify-start py-2"
              avatar={
                <AvatarIcon
                  iconName={benefit.icon}
                  severity={AvatarIconSeverity.Neutral}
                  size={AvatarIconSize.Lg}
                />
              }
              title={strings(benefit.title)}
              description={strings(benefit.description)}
              testID={`${KycVerifyIdentityV2SelectorsIDs.BENEFIT}-${benefit.id}`}
            />
          ))}
        </Box>
      </ScrollView>

      <Box className="gap-4 border-t border-muted px-4 pb-2 pt-4">
        <SentenceWithLinks
          i18nKey={
            dataRecipient === 'kalshi'
              ? 'kyc.verify_identity.agreement_kalshi'
              : 'kyc.verify_identity.agreement'
          }
          className="text-center"
          testID={KycVerifyIdentityV2SelectorsIDs.AGREEMENT}
          links={{
            termsOfUse: {
              label: strings('kyc.verify_identity.agreement_terms_of_use'),
              url: METAMASK_TERMS_URL,
              testID: KycVerifyIdentityV2SelectorsIDs.METAMASK_TERMS_LINK,
            },
            privacyNotice: {
              label: strings('kyc.verify_identity.agreement_privacy_notice'),
              url: METAMASK_PRIVACY_POLICY_URL,
              testID:
                KycVerifyIdentityV2SelectorsIDs.METAMASK_PRIVACY_POLICY_LINK,
            },
          }}
        />
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={handleContinue}
          testID={KycVerifyIdentityV2SelectorsIDs.CONTINUE_BUTTON}
        >
          {strings('kyc.verify_identity.agree_and_continue_button')}
        </Button>
      </Box>
    </>
  );
};

export default KycVerifyIdentityV2;
