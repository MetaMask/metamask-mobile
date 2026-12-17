import { MoneyActivityListTestIds } from '../../../app/components/UI/Money/components/MoneyActivityList/MoneyActivityList.testIds';
import { MoneyActivityLoadingTestIds } from '../../../app/components/UI/Money/components/MoneyActivityLoading/MoneyActivityLoading.testIds';
import { MoneyBalanceSummaryTestIds } from '../../../app/components/UI/Money/components/MoneyBalanceSummary/MoneyBalanceSummary.testIds';
import { MoneyCondensedInfoCardsTestIds } from '../../../app/components/UI/Money/components/MoneyCondensedInfoCards/MoneyCondensedInfoCards.testIds';
import Assertions from '../../framework/Assertions';
import Gestures from '../../framework/Gestures';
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

jest.mock('../../framework/Gestures', () => ({
  __esModule: true,
  default: {
    swipe: jest.fn(),
  },
}));

jest.mock('../../framework/Matchers', () => ({
  __esModule: true,
  default: {
    getElementByID: jest.fn(),
    scrollContainer: jest.fn(() => ({
      element: Promise.resolve({}),
    })),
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

describe('MoneyHomeView activity resolution', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(Gestures.swipe).mockResolvedValue(undefined);
  });

  const mockExistingById = (existing: Set<string>): void => {
    jest.mocked(Matchers.getElementByID).mockImplementation(
      (id: string | RegExp) =>
        Promise.resolve({
          isVisible: jest.fn().mockResolvedValue(existing.has(String(id))),
          unwrap: () => ({
            isExisting: jest.fn().mockResolvedValue(existing.has(String(id))),
          }),
        }) as never,
    );
  };

  it('returns without scrolling when the activity list is already in the hierarchy', async () => {
    mockExistingById(new Set([MoneyActivityListTestIds.CONTAINER]));

    await expect(MoneyHomeView.waitForActivityLoaded(1_000)).resolves.toBe(
      false,
    );
    expect(Gestures.swipe).not.toHaveBeenCalled();
  });

  it('scrolls down to reveal a below-the-fold activity list', async () => {
    const existing = new Set<string>();
    mockExistingById(existing);
    jest.mocked(Gestures.swipe).mockImplementationOnce(async () => {
      existing.add(MoneyActivityListTestIds.CONTAINER);
    });

    await expect(MoneyHomeView.waitForActivityLoaded(2_000)).resolves.toBe(
      true,
    );
    expect(Gestures.swipe).toHaveBeenCalledTimes(1);
  });

  it('resolves when activity settles empty and condensed info cards are present after scrolling', async () => {
    const existing = new Set<string>([MoneyActivityLoadingTestIds.CONTAINER]);
    mockExistingById(existing);
    let poll = 0;
    jest
      .mocked(Matchers.getElementByID)
      .mockImplementation((id: string | RegExp) => {
        const key = String(id);
        return Promise.resolve({
          unwrap: () => ({
            isExisting: jest.fn().mockImplementation(async () => {
              if (key === MoneyActivityLoadingTestIds.CONTAINER) {
                poll += 1;
                if (poll >= 2) {
                  existing.delete(MoneyActivityLoadingTestIds.CONTAINER);
                  existing.add(MoneyCondensedInfoCardsTestIds.CONTAINER);
                }
              }
              return existing.has(key);
            }),
          }),
        }) as never;
      });

    await expect(MoneyHomeView.waitForActivityLoaded(3_000)).resolves.toBe(
      true,
    );
    expect(Gestures.swipe).toHaveBeenCalledTimes(1);
  });

  it('scrolls back to top until the balance is visible again', async () => {
    const visible = new Set<string>();
    mockExistingById(visible);
    let swipes = 0;
    jest.mocked(Gestures.swipe).mockImplementation(async () => {
      swipes += 1;
      if (swipes >= 2) {
        visible.add(MoneyBalanceSummaryTestIds.BALANCE);
      }
    });

    await MoneyHomeView.scrollToTop();

    expect(Gestures.swipe).toHaveBeenCalledTimes(2);
  });
});
