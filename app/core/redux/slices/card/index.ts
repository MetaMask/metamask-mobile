import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { createSelector } from 'reselect';
import { RootState } from '../../../../reducers';
import { CardEntryPoint } from '../../../../components/UI/Card/util/metrics';
import type { ImmersveNextAction } from '../../../../components/UI/Card/util/immersvePrerequisites';

export interface OnboardingState {
  onboardingId: string | null;
  contactVerificationId: string | null;
  consentSetId: string | null;
  // Immersve funding source created at sign-up; consumed by the
  // spending-prerequisites flow (KYC / funding polling) in later steps.
  immersveFundingSourceId: string | null;
}

export interface CardSliceState {
  onboarding: OnboardingState;
  isDaimoDemo: boolean;
  pendingMoneyAccountCardLink: CardEntryPoint | null;
  /**
   * True after a Money account funding approval was submitted and Immersve
   * has not yet reported spending as active. Session-only.
   */
  immersveFundingSettling: boolean;
  /**
   * The Immersve setup step the last provisioning check resolved, shared by
   * every screen that runs one. A screen that mounts mid-setup shows it while
   * its own check runs, instead of the "Checking your card" waiting view.
   * Session-only.
   */
  immersveLastSetupStep: ImmersveNextAction['type'] | null;
  cardArrivalAnimationSeen: boolean;
  /** Armed by the developer-options reset; consumed on arrival, not persisted. */
  cardArrivalPreviewRequested: boolean;
  /** One-time Apple Pay availability splash on Card Home. */
  applePaySplashSeen: boolean;
  /**
   * MOCKUP PREVIEW (Apple Pay unavailable proposal). Forces the
   * "Apple Pay is not available in this region" state so design and product
   * can review the affected screens without a card in an affected market.
   * Set from Card developer options. Not a product flag.
   */
  applePayUnavailablePreview: boolean;
}

export const initialState: CardSliceState = {
  onboarding: {
    onboardingId: null,
    contactVerificationId: null,
    consentSetId: null,
    immersveFundingSourceId: null,
  },
  isDaimoDemo: false,
  pendingMoneyAccountCardLink: null,
  immersveFundingSettling: false,
  immersveLastSetupStep: null,
  cardArrivalAnimationSeen: false,
  cardArrivalPreviewRequested: false,
  applePaySplashSeen: false,
  applePayUnavailablePreview: false,
};

const name = 'card';

const slice = createSlice({
  name,
  initialState,
  reducers: {
    resetCardState: () => initialState,
    setIsDaimoDemo: (state, action: PayloadAction<boolean>) => {
      state.isDaimoDemo = action.payload;
    },
    setOnboardingId: (state, action: PayloadAction<string | null>) => {
      state.onboarding.onboardingId = action.payload;
    },
    setContactVerificationId: (state, action: PayloadAction<string | null>) => {
      state.onboarding.contactVerificationId = action.payload;
    },
    setConsentSetId: (state, action: PayloadAction<string | null>) => {
      state.onboarding.consentSetId = action.payload;
    },
    setImmersveFundingSourceId: (
      state,
      action: PayloadAction<string | null>,
    ) => {
      state.onboarding.immersveFundingSourceId = action.payload;
    },
    resetOnboardingState: (state) => {
      state.onboarding = {
        onboardingId: null,
        contactVerificationId: null,
        consentSetId: null,
        immersveFundingSourceId: null,
      };
    },
    setPendingMoneyAccountCardLink: (
      state,
      action: PayloadAction<CardEntryPoint | null>,
    ) => {
      state.pendingMoneyAccountCardLink = action.payload;
    },
    setImmersveFundingSettling: (state, action: PayloadAction<boolean>) => {
      state.immersveFundingSettling = action.payload;
    },
    setImmersveLastSetupStep: (
      state,
      action: PayloadAction<ImmersveNextAction['type'] | null>,
    ) => {
      state.immersveLastSetupStep = action.payload;
    },
    setCardArrivalAnimationSeen: (state, action: PayloadAction<boolean>) => {
      state.cardArrivalAnimationSeen = action.payload;
    },
    setCardArrivalPreviewRequested: (state, action: PayloadAction<boolean>) => {
      state.cardArrivalPreviewRequested = action.payload;
    },
    setApplePaySplashSeen: (state, action: PayloadAction<boolean>) => {
      state.applePaySplashSeen = action.payload;
    },
    setApplePayUnavailablePreview: (state, action: PayloadAction<boolean>) => {
      state.applePayUnavailablePreview = action.payload;
    },
  },
});

const { actions, reducer } = slice;

export default reducer;

// Base selectors
const selectCardState = (state: RootState) => state[name];

export const selectIsDaimoDemo = createSelector(
  selectCardState,
  (card) => card.isDaimoDemo,
);

export const selectOnboardingId = createSelector(
  selectCardState,
  (card) => card.onboarding.onboardingId,
);

export const selectContactVerificationId = createSelector(
  selectCardState,
  (card) => card.onboarding.contactVerificationId,
);

export const selectConsentSetId = createSelector(
  selectCardState,
  (card) => card.onboarding.consentSetId,
);

export const selectImmersveFundingSourceId = createSelector(
  selectCardState,
  (card) => card.onboarding.immersveFundingSourceId,
);

export const selectPendingMoneyAccountCardLink = createSelector(
  selectCardState,
  (card) => card.pendingMoneyAccountCardLink,
);

export const selectImmersveFundingSettling = createSelector(
  selectCardState,
  (card) => card.immersveFundingSettling ?? false,
);

export const selectImmersveLastSetupStep = createSelector(
  selectCardState,
  (card) => card.immersveLastSetupStep ?? null,
);

export const selectCardArrivalAnimationSeen = createSelector(
  selectCardState,
  (card) => card.cardArrivalAnimationSeen,
);

export const selectCardArrivalPreviewRequested = createSelector(
  selectCardState,
  (card) => card.cardArrivalPreviewRequested,
);

export const selectApplePaySplashSeen = createSelector(
  selectCardState,
  (card) => card?.applePaySplashSeen ?? false,
);

export const selectApplePayUnavailablePreview = createSelector(
  selectCardState,
  (card) => card?.applePayUnavailablePreview ?? false,
);

// Actions
export const {
  resetCardState,
  setOnboardingId,
  setContactVerificationId,
  setConsentSetId,
  setImmersveFundingSourceId,
  setImmersveLastSetupStep,
  resetOnboardingState,
  setIsDaimoDemo,
  setPendingMoneyAccountCardLink,
  setImmersveFundingSettling,
  setCardArrivalAnimationSeen,
  setCardArrivalPreviewRequested,
  setApplePaySplashSeen,
  setApplePayUnavailablePreview,
} = actions;
