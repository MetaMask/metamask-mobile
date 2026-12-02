import '../../../../tests/component-view/mocks';
import { fireEvent, waitFor, within } from '@testing-library/react-native';
import type { DeepPartial } from '../../../util/test/renderWithProvider';
import type { RootState } from '../../../reducers';
import Routes from '../../../constants/navigation/Routes';
import { strings } from '../../../../locales/i18n';
import {
  buildMultichainAccountsFixture,
  MULTICHAIN_TEST_ACCOUNTS,
} from '../../../../tests/component-view/presets/multichainAccounts';
import { findRouteParams } from '../../../../tests/component-view/render';
import { renderManageAccountsWithRoutes } from '../../../../tests/component-view/renderers/multichainAccounts';
import { describeForPlatforms } from '../../../../tests/component-view/platform';
import {
  getManageAccountRowEyeToggleId,
  getManageAccountRowId,
  getManageAccountRowRemoveId,
} from './ManageAccounts.testIds';

const IMPORTED_WALLET_ID = 'keyring:imported';
const IMPORTED_ACCOUNT_GROUP_ID = `${IMPORTED_WALLET_ID}/0`;

/**
 * Name the app computes for a private key imported through the UI. The deleted
 * Appium spec seeded it by importing the key; here it is applied as a state
 * override so the `Account 1` substring-collision control keeps its intent
 * (`Imported Account 1` contains `Account 1`).
 */
const IMPORTED_ACCOUNT_NAME = 'Imported Account 1';

/** Renames the imported private key group on top of the shared preset. */
const importedAccountNameOverride = {
  engine: {
    backgroundState: {
      AccountTreeController: {
        accountTree: {
          wallets: {
            [IMPORTED_WALLET_ID]: {
              groups: {
                [IMPORTED_ACCOUNT_GROUP_ID]: {
                  metadata: { name: IMPORTED_ACCOUNT_NAME },
                },
              },
            },
          },
        },
      },
    },
  },
} as DeepPartial<RootState>;

const buildFixtureWithImportedAccount = () =>
  buildMultichainAccountsFixture({ includeImportedAccount: true });

describeForPlatforms('ManageAccounts', () => {
  it('renders remove-only controls for an imported private key account', async () => {
    const fixture = buildFixtureWithImportedAccount();
    const importedGroupId = fixture.groups.importedAccount?.id ?? '';
    const hdGroupId = fixture.groups.account1.id;
    const { getByTestId, getAllByText } = renderManageAccountsWithRoutes({
      fixture,
      overrides: importedAccountNameOverride,
    });

    await waitFor(() =>
      expect(
        getByTestId(getManageAccountRowId(importedGroupId)),
      ).toBeOnTheScreen(),
    );

    await waitFor(() => {
      expect(getAllByText(IMPORTED_ACCOUNT_NAME)).toHaveLength(1);
      expect(
        getAllByText(MULTICHAIN_TEST_ACCOUNTS.account1.name, { exact: true }),
      ).toHaveLength(1);
    });

    const importedRow = within(
      getByTestId(getManageAccountRowId(importedGroupId)),
    );
    expect(importedRow.getByText(IMPORTED_ACCOUNT_NAME)).toBeOnTheScreen();

    const removeControl = importedRow.getByTestId(
      getManageAccountRowRemoveId(importedGroupId),
    );
    expect(removeControl).toBeOnTheScreen();
    expect(removeControl).toBeEnabled();
    expect(removeControl.props.accessibilityLabel).toBe(
      strings('multichain_accounts.account_details.remove_account'),
    );
    expect(
      importedRow.queryByTestId(
        getManageAccountRowEyeToggleId(importedGroupId),
      ),
    ).toBeNull();

    const hdRow = within(getByTestId(getManageAccountRowId(hdGroupId)));
    expect(
      hdRow.getByTestId(getManageAccountRowEyeToggleId(hdGroupId)),
    ).toBeOnTheScreen();
    expect(
      hdRow.queryByTestId(getManageAccountRowRemoveId(hdGroupId)),
    ).toBeNull();
  });

  it('opens the remove-account sheet for the imported private key account on remove press', async () => {
    const fixture = buildFixtureWithImportedAccount();
    const importedGroupId = fixture.groups.importedAccount?.id ?? '';
    const importedAccountId = fixture.groups.importedAccount?.accounts[0] ?? '';
    const { getByTestId, findByTestId } = renderManageAccountsWithRoutes({
      fixture,
    });

    await waitFor(() =>
      expect(
        getByTestId(getManageAccountRowId(importedGroupId)),
      ).toBeOnTheScreen(),
    );
    fireEvent.press(getByTestId(getManageAccountRowRemoveId(importedGroupId)));

    const params = await findRouteParams(
      findByTestId,
      Routes.MODAL.MULTICHAIN_ACCOUNT_DETAIL_ACTIONS,
    );

    expect(params).toMatchObject({
      screen: Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.REMOVE_ACCOUNT,
      params: {
        account: {
          address: fixture.internalAccounts[importedAccountId].address,
        },
        accountGroup: { id: importedGroupId },
      },
    });
  });
});
