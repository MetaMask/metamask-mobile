import '../../../../tests/component-view/mocks';
import { waitFor } from '@testing-library/react-native';
import { describeForPlatforms } from '../../../../tests/component-view/platform';
import { renderComponentViewScreen } from '../../../../tests/component-view/render';
import { buildMultichainAccountsFixture } from '../../../../tests/component-view/presets/multichainAccounts';
import type { DeepPartial } from '../../../util/test/renderWithProvider';
import type { RootState } from '../../../reducers';
import Routes from '../../../constants/navigation/Routes';
import ManageAccounts from './ManageAccounts';
import {
  getManageAccountRowId,
  getManageAccountRowRemoveId,
  getManageAccountRowEyeToggleId,
} from './ManageAccounts.testIds';

const IMPORTED_WALLET_ID = 'keyring:imported';
/** Imported private-key group: `keyring:imported/<index>`. */
const IMPORTED_GROUP_ID = 'keyring:imported/0';
/** Name the app computes for the first imported private key account. */
const IMPORTED_ACCOUNT_NAME = 'Imported Account 1';

const buildRemoveOnlyState = (): DeepPartial<RootState> => {
  const fixture = buildMultichainAccountsFixture({
    includeImportedAccount: true,
  });
  const state = structuredClone(fixture.state);
  const importedGroup =
    state.engine?.backgroundState?.AccountTreeController?.accountTree
      ?.wallets?.[IMPORTED_WALLET_ID]?.groups?.[IMPORTED_GROUP_ID];

  if (!importedGroup) {
    throw new Error('Preset is missing the imported account group');
  }

  importedGroup.metadata = {
    ...importedGroup.metadata,
    name: IMPORTED_ACCOUNT_NAME,
  };

  return state;
};

/**
 * Connected-screen coverage for the remove-only gating of imported accounts.
 *
 * Replaces the Appium spec
 * `tests/smoke-appium/accounts/manage-accounts-remove-only-private-key.spec.ts`.
 * Product decision: imported accounts are NOT hideable — the row exposes the
 * remove control only. Removal flow coverage lives in
 * `manage-accounts-delete-accounts.spec.ts`.
 */
describeForPlatforms('ManageAccounts', () => {
  it('renders remove-only controls for an imported private key account', async () => {
    const state = buildRemoveOnlyState();

    const { getAllByText, getByTestId, queryByTestId } =
      renderComponentViewScreen(
        ManageAccounts,
        { name: Routes.MANAGE_ACCOUNTS_VIEW },
        { state },
      );

    await waitFor(() =>
      expect(
        getByTestId(getManageAccountRowId(IMPORTED_GROUP_ID)),
      ).toBeOnTheScreen(),
    );
    expect(getAllByText(IMPORTED_ACCOUNT_NAME)).toHaveLength(1);
    // Exact-match control: 'Imported Account 1' substring-matches 'Account 1'.
    expect(getAllByText('Account 1', { exact: true })).toHaveLength(1);
    expect(
      getByTestId(getManageAccountRowRemoveId(IMPORTED_GROUP_ID)),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(getManageAccountRowEyeToggleId(IMPORTED_GROUP_ID)),
    ).not.toBeOnTheScreen();
  });
});
