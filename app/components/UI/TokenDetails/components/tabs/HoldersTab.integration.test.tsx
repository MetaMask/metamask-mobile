import { buildSocialIntegrationHarness } from '../../../../../../tests/integration/harnesses/social';
import { cleanup, screen, waitFor } from '@testing-library/react-native';
import type { CaipAssetType } from '@metamask/utils';
import React from 'react';
import { resetSocialSession } from '#app/core/Social';
import {
  createTokenHoldersPage,
  jsonResponse,
} from '#app/core/Social/testUtils';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import TokenDetailsHoldersTab, {
  TokenDetailsHoldersTabSelectorsIDs,
} from './HoldersTab';
import { TokenDetailsIds } from '../../testIds';

const TokenHolderRowSelectorsIDs = TokenDetailsIds.holderRow;
const TOKEN_HOLDERS_FIXTURE = createTokenHoldersPage();

/**
 * Renders the real `useTokenHolders` and its transport over a stubbed
 * network, unlike `HoldersTab.test.tsx`, which mocks the hook to drive each
 * state. Covers what an actual holders response produces on screen, and what
 * a cluster without the route produces.
 */

let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

const respondWith = (body: unknown, status = 200) =>
  harness.fetchMock.mockImplementation(async () => jsonResponse(body, status));

const assetId: CaipAssetType =
  'eip155:1/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933';

const openFixtureRows = TOKEN_HOLDERS_FIXTURE.items.filter(
  (item) => item.isOpen,
);
const closedFixtureRow = TOKEN_HOLDERS_FIXTURE.items.find(
  (item) => !item.isOpen,
);

// The hook is gated on an unlocked wallet; the shared fixture state is locked.
const unlockedState = (enabled: boolean) => ({
  engine: {
    backgroundState: {
      ...backgroundState,
      RemoteFeatureFlagController: {
        ...backgroundState.RemoteFeatureFlagController,
        remoteFeatureFlags: {
          aiSocialLeaderboardEnabled: { enabled, minimumVersion: '0.0.0' },
        },
      },
      KeyringController: {
        ...backgroundState.KeyringController,
        isUnlocked: true,
      },
    },
  },
});

const renderHoldersTab = (enabled = true) => {
  const { wrapper: Wrapper } = harness;
  return renderWithProvider(
    <Wrapper>
      <TokenDetailsHoldersTab assetId={assetId} />
    </Wrapper>,
    { state: unlockedState(enabled) },
  );
};

describe('TokenDetailsHoldersTab integration', () => {
  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
    // The shared native mock returns a promise, but the flag reads a version string.
    const device = await import('react-native-device-info');
    jest.spyOn(device, 'getVersion').mockReturnValue('1.0.0');
    resetSocialSession();
    respondWith(TOKEN_HOLDERS_FIXTURE);
  });

  afterEach(() => {
    cleanup();
    harness.destroy();
    jest.restoreAllMocks();
  });

  it('renders the holders the route returned, highest holding first', async () => {
    renderHoldersTab();

    await waitFor(() =>
      expect(
        screen.getAllByTestId(TokenHolderRowSelectorsIDs.CONTAINER).length,
      ).toBe(openFixtureRows.length),
    );
    expect(
      screen.getByTestId(TokenDetailsHoldersTabSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();

    const names = screen
      .getAllByTestId(TokenHolderRowSelectorsIDs.NAME)
      .map((node) => node.props.children);
    expect(names).toEqual(openFixtureRows.map((item) => item.actor.name));
  });

  it('leaves exited positions out of the list', async () => {
    expect(closedFixtureRow).toBeDefined();

    renderHoldersTab();

    await waitFor(() =>
      expect(
        screen.getAllByTestId(TokenHolderRowSelectorsIDs.CONTAINER).length,
      ).toBeGreaterThan(0),
    );
    expect(screen.queryByText(closedFixtureRow?.actor.name ?? '')).toBeNull();
  });

  it.each([404, 200])(
    'shows an empty ranking on an unindexed or moderated token (%i)',
    async (status) => {
      respondWith({ items: [], pagination: { hasMore: false } }, status);

      renderHoldersTab();

      await waitFor(() =>
        expect(
          screen.getByTestId(TokenDetailsHoldersTabSelectorsIDs.EMPTY),
        ).toBeOnTheScreen(),
      );
      expect(
        screen.queryByTestId(TokenHolderRowSelectorsIDs.CONTAINER),
      ).toBeNull();
    },
  );

  it('offers a retry when the route fails', async () => {
    respondWith(null, 429);

    renderHoldersTab();

    await waitFor(() =>
      expect(
        screen.getByTestId(TokenDetailsHoldersTabSelectorsIDs.ERROR),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.queryByTestId(TokenHolderRowSelectorsIDs.CONTAINER),
    ).toBeNull();
  });

  it('asks the route for the asset on screen', async () => {
    renderHoldersTab();

    await waitFor(() => expect(harness.fetchMock).toHaveBeenCalled());
    expect(harness.fetchMock.mock.calls[0][0]).toContain(
      encodeURIComponent(assetId),
    );
  });

  it('renders no holders while the social flag is off', async () => {
    renderHoldersTab(false);

    await waitFor(() =>
      expect(
        screen.getByTestId(TokenDetailsHoldersTabSelectorsIDs.EMPTY),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.queryByTestId(TokenHolderRowSelectorsIDs.CONTAINER),
    ).toBeNull();
  });
});
