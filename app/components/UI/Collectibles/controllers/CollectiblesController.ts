import { createPackPartnerApi } from '../services/clients/PackPartnerApiClient';
import {
  PACK_PARTNER_ENVIRONMENT,
  type PackPartnerEnvironment,
} from '../providers/pack-partner/constants/environment';
import {
  BaseController,
  deriveStateFromMetadata,
  type ControllerGetStateAction,
  type ControllerStateChangedEvent,
  type StateMetadata,
} from '@metamask/base-controller';
import type { DataServiceInvalidateQueriesAction } from '@metamask/base-data-service';
import type { KeyringControllerUnlockEvent } from '@metamask/keyring-controller';
import type { Messenger } from '@metamask/messenger';
import type { SnapControllerHandleRequestAction } from '@metamask/snaps-controllers';
import { isObject, type Json } from '@metamask/utils';
import {
  PackPartnerProvider,
  type PackPartnerProviderOptions,
} from '../providers/pack-partner/PackPartnerProvider';
import {
  getPersistedPackPartnerState,
  restorePackPartnerState,
  type PackPartnerState,
} from '../providers/pack-partner/state';
import type {
  PackPartnerCard,
  PackPartnerSaleResult,
} from '../providers/pack-partner/types/packPartner';
import { createPackPartnerError } from '../providers/pack-partner/services/errors';
import type { CollectiblesControllerMethodActions } from './CollectiblesController-method-action-types';

export const COLLECTIBLES_CONTROLLER_NAME = 'CollectiblesController';

// State-bearing shapes must be type aliases to satisfy Json.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type CollectiblesControllerState = {
  packPartner?: PackPartnerState;
  /** Legacy data without a marker belongs to mainnet. */
  packPartnerEnvironment?: PackPartnerEnvironment;
  packPartnerByEnvironment?: Partial<
    Record<PackPartnerEnvironment, PackPartnerState>
  >;
};

/** Engine starts with an empty state until transaction recovery is configured. */
export const getDefaultCollectiblesControllerState =
  (): CollectiblesControllerState => ({});

export type CollectiblesControllerGetStateAction = ControllerGetStateAction<
  typeof COLLECTIBLES_CONTROLLER_NAME,
  CollectiblesControllerState
>;

export type CollectiblesControllerActions =
  | CollectiblesControllerGetStateAction
  | CollectiblesControllerMethodActions;

export type CollectiblesControllerEvents = ControllerStateChangedEvent<
  typeof COLLECTIBLES_CONTROLLER_NAME,
  CollectiblesControllerState
>;

export type CollectiblesControllerMessenger = Messenger<
  typeof COLLECTIBLES_CONTROLLER_NAME,
  | CollectiblesControllerActions
  | SnapControllerHandleRequestAction
  // Consumed: a terminal outcome refreshes the reads it changed. The cache
  // itself stays owned by the data service.
  | DataServiceInvalidateQueriesAction<'PackPartnerDataService'>,
  CollectiblesControllerEvents | KeyringControllerUnlockEvent
>;

const MESSENGER_EXPOSED_METHODS = [
  'generatePack',
  'completePack',
  'completePacks',
  'markPackRevealed',
  'sellCards',
  'dismissOperation',
  'recoverOperations',
  'checkSales',
  'sellCard',
] as const;

type PackPartnerWorkflow = Pick<
  PackPartnerProviderOptions,
  'getBlockhashForMemo' | 'readSignature' | 'readBlockhashValidity' | 'now'
> & { api: ReturnType<typeof createPackPartnerApi> };

/** Registered transaction commands stay unavailable until their Engine dependencies exist. */
function unavailableWorkflow(): never {
  throw createPackPartnerError({ code: 'CONFIGURATION_ERROR' });
}

type CollectiblesControllerOptions = {
  messenger: CollectiblesControllerMessenger;
  state?: unknown;
} & (
  | {
      /** Acknowledges durable writes through the same writer as Engine persistence. */
      persist: (state: Record<string, Json>) => Promise<void>;
      packPartner: PackPartnerWorkflow;
    }
  | { persist?: never; packPartner?: never }
);

/**
 * Restores a development build's single provider namespace after a rename.
 * Only keys change: operation restoration and persistence remain standard.
 * Reject layouts whose operations cannot be attributed to one provider and network.
 *
 * @param state - Stored controller projection.
 * @returns The projection with the current provider keys.
 */
const normalizeProviderKeys = (
  state: unknown,
): Partial<CollectiblesControllerState> | undefined => {
  if (state === undefined) return state;
  if (!isObject(state)) throw new Error('Invalid Collectibles provider state');
  const entries = Object.entries(state).filter(
    ([key]) => key !== 'hasCompletedOnboarding',
  );
  const prefixes = new Set(
    entries.flatMap(([key, value]) => {
      if (key === 'packPartner') return [key];
      if (key.endsWith('Environment'))
        return [key.replace(/(?:By)?Environment$/u, '')];
      return isObject(value) && ('operations' in value || 'sales' in value)
        ? [key]
        : [];
    }),
  );
  if (prefixes.size > 1)
    throw new Error('Ambiguous Collectibles provider state');
  const [prefix] = prefixes;
  if (!entries.length) return {};
  if (
    !prefix ||
    entries.some(
      ([key]) =>
        key !== prefix &&
        key !== `${prefix}Environment` &&
        key !== `${prefix}ByEnvironment`,
    )
  )
    throw new Error('Unrecognized Collectibles provider state');
  const stored: Record<string, unknown> = state;
  const journal = stored[prefix];
  const environment =
    stored[`${prefix}Environment`] === undefined
      ? 'mainnet'
      : stored[`${prefix}Environment`];
  const archives =
    stored[`${prefix}ByEnvironment`] === undefined
      ? {}
      : stored[`${prefix}ByEnvironment`];
  const isJournal = (value: unknown) =>
    isObject(value) &&
    isObject(value.operations) &&
    (value.sales === undefined || isObject(value.sales));
  if (
    (journal !== undefined && !isJournal(journal)) ||
    (environment !== 'mainnet' && environment !== 'devnet') ||
    !isObject(archives) ||
    Object.entries(archives).some(
      ([network, value]) =>
        (network !== 'mainnet' && network !== 'devnet') || !isJournal(value),
    ) ||
    (journal !== undefined && Object.hasOwn(archives, environment))
  ) {
    throw new Error('Invalid Collectibles provider network state');
  }
  // Shapes are checked above; existing restorePackPartnerState owns operations.
  return {
    packPartner: journal,
    packPartnerEnvironment: environment,
    packPartnerByEnvironment: archives,
  } as Partial<CollectiblesControllerState>;
};

/** Restore the active network and its archives before exposing anything to Redux. */
const restoreControllerState = (
  persistedState: unknown,
): CollectiblesControllerState => {
  const state = normalizeProviderKeys(persistedState);
  const previousEnvironment = state?.packPartnerEnvironment ?? 'mainnet';
  const archived = { ...state?.packPartnerByEnvironment };
  if (state?.packPartner && previousEnvironment !== PACK_PARTNER_ENVIRONMENT) {
    archived[previousEnvironment] = state.packPartner;
  }
  const activeState =
    previousEnvironment === PACK_PARTNER_ENVIRONMENT
      ? (state?.packPartner ?? archived[PACK_PARTNER_ENVIRONMENT])
      : archived[PACK_PARTNER_ENVIRONMENT];
  delete archived[PACK_PARTNER_ENVIRONMENT];
  const restoredArchive = Object.fromEntries(
    Object.entries(archived).map(([environment, providerState]) => [
      environment,
      restorePackPartnerState(providerState),
    ]),
  );
  return {
    packPartnerEnvironment: PACK_PARTNER_ENVIRONMENT,
    packPartnerByEnvironment: restoredArchive,
    packPartner: restorePackPartnerState(activeState),
  };
};

/**
 * Owns the Collectibles operation journal and runs its workflows: pack
 * purchases, openings and buybacks. Server reads (catalogue, pools, owned
 * cards, offers) are not state: they belong to `PackPartnerDataService`.
 * Interrupted operations resume when the wallet unlocks, whichever screen is
 * shown.
 */
export class CollectiblesController extends BaseController<
  typeof COLLECTIBLES_CONTROLLER_NAME,
  CollectiblesControllerState,
  CollectiblesControllerMessenger
> {
  readonly #packPartner: PackPartnerProvider;

  readonly #checkpoint?: (state?: CollectiblesControllerState) => Promise<void>;

  #journalQuarantined: boolean;

  /** Filesystem persistence must preserve an unreadable journal until a wallet reset succeeds. */
  get isJournalQuarantined(): boolean {
    return this.#journalQuarantined;
  }

  get #writableProvider(): PackPartnerProvider {
    if (this.#journalQuarantined || !this.#checkpoint) {
      return unavailableWorkflow();
    }
    return this.#packPartner;
  }

  constructor({
    persist,
    messenger,
    state: persistedState,
    packPartner,
  }: CollectiblesControllerOptions) {
    let state: CollectiblesControllerState;
    let quarantined = false;
    try {
      state = persist ? restoreControllerState(persistedState) : {};
    } catch {
      // Engine only schedules an initial write for non-empty projections.
      // Expose no persisted fields until a wallet reset replaces the journal.
      state = getDefaultCollectiblesControllerState();
      quarantined = true;
    }
    const now = packPartner?.now ?? Date.now;
    const metadata: StateMetadata<CollectiblesControllerState> = {
      packPartnerEnvironment: {
        persist: Boolean(persist),
        includeInStateLogs: true,
        includeInDebugSnapshot: true,
        usedInUi: false,
      },
      packPartnerByEnvironment: {
        persist: persist
          ? (environments) =>
              Object.fromEntries(
                Object.entries(environments ?? {}).map(
                  ([environment, providerState]) => [
                    environment,
                    getPersistedPackPartnerState(providerState, now()),
                  ],
                ),
              )
          : false,
        includeInStateLogs: false,
        includeInDebugSnapshot: false,
        usedInUi: false,
      },
      packPartner: {
        persist: persist
          ? (providerState) =>
              getPersistedPackPartnerState(
                providerState ?? unavailableWorkflow(),
                now(),
              )
          : false,
        includeInStateLogs: false,
        includeInDebugSnapshot: false,
        usedInUi: true,
      },
    };
    super({
      name: COLLECTIBLES_CONTROLLER_NAME,
      metadata,
      messenger,
      state,
    });
    this.#journalQuarantined = quarantined;
    this.#checkpoint =
      persist &&
      (async (snapshot = this.state) => {
        const projection = deriveStateFromMetadata(
          snapshot,
          metadata,
          'persist',
        );
        // BaseController can omit a field when its metadata deriver throws.
        if (
          !Object.hasOwn(projection, 'packPartner') ||
          !Object.hasOwn(projection, 'packPartnerByEnvironment')
        ) {
          throw new Error('Incomplete Collectibles recovery journal');
        }
        return persist(projection);
      });
    this.#packPartner = new PackPartnerProvider(
      packPartner?.api ?? createPackPartnerApi(),
      {
        ...packPartner,
        checkpoint: this.#checkpoint ?? unavailableWorkflow,
        getBlockhashForMemo:
          packPartner?.getBlockhashForMemo ?? unavailableWorkflow,
        environment: PACK_PARTNER_ENVIRONMENT,
        invalidateQueries: async (queryKey) =>
          this.messenger.call('PackPartnerDataService:invalidateQueries', {
            queryKey,
          }),
        getState: () => this.state.packPartner ?? unavailableWorkflow(),
        updateState: (recipe) => {
          this.update((draft) => {
            const nextState = recipe(
              draft.packPartner ?? unavailableWorkflow(),
            );
            if (nextState !== undefined) {
              draft.packPartner = nextState;
            }
          });
        },
        requestSnap: async (args) =>
          this.messenger.call('SnapController:handleRequest', args),
      },
    );
    this.messenger.registerMethodActionHandlers(
      this,
      MESSENGER_EXPOSED_METHODS,
    );
    // Recovery is tied to the wallet, not to a screen: a purchase or sale
    // interrupted by a crash resumes as soon as the wallet is unlocked again.
    if (!persist) return;
    this.messenger.subscribe('KeyringController:unlock', () => {
      if (!this.#journalQuarantined)
        this.#recoverAllAccounts().catch(() => undefined);
    });
  }

  /** Resumes the interrupted operations of every account with a journal. */
  async #recoverAllAccounts(): Promise<void> {
    if (!this.state.packPartner) return;
    const { operations, sales } = this.state.packPartner;
    const addresses = new Set([
      ...Object.keys(operations),
      ...Object.keys(sales),
    ]);
    await Promise.all(
      [...addresses].map(async (address) =>
        this.#packPartner.recoverOperations({ address }),
      ),
    );
  }

  /**
   * Prepares a purchase with the pack's provider.
   *
   * @param params - Account and pack to buy.
   */
  async generatePack(
    params: Parameters<PackPartnerProvider['generatePack']>[0],
  ): Promise<string> {
    return this.#writableProvider.generatePack(params);
  }

  /**
   * Completes a purchase through its provider.
   *
   * @param params - Account and purchase memo.
   */
  async completePack(
    params: Parameters<PackPartnerProvider['completePack']>[0],
  ): Promise<PackPartnerCard | undefined> {
    return this.#writableProvider.completePack(params);
  }

  /**
   * Completes each transaction of the already reviewed purchase.
   *
   * @param params - Account and batch entry memo.
   */
  async completePacks(
    params: Parameters<PackPartnerProvider['completePacks']>[0],
  ): Promise<void> {
    return this.#writableProvider.completePacks(params);
  }

  /**
   * Saves the reveal position independently of payment and opening.
   */
  markPackRevealed(
    params: Parameters<PackPartnerProvider['markPackRevealed']>[0],
  ): void {
    this.#writableProvider.markPackRevealed(params);
  }

  /**
   * Sells the selected cards at their individually confirmed minimum amounts.
   *
   * @param params - Account and reviewed mint/amount pairs.
   */
  async sellCards(
    params: Parameters<PackPartnerProvider['sellCards']>[0],
  ): Promise<void> {
    return this.#writableProvider.sellCards(params);
  }

  /**
   * Lets the provider dismiss a finished operation.
   *
   * @param params - Account and operation memo.
   */
  dismissOperation(
    params: Parameters<PackPartnerProvider['dismissOperation']>[0],
  ): void {
    this.#writableProvider.dismissOperation(params);
  }

  /**
   * Resumes the account's interrupted purchases and buybacks by memo. Never
   * signs, never submits and never throws.
   *
   * @param params - Solana address to recover.
   */
  async recoverOperations(
    params: Parameters<PackPartnerProvider['recoverOperations']>[0],
  ): Promise<void> {
    if (this.#checkpoint && !this.#journalQuarantined)
      await this.#packPartner.recoverOperations(params);
  }

  /**
   * Checks the account's pending buybacks by memo, without waiting on
   * purchases. Never signs, never submits and never throws.
   *
   * @param params - Solana address whose sales are checked.
   */
  async checkSales(
    params: Parameters<PackPartnerProvider['checkSales']>[0],
  ): Promise<void> {
    if (this.#checkpoint && !this.#journalQuarantined)
      await this.#packPartner.checkSales(params);
  }

  /**
   * Sells a card through its provider at no less than the confirmed amount.
   *
   * @param params - Account, card mint, its standard and the refund shown to the user.
   */
  async sellCard(
    params: Parameters<PackPartnerProvider['sellCard']>[0],
  ): Promise<PackPartnerSaleResult> {
    return this.#writableProvider.sellCard(params);
  }

  /** Resets the memory-only controller registered before journal persistence is enabled. */
  clearState(): void {
    if (this.#checkpoint) {
      throw new Error(
        'Use clearStateAndPersist to reset the Collectibles journal',
      );
    }
    this.update(() => getDefaultCollectiblesControllerState());
  }

  /** Fences provider work and acknowledges the journal reset before the wallet reopens. */
  async clearStateAndPersist(): Promise<void> {
    if (!this.#checkpoint) return this.clearState();
    const emptyJournal = restoreControllerState(undefined);
    if (this.#journalQuarantined) {
      // Publishing first would let background persistence overwrite the unreadable
      // file even if the explicit reset fails. No provider work can run in quarantine.
      await this.#checkpoint(emptyJournal);
      this.#journalQuarantined = false;
      this.update(() => emptyJournal);
      return;
    }
    this.#packPartner.clearState();
    // Reset every network archive as well as the active provider. Otherwise a
    // later environment switch could restore the previous wallet's operations.
    this.update(() => emptyJournal);
    await this.#checkpoint();
  }
}
