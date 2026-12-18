import {
  MpcMoneyKeyring as MpcMoneyKeyringV2,
} from '@metamask/eth-money-mpc-keyring/v2';
import { MpcMoneyKeyring } from '@metamask/eth-money-mpc-keyring';
import { buildMpcMoneyKeyringV2Builder } from './mpc-money-keyring-builder';

// Two `@ethereumjs/tx` copies coexist (the project's patched 5.x and the 10.x
// pulled by the new keyrings), so the `Keyring` types on either side of the
// builder's `signTransaction` differ structurally. The stub satisfies the V1
// contract at runtime, so bridge the type gap with a cast.
const legacyKeyring = {
  type: MpcMoneyKeyring.type,
  getAccounts: jest.fn(async () => []),
} as unknown as Parameters<
  ReturnType<typeof buildMpcMoneyKeyringV2Builder>
>[0];

describe('buildMpcMoneyKeyringV2Builder', () => {
  it('is keyed by the legacy MPC money keyring type, which is how the controller dispatches it', () => {
    expect(buildMpcMoneyKeyringV2Builder().type).toBe(MpcMoneyKeyring.type);
    expect(buildMpcMoneyKeyringV2Builder().type).toBe('MPC Money Keyring');
  });

  it('wraps the legacy keyring passed to it', async () => {
    const wrapper = buildMpcMoneyKeyringV2Builder()(legacyKeyring, {
      id: 'ignored-metadata-id',
      name: '',
    });

    expect(wrapper).toBeInstanceOf(MpcMoneyKeyringV2);
    await expect(wrapper.getAccounts()).resolves.toStrictEqual([]);
  });
});
