import '../../../../tests/component-view/mocks';
import { waitFor, within } from '@testing-library/react-native';
import { describeForPlatforms } from '../../../../tests/component-view/platform';
import { renderComponentViewScreen } from '../../../../tests/component-view/render';
import { buildMultichainAccountsFixture } from '../../../../tests/component-view/presets/multichainAccounts';
import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import ManageAccounts from './ManageAccounts';
import {
  getManageAccountRowEyeToggleId,
  getManageAccountRowId,
  getManageAccountRowRemoveId,
} from './ManageAccounts.testIds';

/**
 * Product decision 2026-09-16
 * (docs/account-management/manage-accounts-screen.md): hardware wallet groups
 * are hideable and are NOT removable from the Manage Accounts screen, so their
 * row exposes the eye toggle only. The connected screen derives that variant
 * from the wallet's keyring type, not from the row itself.
 *
 * Migrated from `tests/smoke-appium/accounts/manage-accounts-hide-unhide.spec.ts`
 * ('renders hide-only controls for a QR hardware wallet account'). The Appium
 * case only needed the seeded account tree, not a device boundary.
 *
 * Renders the connected screen directly, like the sibling
 * `ManageAccountsView.view.test.tsx`, so this change does not touch the shared
 * `tests/component-view/renderers/multichainAccounts.tsx`.
 */
describeForPlatforms('ManageAccounts hardware wallet rows', () => {
  it('renders a hide toggle and no remove control for a QR hardware account', async () => {
    // Arrange
    const fixture = buildMultichainAccountsFixture({
      includeQrHardwareAccount: true,
    });
    const qrGroup = fixture.groups.qrHardwareAccount;
    const account2Group = fixture.groups.account2;
    if (!qrGroup || !account2Group) {
      throw new Error(
        'QR hardware and second account groups missing from fixture',
      );
    }

    const { getByTestId, getAllByText, queryByTestId } =
      renderComponentViewScreen(
        ManageAccounts,
        { name: Routes.MANAGE_ACCOUNTS_VIEW },
        { state: fixture.state },
      );

    // Act
    await waitFor(() => {
      expect(getByTestId(getManageAccountRowId(qrGroup.id))).toBeOnTheScreen();
    });

    // Assert
    const qrRow = getByTestId(getManageAccountRowId(qrGroup.id));
    expect(within(qrRow).getByText(qrGroup.metadata.name)).toBeOnTheScreen();
    // The Appium case also counted both groups once in the account list
    // (`assertAccountCount(name, 1)`, the second one with an exact match).
    expect(getAllByText(qrGroup.metadata.name)).toHaveLength(1);
    expect(
      getAllByText(account2Group.metadata.name, { exact: true }),
    ).toHaveLength(1);
    expect(
      getByTestId(getManageAccountRowId(account2Group.id)),
    ).toBeOnTheScreen();

    const hideToggle = getByTestId(getManageAccountRowEyeToggleId(qrGroup.id));
    expect(hideToggle).toBeOnTheScreen();
    expect(hideToggle.props.accessibilityLabel).toBe(
      strings('multichain_accounts.account_details.hide_account'),
    );
    expect(
      queryByTestId(getManageAccountRowRemoveId(qrGroup.id)),
    ).not.toBeOnTheScreen();
  });
});
