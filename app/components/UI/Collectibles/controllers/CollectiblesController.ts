import Logger from '../../../../util/Logger';
import type { AuthenticationController } from '@metamask/profile-sync-controller';
import {
  BaseController,
  type ControllerGetStateAction,
  type ControllerStateChangedEvent,
} from '@metamask/base-controller';
import type { DataServiceInvalidateQueriesAction } from '@metamask/base-data-service';
import type { KeyringControllerUnlockEvent } from '@metamask/keyring-controller';
import type { Messenger } from '@metamask/messenger';
import type { SnapControllerHandleRequestAction } from '@metamask/snaps-controllers';
import { isObject } from '@metamask/type-utils';
import {
  PackPartnerProvider,
  type PackPartnerProviderOptions,
} from '../providers/pack-partner/PackPartnerProvider';
import {
  getDefaultPackPartnerState,
  type PackPartnerState,
} from '../providers/pack-partner/state';
import type {
  PackPartnerCard,
  PackPartnerSaleResult,
} from '../providers/pack-partner/types/packPartner';
import {
  createPackPartnerError,
  toPackPartnerError,
} from '../providers/pack-partner/services/errors';
import type { CollectiblesControllerMethodActions } from './CollectiblesController-method-action-types';

import type { CollectiblesApiCommands } from '../services/clients/CollectiblesApi.types';

export const COLLECTIBLES_CONTROLLER_NAME = 'CollectiblesController';

// State-bearing shapes must be type aliases to satisfy Json.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type CollectiblesControllerState = {
  hasCompletedOnboarding?: boolean;
  packPartner?: PackPartnerState;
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
  | AuthenticationController.AuthenticationControllerGetBearerTokenAction
  | SnapControllerHandleRequestAction
  // Consumed: a terminal outcome refreshes the reads it changed. The cache
  // itself stays owned by the data service.
  | DataServiceInvalidateQueriesAction<'CollectiblesApiDataService'>,
  CollectiblesControllerEvents | KeyringControllerUnlockEvent
>;

const MESSENGER_EXPOSED_METHODS = [
  'completeOnboarding',
  'resetOnboarding',
  'generatePack',
  'prepareIndexedOpening',
  'completePack',
  'completePacks',
  'markPackRevealed',
  'sellCards',
  'dismissOperation',
  'recoverOperations',
  'checkSales',
  'sellCard',
] as const;

interface CollectiblesControllerOptions {
  messenger: CollectiblesControllerMessenger;
  state?: unknown;
  packPartner?: Pick<PackPartnerProviderOptions, 'now'> & {
    api: CollectiblesApiCommands;
    getActiveAddress?: () => string | undefined;
  };
}

/** Keeps onboarding on disk and the current signing and reveal sessions in memory. */
export class CollectiblesController extends BaseController<
  typeof COLLECTIBLES_CONTROLLER_NAME,
  CollectiblesControllerState,
  CollectiblesControllerMessenger
> {
  readonly #packPartner?: PackPartnerProvider;

  get #writableProvider(): PackPartnerProvider {
    if (!this.#packPartner)
      throw createPackPartnerError({ code: 'CONFIGURATION_ERROR' });
    return this.#packPartner;
  }

  constructor({
    messenger,
    state,
    packPartner,
  }: CollectiblesControllerOptions) {
    super({
      name: COLLECTIBLES_CONTROLLER_NAME,
      messenger,
      metadata: {
        hasCompletedOnboarding: {
          persist: true,
          includeInStateLogs: true,
          includeInDebugSnapshot: true,
          usedInUi: true,
        },
        packPartner: {
          // Session state only. The API owns durable purchases and receipts;
          // after restart, screens read them and use prepareIndexedOpening
          // when the user chooses an existing purchase to open.
          persist: false,
          includeInStateLogs: false,
          includeInDebugSnapshot: false,
          usedInUi: true,
        },
      },
      state: {
        ...(isObject(state) &&
          typeof state.hasCompletedOnboarding === 'boolean' && {
            hasCompletedOnboarding: state.hasCompletedOnboarding,
          }),
        ...(packPartner && { packPartner: getDefaultPackPartnerState() }),
      },
    });
    if (packPartner) {
      this.#packPartner = new PackPartnerProvider(packPartner.api, {
        now: packPartner.now,
        requestSnap: async (
          args,
        ): ReturnType<PackPartnerProviderOptions['requestSnap']> =>
          this.messenger.call('SnapController:handleRequest', args),
        getState: (): PackPartnerState =>
          this.state.packPartner ?? getDefaultPackPartnerState(),
        updateState: (recipe): void => {
          this.update((draft) => {
            const session = draft.packPartner ?? getDefaultPackPartnerState();
            draft.packPartner = recipe(session) ?? session;
          });
        },
        invalidateQueries: async (queryKey): Promise<void> =>
          this.messenger.call('CollectiblesApiDataService:invalidateQueries', {
            queryKey,
          }),
      });
      // Lock/unlock resumes this session; it does not restore API history after restart.
      this.messenger.subscribe('KeyringController:unlock', () => {
        const address = packPartner.getActiveAddress?.();
        if (address) {
          this.recoverOperations({ address }).catch((error: unknown) => {
            Logger.error(
              toPackPartnerError(error),
              'CollectiblesController: unlock recovery failed',
            );
          });
        }
      });
    }
    this.messenger.registerMethodActionHandlers(
      this,
      MESSENGER_EXPOSED_METHODS,
    );
  }

  /**
   * Records wallet-wide onboarding completion without changing financial state.
   */
  completeOnboarding(): void {
    this.update((draft) => {
      draft.hasCompletedOnboarding = true;
    });
  }

  /**
   * Allows the development menu to replay onboarding.
   */
  resetOnboarding(): void {
    this.update((draft) => {
      draft.hasCompletedOnboarding = false;
    });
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
   * Prepares an indexed purchase for the buyer's explicit opening action.
   *
   * @param params - The indexed pack and current account.
   */
  async prepareIndexedOpening(
    params: Parameters<PackPartnerProvider['prepareIndexedOpening']>[0],
  ): Promise<string> {
    return this.#writableProvider.prepareIndexedOpening(params);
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
   * @param params - Account and reviewed cardId/amount pairs.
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
   * Refreshes this session's submitted purchases and sales by operation ID.
   * Never signs or submits; API failures propagate to the caller.
   *
   * @param params - Solana address to recover.
   */
  async recoverOperations(
    params: Parameters<PackPartnerProvider['recoverOperations']>[0],
  ): Promise<void> {
    await this.#packPartner?.recoverOperations(params);
  }

  /**
   * Refreshes this session's pending sales by operation ID, without waiting on
   * purchases. Never signs or submits; API failures propagate to the caller.
   *
   * @param params - Solana address whose sales are checked.
   */
  async checkSales(
    params: Parameters<PackPartnerProvider['checkSales']>[0],
  ): Promise<void> {
    await this.#packPartner?.checkSales(params);
  }

  /**
   * Sells a card through its provider at no less than the confirmed amount.
   *
   * @param params - Account, card cardId, its standard and the refund shown to the user.
   */
  async sellCard(
    params: Parameters<PackPartnerProvider['sellCard']>[0],
  ): Promise<PackPartnerSaleResult> {
    return this.#writableProvider.sellCard(params);
  }

  /** Fence any in-flight signing work before another wallet becomes active. */
  clearState(): void {
    this.#packPartner?.clearState();
    this.update(() =>
      this.#packPartner ? { packPartner: getDefaultPackPartnerState() } : {},
    );
  }
}
