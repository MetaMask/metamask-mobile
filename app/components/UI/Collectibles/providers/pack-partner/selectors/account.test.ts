import type { RootState } from '../../../../../../reducers';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import { MOCK_INTERNAL_ACCOUNT } from '../../../testUtils/packPartnerFixtures';
import { selectPackPartnerInternalAccount } from './account';

const WALLET_ID = 'entropy:wallet-1';
const GROUP_ID = `${WALLET_ID}/0`;

const createState = ({
  hasAccountGroup = true,
}: {
  hasAccountGroup?: boolean;
} = {}): RootState =>
  ({
    engine: {
      backgroundState: {
        ...backgroundState,
        AccountsController: {
          internalAccounts: {
            accounts: { [MOCK_INTERNAL_ACCOUNT.id]: MOCK_INTERNAL_ACCOUNT },
            selectedAccount: MOCK_INTERNAL_ACCOUNT.id,
          },
        },
        AccountTreeController: {
          selectedAccountGroup: hasAccountGroup ? GROUP_ID : '',
          accountTree: {
            wallets: hasAccountGroup
              ? {
                  [WALLET_ID]: {
                    id: WALLET_ID,
                    type: 'entropy',
                    metadata: { name: 'Wallet 1' },
                    groups: {
                      [GROUP_ID]: {
                        id: GROUP_ID,
                        type: 'multichain-account',
                        accounts: [MOCK_INTERNAL_ACCOUNT.id],
                        metadata: { name: 'Account 1' },
                      },
                    },
                  },
                }
              : {},
          },
        },
      },
    },
  }) as unknown as RootState;

describe('selectPackPartnerInternalAccount', () => {
  it('returns the Solana account of the selected account group', () => {
    expect(selectPackPartnerInternalAccount(createState())).toBe(
      MOCK_INTERNAL_ACCOUNT,
    );
  });

  it('returns undefined without a selected account group', () => {
    expect(
      selectPackPartnerInternalAccount(createState({ hasAccountGroup: false })),
    ).toBeUndefined();
  });
});
