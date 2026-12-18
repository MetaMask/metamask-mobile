/**
 * AgenticService — __DEV__-only bridge for Recipe v1 runners.
 *
 * This file is not bundled in production builds. It exposes a stable control
 * surface for deterministic local recipes while keeping user-visible proof
 * flows on the real app path.
 */
import {
  NavigationContainerRef,
  ParamListBase,
} from '@react-navigation/native';
import { Dimensions, Platform } from 'react-native';
import { getPublicInstanceFromInternalInstanceHandle } from 'react-native/Libraries/ReactNative/RendererProxy';
import Logger from '../../util/Logger';
import ReduxService from '../../core/redux';
import { persistor } from '../../store';
import Engine from '../../core/Engine';
import { Engine as EngineClass } from '../../core/Engine/Engine';
import ReactQueryService from '../../core/ReactQueryService';
import { hashKey } from '@tanstack/react-query';
import {
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
  traderPositionsOptions,
  type Position as SocialPosition,
} from '#app/core/Social';
import { MoneyAccountBalanceServiceQueryKeys } from '../../components/UI/Money/queryKeys';
import {
  passwordSet,
  setExistingUser,
  logIn,
  seedphraseBackedUp,
  setMultichainAccountsIntroModalSeen,
} from '../../actions/user';
import { setCompletedOnboarding } from '../../actions/onboarding';
import { mnemonicPhraseToBytes } from '@metamask/key-tree';
import { AccountImportStrategy } from '@metamask/keyring-controller';
import type { AccountGroupId } from '@metamask/account-api';
import StorageWrapper from '../../store/storage-wrapper';
import {
  OPTIN_META_METRICS_UI_SEEN,
  PERPS_GTM_MODAL_SHOWN,
  PUSH_PRE_PROMPT_SHOWN,
} from '../../constants/storage';
import { analytics } from '../../util/analytics/analytics';
import {
  setDataCollectionForMarketing,
  setOsAuthEnabled,
} from '../../actions/security';
import { setLockTime } from '../../actions/settings';
import AccountTreeInitService from '../../multichain-accounts/AccountTreeInitService';
import Routes from '../../constants/navigation/Routes';
import SecureKeychain from '../../core/SecureKeychain';
import AUTHENTICATION_TYPE from '../../constants/userProperties';
import DevLogger from '../../core/SDKConnect/utils/DevLogger';
import { importNewSecretRecoveryPhrase } from '../../actions/multiSrp';
import { bufferToHex, privateToAddress } from 'ethereumjs-util';
import Authentication from '../../core/Authentication';
import { emitStepHud } from './AgentStepHud';
import { BottomSheet as DesignSystemBottomSheet } from '@metamask/design-system-react-native';
import ComponentLibraryBottomSheet from '../../component-library/components/BottomSheets/BottomSheet';
import { Wallet as EthersWallet } from 'ethers';
import PerpsConnectionManager from '../../components/UI/Perps/services/PerpsConnectionManager';
import { readPerpsUiObservations } from '../../components/UI/Perps/utils/perpsUiObservations';
import { getStreamManagerInstance } from '../../components/UI/Perps/providers/PerpsStreamManager';

// ─── Fiber tree types ──────────────────────────────────────────────────────

/**
 * Minimal React fiber node shape used to walk the component tree
 * via __REACT_DEVTOOLS_GLOBAL_HOOK__.
 */
interface FiberNode {
  alternate?: FiberNode | null;
  tag?: number;
  type?: unknown;
  memoizedState?: unknown;
  child: FiberNode | null;
  sibling: FiberNode | null;
  return: FiberNode | null;
  memoizedProps: {
    testID?: string;
    onPress?: (...args: unknown[]) => unknown;
    onChangeText?: (text: string) => void;
    disabled?: boolean;
    isDisabled?: boolean;
    accessibilityState?: { disabled?: boolean };
    [key: string]: unknown;
  } | null;
  stateNode: {
    canonical?: {
      publicInstance?: FiberNode['stateNode'];
    };
    scrollTo?: (opts: { y: number; animated: boolean }) => void;
    scrollToOffset?: (opts: { offset: number; animated: boolean }) => void;
    measure?: (
      callback: (
        x: number,
        y: number,
        width: number,
        height: number,
        pageX: number,
        pageY: number,
      ) => void,
    ) => void;
    measureInWindow?: (
      callback: (x: number, y: number, width: number, height: number) => void,
    ) => void;
    [key: string]: unknown;
  } | null;
}

interface FiberRoot {
  current: FiberNode | null;
}

interface ReactDevToolsHook {
  renderers: Map<number, unknown>;
  getFiberRoots?: (id: number) => Set<FiberRoot>;
}

/** Shape of the __DEV__-only agentic bridge on globalThis. */
interface AgenticHudStep {
  id: string;
  status?: string;
  intent: string;
  progress?: { current?: number; total?: number };
  detail?: string;
  error?: string;
  nodeId?: string;
  debug?: { nodeId?: string; proofTarget?: unknown };
  placement?: 'top' | 'bottom';
}

interface AgenticBridge {
  pressTestIdScopeVersion: 1;
  readPerpsUiObservations: typeof readPerpsUiObservations;
  platform: string;
  replayHarnessPatch?: string;
  navigate: (name: string, params?: object) => void;
  getRoute: () => unknown;
  getState: () => unknown;
  seedMoneyBalance: (input: {
    address: string;
    totalBalance: string;
    musdBalance?: string;
    vmusdValueInMusd?: string;
    source?: 'api' | 'rpc';
    usedFallback?: boolean;
  }) => { ok: boolean; queryKey: unknown };
  canGoBack: () => boolean;
  goBack: () => void;
  listAccounts: () => { id: string; address: string; name: string }[];
  getSelectedAccount: () => { id: string; address: string; name: string };
  pressTestId: (
    testId: string,
    options?: { ancestorTestId: string },
  ) => Promise<{
    ok: boolean;
    testId?: string;
    error?: string;
  }>;
  pressText: (
    text: string,
    options?: { requiredTexts?: string[]; maxTexts?: number },
  ) => { ok: boolean; text?: string; error?: string };
  scrollView: (options?: {
    testId?: string;
    offset?: number;
    animated?: boolean;
  }) => {
    ok: boolean;
    error?: string;
    testId?: string;
    offset?: number;
    animated?: boolean;
  };
  setInput: (
    testId: string,
    value: string,
  ) => {
    ok: boolean;
    testId?: string;
    value?: string;
    error?: string;
  };
  getTextByTestId: (
    testId: string,
    options?: { all?: boolean },
  ) => string | string[] | null;
  getAncestorTextsByTestId: (
    testId: string,
    options?: { requiredLabels?: string[]; maxTexts?: number },
  ) => string[] | null;
  getRowValue: (
    label: string,
    pattern: string,
    options?: {
      anchorTestId?: string;
      requiredLabels?: string[];
      maxTexts?: number;
    },
  ) => string | null;
  switchAccount: (address: string) => {
    switched: boolean;
    id: string;
    address: string;
    name: string;
  };
  setupWallet: (fixture: {
    password: string;
    accounts: {
      type: 'mnemonic' | 'privateKey';
      value: string;
      name?: string;
      count?: number;
      numberOfAccounts?: number;
      names?: string[];
    }[];
    settings?: {
      metametrics?: boolean;
      skipGtmModals?: boolean;
      skipPerpsTutorial?: boolean;
      autoLockNever?: boolean;
      deviceAuthEnabled?: boolean;
    };
  }) => Promise<{
    ok: boolean;
    error?: string;
    step?: string;
    accounts?: { address: string; name: string }[];
  }>;
  applyWalletFixture: (
    fixture: Parameters<AgenticBridge['setupWallet']>[0],
  ) => Promise<{
    ok: boolean;
    error?: string;
    accounts?: { address: string; name: string }[];
  }>;
  showStep: (step: AgenticHudStep) => {
    ok: true;
    placement: NonNullable<AgenticHudStep['placement']>;
  };
  hideStep: () => void;
  refreshPerpsStreams: () => Promise<{ ok: boolean; positions: number }>;
  findFiberByTestId: (testId: string) => boolean;
  /**
   * Dev-only. Injects an ETH long and a social index that is empty on the
   * first fetch and filled after that, so Post to feed can be captured
   * without an exchange fill.
   */
  mockPostToFeedProof: () => { ok: boolean; error?: string; address?: string };
  clearPostToFeedProof: () => { ok: boolean };
  queryUiTarget: (options: {
    testId?: string;
    textContains?: string;
    visibility?: 'tree' | 'viewport';
  }) => Promise<{
    present: boolean;
    visible: boolean;
    visibility: 'tree' | 'viewport';
    testId?: string;
    textContains?: string;
    textMatched?: boolean;
    rect?: { x: number; y: number; width: number; height: number };
    viewport?: { width: number; height: number };
    error?: string;
  }>;
}

type WalletFixture = Parameters<AgenticBridge['setupWallet']>[0];

declare module 'react-native/Libraries/ReactNative/RendererProxy' {
  /**
   * Fabric renderer export that the published typings omit. Verified on
   * react-native 0.86.3; re-check on React Native upgrades.
   */
  export function getPublicInstanceFromInternalInstanceHandle(
    internalInstanceHandle: object,
  ): {
    measure?: (
      callback: (
        x: number,
        y: number,
        width: number,
        height: number,
        pageX: number,
        pageY: number,
      ) => void,
    ) => void;
    measureInWindow?: (
      callback: (x: number, y: number, width: number, height: number) => void,
    ) => void;
  } | null;
}

interface FixtureKeyringController {
  isUnlocked: () => boolean;
  submitPassword: (password: string) => Promise<void>;
}

function logFixtureStep(step: string, detail?: Record<string, unknown>) {
  DevLogger.log(`[AgenticService] fixture ${step}`, detail);
}

async function withFixtureTimeout<T>(
  label: string,
  work: Promise<T>,
  timeoutMs = 30_000,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Fixture step timed out: ${label}`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function waitForFixtureCondition(
  label: string,
  condition: () => boolean,
  timeoutMs = 90_000,
  intervalMs = 500,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) {
      return;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Fixture step timed out: ${label}`);
}

async function createFixtureHdAccount(
  label: string,
  createAccount: () => Promise<unknown>,
  accountExists: () => boolean,
): Promise<void> {
  await withFixtureTimeout(label, createAccount(), 90_000);
  await waitForFixtureCondition(label, accountExists, 30_000);
}

declare global {
  // eslint-disable-next-line no-var
  var __AGENTIC__: AgenticBridge | undefined;
  // eslint-disable-next-line no-var
  var __REACT_DEVTOOLS_GLOBAL_HOOK__: ReactDevToolsHook | undefined;
}

// ─── Fiber tree helpers ─────────────────────────────────────────────────────

/**
 * Walk a fiber sub-tree depth-first, calling `visitor` on each node.
 * Returns true as soon as visitor returns true (short-circuit).
 * Sibling traversal is iterative to avoid stack overflow on wide trees.
 */
function walkFiber(
  fiber: FiberNode | null,
  visitor: (f: FiberNode) => boolean,
): boolean {
  let current: FiberNode | null = fiber;
  while (current) {
    if (visitor(current)) return true;
    if (walkFiber(current.child, visitor)) return true;
    current = current.sibling;
  }
  return false;
}

// React Native's renderer uses tag 22 for Offscreen and non-null committed
// memoizedState for its hidden children, even when the native route is active.
const OFFSCREEN_FIBER_TAG = 22;

interface CommittedFiberTree {
  roots: FiberNode[];
  parents: Map<FiberNode, FiberNode | null>;
  inactive: Set<FiberNode>;
}

/** Read visibility from the downward tree, never from render-time return links. */
function indexFiberTree(
  fiber: FiberNode | null,
  tree: CommittedFiberTree,
  parent: FiberNode | null = null,
  parentInactive = false,
): void {
  let current = fiber;
  while (current) {
    tree.parents.set(current, parent);
    const props = current.memoizedProps;
    const styles = Array.isArray(props?.style) ? props.style : [props?.style];
    const inactive =
      parentInactive ||
      (current.tag === OFFSCREEN_FIBER_TAG &&
        current.memoizedState !== null &&
        current.memoizedState !== undefined) ||
      props?.activityState === 0 ||
      styles.some(
        (style) =>
          typeof style === 'object' &&
          style !== null &&
          'display' in style &&
          style.display === 'none',
      );
    if (inactive) tree.inactive.add(current);
    indexFiberTree(current.child, tree, current, inactive);
    current = current.sibling;
  }
}

function createFiberTree(fiber: FiberNode | null): CommittedFiberTree {
  const tree: CommittedFiberTree = {
    roots: fiber ? [fiber] : [],
    parents: new Map(),
    inactive: new Set(),
  };
  indexFiberTree(fiber, tree);
  return tree;
}

function readCommittedFiberTree(): CommittedFiberTree {
  const tree = createFiberTree(null);
  walkFiberRoots((root) => {
    tree.roots.push(root);
    indexFiberTree(root, tree);
    return false;
  });
  return tree;
}

function walkCommittedFiberRoots(
  visitor: (root: FiberNode, tree: CommittedFiberTree) => boolean,
): boolean {
  const tree = readCommittedFiberTree();
  return tree.roots.some((root) => visitor(root, tree));
}

function getFiberOwnerPath(
  fiber: FiberNode,
  tree: CommittedFiberTree,
): FiberNode[] {
  const path: FiberNode[] = [];
  let current: FiberNode | null | undefined = fiber;
  while (current && tree.parents.has(current)) {
    path.push(current);
    current = tree.parents.get(current);
  }
  return path;
}

/** React swaps a mounted fiber with its alternate on ordinary commits. */
function sameFiber(left: FiberNode | null, right: FiberNode | null): boolean {
  return left === right || Boolean(left && right && left.alternate === right);
}

function sameFiberOwnerPath(left: FiberNode[], right: FiberNode[]): boolean {
  return (
    left.length === right.length &&
    left.every((fiber, index) => sameFiber(fiber, right[index]))
  );
}

/** Missing fibers and committed hidden ancestry are both inactive. */
function isFiberInactive(fiber: FiberNode, tree: CommittedFiberTree): boolean {
  return !tree.parents.has(fiber) || tree.inactive.has(fiber);
}

/** Return true when a pressable fiber declares any supported disabled state. */
function isFiberDisabled(fiber: FiberNode): boolean {
  const props = fiber.memoizedProps;
  return (
    props?.disabled === true ||
    props?.isDisabled === true ||
    props?.accessibilityState?.disabled === true
  );
}

/**
 * Find the first fiber node whose `testID` prop matches.
 */
function findFiberByTestId(
  fiber: FiberNode | null,
  testId: string,
  tree = createFiberTree(fiber),
): FiberNode | null {
  let result: FiberNode | null = null;
  walkFiber(fiber, (f) => {
    if (f.memoizedProps?.testID === testId && !isFiberInactive(f, tree)) {
      result = f;
      return true;
    }
    return false;
  });
  return result;
}

/**
 * Collapse matching fibers nested on the same component path. React forwards
 * props through composite components, so one rendered control can expose the
 * same testID and press handler on several ancestor/descendant fibers.
 */
function collapseNestedFibers(
  fibers: FiberNode[],
  tree: CommittedFiberTree,
): FiberNode[] {
  const candidates = new Set(fibers);
  return fibers.filter((fiber) => {
    let ancestor = tree.parents.get(fiber);
    while (ancestor) {
      if (
        candidates.has(ancestor) &&
        ancestor.memoizedProps?.onPress === fiber.memoizedProps?.onPress &&
        isFiberDisabled(ancestor) === isFiberDisabled(fiber) &&
        findMeasurableStateNode(ancestor, false, tree) ===
          findMeasurableStateNode(fiber, false, tree)
      ) {
        return false;
      }
      ancestor = tree.parents.get(ancestor);
    }
    return true;
  });
}

/**
 * Iterate all React renderer roots and call `visitor` on each root fiber.
 * Returns true if any visitor call returns true.
 */
function walkFiberRoots(visitor: (rootFiber: FiberNode) => boolean): boolean {
  const hook = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!hook?.renderers) return false;

  for (const [id] of hook.renderers) {
    const fiberRoots = hook.getFiberRoots?.(id);
    if (!fiberRoots) continue;
    let found = false;
    fiberRoots.forEach((root) => {
      if (!found && root.current) {
        found = visitor(root.current);
      }
    });
    if (found) return true;
  }
  return false;
}

// Identity match on the imported components. Recipe runs refuse hot-reloaded
// source and restart the app first, so these references stay current.
const BOTTOM_SHEET_TYPES = new Set<unknown>([
  DesignSystemBottomSheet,
  ComponentLibraryBottomSheet,
]);

interface RouteTreeState {
  index?: number;
  routes: { key?: string; state?: RouteTreeState }[];
}

/** Keys of the routes on the focused path, from the root navigator down. */
function getFocusedRouteKeys(state: RouteTreeState | undefined): Set<string> {
  const keys = new Set<string>();
  let current = state;
  while (current?.routes?.length) {
    const route = current.routes[current.index ?? current.routes.length - 1];
    if (route?.key) keys.add(route.key);
    current = route?.state;
  }
  return keys;
}

/** Key of the route whose screen renders this fiber, if any. */
function getRouteKey(fiber: FiberNode): string | undefined {
  for (let current = fiber.return; current; current = current.return) {
    const key = (current.memoizedProps?.route as { key?: unknown } | undefined)
      ?.key;
    if (typeof key === 'string') return key;
  }
  return undefined;
}

/**
 * True while a bottom sheet is mounted on the focused route, whether it is
 * its own route or rendered inline by a screen (e.g. the Perps close-all
 * sheet). Sheets on covered or hidden routes don't count.
 */
function isBottomSheetShown(state: RouteTreeState | undefined): boolean {
  const focusedRouteKeys = getFocusedRouteKeys(state);
  return walkFiberRoots((rootFiber) =>
    walkFiber(rootFiber, (f) => {
      if (!BOTTOM_SHEET_TYPES.has(f.type)) return false;
      const routeKey = getRouteKey(f);
      return routeKey === undefined || focusedRouteKeys.has(routeKey);
    }),
  );
}

// ─── Shared helpers ─────────────────────────────────────────────────────────

/** Map an internal account to the slim shape exposed by the bridge. */
function toAccountSummary(a: {
  id: string;
  address: string;
  metadata: { name: string };
}): { id: string; address: string; name: string } {
  return { id: a.id, address: a.address, name: a.metadata.name };
}

export function getFixtureMnemonicCount(account?: {
  count?: number;
  numberOfAccounts?: number;
}): number {
  const raw = account?.count ?? account?.numberOfAccounts ?? 1;
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new Error(`Invalid mnemonic account count: ${raw}`);
  }
  return count;
}

export function getFixtureAccountNames(
  account: { name?: string; names?: string[] } | undefined,
  count: number,
): string[] {
  return Array.from({ length: count }, (_unused, index) => {
    const explicitName = account?.names?.[index];
    if (typeof explicitName === 'string' && explicitName.trim()) {
      return explicitName.trim();
    }
    if (
      index === 0 &&
      typeof account?.name === 'string' &&
      account.name.trim()
    ) {
      return account.name.trim();
    }
    return `Account ${index + 1}`;
  });
}

interface FixtureEvmAccount {
  id: string;
  address: string;
  metadata: { name: string; keyring?: { type?: string } };
}

function findEvmAccounts(accounts: Record<string, unknown>) {
  return (Object.values(accounts) as FixtureEvmAccount[]).filter((account) =>
    account.address?.startsWith('0x'),
  );
}

function isHdFixtureAccount(account: FixtureEvmAccount) {
  return account.metadata?.keyring?.type === 'HD Key Tree';
}

function normalizePrivateKey(value: string) {
  return value.startsWith('0x') ? value.slice(2) : value;
}

function getPrivateKeyAddress(value: string) {
  return bufferToHex(
    privateToAddress(Buffer.from(normalizePrivateKey(value), 'hex')),
  ).toLowerCase();
}

function isExpectedLegacyAccountTreeInitError(error: unknown) {
  const message = String((error as Error).message || error);
  return (
    message.includes('Money Keyring') ||
    message.includes('No keyringBuilder found')
  );
}

async function initializeFixtureAccountTree(
  options: {
    allowLegacyAccountTreeInitFailure?: boolean;
  } = {},
) {
  try {
    await AccountTreeInitService.initializeAccountTree();
  } catch (error) {
    if (
      !options.allowLegacyAccountTreeInitFailure ||
      !isExpectedLegacyAccountTreeInitError(error)
    ) {
      throw error;
    }
    // Historical replay vaults can lack the multichain keyring builder. In that
    // mode AccountsController remains the source of truth for fixture validation
    // and account labels; group renames are skipped when no account-tree group
    // exists.
    Logger.log(
      '[AgenticService] Skipping fixture account-tree refresh for historical replay fixture setup',
    );
  }
}

async function markFixtureMetricsOptInSeenIfNeeded(fixture: WalletFixture) {
  if (fixture.settings?.metametrics !== undefined) {
    await StorageWrapper.setItem(OPTIN_META_METRICS_UI_SEEN, 'true');
  }
}

function resetNavigationToWalletHome(
  navRef: NavigationContainerRef<ParamListBase>,
) {
  navRef.reset({
    routes: [{ name: Routes.ONBOARDING.HOME_NAV }],
  });
}

async function unlockFixtureVault(
  fixture: WalletFixture,
  keyringController: FixtureKeyringController,
) {
  if (keyringController.isUnlocked()) {
    return;
  }

  logFixtureStep('unlock-via-authentication');
  await Authentication.unlockWallet({ password: fixture.password });
  if (keyringController.isUnlocked()) {
    return;
  }

  // A previous interrupted fixture setup can leave a vault present while Redux
  // still marks the user as new. Authentication.unlockWallet then navigates to
  // onboarding without submitting the password. Recover that dev-only partial
  // state before materializing accounts.
  logFixtureStep('unlock-via-keyring-fallback');
  await keyringController.submitPassword(fixture.password);
  if (!keyringController.isUnlocked()) {
    throw new Error('Fixture vault remained locked after password submit');
  }

  const store = ReduxService.store;
  store.dispatch(passwordSet());
  store.dispatch(seedphraseBackedUp());
  store.dispatch(setCompletedOnboarding(true));
  store.dispatch(setExistingUser(true));
  store.dispatch(logIn());
  store.dispatch(setMultichainAccountsIntroModalSeen(true));
}

function getMnemonicFirstAddress(value: string) {
  return EthersWallet.fromMnemonic(
    value,
    "m/44'/60'/0'/0/0",
  ).address.toLowerCase();
}

interface FixtureHdWallet {
  keyringId?: string;
  accounts: FixtureEvmAccount[];
}

function getHdFixtureWallets(
  accountsController: {
    state: { internalAccounts: { accounts: Record<string, unknown> } };
  },
  accountTreeController: {
    state: { accountTree?: { wallets?: Record<string, unknown> } };
  },
): FixtureHdWallet[] {
  const evmById = new Map(
    findEvmAccounts(accountsController.state.internalAccounts.accounts).map(
      (account) => [account.id, account],
    ),
  );
  const wallets = accountTreeController.state.accountTree?.wallets ?? {};
  const result: FixtureHdWallet[] = [];
  for (const wallet of Object.values(wallets) as {
    metadata?: { entropy?: { id?: string } };
    groups?: Record<
      string,
      { accounts?: string[]; metadata?: { entropy?: { groupIndex?: number } } }
    >;
  }[]) {
    const entropyId = wallet.metadata?.entropy?.id;
    if (!entropyId) continue;
    const accounts = Object.values(wallet.groups ?? {})
      .map((group) => ({
        index: group.metadata?.entropy?.groupIndex ?? Number.MAX_SAFE_INTEGER,
        account: group.accounts?.[0]
          ? evmById.get(group.accounts[0])
          : undefined,
      }))
      .filter((entry): entry is { index: number; account: FixtureEvmAccount } =>
        Boolean(entry.account),
      )
      .sort((left, right) => left.index - right.index)
      .map((entry) => entry.account);
    if (accounts.length > 0) {
      result.push({ keyringId: entropyId, accounts });
    }
  }
  if (result.length > 0) {
    return result;
  }
  const legacyHdAccounts = findEvmAccounts(
    accountsController.state.internalAccounts.accounts,
  ).filter(isHdFixtureAccount);
  return legacyHdAccounts.length > 0 ? [{ accounts: legacyHdAccounts }] : [];
}

async function ensureFixtureMnemonicAccounts(
  mnemonicAccount: WalletFixture['accounts'][number],
  mnemonicIndex: number,
  controllers: {
    AccountsController: {
      state: { internalAccounts: { accounts: Record<string, unknown> } };
    };
    AccountTreeController: {
      state: { accountTree?: { wallets?: Record<string, unknown> } };
      setAccountGroupName: (
        accountGroupId: AccountGroupId,
        accountGroupName: string,
      ) => void;
    };
  },
  options: { allowLegacyAccountTreeInitFailure?: boolean } = {},
) {
  const { AccountsController, AccountTreeController } = controllers;
  const count = getFixtureMnemonicCount(mnemonicAccount);
  const names = getFixtureAccountNames(mnemonicAccount, count);
  const firstAddress = getMnemonicFirstAddress(mnemonicAccount.value);
  const findWallet = () =>
    getHdFixtureWallets(AccountsController, AccountTreeController).find(
      (hdWallet) =>
        hdWallet.accounts[0]?.address.toLowerCase() === firstAddress,
    );

  let wallet = findWallet();
  if (!wallet) {
    logFixtureStep('import-mnemonic', { mnemonicIndex });
    await importNewSecretRecoveryPhrase(mnemonicAccount.value, {
      shouldSelectAccount: false,
    });
    await initializeFixtureAccountTree(options);
    wallet = findWallet();
  }

  if (!wallet) {
    throw new Error(
      `No HD wallet found for fixture mnemonic ${mnemonicIndex + 1}`,
    );
  }

  if (wallet.accounts.length < count && !wallet.keyringId) {
    throw new Error(
      `Cannot add fixture accounts to legacy vault (no entropy source); fixture expects ${count} accounts but vault has ${wallet.accounts.length}`,
    );
  }
  const { MultichainAccountService } = Engine.context;
  if (wallet.accounts.length < count) {
    const fromGroupIndex = wallet.accounts.length;
    const toGroupIndex = count - 1;
    const entropySource = wallet.keyringId as string;
    logFixtureStep('create-hd-accounts', {
      mnemonicIndex,
      fromGroupIndex,
      toGroupIndex,
      count,
    });
    await createFixtureHdAccount(
      `create HD accounts ${fromGroupIndex + 1}-${count} for mnemonic ${
        mnemonicIndex + 1
      }`,
      () =>
        MultichainAccountService.createMultichainAccountGroups({
          fromGroupIndex,
          toGroupIndex,
          entropySource,
        }),
      () => (findWallet()?.accounts.length ?? 0) >= count,
    );
    wallet = findWallet();
    if (!wallet) {
      throw new Error(
        `No HD wallet found after adding fixture accounts ${fromGroupIndex + 1}-${count}`,
      );
    }
  }

  wallet.accounts.slice(0, count).forEach((account, index) => {
    setFixtureAccountName(AccountTreeController, account, names[index]);
  });
}

function findAccountGroupIdByAccountId(
  accountTreeController: {
    state: { accountTree?: { wallets?: Record<string, unknown> } };
  },
  accountId: string,
): string | undefined {
  const wallets = accountTreeController.state.accountTree?.wallets ?? {};
  for (const wallet of Object.values(wallets) as {
    groups?: Record<string, { accounts?: string[] }>;
  }[]) {
    for (const [groupId, group] of Object.entries(wallet.groups ?? {})) {
      if (group.accounts?.includes(accountId)) {
        return groupId;
      }
    }
  }
  return undefined;
}

function setFixtureAccountName(
  accountTreeController: {
    state: { accountTree?: { wallets?: Record<string, unknown> } };
    setAccountGroupName: (
      accountGroupId: AccountGroupId,
      accountGroupName: string,
    ) => void;
  },
  account: { id: string; address: string },
  name: string,
) {
  Engine.setAccountLabel(account.address, name);
  const groupId = findAccountGroupIdByAccountId(
    accountTreeController,
    account.id,
  );
  // Legacy vault fallback skips account-tree init, so no group exists yet.
  // The account label set above is sufficient; skip the group rename instead
  // of throwing and crashing fixture setup.
  if (!groupId) {
    DevLogger.log(
      `[AgenticService] No account group for fixture account ${account.address}; skipped group rename`,
    );
    return;
  }
  accountTreeController.setAccountGroupName(groupId as AccountGroupId, name);
}

async function materializeFixtureAccounts(
  fixture: WalletFixture,
  controllers: {
    KeyringController: {
      importAccountWithStrategy: (
        strategy: AccountImportStrategy,
        args: string[],
      ) => Promise<unknown>;
    };
    AccountsController: {
      state: { internalAccounts: { accounts: Record<string, unknown> } };
    };
    AccountTreeController: {
      state: { accountTree?: { wallets?: Record<string, unknown> } };
      setAccountGroupName: (
        accountGroupId: AccountGroupId,
        accountGroupName: string,
      ) => void;
    };
  },
  options: { allowLegacyAccountTreeInitFailure?: boolean } = {},
) {
  const { KeyringController, AccountsController, AccountTreeController } =
    controllers;
  const mnemonicAccounts = fixture.accounts.filter(
    (account) => account.type === 'mnemonic',
  );

  for (const [mnemonicIndex, mnemonicAccount] of mnemonicAccounts.entries()) {
    await ensureFixtureMnemonicAccounts(
      mnemonicAccount,
      mnemonicIndex,
      {
        AccountsController,
        AccountTreeController,
      },
      options,
    );
  }

  for (const account of fixture.accounts) {
    if (account.type !== 'privateKey') continue;
    const address = getPrivateKeyAddress(account.value);
    let imported = findEvmAccounts(
      AccountsController.state.internalAccounts.accounts,
    ).find((evmAccount) => evmAccount.address.toLowerCase() === address);

    if (!imported) {
      logFixtureStep('import-private-key', { address });
      await withFixtureTimeout(
        `import private key ${address}`,
        KeyringController.importAccountWithStrategy(
          AccountImportStrategy.privateKey,
          [`0x${normalizePrivateKey(account.value)}`],
        ),
      );
      imported = findEvmAccounts(
        AccountsController.state.internalAccounts.accounts,
      ).find((evmAccount) => evmAccount.address.toLowerCase() === address);
    }

    if (!imported) {
      throw new Error(
        `Fixture private key import did not create account ${address}`,
      );
    }
    if (account.name) {
      setFixtureAccountName(AccountTreeController, imported, account.name);
    }
  }
}

/**
 * Walk a fiber sub-tree looking for a scrollable stateNode (scrollTo or
 * scrollToOffset). When `walkSiblings` is false only the child axis is
 * traversed — useful when starting from a testId anchor whose siblings
 * are unrelated components.
 */
function tryScrollStateNode(
  stateNode: FiberNode['stateNode'],
  offset: number,
  animated: boolean,
): boolean {
  const publicInstance = stateNode?.canonical?.publicInstance ?? stateNode;
  if (typeof publicInstance?.scrollTo === 'function') {
    publicInstance.scrollTo({ y: offset, animated });
    return true;
  }
  if (typeof publicInstance?.scrollToOffset === 'function') {
    publicInstance.scrollToOffset({ offset, animated });
    return true;
  }
  return false;
}

function tryScroll(
  start: FiberNode | null,
  offset: number,
  animated: boolean,
  walkSiblings = true,
  tree = createFiberTree(start),
): boolean {
  let current: FiberNode | null = start;
  while (current) {
    if (!isFiberInactive(current, tree)) {
      if (tryScrollStateNode(current.stateNode, offset, animated)) return true;
      if (tryScroll(current.child, offset, animated, true, tree)) return true;
    }
    current = walkSiblings ? current.sibling : null;
  }
  return false;
}

function targetMatches(
  fiber: FiberNode,
  options: { testId?: string; textContains?: string },
  tree: CommittedFiberTree,
): boolean {
  if (options.testId && fiber.memoizedProps?.testID !== options.testId) {
    return false;
  }
  if (options.textContains) {
    const needle = options.textContains.toLowerCase();
    const texts = options.testId
      ? collectFiberTexts(fiber, tree)
      : collectOwnFiberTexts(fiber, tree);
    return texts.some((text) => text.toLowerCase().includes(needle));
  }
  return Boolean(options.testId);
}

function findMeasurableStateNode(
  fiber: FiberNode | null,
  includeAncestors = true,
  tree?: CommittedFiberTree,
): FiberNode['stateNode'] | null {
  const isStandalone = !tree && !globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!tree) {
    tree = readCommittedFiberTree();
  }
  // An installed hook owns membership even when it has no mounted roots.
  if (isStandalone) {
    let root = fiber;
    while (root?.return) root = root.return;
    tree = createFiberTree(root);
    if (fiber && !tree.parents.has(fiber))
      indexFiberTree(fiber, tree, fiber.return);
  }
  const committedTree = tree;
  if (fiber && isFiberInactive(fiber, committedTree)) return null;

  let result = fiber ? resolveMeasurable(fiber, committedTree) : null;
  walkFiber(fiber?.child ?? null, (node) => {
    const descendant = resolveMeasurable(node, committedTree);
    if (descendant) {
      result = descendant;
      return true;
    }
    return false;
  });

  let ancestor =
    includeAncestors && fiber ? committedTree.parents.get(fiber) : null;
  while (!result && ancestor) {
    result = resolveMeasurable(ancestor, committedTree);
    ancestor = committedTree.parents.get(ancestor);
  }
  return result;
}

/**
 * Fabric creates a host's public instance on its first ref access, so hosts
 * without a ref (most Text) still have `publicInstance: null`. Ask the
 * renderer for it instead of skipping the host.
 */
function resolveMeasurable(
  node: FiberNode,
  tree: CommittedFiberTree,
): FiberNode['stateNode'] | null {
  if (isFiberInactive(node, tree)) return null;
  const stateNode = node.stateNode;
  const publicInstance = stateNode?.canonical
    ? (stateNode.canonical.publicInstance ??
      getPublicInstanceFromInternalInstanceHandle(node))
    : stateNode;
  return publicInstance &&
    (typeof publicInstance.measureInWindow === 'function' ||
      typeof publicInstance.measure === 'function')
    ? publicInstance
    : null;
}

/** The fiber itself or its first measurable descendant; never an ancestor. */
function findOwnMeasurableFiber(
  fiber: FiberNode,
  tree: CommittedFiberTree,
): FiberNode | null {
  if (resolveMeasurable(fiber, tree)) return fiber;
  let result: FiberNode | null = null;
  walkFiber(fiber.child, (node) => {
    if (!resolveMeasurable(node, tree)) return false;
    result = node;
    return true;
  });
  return result;
}

const HOST_COMPONENT_TAG = 5;
const HOST_TEXT_TAG = 6;
const TEXT_HOST_TYPE = 'RCTText';
const NESTED_TEXT_HOST_TYPE = 'RCTVirtualText';
const SCROLL_HOST_TYPES = new Set([
  'RCTScrollView',
  'AndroidHorizontalScrollView',
]);
// Bounds the native measurements one text-only viewport query may request.
const MAX_VIEWPORT_TEXT_MATCHES = 8;

function isHost(fiber: FiberNode, types: string | Set<string>): boolean {
  return (
    fiber.tag === HOST_COMPONENT_TAG &&
    typeof fiber.type === 'string' &&
    (typeof types === 'string' ? fiber.type === types : types.has(fiber.type))
  );
}

/** The paragraph that draws a text leaf, through nested spans only. */
function findTextParagraph(
  leaf: FiberNode,
  tree: CommittedFiberTree,
): FiberNode | null {
  let current = tree.parents.get(leaf) ?? null;
  while (current) {
    if (current.tag === HOST_COMPONENT_TAG) {
      if (isHost(current, TEXT_HOST_TYPE)) return current;
      if (!isHost(current, NESTED_TEXT_HOST_TYPE)) return null;
    }
    current = tree.parents.get(current) ?? null;
  }
  return null;
}

interface ViewportOwner {
  stateNode: NonNullable<FiberNode['stateNode']>;
  isText: boolean;
  clips: NonNullable<FiberNode['stateNode']>[];
}

/**
 * The native frame that draws a viewport target and the scroll frames that
 * clip it. A visible ancestor never stands in for the target: a ScrollView
 * stays on screen while the content it scrolled away does not.
 */
function findViewportOwner(
  target: FiberNode,
  tree: CommittedFiberTree,
  textLeaf: boolean,
): ViewportOwner | null {
  // Text leaves and nested spans have no frame of their own; the paragraph
  // that draws them does.
  const own =
    textLeaf && target.tag === HOST_TEXT_TAG
      ? target
      : findOwnMeasurableFiber(target, tree);
  const ownerFiber =
    own && (own.tag === HOST_TEXT_TAG || isHost(own, NESTED_TEXT_HOST_TYPE))
      ? findTextParagraph(own, tree)
      : own;
  const stateNode = ownerFiber && resolveMeasurable(ownerFiber, tree);
  if (!ownerFiber || !stateNode) return null;
  const clips: ViewportOwner['clips'] = [];
  for (
    let ancestor = tree.parents.get(ownerFiber);
    ancestor;
    ancestor = tree.parents.get(ancestor)
  ) {
    if (!isHost(ancestor, SCROLL_HOST_TYPES)) continue;
    const clip = resolveMeasurable(ancestor, tree);
    if (!clip) return null;
    clips.push(clip);
  }
  return { stateNode, isText: isHost(ownerFiber, TEXT_HOST_TYPE), clips };
}

interface ViewportFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

// measureInWindow reports fractional points; allow rounding at frame edges.
const FRAME_TOLERANCE = 0.5;

function frameContains(bounds: ViewportFrame, rect: ViewportFrame): boolean {
  return (
    rect.x >= bounds.x - FRAME_TOLERANCE &&
    rect.y >= bounds.y - FRAME_TOLERANCE &&
    rect.x + rect.width <= bounds.x + bounds.width + FRAME_TOLERANCE &&
    rect.y + rect.height <= bounds.y + bounds.height + FRAME_TOLERANCE
  );
}

function frameIntersects(bounds: ViewportFrame, rect: ViewportFrame): boolean {
  return (
    rect.x < bounds.x + bounds.width &&
    rect.x + rect.width > bounds.x &&
    rect.y < bounds.y + bounds.height &&
    rect.y + rect.height > bounds.y
  );
}

/**
 * Text must be fully inside the window and every clipping scroll frame;
 * containers only need to intersect them, as before.
 */
async function measureViewportOwner(
  owner: ViewportOwner,
  screen: ViewportFrame,
): Promise<{ rect: ViewportFrame; visible: boolean } | null> {
  const [rect, ...clips] = await Promise.all(
    [owner.stateNode, ...owner.clips].map(measureStateNode),
  );
  if (!rect || clips.some((clip) => !clip)) return null;
  const fits = owner.isText ? frameContains : frameIntersects;
  const visible =
    rect.width > 0 &&
    rect.height > 0 &&
    [screen, ...clips].every((bounds) => bounds && fits(bounds, rect));
  return { rect, visible };
}

function measureStateNode(
  stateNode: FiberNode['stateNode'],
): Promise<{ x: number; y: number; width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!stateNode) {
      resolve(null);
      return;
    }
    let settled = false;
    const settle = (
      value: { x: number; y: number; width: number; height: number } | null,
    ) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    // Native measure callbacks never fire for detached/off-screen views;
    // fall back to null after a short delay so callers don't hang forever.
    const timeout = setTimeout(() => settle(null), 2500);
    const finish = (x: number, y: number, width: number, height: number) => {
      clearTimeout(timeout);
      settle({ x, y, width, height });
    };
    try {
      if (typeof stateNode.measureInWindow === 'function') {
        stateNode.measureInWindow(finish);
        return;
      }
      if (typeof stateNode.measure === 'function') {
        stateNode.measure((_x, _y, width, height, pageX, pageY) =>
          finish(pageX, pageY, width, height),
        );
        return;
      }
    } catch (e) {
      Logger.log(String(e), 'AgenticService.measureStateNode');
    }
    clearTimeout(timeout);
    settle(null);
  });
}

async function queryUiTarget(options: {
  testId?: string;
  textContains?: string;
  visibility?: 'tree' | 'viewport';
}): Promise<{
  present: boolean;
  visible: boolean;
  visibility: 'tree' | 'viewport';
  testId?: string;
  textContains?: string;
  textMatched?: boolean;
  rect?: { x: number; y: number; width: number; height: number };
  viewport?: { width: number; height: number };
  error?: string;
}> {
  const visibility: 'tree' | 'viewport' =
    options.visibility === 'viewport' ? 'viewport' : 'tree';
  const select = () => {
    const tree = readCommittedFiberTree();
    const targets: FiberNode[] = [];
    tree.roots.forEach((root) =>
      walkFiber(root, (fiber) => {
        if (
          !isFiberInactive(fiber, tree) &&
          targetMatches(fiber, options, tree)
        )
          targets.push(fiber);
        return false;
      }),
    );
    return { target: targets[0] ?? null, targets, tree };
  };
  const original = select();
  const { target, tree } = original;
  const evidence = (
    current: FiberNode | null,
    currentTree: CommittedFiberTree,
  ) => ({
    present: Boolean(current),
    visible: Boolean(current) && visibility === 'tree',
    visibility,
    testId: options.testId,
    textContains: options.textContains,
    textMatched: options.textContains
      ? Boolean(current && targetMatches(current, options, currentTree))
      : undefined,
  });
  const base = evidence(target, tree);
  if (!target || visibility === 'tree') return base;

  // Text-only matches are leaves; duplicates are judged by their own frames.
  const textLeaf = !options.testId;
  const candidates = textLeaf
    ? original.targets.slice(0, MAX_VIEWPORT_TEXT_MATCHES)
    : [target];
  const owners = candidates.map((candidate) =>
    findViewportOwner(candidate, tree, textLeaf),
  );
  if (owners.every((owner) => !owner)) {
    return {
      ...base,
      visible: false,
      error:
        'Target exists in fiber tree but its own native frame was not found',
    };
  }

  const ownerPaths = candidates.map((candidate) =>
    getFiberOwnerPath(candidate, tree),
  );
  const viewport = Dimensions.get('window');
  const screen = { x: 0, y: 0, width: viewport.width, height: viewport.height };
  const frames = await Promise.all(
    owners.map((owner) => (owner ? measureViewportOwner(owner, screen) : null)),
  );
  const current = select();
  const currentTarget = current.target;
  if (
    !currentTarget ||
    !sameFiber(currentTarget, target) ||
    current.targets.length !== original.targets.length ||
    !current.targets.every((fiber) =>
      original.targets.some((originalFiber) => sameFiber(fiber, originalFiber)),
    ) ||
    isFiberInactive(currentTarget, current.tree) ||
    candidates.some((candidate, index) => {
      const currentCandidate = current.targets[index];
      return (
        !currentCandidate ||
        !sameFiber(currentCandidate, candidate) ||
        !sameFiberOwnerPath(
          ownerPaths[index],
          getFiberOwnerPath(currentCandidate, current.tree),
        ) ||
        findViewportOwner(currentCandidate, current.tree, textLeaf)
          ?.stateNode !== owners[index]?.stateNode
      );
    }) ||
    !targetMatches(currentTarget, options, current.tree)
  ) {
    return {
      ...evidence(null, current.tree),
      visible: false,
      error: 'Target changed during measurement; no current viewport evidence',
    };
  }
  const currentBase = evidence(currentTarget, current.tree);
  const measured =
    frames.find((frame) => frame?.visible) ?? frames.find(Boolean);
  if (!measured) {
    return {
      ...currentBase,
      visible: false,
      viewport: { width: viewport.width, height: viewport.height },
      error: 'Target exists in fiber tree but measurement returned no frame',
    };
  }

  return {
    ...currentBase,
    visible: measured.visible,
    rect: measured.rect,
    viewport: { width: viewport.width, height: viewport.height },
  };
}

function appendTextContent(value: unknown, out: string[]) {
  if (value === null || value === undefined) {
    return;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value).trim();
    if (text.length > 0) {
      out.push(text);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => appendTextContent(entry, out));
    return;
  }
  if (typeof value === 'object' && value && 'props' in value) {
    const maybeProps = (value as { props?: { children?: unknown } }).props;
    if (maybeProps?.children !== undefined) {
      appendTextContent(maybeProps.children, out);
    }
  }
}

function dedupeTexts(texts: string[]): string[] {
  return texts.filter((text, index) => texts.indexOf(text) === index);
}

function collectFiberTexts(
  fiber: FiberNode | null,
  tree: CommittedFiberTree,
): string[] {
  const texts = collectOwnFiberTexts(fiber, tree);
  walkFiber(fiber?.child ?? null, (node) => {
    texts.push(...collectOwnFiberTexts(node, tree));
    return false;
  });
  return dedupeTexts(texts);
}

function collectOwnFiberTexts(
  fiber: FiberNode | null,
  tree: CommittedFiberTree,
): string[] {
  const texts: string[] = [];
  if (fiber && !fiber.child && !isFiberInactive(fiber, tree)) {
    // Committed children are authoritative. Ancestor element props can still
    // describe retained hidden content. HostText leaves store primitive props.
    const props: unknown = fiber.memoizedProps;
    appendTextContent(
      typeof props === 'string' || typeof props === 'number'
        ? props
        : fiber.memoizedProps?.children,
      texts,
    );
  }
  return dedupeTexts(texts);
}

function findAncestorTexts(
  fiber: FiberNode | null,
  predicate: (texts: string[]) => boolean,
  maxTexts: number,
  tree: CommittedFiberTree,
): string[] | null {
  let current = fiber;
  while (current) {
    const texts = collectFiberTexts(current, tree);
    if (texts.length > 0 && texts.length <= maxTexts && predicate(texts)) {
      return texts;
    }
    current = tree.parents.get(current) ?? null;
  }
  return null;
}

function findRowTexts(
  label: string,
  options: {
    anchorTestId?: string;
    requiredLabels?: string[];
    maxTexts?: number;
  } = {},
): string[] | null {
  const { anchorTestId, requiredLabels = [], maxTexts = 14 } = options;
  const matchesRow = (texts: string[]) =>
    texts.includes(label) &&
    requiredLabels.every((requiredLabel) => texts.includes(requiredLabel));

  if (anchorTestId) {
    let anchoredMatch: string[] | null = null;
    walkCommittedFiberRoots((rootFiber, tree) => {
      const anchor = findFiberByTestId(rootFiber, anchorTestId, tree);
      if (!anchor) {
        return false;
      }
      anchoredMatch = findAncestorTexts(anchor, matchesRow, maxTexts, tree);
      return Boolean(anchoredMatch);
    });
    if (anchoredMatch) {
      return anchoredMatch;
    }
  }

  let fallbackMatch: string[] | null = null;
  walkCommittedFiberRoots((rootFiber, tree) =>
    walkFiber(rootFiber, (fiber) => {
      const texts = collectFiberTexts(fiber, tree);
      if (texts.length === 0 || texts.length > maxTexts) {
        return false;
      }
      if (!matchesRow(texts)) {
        return false;
      }
      fallbackMatch = texts;
      return true;
    }),
  );

  return fallbackMatch;
}

function getRowValue(
  label: string,
  pattern: string,
  options: {
    anchorTestId?: string;
    requiredLabels?: string[];
    maxTexts?: number;
  } = {},
): string | null {
  const rowTexts = findRowTexts(label, options);
  if (!rowTexts) {
    return null;
  }
  const matcher = new RegExp(pattern);
  return rowTexts.find((text) => text !== label && matcher.test(text)) ?? null;
}

const POST_TO_FEED_PROOF_KEY = '__MM_POST_TO_FEED_PROOF__';

interface PostToFeedProofRestore {
  subscribeToPositions: (...args: unknown[]) => unknown;
  queryCleanups: (() => void)[];
  previousProfile: unknown;
}

function readPostToFeedProofRestore(): PostToFeedProofRestore | undefined {
  return (globalThis as Record<string, unknown>)[POST_TO_FEED_PROOF_KEY] as
    | PostToFeedProofRestore
    | undefined;
}

/**
 * Dev-only stand-in for a filled ETH long whose social index is one fetch
 * behind. The first open-position fetch is empty. Later fetches include the
 * long, which is the gap the market page now reloads on its own.
 */
function installPostToFeedProofMock(): {
  ok: boolean;
  error?: string;
  address?: string;
} {
  clearPostToFeedProofMock();
  const {
    AccountsController,
    PerpsController,
    ProfileController,
    RemoteFeatureFlagController,
  } = Engine.context;
  const address = AccountsController.getSelectedAccount()?.address;
  if (!address) {
    return { ok: false, error: 'No selected account' };
  }
  if (!isSocialReady()) {
    return { ok: false, error: 'Social session is not ready' };
  }
  if (typeof RemoteFeatureFlagController.setFlagOverride !== 'function') {
    return { ok: false, error: 'Feature flag overrides are unavailable' };
  }
  const profileController = ProfileController as unknown as {
    state?: { profile: unknown };
    update: (recipe: (state: { profile: unknown }) => void) => void;
  };
  if (typeof profileController.update !== 'function') {
    return { ok: false, error: 'ProfileController.update is unavailable' };
  }

  const perpsController = PerpsController as {
    subscribeToPositions: (...args: unknown[]) => unknown;
  };
  // Store the restore record before the first patch, so a failure part way
  // through can always be rolled back by clearPostToFeedProofMock.
  const restore: PostToFeedProofRestore = {
    subscribeToPositions:
      perpsController.subscribeToPositions.bind(perpsController),
    queryCleanups: [],
    previousProfile: profileController.state?.profile,
  };
  (globalThis as Record<string, unknown>)[POST_TO_FEED_PROOF_KEY] = restore;

  try {
    RemoteFeatureFlagController.setFlagOverride('perpsSocialEnabled', {
      enabled: true,
      minimumVersion: '0.0.0',
    });
    RemoteFeatureFlagController.setFlagOverride('aiSocialLeaderboardEnabled', {
      enabled: true,
      minimumVersion: '0.0.0',
    });
    profileController.update((state: { profile: unknown }) => {
      state.profile = {
        profileId: 'proof-profile',
        username: 'trader',
        displayName: 'trader',
        bio: '',
        linkedAddresses: [`eip155:1:${address}`],
        avatarUrl: '',
        tradingPrivacy: 'public',
        connectedToX: false,
        createdAt: '',
        updatedAt: '',
      };
    });

    const socialPosition: SocialPosition = {
      positionId: 'proof-eth-long',
      tokenSymbol: 'ETH',
      tokenName: 'Ethereum',
      tokenAddress: 'ETH',
      chain: 'hyperliquid',
      positionAmount: 1,
      isOpen: true,
      boughtUsd: 2500,
      soldUsd: 0,
      realizedPnl: 0,
      costBasis: 2500,
      trades: [],
      lastTradeAt: 1_700_000_000,
      currentValueUSD: 2600,
      pnlValueUsd: 100,
      pnlPercent: 4,
      perpPositionType: 'long',
      perpLeverage: 3,
      positionAmountWithLeverage: 1,
    };
    const { queryClient } = ReactQueryService;
    const scope = getSocialScope();
    restore.queryCleanups.push(onSocialSessionReset(clearPostToFeedProofMock));
    for (const status of ['open', 'closed'] as const) {
      let firstFetch = true;
      const { queryKey } = traderPositionsOptions(status, address, scope);
      const pageHash = hashKey(queryKey);
      const defaults = queryClient.getQueryDefaults(queryKey);
      const removePage = (): void =>
        queryClient.removeQueries({ queryKey, exact: true });
      restore.queryCleanups.push(() => {
        queryClient.setQueryDefaults(queryKey, defaults);
        removePage();
      });
      removePage();
      // The hook passes an explicit queryFn, including on forced refresh.
      // Use the in-memory read override only for this page, never infinite lists.
      queryClient.setQueryDefaults(queryKey, {
        ...defaults,
        persister: (read, context, query) => {
          if (
            readPostToFeedProofRestore() !== restore ||
            query.queryHash !== pageHash
          ) {
            return defaults.persister
              ? defaults.persister(read, context, query)
              : read(context);
          }
          const indexed = status === 'open' && !firstFetch;
          firstFetch = false;
          return {
            positions: indexed ? [socialPosition] : [],
            pagination: { hasMore: false },
          };
        },
      });
    }

    perpsController.subscribeToPositions = () => () => undefined;

    const positions = getStreamManagerInstance().positions;
    const mockedPositions = [
      {
        symbol: 'ETH',
        size: '1',
        marginUsed: '833.33',
        entryPrice: '2500',
        liquidationPrice: '1800',
        unrealizedPnl: '100',
        returnOnEquity: '0.10',
        leverage: { value: 3, type: 'isolated' as const },
        cumulativeFunding: { sinceOpen: '0', allTime: '0', sinceChange: '0' },
        positionValue: '2500',
        maxLeverage: 50,
        takeProfitCount: 0,
        stopLossCount: 0,
      },
    ];
    positions.disconnect();
    positions.setAccountContext(address.toLowerCase());
    positions.seedCache('positions', mockedPositions);
    positions.publish(mockedPositions);
    return { ok: true, address };
  } catch (error) {
    clearPostToFeedProofMock();
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function clearPostToFeedProofMock(): { ok: boolean } {
  const restore = readPostToFeedProofRestore();
  if (!restore) {
    return { ok: true };
  }
  const perpsController = Engine.context.PerpsController as {
    subscribeToPositions: (...args: unknown[]) => unknown;
  };
  perpsController.subscribeToPositions = restore.subscribeToPositions;
  restore.queryCleanups.forEach((cleanup) => cleanup());
  const profileController = Engine.context.ProfileController as unknown as {
    update: (recipe: (state: { profile: unknown }) => void) => void;
  };
  if (typeof profileController.update === 'function') {
    profileController.update((state) => {
      state.profile = restore.previousProfile;
    });
  }
  const flags = Engine.context.RemoteFeatureFlagController as {
    removeFlagOverride?: (key: string) => void;
  };
  flags.removeFlagOverride?.('perpsSocialEnabled');
  flags.removeFlagOverride?.('aiSocialLeaderboardEnabled');
  delete (globalThis as Record<string, unknown>)[POST_TO_FEED_PROOF_KEY];
  // Drops the seeded cache and account context, then resubscribes to the
  // real positions stream.
  const positions = getStreamManagerInstance().positions;
  positions.clearCache();
  positions.reconnect();
  return { ok: true };
}

// ─── AgenticService ─────────────────────────────────────────────────────────

/**
 * __DEV__-only service that installs the `globalThis.__AGENTIC__` bridge.
 *
 * The bridge exposes navigation primitives, account helpers, and UI
 * interaction methods (pressTestId, scrollView) so that AI coding agents
 * can inspect and drive the app remotely via Metro's Hermes CDP WebSocket.
 *
 * Consumed by the runner-owned Mobile bridge runtime.
 */
const AgenticService = {
  /**
   * Install the agentic bridge on globalThis.
   *
   * @param navRef  - Raw (unwrapped) navigation container ref
   * @param deferredNav - The requestAnimationFrame-deferred proxy
   */
  install(
    navRef: NavigationContainerRef<ParamListBase>,
    deferredNav: NavigationContainerRef<ParamListBase>,
  ) {
    // Defensive guard against accidental production imports/calls; the bridge
    // must never assign globals outside development builds.
    if (!__DEV__) return;

    Logger.log('[AgenticService] __AGENTIC__ bridge installed');

    globalThis.__AGENTIC__ = {
      readPerpsUiObservations,
      platform: Platform.OS,
      replayHarnessPatch: 'legacy-wallet-fixture-r2',
      navigate: (name: string, params?: object) =>
        (
          deferredNav as unknown as {
            navigate: (name: string, params?: object) => void;
          }
        ).navigate(name, params),
      getRoute: () => navRef.getCurrentRoute(),
      getState: () => navRef.getState(),
      seedMoneyBalance: ({
        address,
        totalBalance,
        musdBalance,
        vmusdValueInMusd,
        source = 'api',
        usedFallback = false,
      }) => {
        const queryKey = [
          MoneyAccountBalanceServiceQueryKeys.FETCH_BALANCE_WITH_FALLBACK,
          address,
        ];
        ReactQueryService.queryClient.setQueryData(queryKey, {
          totalBalance,
          musdBalance: musdBalance ?? totalBalance,
          vmusdValueInMusd: vmusdValueInMusd ?? '0',
          source,
          usedFallback,
        });
        return { ok: true, queryKey };
      },
      canGoBack: () => navRef.canGoBack(),
      goBack: () => deferredNav.goBack(),
      listAccounts: () =>
        Engine.context.AccountsController.listAccounts().map(toAccountSummary),
      getSelectedAccount: () =>
        toAccountSummary(
          Engine.context.AccountsController.getSelectedAccount(),
        ),
      pressTestIdScopeVersion: 1,
      pressTestId: async (
        testId: string,
        options?: { ancestorTestId: string },
      ) => {
        try {
          if (options && !options.ancestorTestId)
            return {
              ok: false,
              testId,
              error: 'Exact ancestor scope is required',
            };
          const select = () => {
            const tree = readCommittedFiberTree();
            const ancestors: FiberNode[] = [];
            if (options)
              tree.roots.forEach((root) =>
                walkFiber(root, (fiber) => {
                  if (
                    fiber.memoizedProps?.testID === options.ancestorTestId &&
                    !isFiberInactive(fiber, tree)
                  )
                    ancestors.push(fiber);
                  return false;
                }),
              );
            const distinctAncestors = collapseNestedFibers(ancestors, tree);
            const ancestor =
              distinctAncestors.length === 1 ? distinctAncestors[0] : null;
            const candidates: FiberNode[] = [];
            const collect = (fiber: FiberNode) => {
              if (
                fiber.memoizedProps?.testID === testId &&
                typeof fiber.memoizedProps?.onPress === 'function' &&
                !isFiberInactive(fiber, tree)
              )
                candidates.push(fiber);
              return false;
            };
            if (options) walkFiber(ancestor?.child ?? null, collect);
            else tree.roots.forEach((root) => walkFiber(root, collect));
            return {
              tree,
              ancestor,
              candidates: collapseNestedFibers(candidates, tree),
            };
          };
          const original = select();
          if (
            options &&
            (!original.ancestor || original.candidates.length !== 1)
          )
            return {
              ok: false,
              testId,
              error: 'Scoped control or ancestor is missing or ambiguous',
            };
          const { tree, candidates: distinctCandidates } = original;
          const selections = new Map(
            distinctCandidates.map((fiber) => [
              fiber,
              {
                handler: fiber.memoizedProps?.onPress,
                stateNode: findMeasurableStateNode(fiber, false, tree),
                ownerPath: getFiberOwnerPath(fiber, tree),
              },
            ]),
          );
          const viewport = Dimensions.get('window');
          const measuredCandidates = await Promise.all(
            distinctCandidates.map(async (fiber) => ({
              fiber,
              rect: await measureStateNode(
                selections.get(fiber)?.stateNode ?? null,
              ),
            })),
          );
          const visibleCandidate = measuredCandidates.find(({ rect }) =>
            Boolean(
              rect &&
                rect.width > 0 &&
                rect.height > 0 &&
                rect.x < viewport.width &&
                rect.y < viewport.height &&
                rect.x + rect.width > 0 &&
                rect.y + rect.height > 0,
            ),
          )?.fiber;
          const candidate =
            visibleCandidate ??
            (distinctCandidates.length === 1 ? distinctCandidates[0] : null);
          if (!candidate) {
            return {
              ok: false,
              testId,
              error:
                distinctCandidates.length > 1
                  ? `No visible component with testID="${testId}" found among duplicate matches`
                  : `No component with testID="${testId}" found or no onPress prop`,
            };
          }
          const current = select();
          const selection = selections.get(candidate);
          const currentCandidate = current.candidates.find((fiber) =>
            sameFiber(fiber, candidate),
          );
          if (
            !selection ||
            !currentCandidate ||
            isFiberInactive(currentCandidate, current.tree) ||
            !sameFiberOwnerPath(
              selection.ownerPath,
              getFiberOwnerPath(currentCandidate, current.tree),
            ) ||
            current.candidates.length !== distinctCandidates.length ||
            !current.candidates.every((fiber) =>
              distinctCandidates.some((originalFiber) =>
                sameFiber(fiber, originalFiber),
              ),
            ) ||
            currentCandidate.memoizedProps?.onPress !== selection.handler ||
            findMeasurableStateNode(currentCandidate, false, current.tree) !==
              selection.stateNode ||
            !sameFiber(current.ancestor, original.ancestor)
          ) {
            return {
              ok: false,
              testId,
              error: `Component with testID="${testId}" changed or became inactive; no press attempted`,
            };
          }
          if (isFiberDisabled(currentCandidate)) {
            return {
              ok: false,
              testId,
              error: `Component with testID="${testId}" is disabled`,
            };
          }
          if (
            options &&
            (!current.ancestor ||
              isFiberDisabled(current.ancestor) ||
              !visibleCandidate)
          )
            return {
              ok: false,
              testId,
              error:
                'Scoped control changed or is not visible; no press attempted',
            };
          currentCandidate.memoizedProps?.onPress?.();
          return { ok: true, testId };
        } catch (e) {
          return { ok: false, error: String(e) };
        }
      },
      pressText: (
        text: string,
        options: { requiredTexts?: string[]; maxTexts?: number } = {},
      ) => {
        const { requiredTexts = [], maxTexts = 14 } = options;
        try {
          let bestMatch: FiberNode | null = null;
          let bestTextCount = Number.POSITIVE_INFINITY;
          walkCommittedFiberRoots((rootFiber, tree) =>
            walkFiber(rootFiber, (fiber) => {
              if (
                typeof fiber.memoizedProps?.onPress !== 'function' ||
                isFiberInactive(fiber, tree)
              ) {
                return false;
              }
              const texts = collectFiberTexts(fiber, tree);
              if (texts.length === 0 || texts.length > maxTexts) {
                return false;
              }
              if (!texts.includes(text)) {
                return false;
              }
              if (requiredTexts.some((required) => !texts.includes(required))) {
                return false;
              }
              if (texts.length < bestTextCount) {
                bestMatch = fiber;
                bestTextCount = texts.length;
              }
              return false;
            }),
          );
          const matched = bestMatch as FiberNode | null;
          if (matched && typeof matched.memoizedProps?.onPress === 'function') {
            if (isFiberDisabled(matched)) {
              return {
                ok: false,
                text,
                error: `Pressable for text="${text}" is disabled`,
              };
            }
            matched.memoizedProps.onPress();
            return { ok: true, text };
          }
          return {
            ok: false,
            error: `No pressable found for text="${text}"`,
          };
        } catch (e) {
          return { ok: false, error: String(e) };
        }
      },
      scrollView: (
        options: {
          testId?: string;
          offset?: number;
          animated?: boolean;
        } = {},
      ) => {
        const {
          testId: scrollTestId,
          offset = 300,
          animated = false,
        } = options;
        try {
          const found = walkCommittedFiberRoots((rootFiber, tree) => {
            if (scrollTestId) {
              const anchor = findFiberByTestId(rootFiber, scrollTestId, tree);
              if (!anchor) return false;
              if (tryScroll(anchor, offset, animated, false, tree)) return true;
              let ancestor = tree.parents.get(anchor);
              while (ancestor) {
                if (tryScrollStateNode(ancestor.stateNode, offset, animated)) {
                  return true;
                }
                ancestor = tree.parents.get(ancestor);
              }
              return false;
            }
            return tryScroll(rootFiber, offset, animated, true, tree);
          });
          if (found)
            return { ok: true, testId: scrollTestId, offset, animated };
          return {
            ok: false,
            error: scrollTestId
              ? `No scrollable found near testID="${scrollTestId}"`
              : 'No scrollable found in fiber tree',
          };
        } catch (e) {
          return { ok: false, error: String(e) };
        }
      },
      setInput: (testId: string, value: string) => {
        try {
          const result: {
            ok: boolean;
            testId?: string;
            value?: string;
            error?: string;
          } = {
            ok: false,
            error: `No component with testID="${testId}" found`,
          };
          walkCommittedFiberRoots((rootFiber, tree) => {
            const target = findFiberByTestId(rootFiber, testId, tree);
            if (!target) return false;
            // Walk the found fiber and its parents looking for onChangeText
            let current: FiberNode | null = target;
            while (current) {
              if (typeof current.memoizedProps?.onChangeText === 'function') {
                current.memoizedProps.onChangeText(value);
                result.ok = true;
                result.testId = testId;
                result.value = value;
                result.error = undefined;
                return true;
              }
              current = tree.parents.get(current) ?? null;
            }
            result.error = `Component with testID="${testId}" has no onChangeText prop`;
            return true;
          });
          return result;
        } catch (e) {
          return { ok: false, error: String(e) };
        }
      },
      getTextByTestId: (testId: string, options: { all?: boolean } = {}) => {
        let texts: string[] | null = null;
        walkCommittedFiberRoots((rootFiber, tree) => {
          const target = findFiberByTestId(rootFiber, testId, tree);
          if (!target) {
            return false;
          }
          texts = collectFiberTexts(target, tree);
          return true;
        });
        const collected = texts as string[] | null;
        if (!collected || collected.length === 0) {
          return null;
        }
        return options.all ? collected : collected[0];
      },
      getAncestorTextsByTestId: (
        testId: string,
        options: { requiredLabels?: string[]; maxTexts?: number } = {},
      ) => {
        const { requiredLabels = [], maxTexts = 14 } = options;
        let texts: string[] | null = null;
        walkCommittedFiberRoots((rootFiber, tree) => {
          const target = findFiberByTestId(rootFiber, testId, tree);
          if (!target) {
            return false;
          }
          texts = findAncestorTexts(
            target,
            (candidateTexts) =>
              requiredLabels.every((label) => candidateTexts.includes(label)),
            maxTexts,
            tree,
          );
          return Boolean(texts);
        });
        return texts;
      },
      getRowValue: (
        label: string,
        pattern: string,
        options: {
          anchorTestId?: string;
          requiredLabels?: string[];
          maxTexts?: number;
        } = {},
      ) => getRowValue(label, pattern, options),
      switchAccount: (address: string) => {
        const accounts = Engine.context.AccountsController.listAccounts();
        const target = accounts.find(
          (a: { address: string }) =>
            a.address.toLowerCase() === address.toLowerCase(),
        );
        if (!target) {
          throw new Error(`No account found for address ${address}`);
        }
        Engine.setSelectedAddress(target.address);
        return { switched: true, ...toAccountSummary(target) };
      },
      showStep: (step: AgenticHudStep) => {
        const placement: NonNullable<AgenticHudStep['placement']> =
          step?.placement === 'top' || step?.placement === 'bottom'
            ? step.placement
            : isBottomSheetShown(
                  navRef.getRootState() as RouteTreeState | undefined,
                )
              ? 'top'
              : 'bottom';
        emitStepHud({
          ...step,
          placement,
        });
        return { ok: true, placement };
      },
      hideStep: () => {
        emitStepHud(null);
      },
      mockPostToFeedProof: () => installPostToFeedProofMock(),
      clearPostToFeedProof: () => clearPostToFeedProofMock(),
      refreshPerpsStreams: async () => {
        await PerpsConnectionManager.ensureConnected({
          source: 'agentic_refresh_perps_streams',
          suppressError: true,
        });
        const streamManager = getStreamManagerInstance();
        streamManager.clearAllChannels();
        const positions = await Engine.context.PerpsController.getPositions();
        return {
          ok: true,
          positions: Array.isArray(positions) ? positions.length : 0,
        };
      },
      findFiberByTestId: (testId: string): boolean => {
        let found = false;
        walkCommittedFiberRoots((rootFiber, tree) => {
          if (findFiberByTestId(rootFiber, testId, tree)) {
            found = true;
            return true;
          }
          return false;
        });
        return found;
      },
      queryUiTarget,
      applyWalletFixture: async (fixture) => {
        let setupStep = 'start';
        try {
          const {
            MultichainAccountService,
            KeyringController,
            AccountsController,
            AccountTreeController,
          } = Engine.context;
          // The backup subscriber reads the Engine class static, so set it on
          // the class (not the facade) before importing/renaming accounts to
          // avoid racing native keychain export during fixture apply.
          EngineClass.disableAutomaticVaultBackup = true;
          // Authentication.unlockWallet can navigate to the metrics opt-in
          // screen when the seen flag is absent. Persist the fixture preference
          // before unlock so existing-vault fixture replay stays on the wallet
          // setup path instead of being interrupted by onboarding UI.
          setupStep = 'persist-metrics-setting';
          await markFixtureMetricsOptInSeenIfNeeded(fixture);

          // Unlock via the real auth flow (loginVaultCreation + dispatchLogin +
          // post-login) rather than a bare KeyringController.submitPassword, so
          // multichain services and Redux/auth state are consistent before we
          // mutate accounts.
          setupStep = 'unlock-fixture-vault';
          await unlockFixtureVault(fixture, KeyringController);
          // Existing replay vaults can have the same historical multichain
          // account-tree init gap as fresh legacy setup. Only the known legacy
          // init errors are tolerated by this option; unexpected errors still
          // throw from initializeFixtureAccountTree().
          const legacyAccountTreeInitOptions = {
            allowLegacyAccountTreeInitFailure: true,
          };
          await initializeFixtureAccountTree(legacyAccountTreeInitOptions);
          try {
            await withFixtureTimeout(
              'initialize multichain account service',
              MultichainAccountService.init(),
              60_000,
            );
          } catch (error) {
            if (!isExpectedLegacyAccountTreeInitError(error)) {
              throw error;
            }
            Logger.log(
              '[AgenticService] Skipping multichain account service initialization for historical replay fixture apply',
            );
          }
          await materializeFixtureAccounts(
            fixture,
            {
              KeyringController,
              AccountsController,
              AccountTreeController,
            },
            legacyAccountTreeInitOptions,
          );
          const ethAccs = findEvmAccounts(
            AccountsController.state.internalAccounts.accounts,
          ).map(toAccountSummary);
          return { ok: true, accounts: ethAccs };
        } catch (e) {
          return {
            ok: false,
            step: setupStep,
            error: String((e as Error).message || e),
          };
        }
      },
      setupWallet: async (fixture) => {
        let setupStep = 'start';
        try {
          setupStep = 'read-engine';
          const {
            MultichainAccountService,
            KeyringController,
            AccountsController,
            AccountTreeController,
          } = Engine.context;
          const store = ReduxService.store;
          const settings = fixture.settings ?? {};
          // Deliberately one-way for the dev harness process: fixture setup
          // rewrites vault/account state, so automatic backup must stay disabled
          // for the rest of this simulator session to avoid native keychain
          // export paths racing the synthetic setup flow.
          EngineClass.disableAutomaticVaultBackup = true;

          // 1. Create wallet from the first mnemonic (same path as onboarding UI)
          setupStep = 'create-wallet';
          const mnemonicAccount = fixture.accounts.find(
            (a) => a.type === 'mnemonic',
          );
          let usedLegacyVaultSetup = false;
          if (mnemonicAccount) {
            const mnemonic = mnemonicPhraseToBytes(mnemonicAccount.value);
            try {
              logFixtureStep('create-wallet-restore');
              await withFixtureTimeout(
                'create multichain wallet from fixture mnemonic',
                MultichainAccountService.createMultichainAccountWallet({
                  type: 'restore',
                  password: fixture.password,
                  mnemonic,
                }),
                60_000,
              );
            } catch (error) {
              if (!isExpectedLegacyAccountTreeInitError(error)) {
                throw error;
              }
              Logger.log(
                '[AgenticService] Falling back to legacy vault restore for historical replay fixture setup',
              );
              await KeyringController.createNewVaultAndRestore(
                fixture.password,
                mnemonic,
              );
              usedLegacyVaultSetup = true;
            }
          } else {
            try {
              logFixtureStep('create-wallet-empty');
              await withFixtureTimeout(
                'create multichain wallet',
                MultichainAccountService.createMultichainAccountWallet({
                  type: 'create',
                  password: fixture.password,
                }),
                60_000,
              );
            } catch (error) {
              if (!isExpectedLegacyAccountTreeInitError(error)) {
                throw error;
              }
              Logger.log(
                '[AgenticService] Falling back to legacy vault creation for historical replay fixture setup',
              );
              await KeyringController.createNewVaultAndKeychain(
                fixture.password,
              );
              usedLegacyVaultSetup = true;
            }
          }

          // 2. Initialize services (same as Authentication.dispatchLogin)
          setupStep = 'initialize-services';
          if (!usedLegacyVaultSetup) {
            try {
              await AccountTreeInitService.initializeAccountTree();
              await MultichainAccountService.init();
            } catch (error) {
              if (!isExpectedLegacyAccountTreeInitError(error)) {
                throw error;
              }
              Logger.log(
                '[AgenticService] Skipping multichain account-tree initialization for historical replay fixture setup',
              );
            }
          }

          // 3. Materialize requested fixture accounts. A mnemonic account can
          // declare count/numberOfAccounts plus names[]; this is generic
          // fixture semantics, not a dev-account special case.
          setupStep = 'materialize-srp-accounts';
          await materializeFixtureAccounts(
            fixture,
            {
              KeyringController,
              AccountsController,
              AccountTreeController,
            },
            { allowLegacyAccountTreeInitFailure: usedLegacyVaultSetup },
          );

          // 4. Dispatch all onboarding/auth flags
          setupStep = 'dispatch-onboarding-flags';
          store.dispatch(passwordSet());
          store.dispatch(seedphraseBackedUp());
          store.dispatch(setCompletedOnboarding(true));
          store.dispatch(setExistingUser(true));
          store.dispatch(logIn());

          // 5. Suppress post-onboarding modals if explicitly requested
          setupStep = 'persist-modal-settings';
          if (settings.skipGtmModals === true) {
            await Promise.all([
              StorageWrapper.setItem(PERPS_GTM_MODAL_SHOWN, 'true'),
              StorageWrapper.setItem(PUSH_PRE_PROMPT_SHOWN, 'true'),
            ]);
            // Suppress ExperienceEnhancer (marketing consent) modal
            store.dispatch(setDataCollectionForMarketing(false));
          }

          // 5b. Set metrics UI as seen (prevents Authentication.unlockWallet
          // from navigating to OptinMetrics after setupWallet resets to Wallet)
          setupStep = 'persist-metrics-setting';
          await markFixtureMetricsOptInSeenIfNeeded(fixture);

          // 5c. Mark multichain accounts intro modal as seen
          setupStep = 'dispatch-multichain-intro-seen';
          store.dispatch(setMultichainAccountsIntroModalSeen(true));

          // 6. Skip perps tutorial onboarding if requested
          setupStep = 'persist-perps-tutorial-setting';
          if (settings.skipPerpsTutorial === true) {
            Engine.context.PerpsController?.markTutorialCompleted();
          }

          // 7. Set auto-lock to "Never" (-1) for agentic workflows
          setupStep = 'dispatch-auto-lock';
          if (settings.autoLockNever === true) {
            ReduxService.store.dispatch(setLockTime(-1));
          }

          // 8. Enable device authentication only on Android fixture runs.
          // On iOS simulator, toggling OS auth during synthetic setup can drive
          // react-native-keychain/quick-crypto secret export on the JS runtime
          // and crash the app after setupWallet returns. Android is the only
          // harness path that stores the fixture password for auto-unlock here.
          setupStep = 'dispatch-device-auth';
          if (
            settings.deviceAuthEnabled === true &&
            Platform.OS === 'android'
          ) {
            ReduxService.store.dispatch(setOsAuthEnabled(true));
          }

          // 8b. Store password in SecureKeychain for device-auth auto-unlock on reload (Android only)
          if (
            settings.deviceAuthEnabled === true &&
            Platform.OS === 'android'
          ) {
            DevLogger.log('[AUTO-UNLOCK] Storing password in SecureKeychain', {
              authType: AUTHENTICATION_TYPE.DEVICE_AUTHENTICATION,
            });
            await SecureKeychain.setGenericPassword(
              fixture.password,
              AUTHENTICATION_TYPE.DEVICE_AUTHENTICATION,
            );
            DevLogger.log('[AUTO-UNLOCK] SecureKeychain password stored');
          }

          // 9. Configure MetaMetrics if specified
          setupStep = 'configure-metametrics';
          if (settings.metametrics === false) {
            await analytics.optOut();
          } else if (settings.metametrics === true) {
            await analytics.optIn();
          }

          // 10. Navigate to wallet (same as Authentication.unlockWallet)
          setupStep = 'navigate-wallet';
          resetNavigationToWalletHome(navRef);

          // 11. Collect all ETH accounts for the summary
          setupStep = 'collect-accounts';
          const ethAccs = findEvmAccounts(
            AccountsController.state.internalAccounts.accounts,
          ).map(toAccountSummary);

          return { ok: true, accounts: ethAccs };
        } catch (e) {
          return {
            ok: false,
            step: setupStep,
            error: String((e as Error).message || e),
          };
        }
      },
    };

    try {
      (globalThis as { store?: unknown }).store = ReduxService.store;
      (globalThis as { persistor?: unknown }).persistor = persistor;
    } catch (error) {
      Logger.log(
        String((error as Error).message || error),
        'AgenticService.install.exposeReduxGlobals',
      );
    }
    (globalThis as { Engine?: unknown }).Engine = Engine;
  },
};

export default AgenticService;
export {
  walkFiber,
  findFiberByTestId,
  walkFiberRoots,
  tryScroll,
  findMeasurableStateNode,
  toAccountSummary,
};
export type { FiberNode, FiberRoot, ReactDevToolsHook, AgenticBridge };
