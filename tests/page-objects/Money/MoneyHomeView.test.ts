import { MoneyBalanceSummaryTestIds } from '../../../app/components/UI/Money/components/MoneyBalanceSummary/MoneyBalanceSummary.testIds';
import Assertions from '../../framework/Assertions';
import Matchers from '../../framework/Matchers';
import { PlatformDetector } from '../../framework/PlatformLocator';
import Utilities from '../../framework/Utilities';
import MoneyHomeView, { parseMoneyBalance } from './MoneyHomeView';

jest.mock('../../framework/Assertions', () => ({
  __esModule: true,
  default: {
    expectElementToBeVisible: jest.fn(),
  },
}));

jest.mock('../../framework/Matchers', () => ({
  __esModule: true,
  default: {
    getElementByID: jest.fn(),
  },
}));

jest.mock('../../framework/PlatformLocator', () => ({
  PlatformDetector: {
    isAndroid: jest.fn(),
  },
}));

describe('parseMoneyBalance', () => {
  it('parses formatted zero and funded balances', () => {
    expect(parseMoneyBalance('$0.00')).toBe(0);
    expect(parseMoneyBalance('$1,234.56')).toBe(1234.56);
    expect(parseMoneyBalance('0')).toBe(0);
  });

  it.each(['', '   ', '$', '—', 'N/A'])(
    'rejects non-numeric balance text %j instead of treating it as 0',
    (raw) => {
      expect(() => parseMoneyBalance(raw)).toThrow(
        `Unable to parse Money Home balance text "${raw}".`,
      );
    },
  );
});

describe('MoneyHomeView balance resolution', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(PlatformDetector.isAndroid).mockReturnValue(true);
    jest
      .mocked(Assertions.expectElementToBeVisible)
      .mockResolvedValue(undefined);
  });

  const mockElements = (
    byId: Record<
      string,
      { text?: string; attributes?: Record<string, string | null> }
    >,
  ): void => {
    jest
      .mocked(Matchers.getElementByID)
      .mockImplementation((id: string | RegExp) => {
        const entry = byId[String(id)] ?? {};
        return Promise.resolve({
          textContent: jest.fn().mockResolvedValue(entry.text ?? ''),
          getAttribute: jest
            .fn()
            .mockImplementation(
              async (attr: string) => entry.attributes?.[attr] ?? null,
            ),
        }) as never;
      });
  };

  it('reads funded balance from BALANCE_PRESSABLE content-desc when AnimatedBalanceText returns empty text', async () => {
    mockElements({
      [MoneyBalanceSummaryTestIds.BALANCE]: { text: '' },
      [MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE]: {
        attributes: { 'content-desc': '$42.50' },
      },
    });

    await expect(
      MoneyHomeView.waitForFundedBalanceLoaded(1_000),
    ).resolves.toBeUndefined();
  });

  it('reads balance from BALANCE_PRESSABLE label on iOS', async () => {
    jest.mocked(PlatformDetector.isAndroid).mockReturnValue(false);
    mockElements({
      [MoneyBalanceSummaryTestIds.BALANCE]: { text: '' },
      [MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE]: {
        attributes: { label: '$0.00' },
      },
    });

    await expect(
      MoneyHomeView.waitForEmptyBalanceLoaded(1_000),
    ).resolves.toBeUndefined();
  });

  it('falls back to BALANCE element text for non-pressable renders', async () => {
    mockElements({
      [MoneyBalanceSummaryTestIds.BALANCE]: { text: '$10.00' },
      [MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE]: {},
    });

    await expect(
      MoneyHomeView.waitForFundedBalanceLoaded(1_000),
    ).resolves.toBeUndefined();
  });

  it('does not treat empty text as an empty ($0.00) balance', async () => {
    jest
      .spyOn(Utilities, 'executeWithRetry')
      .mockImplementationOnce(async (op) => await op());
    mockElements({
      [MoneyBalanceSummaryTestIds.BALANCE]: { text: '' },
      [MoneyBalanceSummaryTestIds.BALANCE_PRESSABLE]: {
        attributes: { 'content-desc': '' },
      },
    });

    await expect(
      MoneyHomeView.waitForEmptyBalanceLoaded(1_000),
    ).rejects.toThrow('Money Home balance text is still empty');
  });
});
