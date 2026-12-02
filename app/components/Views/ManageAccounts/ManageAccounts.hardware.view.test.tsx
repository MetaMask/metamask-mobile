import '../../../../tests/component-view/mocks';
import { waitFor } from '@testing-library/react-native';
import { describeForPlatforms } from '../../../../tests/component-view/platform';
import { renderComponentViewScreen } from '../../../../tests/component-view/render';
import { buildMultichainAccountsFixture } from '../../../../tests/component-view/presets/multichainAccounts';
import type { DeepPartial } from '../../../util/test/renderWithProvider';
import type { RootState } from '../../../reducers';
import ExtendedKeyringTypes from '../../../constants/keyringTypes';
import Routes from '../../../constants/navigation/Routes';
import ManageAccounts from './ManageAccounts';
import {
  getManageAccountRowEyeToggleId,
  getManageAccountRowId,
  getManageAccountRowRemoveId,
} from './ManageAccounts.testIds';

const HW_WALLET_ID = 'keyring:imported';
const HW_GROUP_ID = 'keyring:imported/0';
const HW_ACCOUNT_NAME = 'QR Account 1';
const SECOND_ACCOUNT_NAME = 'Account 2';

/** Seeds a QR hardware wallet account in the `keyring:imported` wallet. */
const buildQrHardwareState = (): DeepPartial<RootState> => {
  const fixture = buildMultichainAccountsFixture({
    includeImportedAccount: true,
    importedAccountKeyringType: ExtendedKeyringTypes.qr,
  });
  const state = structuredClone(fixture.state);

  const group =
    state.engine?.backgroundState?.AccountTreeController?.accountTree
      ?.wallets?.[HW_WALLET_ID]?.groups?.[HW_GROUP_ID];

  if (!group?.metadata) {
    throw new Error(`Missing ${HW_GROUP_ID} group metadata in fixture state`);
  }
  group.metadata.name = HW_ACCOUNT_NAME;

  return state;
};

describeForPlatforms('ManageAccounts hardware account', () => {
  /**
   * Replaces the Appium E2E test `renders hide-only controls for a QR hardware
   * wallet account` (tests/smoke-appium/accounts/manage-accounts-hide-unhide.spec.ts).
   *
   * Product decision 2026-09-16: hardware wallet accounts are hideable and are
   * NOT removable from this screen — the row exposes the eye toggle only.
   */
  it('renders hide-only controls for a QR hardware wallet account', async () => {
    const state = buildQrHardwareState();

    const { getAllByText, getByTestId, queryByTestId } =
      renderComponentViewScreen(
        ManageAccounts,
        { name: Routes.MANAGE_ACCOUNTS_VIEW },
        { state },
      );

    await waitFor(() =>
      expect(getByTestId(getManageAccountRowId(HW_GROUP_ID))).toBeOnTheScreen(),
    );

    expect(getAllByText(HW_ACCOUNT_NAME)).toHaveLength(1);
    expect(getAllByText(SECOND_ACCOUNT_NAME, { exact: true })).toHaveLength(1);
    expect(getByTestId(getManageAccountRowId(HW_GROUP_ID))).toBeOnTheScreen();
    expect(
      getByTestId(getManageAccountRowEyeToggleId(HW_GROUP_ID)),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(getManageAccountRowRemoveId(HW_GROUP_ID)),
    ).not.toBeOnTheScreen();
  });
});
