import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import {
  BottomSheet,
  type BottomSheetRef,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Label,
  Text,
  TextColor,
  TextField,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import type { RootState } from '../../../../../reducers';
import {
  canAcceptMoneyReferralInvite,
  selectMoneyReferralAllowedForGeo,
  selectPendingMoneyReferralCode,
  selectReferralMeEntry,
} from '../../../../../reducers/rewardsMoney/selectors';
import { clearPendingReferralCode } from '../../../../../reducers/rewardsMoney';
import type { ReferralLocalizedText } from '../../../../../core/Engine/controllers/rewards-money-controller/types';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { InviteTermsLink } from '../InviteTermsLink';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import type {
  MoneyReferralEntryType,
  RewardsMoneyInviteSheetParams,
} from '../../types/navigation';
import { selectSessionProfileId } from '../../../../../selectors/identity';
import {
  useAcceptMoneyReferralCode,
  type ReferralRefusalReason,
} from '../../hooks/useAcceptMoneyReferralCode';
import { useValidateMoneyReferralCode } from '../../hooks/useValidateMoneyReferralCode';
import {
  MONEY_REFERRAL_CODE_MAX_LENGTH,
  MONEY_REFERRAL_CODE_MIN_LENGTH,
} from '../../utils/moneyReferralCode';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { resolveInviteTermsLink } from '../../utils/inviteTermsLink';

export const ACCEPT_INVITE_SHEET_TEST_IDS = {
  CONTAINER: 'accept-invite-sheet',
  CLOSE: 'accept-invite-sheet-close',
  BODY: 'accept-invite-sheet-body',
  CODE_FIELD: 'accept-invite-sheet-code-field',
  CODE_INPUT: 'accept-invite-sheet-code-input',
  CODE_ERROR: 'accept-invite-sheet-code-error',
  DECLINE: 'accept-invite-sheet-decline',
  ACCEPT: 'accept-invite-sheet-accept',
  TERMS_LINK: 'accept-invite-sheet-terms-link',
} as const;

/** Alphanumeric upper-case only, capped at the Money code max length. */
const normalizeInviteCodeInput = (value: string) =>
  value
    .replace(/[^a-zA-Z0-9]/gu, '')
    .toUpperCase()
    .slice(0, MONEY_REFERRAL_CODE_MAX_LENGTH);

/**
 * Invite copy, resolved per key.
 *
 * The server owns this screen's words when referral-me data is available.
 * Local strings keep a deeplink invite readable before the user has opted in
 * or when the eligibility read is unavailable.
 */
function useInviteCopy(localizedText: ReferralLocalizedText | undefined) {
  return useMemo(
    () => ({
      title:
        localizedText?.inviteTitle ??
        strings('rewards.vip.splash_accept_invite'),
      body: localizedText?.inviteMessageBody ?? '',
      termsLink: resolveInviteTermsLink(localizedText),
      codeLabel:
        localizedText?.inviteReferralCode ??
        strings('rewards.referral.referral_code'),
      decline:
        localizedText?.inviteDecline ?? strings('rewards.vip.splash_not_now'),
      accept:
        localizedText?.inviteAccept ??
        strings('rewards.vip.referee_splash_continue'),
    }),
    [localizedText],
  );
}

export interface AcceptInviteSheetProps {
  route: {
    params?: RewardsMoneyInviteSheetParams;
  };
}

/**
 * Root modal for accepting a Money referral invite.
 *
 * Opened for a plain user or a cashback-experiment member. Registration
 * belongs to `useAcceptMoneyReferralCode`: it keeps the sheet open on a
 * refusal and dismisses it itself once the role has been read back.
 *
 * Header close / swipe / overlay dismiss without declining; the Decline CTA
 * is the explicit declined path. While a registration is in flight the sheet
 * is not interactable, so overlay, swipe, and hardware back cannot unmount it
 * before the accepted splash opens. A confirmed geo exclusion closes the sheet
 * the same way a non-NONE variant does — the invite is not offered there.
 * Region copy is still kept for edge cases: a race before the dismiss
 * effect runs, and a server GEO refusal when client geo failed open.
 */
const AcceptInviteSheet: React.FC<AcceptInviteSheetProps> = ({ route }) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const dispatch = useDispatch();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const sheetRef = useRef<BottomSheetRef>(null);
  const pendingReferralCode = useSelector(selectPendingMoneyReferralCode);
  const [offeredReferralCode, setOfferedReferralCode] = useState(
    route.params?.referralCode,
  );
  if (
    route.params?.referralCode &&
    pendingReferralCode &&
    pendingReferralCode !== offeredReferralCode
  ) {
    setOfferedReferralCode(pendingReferralCode);
  }
  const initialReferralCode = offeredReferralCode ?? '';
  const entryType = route.params?.entryType;
  const hasTrackedOfferViewedRef = useRef(false);
  const hasRespondedRef = useRef(false);
  const acceptInFlightRef = useRef(false);
  // Mirrors the ref for the terms link, which can only see props. Set in the
  // same turn as the ref so a tap during accept cannot open the browser.
  const [acceptLocked, setAcceptLocked] = useState(false);
  // Once Accept has been pressed, a late geo exclusion must not close the
  // sheet: that would interrupt registerReferee, hide a server region
  // refusal, or pop the accepted splash after a successful navigate.
  const acceptStartedRef = useRef(false);

  const profileId = useSelector(selectSessionProfileId);
  const referralMeEntry = useSelector((state: RootState) =>
    selectReferralMeEntry(state, profileId),
  );
  const acceptAllowedForGeo = useSelector((state: RootState) =>
    selectMoneyReferralAllowedForGeo(state, profileId),
  );
  const referralMe = referralMeEntry?.data ?? undefined;

  // A deeplink's code is answered once the user dismisses it, so it does not
  // prompt again in this session. A programmatic unmount leaves it pending. A
  // newer link that arrived meanwhile stays pending after this sheet closes.
  // After an accept, the accepted splash clears it instead, so the push
  // pre-prompt waits for the splash too. A sheet opened without a code (manual
  // entry) answers nothing, so a concurrent deeplink code must stay pending.
  const hasAcceptedRef = useRef(false);
  const shouldAnswerOnUnmountRef = useRef(false);
  const offeredReferralCodeRef = useRef(offeredReferralCode);
  offeredReferralCodeRef.current = offeredReferralCode;
  const handleAccepted = useCallback(() => {
    hasAcceptedRef.current = true;
  }, []);
  useEffect(
    () => () => {
      if (
        !hasAcceptedRef.current &&
        shouldAnswerOnUnmountRef.current &&
        offeredReferralCodeRef.current
      ) {
        dispatch(clearPendingReferralCode(offeredReferralCodeRef.current));
      }
    },
    [dispatch],
  );

  // Once this sheet has shown an eligible invite, accept's own refresh to
  // REFEREE is not a reason to pop. Only a first settled payload that already
  // holds REFERRER or REFEREE (stale deeplink) is.
  const hasSeenEligibleInviteRef = useRef(false);
  if (referralMe && canAcceptMoneyReferralInvite(referralMe)) {
    hasSeenEligibleInviteRef.current = true;
  }
  const shouldDismissForReferralVariant =
    referralMe !== null &&
    referralMe !== undefined &&
    !canAcceptMoneyReferralInvite(referralMe) &&
    !hasSeenEligibleInviteRef.current;
  const copy = useInviteCopy(referralMe?.localized_text);

  const {
    referralCode,
    setReferralCode,
    isValidating,
    isValid,
    isUnknownError,
  } = useValidateMoneyReferralCode(initialReferralCode);
  const {
    acceptReferralCode,
    isLoading: isAccepting,
    errorMessage: registerError,
    refusalReason,
    acceptBlockedUntil,
    clearError,
  } = useAcceptMoneyReferralCode();

  const prevOfferedReferralCodeRef = useRef(offeredReferralCode);
  useEffect(() => {
    if (prevOfferedReferralCodeRef.current !== offeredReferralCode) {
      prevOfferedReferralCodeRef.current = offeredReferralCode;
      hasTrackedOfferViewedRef.current = false;
      hasRespondedRef.current = false;
      clearError();
    }
  }, [clearError, offeredReferralCode]);

  // Confirmed exclusion only — unknown geo fails open and stays on screen.
  // After Accept has started (or while it is loading), keep the sheet
  // mounted so registration and its refusal copy own the outcome.
  const shouldDismissForGeo =
    !acceptAllowedForGeo && !acceptStartedRef.current && !isAccepting;
  const shouldAutoDismiss =
    shouldDismissForReferralVariant || shouldDismissForGeo;

  const hasCodeToValidate =
    referralCode.length >= MONEY_REFERRAL_CODE_MIN_LENGTH;
  // A code the server rejected, as opposed to validation that could not run.
  const isRejectedCode =
    hasCodeToValidate && !isValidating && !isValid && !isUnknownError;
  const geoBlockedMessage = !acceptAllowedForGeo
    ? strings('rewards.onboarding.not_supported_region_description')
    : '';
  const errorMessage =
    registerError ||
    geoBlockedMessage ||
    (isRejectedCode
      ? strings('rewards.error_messages.invalid_referral_code')
      : isUnknownError
        ? strings('rewards.error_messages.something_went_wrong')
        : '');

  // A code that could not be validated is still offered to the server, which
  // is the authority on it; a rejected one would only be refused again.
  const isRateLimited =
    acceptBlockedUntil !== null && Date.now() < acceptBlockedUntil;
  // Geo exclusion disables Accept until the auto-dismiss effect runs, and
  // still gates a press if the sheet is briefly still mounted.
  const canAccept =
    hasCodeToValidate &&
    !isValidating &&
    !isRejectedCode &&
    !isAccepting &&
    !isRateLimited &&
    acceptAllowedForGeo;

  const isOfferOnScreen = !shouldAutoDismiss;

  useEffect(() => {
    if (!isOfferOnScreen || hasTrackedOfferViewedRef.current) {
      return;
    }
    hasTrackedOfferViewedRef.current = true;
    trackEvent(
      createEventBuilder(
        MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
      )
        .addProperties({
          interaction_type: 'viewed',
          ...(initialReferralCode
            ? { referral_code: initialReferralCode }
            : {}),
          entry_type: entryType,
        })
        .build(),
    );
  }, [
    createEventBuilder,
    entryType,
    initialReferralCode,
    isOfferOnScreen,
    trackEvent,
  ]);

  // One answer per sheet, and the first one recorded is the answer: a close
  // that follows Accept or Decline is the sheet acting on that press, not a
  // second interaction. An answer also requires the matching viewed
  // interaction.
  // `refused` is not an answer: the sheet stays open, so it does not lock
  // this guard.
  const trackResponded = useCallback(
    (interactionType: 'accepted' | 'declined' | 'dismissed') => {
      if (hasRespondedRef.current) {
        return;
      }
      hasRespondedRef.current = true;
      if (!hasTrackedOfferViewedRef.current) {
        return;
      }
      const properties: {
        referral_code: string;
        interaction_type: 'accepted' | 'declined' | 'dismissed';
        entry_type?: MoneyReferralEntryType;
        refusal_reason?: ReferralRefusalReason;
      } = {
        referral_code: referralCode,
        interaction_type: interactionType,
        entry_type: entryType,
      };
      if (
        refusalReason &&
        (interactionType === 'declined' || interactionType === 'dismissed')
      ) {
        properties.refusal_reason = refusalReason;
      }
      trackEvent(
        createEventBuilder(
          MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
        )
          .addProperties(properties)
          .build(),
      );
    },
    [createEventBuilder, entryType, referralCode, refusalReason, trackEvent],
  );

  // Failed Accept: the user tried to take the invite and the server turned
  // them away. Does not lock the one-answer guard, so a later answer or
  // another failed Accept can still fire.
  const trackRefused = useCallback(
    (reason: ReferralRefusalReason) => {
      if (!hasTrackedOfferViewedRef.current) {
        return;
      }
      trackEvent(
        createEventBuilder(
          MetaMetricsEvents.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
        )
          .addProperties({
            referral_code: referralCode,
            interaction_type: 'refused',
            refusal_reason: reason,
            entry_type: entryType,
          })
          .build(),
      );
    },
    [createEventBuilder, entryType, referralCode, trackEvent],
  );

  const handleChangeReferralCode = useCallback(
    (code: string) => {
      clearError();
      setReferralCode(normalizeInviteCodeInput(code));
    },
    [clearError, setReferralCode],
  );

  // Only this button refuses the invite. Every other way out of the sheet
  // leaves the offer standing, so it reports `dismissed` instead.
  const handleDecline = useCallback(() => {
    // Dismissing mid-registration would leave the write unattended, and it is
    // about to dismiss the sheet itself.
    if (isAccepting || acceptInFlightRef.current) {
      return;
    }
    shouldAnswerOnUnmountRef.current = true;
    trackResponded('declined');
    sheetRef.current?.onCloseBottomSheet();
  }, [isAccepting, trackResponded]);

  const handleClose = useCallback(() => {
    if (isAccepting || acceptInFlightRef.current) {
      return;
    }
    shouldAnswerOnUnmountRef.current = true;
    trackResponded('dismissed');
    sheetRef.current?.onCloseBottomSheet();
  }, [isAccepting, trackResponded]);

  const handleAccept = useCallback(() => {
    if (!canAccept || acceptInFlightRef.current) {
      return;
    }
    // Accept is about to refresh me to REFEREE. Record that this sheet was
    // the invite, so that write cannot be read as a stale deeplink.
    hasSeenEligibleInviteRef.current = true;
    acceptStartedRef.current = true;
    // Registration is the accept. A refused write leaves the sheet open, so
    // `accepted` must not lock the funnel until the hook reports accepted.
    acceptInFlightRef.current = true;
    setAcceptLocked(true);
    acceptReferralCode(referralCode, { onAccepted: handleAccepted })
      .then((result) => {
        if (result.accepted) {
          trackResponded('accepted');
          return;
        }
        if (result.refusalReason) {
          trackRefused(result.refusalReason);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        acceptInFlightRef.current = false;
        setAcceptLocked(false);
      });
  }, [
    acceptReferralCode,
    canAccept,
    handleAccepted,
    referralCode,
    trackRefused,
    trackResponded,
  ]);

  const handleGoBack = useCallback(() => {
    if (isAccepting || acceptInFlightRef.current) {
      return;
    }
    // Reached by a swipe, the overlay and hardware back, and also by the sheet
    // finishing a close this screen asked for — which the one-answer guard
    // above is what keeps from overwriting that answer.
    shouldAnswerOnUnmountRef.current = true;
    trackResponded('dismissed');
    navigation.goBack();
  }, [isAccepting, navigation, trackResponded]);

  useEffect(() => {
    if (shouldDismissForReferralVariant) {
      shouldAnswerOnUnmountRef.current = true;
      if (hasTrackedOfferViewedRef.current) {
        trackResponded('dismissed');
      }
      navigation.goBack();
      return;
    }
    if (!shouldDismissForGeo) {
      return;
    }
    // Same in-flight posture as handleGoBack / handleClose / handleDecline:
    // never pop mid-registerReferee. acceptStartedRef also covers a late geo
    // flip after a refused write (keep the region error) or after accept has
    // already navigated to the splash.
    if (isAccepting || acceptInFlightRef.current || acceptStartedRef.current) {
      return;
    }
    shouldAnswerOnUnmountRef.current = true;
    // `trackResponded` no-ops when the offer was never viewed (geo known at
    // open). If geo landed after a viewed offer, pair that viewed with
    // dismissed rather than leave the funnel unanswered.
    trackResponded('dismissed');
    navigation.goBack();
  }, [
    isAccepting,
    navigation,
    shouldDismissForGeo,
    shouldDismissForReferralVariant,
    trackResponded,
  ]);

  const termsLink = copy.termsLink;

  // `roles` decides whether this profile may still accept an invite. Do not
  // flash an unusable invite while closing a stale deeplink for an existing
  // referrer or referee, or a geo-blocked country.
  if (shouldAutoDismiss) {
    return null;
  }

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={handleGoBack}
      isInteractable={!isAccepting}
      testID={ACCEPT_INVITE_SHEET_TEST_IDS.CONTAINER}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{ testID: ACCEPT_INVITE_SHEET_TEST_IDS.CLOSE }}
      >
        {copy.title}
      </BottomSheetHeaderGlass>
      <Box className="px-4">
        {Boolean(copy.body) && (
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextDefault}
            testID={ACCEPT_INVITE_SHEET_TEST_IDS.BODY}
          >
            {copy.body}
            {termsLink ? (
              <>
                {' '}
                <InviteTermsLink
                  link={termsLink}
                  disabled={isAccepting || acceptLocked}
                  testID={ACCEPT_INVITE_SHEET_TEST_IDS.TERMS_LINK}
                />
              </>
            ) : null}
          </Text>
        )}
        <Box
          className="mb-6 mt-4 flex flex-col gap-y-2"
          testID={ACCEPT_INVITE_SHEET_TEST_IDS.CODE_FIELD}
        >
          <Label fontWeight={FontWeight.Medium}>{copy.codeLabel}</Label>
          <TextField
            value={referralCode}
            onChangeText={handleChangeReferralCode}
            isDisabled={isAccepting}
            isError={Boolean(errorMessage)}
            autoFocus={referralCode.length === 0}
            inputProps={{
              autoCapitalize: 'characters',
              autoCorrect: false,
              autoComplete: 'off',
              maxLength: MONEY_REFERRAL_CODE_MAX_LENGTH,
              accessibilityLabel: copy.codeLabel,
              testID: ACCEPT_INVITE_SHEET_TEST_IDS.CODE_INPUT,
            }}
          />
          {Boolean(errorMessage) && (
            <Text
              variant={TextVariant.BodySm}
              className="mt-1 text-error-default"
              testID={ACCEPT_INVITE_SHEET_TEST_IDS.CODE_ERROR}
            >
              {errorMessage}
            </Text>
          )}
        </Box>
      </Box>
      <Box className="gap-3 px-4">
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          isLoading={isAccepting}
          isDisabled={!canAccept}
          onPress={handleAccept}
          testID={ACCEPT_INVITE_SHEET_TEST_IDS.ACCEPT}
        >
          {copy.accept}
        </Button>
        <Button
          variant={ButtonVariant.Tertiary}
          size={ButtonSize.Lg}
          isFullWidth
          isDisabled={isAccepting}
          onPress={handleDecline}
          testID={ACCEPT_INVITE_SHEET_TEST_IDS.DECLINE}
        >
          {copy.decline}
        </Button>
      </Box>
    </BottomSheet>
  );
};

export default AcceptInviteSheet;
