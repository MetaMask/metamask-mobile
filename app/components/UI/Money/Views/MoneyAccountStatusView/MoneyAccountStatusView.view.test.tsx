import '../../../../../../tests/component-view/mocks';
import type { IntentEntry, UpgradeEntry } from '@metamask/chomp-api-service';
import { renderMoneyAccountStatusView } from '../../../../../../tests/component-view/renderers/money';
import { MONEY_ACCOUNT_ADDRESS } from '../../../../../../tests/component-view/presets/money';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { MoneyAccountStatusViewTestIds } from './MoneyAccountStatusView.testIds';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import ClipboardManager from '../../../../../core/ClipboardManager';
import Engine from '../../../../../core/Engine';

const mockMessengerCall = Engine.controllerMessenger.call as jest.Mock;

const UPGRADE: UpgradeEntry = {
  signerAddress: MONEY_ACCOUNT_ADDRESS,
  chainId: '0x8f',
  nonce: '0x0',
  authorization: {
    r: '0x1',
    s: '0x2',
    v: 27,
    yParity: 0,
    address: '0x0000000000000000000000000000000000000002',
    chainId: '0x8f',
    nonce: '0x0',
  },
  status: 'upgraded',
  createdAt: '2026-10-01T00:00:00.000Z',
};

const INTENT: IntentEntry = {
  account: MONEY_ACCOUNT_ADDRESS,
  delegationHash: '0xabc',
  chainId: '0x8f',
  status: 'active',
  metadata: {
    allowance: '0x1',
    tokenAddress: '0x0000000000000000000000000000000000000003',
    tokenSymbol: 'mUSD',
    type: 'cash-deposit',
  },
};

const UPGRADE_RECORD = {
  [MONEY_ACCOUNT_ADDRESS]: { configFingerprint: 'abc', completedAt: 1 },
};

const CHOMP_API_URL = 'https://chomp.example.metamask.io';
const SESSION_PROFILE_ID = 'session-profile-id';

type ChompResponse = unknown | Error;

const mockChompResponses = ({
  associatedAddresses = [
    {
      profileId: 'profile-1',
      address: MONEY_ACCOUNT_ADDRESS,
      status: 'active',
    },
  ],
  upgrades = [UPGRADE],
  intents = [INTENT],
  sessionProfile = { profileId: SESSION_PROFILE_ID },
}: {
  associatedAddresses?: ChompResponse;
  upgrades?: ChompResponse;
  intents?: ChompResponse;
  sessionProfile?: ChompResponse;
} = {}) => {
  const respond = (response: ChompResponse) =>
    response instanceof Error
      ? Promise.reject(response)
      : Promise.resolve(response);

  mockMessengerCall.mockImplementation((action: string) => {
    switch (action) {
      case 'AuthenticationController:getSessionProfile':
        return respond(sessionProfile);
      case 'ChompApiService:getAssociatedAddresses':
        return respond(associatedAddresses);
      case 'ChompApiService:getUpgrades':
        return respond(upgrades);
      case 'ChompApiService:getIntentsByAddress':
        return respond(intents);
      default:
        return Promise.resolve(undefined);
    }
  });
};

describeForPlatforms('MoneyAccountStatusView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    // The copy test restores its spies on the success path; restore here too
    // so a failing test's Clipboard/Accessibility spies cannot leak into the
    // next case.
    jest.restoreAllMocks();
  });

  it('shows the address, debug info, every registration signal and the CHOMP entries once loaded', async () => {
    mockChompResponses();

    const { findByTestId, getByTestId } = renderMoneyAccountStatusView({
      upgradedAccounts: UPGRADE_RECORD,
      remoteFeatureFlags: {
        moneyAccountChompConfig: { baseUrl: CHOMP_API_URL },
      },
    });

    const summary = await findByTestId(MoneyAccountStatusViewTestIds.SUMMARY);
    await waitFor(() =>
      expect(within(summary).getByText('Registered')).toBeOnTheScreen(),
    );
    expect(
      within(getByTestId(MoneyAccountStatusViewTestIds.ADDRESS)).getByText(
        MONEY_ACCOUNT_ADDRESS,
      ),
    ).toBeOnTheScreen();
    expect(
      within(
        getByTestId(MoneyAccountStatusViewTestIds.CHOMP_API_URL),
      ).getByText(CHOMP_API_URL),
    ).toBeOnTheScreen();
    expect(
      within(
        getByTestId(MoneyAccountStatusViewTestIds.METAMETRICS_ID),
      ).getByText('test-analytics-id'),
    ).toBeOnTheScreen();
    expect(
      within(getByTestId(MoneyAccountStatusViewTestIds.PROFILE_ID)).getByText(
        SESSION_PROFILE_ID,
      ),
    ).toBeOnTheScreen();
    for (const rowTestId of [
      MoneyAccountStatusViewTestIds.ASSOCIATION_ROW,
      MoneyAccountStatusViewTestIds.UPGRADE_ROW,
      MoneyAccountStatusViewTestIds.INTENTS_ROW,
      MoneyAccountStatusViewTestIds.LOCAL_RECORD_ROW,
    ]) {
      expect(
        within(getByTestId(rowTestId)).getByText('Complete'),
      ).toBeOnTheScreen();
    }
    const upgradeEntry = getByTestId(
      `${MoneyAccountStatusViewTestIds.UPGRADE_ENTRY}-${UPGRADE.chainId}`,
    );
    expect(within(upgradeEntry).getByText('Chain 0x8f')).toBeOnTheScreen();
    expect(within(upgradeEntry).getByText('upgraded')).toBeOnTheScreen();
    const intentEntry = getByTestId(
      `${MoneyAccountStatusViewTestIds.INTENT_ENTRY}-${INTENT.delegationHash}`,
    );
    expect(
      within(intentEntry).getByText('mUSD · cash-deposit'),
    ).toBeOnTheScreen();
    expect(within(intentEntry).getByText('active')).toBeOnTheScreen();
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'ChompApiService:getUpgrades',
      MONEY_ACCOUNT_ADDRESS,
    );
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'ChompApiService:getIntentsByAddress',
      MONEY_ACCOUNT_ADDRESS,
    );
  });

  it('summarises a stuck pending upgrade with no intents as incomplete', async () => {
    mockChompResponses({
      upgrades: [{ ...UPGRADE, status: 'pending' }],
      intents: [],
    });

    const { findByTestId, getByTestId } = renderMoneyAccountStatusView();

    const summary = await findByTestId(MoneyAccountStatusViewTestIds.SUMMARY);
    await waitFor(() =>
      expect(within(summary).getByText('Incomplete')).toBeOnTheScreen(),
    );
    expect(
      within(getByTestId(MoneyAccountStatusViewTestIds.UPGRADE_ROW)).getByText(
        'Pending',
      ),
    ).toBeOnTheScreen();
    expect(
      within(getByTestId(MoneyAccountStatusViewTestIds.INTENTS_ROW)).getByText(
        'Missing',
      ),
    ).toBeOnTheScreen();
    expect(
      within(
        getByTestId(MoneyAccountStatusViewTestIds.LOCAL_RECORD_ROW),
      ).getByText('Missing'),
    ).toBeOnTheScreen();
  });

  it('announces a copy and relabels the copy button as copied', async () => {
    mockChompResponses();
    const clipboardSpy = jest
      .spyOn(ClipboardManager, 'setString')
      .mockResolvedValue(undefined);
    const announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    const { findByTestId, getByLabelText } = renderMoneyAccountStatusView();
    const copyButton = await findByTestId(
      MoneyAccountStatusViewTestIds.COPY_ADDRESS_BUTTON,
    );

    await act(async () => {
      fireEvent.press(copyButton);
    });

    expect(clipboardSpy).toHaveBeenCalledWith(MONEY_ACCOUNT_ADDRESS);
    expect(announceSpy).toHaveBeenCalledWith('MetaMask Money address copied');
    expect(getByLabelText('MetaMask Money address copied')).toBeOnTheScreen();
    clipboardSpy.mockRestore();
    announceSpy.mockRestore();
  });

  it('shows placeholders without copy buttons when the profile lookup fails and the CHOMP flag is unset', async () => {
    mockChompResponses({ sessionProfile: new Error('Not signed in') });

    const { findByTestId, getByTestId, queryByTestId } =
      renderMoneyAccountStatusView();

    expect(
      await findByTestId(MoneyAccountStatusViewTestIds.ERROR_BANNER),
    ).toBeOnTheScreen();
    expect(
      within(getByTestId(MoneyAccountStatusViewTestIds.PROFILE_ID)).getByText(
        'Unknown',
      ),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyAccountStatusViewTestIds.COPY_PROFILE_ID_BUTTON),
    ).not.toBeOnTheScreen();
    expect(
      within(
        getByTestId(MoneyAccountStatusViewTestIds.CHOMP_API_URL),
      ).getByText('Not set in remote flags'),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyAccountStatusViewTestIds.COPY_CHOMP_API_URL_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('shows the request error and recovers after pull to refresh', async () => {
    mockChompResponses({ upgrades: new Error('CHOMP unavailable') });
    const { findByTestId, getByTestId, queryByTestId } =
      renderMoneyAccountStatusView({ upgradedAccounts: UPGRADE_RECORD });
    expect(
      await findByTestId(MoneyAccountStatusViewTestIds.ERROR_BANNER),
    ).toBeOnTheScreen();
    expect(
      within(getByTestId(MoneyAccountStatusViewTestIds.UPGRADE_ROW)).getByText(
        'Unknown',
      ),
    ).toBeOnTheScreen();
    mockChompResponses();

    await act(async () => {
      await getByTestId(
        MoneyAccountStatusViewTestIds.SCROLL_VIEW,
      ).props.refreshControl.props.onRefresh();
    });

    await waitFor(() =>
      expect(
        queryByTestId(MoneyAccountStatusViewTestIds.ERROR_BANNER),
      ).not.toBeOnTheScreen(),
    );
    expect(
      within(getByTestId(MoneyAccountStatusViewTestIds.SUMMARY)).getByText(
        'Registered',
      ),
    ).toBeOnTheScreen();
    expect(mockMessengerCall).toHaveBeenCalledWith(
      'ChompApiService:invalidateQueries',
    );
  });

  it('shows the no-account banner without calling CHOMP when there is no Money account', async () => {
    mockChompResponses();

    const { findByTestId, queryByTestId } = renderMoneyAccountStatusView({
      hasMoneyAccount: false,
    });

    expect(
      await findByTestId(MoneyAccountStatusViewTestIds.NO_ACCOUNT_BANNER),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MoneyAccountStatusViewTestIds.SUMMARY),
    ).not.toBeOnTheScreen();
    const chompCalls = mockMessengerCall.mock.calls.filter(([action]) =>
      String(action).startsWith('ChompApiService:'),
    );
    expect(chompCalls).toEqual([]);
  });

  it.each([
    ['the debug flag is disabled', 'moneyAccountDebugEnabled'],
    ['Money account is disabled', 'moneyEnableMoneyAccount'],
  ])('renders nothing and skips CHOMP when %s', async (_, disabledFlag) => {
    mockChompResponses();

    const { queryByTestId } = renderMoneyAccountStatusView({
      remoteFeatureFlags: {
        [disabledFlag]: { enabled: false, minimumVersion: '0.0.0' },
      },
    });

    await act(async () => undefined);

    expect(
      queryByTestId(MoneyAccountStatusViewTestIds.CONTAINER),
    ).not.toBeOnTheScreen();
    expect(mockMessengerCall).not.toHaveBeenCalledWith(
      'AuthenticationController:getSessionProfile',
    );
    const chompCalls = mockMessengerCall.mock.calls.filter(([action]) =>
      String(action).startsWith('ChompApiService:'),
    );
    expect(chompCalls).toEqual([]);
  });
});
