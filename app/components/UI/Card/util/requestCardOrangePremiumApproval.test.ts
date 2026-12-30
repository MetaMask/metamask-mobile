import { SUBSCRIPTION_STATUSES } from '@metamask/subscription-controller';

import Engine from '../../../../core/Engine';
import { CardOrangeWork } from '../../../../core/Engine/controllers/card-controller/cardOrangeWork';
import { CardLinkageInProgressError } from '../../../../core/Engine/controllers/card-controller/provider-types';
import {
  selectCardFundingTokens,
  selectIsCardAuthenticated,
  selectIsCardResidencyBlocked,
  selectIsMoneyAccountDelegatedForCard,
  selectPremiumFirstReorderPending,
} from '../../../../selectors/cardController';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import Logger from '../../../../util/Logger';
import { flushPromises } from '../../../../util/test/utils';
import { BAANX_MAX_LIMIT } from '../constants';
import { FundingStatus, type CardFundingToken } from '../types';
import {
  requestCardOrangePremiumApproval,
  resetCardOrangePremiumApprovalRequestsForTests,
} from './requestCardOrangePremiumApproval';

const MONEY_ACCOUNT = '0x1111111111111111111111111111111111111111';
const STANDARD = '0x2222222222222222222222222222222222222222';
const PREMIUM = '0x3333333333333333333333333333333333333333';

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CardController: {
        resolveCardOrangeWork: jest.fn(),
        linkMoneyAccountCard: jest.fn(),
      },
    },
  },
}));

jest.mock('../../../../core/redux', () => ({
  __esModule: true,
  default: { store: { getState: () => ({}) } },
}));

jest.mock('../../../../selectors/moneyAccountController', () => ({
  selectPrimaryMoneyAccount: jest.fn(),
}));

jest.mock('../../../../selectors/cardController', () => ({
  selectCardFundingTokens: jest.fn(),
  selectIsCardAuthenticated: jest.fn(),
  selectIsCardResidencyBlocked: jest.fn(),
  selectIsMoneyAccountDelegatedForCard: jest.fn(),
  selectPremiumFirstReorderPending: jest.fn(() => []),
  selectMoneyAccountVedaTokenConfig: () => ({
    caipChainId: 'eip155:143',
    address: '0x2222222222222222222222222222222222222222',
    decimals: 6,
  }),
  selectMoneyAccountPremiumTokenConfig: () => ({
    caipChainId: 'eip155:143',
    address: '0x3333333333333333333333333333333333333333',
  }),
}));

const { resolveCardOrangeWork, linkMoneyAccountCard } = jest.mocked(
  Engine.context.CardController,
);

const vaultToken = (address: string, priority: number): CardFundingToken => ({
  address,
  symbol: address === PREMIUM ? 'PVMUSD' : 'VEDA',
  name: '',
  decimals: 6,
  caipChainId: 'eip155:143',
  walletAddress: MONEY_ACCOUNT,
  fundingStatus: FundingStatus.Enabled,
  spendableBalance: '0',
  priority,
});

describe('requestCardOrangePremiumApproval', () => {
  const checkout = {
    subscriptionId: 'sub-1',
    status: SUBSCRIPTION_STATUSES.active,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger, 'error').mockImplementation();
    resolveCardOrangeWork.mockResolvedValue(true);
    linkMoneyAccountCard.mockResolvedValue(undefined);
    jest
      .mocked(selectPrimaryMoneyAccount)
      .mockReturnValue({ address: MONEY_ACCOUNT } as ReturnType<
        typeof selectPrimaryMoneyAccount
      >);
    jest.mocked(selectIsCardAuthenticated).mockReturnValue(true);
    jest.mocked(selectIsCardResidencyBlocked).mockReturnValue(false);
    jest.mocked(selectIsMoneyAccountDelegatedForCard).mockReturnValue(true);
    jest
      .mocked(selectCardFundingTokens)
      .mockReturnValue([vaultToken(STANDARD, 1)]);
    resetCardOrangePremiumApprovalRequestsForTests();
  });

  it('approves the premium vault for a card linked before Orange', async () => {
    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(resolveCardOrangeWork).toHaveBeenCalledWith({
      work: CardOrangeWork.PremiumApproval,
      subscriptionStatus: SUBSCRIPTION_STATUSES.active,
    });
    expect(linkMoneyAccountCard).toHaveBeenCalledWith({
      moneyAccountAddress: MONEY_ACCOUNT,
      delegationAmountHuman: BAANX_MAX_LIMIT,
      approveBothVaults: true,
      fundedVault: 'premium',
      linkedCard: true,
    });
  });

  it('does not ask Card before the checkout is confirmed', () => {
    requestCardOrangePremiumApproval({
      ...checkout,
      status: SUBSCRIPTION_STATUSES.provisional,
    });

    expect(resolveCardOrangeWork).not.toHaveBeenCalled();
  });

  it('does not ask Card without a subscription id', () => {
    requestCardOrangePremiumApproval({
      ...checkout,
      subscriptionId: undefined,
    });

    expect(resolveCardOrangeWork).not.toHaveBeenCalled();
  });

  it.each([
    [
      'the member is logged out of the card',
      () => jest.mocked(selectIsCardAuthenticated).mockReturnValue(false),
    ],
    [
      'the card is not linked to the Money Account',
      () =>
        jest
          .mocked(selectIsMoneyAccountDelegatedForCard)
          .mockReturnValue(false),
    ],
    [
      'the region cannot link a Money Account',
      () => jest.mocked(selectIsCardResidencyBlocked).mockReturnValue(true),
    ],
    [
      'there is no Money Account',
      () => jest.mocked(selectPrimaryMoneyAccount).mockReturnValue(undefined),
    ],
    [
      'both vaults were approved at linking and premium is spent first',
      () =>
        jest
          .mocked(selectCardFundingTokens)
          .mockReturnValue([vaultToken(PREMIUM, 1), vaultToken(STANDARD, 2)]),
    ],
  ])('does nothing when %s', async (_label, arrange) => {
    arrange();

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(resolveCardOrangeWork).not.toHaveBeenCalled();
    expect(linkMoneyAccountCard).not.toHaveBeenCalled();
  });

  it('retries when premium is first but the reorder is still pending', async () => {
    jest
      .mocked(selectCardFundingTokens)
      .mockReturnValue([vaultToken(PREMIUM, 1), vaultToken(STANDARD, 2)]);
    jest
      .mocked(selectPremiumFirstReorderPending)
      .mockReturnValue([MONEY_ACCOUNT.toLowerCase()]);

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(linkMoneyAccountCard).toHaveBeenCalledTimes(1);
  });

  it('runs when both vaults are approved but the standard one is spent first', async () => {
    jest
      .mocked(selectCardFundingTokens)
      .mockReturnValue([vaultToken(STANDARD, 1), vaultToken(PREMIUM, 2)]);

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(linkMoneyAccountCard).toHaveBeenCalledTimes(1);
  });

  it('ignores a duplicate checkout while approval is pending', async () => {
    requestCardOrangePremiumApproval(checkout);

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(resolveCardOrangeWork).toHaveBeenCalledTimes(1);
  });

  it('does not approve again after it finished', async () => {
    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(linkMoneyAccountCard).toHaveBeenCalledTimes(1);
  });

  it('does not approve when Card refuses the work', async () => {
    resolveCardOrangeWork.mockResolvedValueOnce(false);

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(linkMoneyAccountCard).not.toHaveBeenCalled();
  });

  it('retries a refused approval on a later confirmed status', async () => {
    resolveCardOrangeWork.mockResolvedValueOnce(false);
    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    requestCardOrangePremiumApproval({
      ...checkout,
      status: SUBSCRIPTION_STATUSES.trialing,
    });
    await flushPromises();

    expect(linkMoneyAccountCard).toHaveBeenCalledTimes(1);
  });

  it('logs a failed approval', async () => {
    linkMoneyAccountCard.mockRejectedValueOnce(new Error('rpc down'));

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(Logger.error).toHaveBeenCalledTimes(1);
  });

  it('retries a failed approval on the next request', async () => {
    linkMoneyAccountCard.mockRejectedValueOnce(new Error('rpc down'));
    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(linkMoneyAccountCard).toHaveBeenCalledTimes(2);
  });

  it('stays quiet when another link is already running', async () => {
    linkMoneyAccountCard.mockRejectedValueOnce(
      new CardLinkageInProgressError(),
    );

    requestCardOrangePremiumApproval(checkout);
    await flushPromises();

    expect(Logger.error).not.toHaveBeenCalled();
  });
});
