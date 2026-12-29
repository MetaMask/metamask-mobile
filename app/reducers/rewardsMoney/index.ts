import { createSlice, PayloadAction, type Action } from '@reduxjs/toolkit';
import type {
  ClaimDto,
  CommissionEntryView,
  EarningsSummaryDto,
  MechanismsView,
  LedgerEarningEntryDto,
  LedgerEntryDto,
  ReferralFunnelDto,
  ReferralMeDto,
} from '../../core/Engine/controllers/rewards-money-controller/types';

interface ProfileEntry<TData> {
  loading: boolean;
  error: boolean;
  data: TData | null;
}

export type ReferralMeEntry = ProfileEntry<ReferralMeDto>;

export type EarningsSummaryEntry = ProfileEntry<EarningsSummaryDto>;

export type ReferralFunnelEntry = ProfileEntry<ReferralFunnelDto>;

export interface RewardsMoneyState {
  referralMe: Record<string, ReferralMeEntry>;
  earningsSummary: Record<string, EarningsSummaryEntry>;
  referralFunnel: Record<string, ReferralFunnelEntry>;
  /** First page of follow-trade commissions, keyed by Hydra profile id. */
  commissions: Record<string, CommissionEntryView[]>;
  /**
   * `claim_open` from this session's commissions page, keyed by Hydra profile
   * id. Dropped on rehydrate so a restored flag cannot submit follow-trade
   * before this session asks the server again.
   */
  commissionMechanisms: Record<string, MechanismsView>;
  /** First page of self-earned cashback ledger rows, keyed by Hydra profile id. */
  cashbackLedger: Record<string, LedgerEarningEntryDto[]>;
  /**
   * First page of referral earnings (`REFERRAL_REV_SHARE` accruals only),
   * keyed by Hydra profile id. Shown while the first page refetches.
   */
  referralEarningsLedger: Record<string, LedgerEarningEntryDto[]>;
  /**
   * First page of the unified earnings ledger (accruals and settled claims),
   * keyed by Hydra profile id.
   */
  earningsHistory: Record<string, LedgerEntryDto[]>;
  /**
   * First page of `GET /earnings/claim/me`, the open claims the ledger does
   * not carry, keyed by Hydra profile id.
   */
  inFlightClaims: Record<string, ClaimDto[]>;
  /**
   * Epoch ms until Claim is enabled again after a refusal's `Retry-After`,
   * keyed by Hydra profile id. Survives leaving the Earnings tab.
   */
  claimWaitingUntil: Record<string, number>;
  /**
   * Claim button lock for one profile. `in_progress` is a claim this session
   * has not finished. `awaiting_fresh_summary` is a paid claim whose balance
   * refresh failed, or an address this phone cannot sign. `summaryKey` is the
   * claimable figures that lock was taken against. Dropped on rehydrate, so a
   * killed session cannot leave Claim disabled.
   */
  claimLocks: Record<string, ClaimLock>;
  /**
   * Referral code from the `ref` param of the last deeplink the user
   * continued past the interstitial, waiting for the invite sheet. A newer
   * link replaces it. Dropped on rehydrate: the code belongs to the session
   * that opened the link.
   */
  pendingReferralCode: string | null;
  /**
   * Last pending code that was cleared, so the same link parsed again later
   * in the session cannot prompt twice. Dropped on rehydrate.
   */
  answeredReferralCode: string | null;
  /**
   * True while a deeplink carrying `ref` is still being handled (waiting for
   * the navigator or the interstitial). The invite sheet and the push
   * pre-prompt both wait for it. Dropped on rehydrate.
   */
  isReferralLinkPending: boolean;
}

export type ClaimLockStatus = 'in_progress' | 'awaiting_fresh_summary';

export interface ClaimLock {
  status: ClaimLockStatus;
  summaryKey: string;
}

export const initialState: RewardsMoneyState = {
  referralMe: {},
  earningsSummary: {},
  referralFunnel: {},
  commissions: {},
  commissionMechanisms: {},
  cashbackLedger: {},
  referralEarningsLedger: {},
  earningsHistory: {},
  inFlightClaims: {},
  claimWaitingUntil: {},
  claimLocks: {},
  pendingReferralCode: null,
  answeredReferralCode: null,
  isReferralLinkPending: false,
};

interface RehydrateAction extends Action<'persist/REHYDRATE'> {
  payload?: {
    rewardsMoney?: RewardsMoneyState;
  };
}

function settleEntries<TData>(
  entries: Record<string, ProfileEntry<TData>> | undefined,
): Record<string, ProfileEntry<TData>> {
  if (!entries) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(entries).map(([profileId, entry]) => [
      profileId,
      { data: entry?.data ?? null, loading: false, error: false },
    ]),
  );
}

function getOrCreateEntry<TData>(
  map: Record<string, ProfileEntry<TData>>,
  profileId: string,
): ProfileEntry<TData> {
  if (!map[profileId]) {
    map[profileId] = { loading: false, error: false, data: null };
  }
  return map[profileId];
}

const rewardsMoneySlice = createSlice({
  name: 'rewardsMoney',
  initialState,
  reducers: {
    setReferralMeLoading: (
      state,
      action: PayloadAction<{ profileId: string; loading: boolean }>,
    ) => {
      const entry = getOrCreateEntry(
        state.referralMe,
        action.payload.profileId,
      );
      entry.loading = action.payload.loading;
    },
    setReferralMeError: (
      state,
      action: PayloadAction<{ profileId: string; error: boolean }>,
    ) => {
      const entry = getOrCreateEntry(
        state.referralMe,
        action.payload.profileId,
      );
      entry.error = action.payload.error;
    },
    setReferralMe: (
      state,
      action: PayloadAction<{ profileId: string; data: ReferralMeDto | null }>,
    ) => {
      const entry = getOrCreateEntry(
        state.referralMe,
        action.payload.profileId,
      );
      entry.loading = false;
      entry.error = false;
      entry.data = action.payload.data;
    },
    setEarningsSummaryLoading: (
      state,
      action: PayloadAction<{ profileId: string; loading: boolean }>,
    ) => {
      const entry = getOrCreateEntry(
        state.earningsSummary,
        action.payload.profileId,
      );
      entry.loading = action.payload.loading;
    },
    setEarningsSummaryError: (
      state,
      action: PayloadAction<{ profileId: string; error: boolean }>,
    ) => {
      const entry = getOrCreateEntry(
        state.earningsSummary,
        action.payload.profileId,
      );
      entry.error = action.payload.error;
    },
    setEarningsSummary: (
      state,
      action: PayloadAction<{
        profileId: string;
        data: EarningsSummaryDto | null;
      }>,
    ) => {
      const entry = getOrCreateEntry(
        state.earningsSummary,
        action.payload.profileId,
      );
      entry.loading = false;
      entry.error = false;
      entry.data = action.payload.data;
    },
    setReferralFunnelLoading: (
      state,
      action: PayloadAction<{ profileId: string; loading: boolean }>,
    ) => {
      const entry = getOrCreateEntry(
        state.referralFunnel,
        action.payload.profileId,
      );
      entry.loading = action.payload.loading;
    },
    setReferralFunnelError: (
      state,
      action: PayloadAction<{ profileId: string; error: boolean }>,
    ) => {
      const entry = getOrCreateEntry(
        state.referralFunnel,
        action.payload.profileId,
      );
      entry.error = action.payload.error;
    },
    setReferralFunnel: (
      state,
      action: PayloadAction<{
        profileId: string;
        data: ReferralFunnelDto | null;
      }>,
    ) => {
      const entry = getOrCreateEntry(
        state.referralFunnel,
        action.payload.profileId,
      );
      entry.loading = false;
      entry.error = false;
      entry.data = action.payload.data;
    },
    setCommissionMechanisms: (
      state,
      action: PayloadAction<{
        profileId: string;
        mechanisms: MechanismsView;
      }>,
    ) => {
      state.commissionMechanisms[action.payload.profileId] =
        action.payload.mechanisms;
    },
    setCommissions: (
      state,
      action: PayloadAction<{
        profileId: string;
        items: CommissionEntryView[];
      }>,
    ) => {
      state.commissions[action.payload.profileId] = action.payload.items;
    },
    setCashbackLedger: (
      state,
      action: PayloadAction<{
        profileId: string;
        items: LedgerEarningEntryDto[];
      }>,
    ) => {
      state.cashbackLedger[action.payload.profileId] = action.payload.items;
    },
    setReferralEarningsLedger: (
      state,
      action: PayloadAction<{
        profileId: string;
        items: LedgerEarningEntryDto[];
      }>,
    ) => {
      state.referralEarningsLedger[action.payload.profileId] =
        action.payload.items;
    },
    setEarningsHistory: (
      state,
      action: PayloadAction<{
        profileId: string;
        items: LedgerEntryDto[];
      }>,
    ) => {
      state.earningsHistory[action.payload.profileId] = action.payload.items;
    },
    setInFlightClaims: (
      state,
      action: PayloadAction<{
        profileId: string;
        claims: ClaimDto[];
      }>,
    ) => {
      state.inFlightClaims[action.payload.profileId] = action.payload.claims;
    },
    setClaimWaitingUntil: (
      state,
      action: PayloadAction<{
        profileId: string;
        until: number | null;
      }>,
    ) => {
      if (action.payload.until === null) {
        delete state.claimWaitingUntil[action.payload.profileId];
        return;
      }
      state.claimWaitingUntil[action.payload.profileId] = action.payload.until;
    },
    setClaimLock: (
      state,
      action: PayloadAction<{
        profileId: string;
        lock: ClaimLock | null;
      }>,
    ) => {
      if (action.payload.lock === null) {
        delete state.claimLocks[action.payload.profileId];
        return;
      }
      state.claimLocks[action.payload.profileId] = action.payload.lock;
    },
    setPendingReferralCode: (state, action: PayloadAction<string>) => {
      if (action.payload === state.answeredReferralCode) {
        return;
      }
      state.pendingReferralCode = action.payload;
    },
    /**
     * Answers `code`, or whatever is pending without one. A newer code that
     * replaced `code` stays pending, since its link was never offered.
     */
    clearPendingReferralCode: (
      state,
      action: PayloadAction<string | undefined>,
    ) => {
      const code = action.payload ?? state.pendingReferralCode;
      if (code) {
        state.answeredReferralCode = code;
      }
      if (code === state.pendingReferralCode) {
        state.pendingReferralCode = null;
      }
    },
    /**
     * Un-answers `code` so the same link can offer it again this session.
     * For an accepted invite whose registration failed in a way a retry can
     * fix. Anything pending is left as it is.
     */
    releaseAnsweredReferralCode: (state, action: PayloadAction<string>) => {
      if (state.answeredReferralCode === action.payload) {
        state.answeredReferralCode = null;
      }
    },
    setReferralLinkPending: (state, action: PayloadAction<boolean>) => {
      state.isReferralLinkPending = action.payload;
    },
    resetRewardsMoneyState: () => initialState,
  },
  extraReducers: (builder) => {
    builder.addCase(
      'persist/REHYDRATE',
      (state, action: RehydrateAction): RewardsMoneyState => {
        const persisted = action.payload?.rewardsMoney ?? state;
        return {
          ...initialState,
          referralMe: settleEntries(persisted.referralMe),
          earningsSummary: settleEntries(persisted.earningsSummary),
          referralFunnel: settleEntries(persisted.referralFunnel),
          commissions: persisted.commissions ?? initialState.commissions,
          commissionMechanisms: {},
          cashbackLedger:
            persisted.cashbackLedger ?? initialState.cashbackLedger,
          referralEarningsLedger:
            persisted.referralEarningsLedger ??
            initialState.referralEarningsLedger,
          earningsHistory:
            persisted.earningsHistory ?? initialState.earningsHistory,
          inFlightClaims:
            persisted.inFlightClaims ?? initialState.inFlightClaims,
          claimWaitingUntil:
            persisted.claimWaitingUntil ?? initialState.claimWaitingUntil,
          // A lock belongs to the running session. Restoring one would leave
          // Claim disabled after the process that owned the claim was gone.
          claimLocks: {},
          pendingReferralCode: null,
          answeredReferralCode: null,
          isReferralLinkPending: false,
        };
      },
    );
  },
});

export const {
  setReferralMeLoading,
  setReferralMeError,
  setReferralMe,
  setEarningsSummaryLoading,
  setEarningsSummaryError,
  setEarningsSummary,
  setReferralFunnelLoading,
  setReferralFunnelError,
  setReferralFunnel,
  setCommissions,
  setCommissionMechanisms,
  setCashbackLedger,
  setReferralEarningsLedger,
  setEarningsHistory,
  setInFlightClaims,
  setClaimWaitingUntil,
  setClaimLock,
  setPendingReferralCode,
  clearPendingReferralCode,
  releaseAnsweredReferralCode,
  setReferralLinkPending,
  resetRewardsMoneyState,
} = rewardsMoneySlice.actions;

export default rewardsMoneySlice.reducer;
