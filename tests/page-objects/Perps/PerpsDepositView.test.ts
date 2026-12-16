import { TransactionPayComponentIDs } from '../../../app/components/Views/confirmations/ConfirmationView.testIds';
import Assertions from '../../framework/Assertions';
import Gestures from '../../framework/Gestures';
import Matchers from '../../framework/Matchers';
import { PlatformDetector } from '../../framework/PlatformLocator';
import Utilities from '../../framework/Utilities';
import PerpsDepositView, { isZeroAmountLabel } from './PerpsDepositView';

jest.mock('../../framework/Assertions', () => ({
  __esModule: true,
  default: {
    expectElementToBeVisible: jest.fn(),
    expectElementToHaveLabel: jest.fn(),
  },
}));

jest.mock('../../framework/Gestures', () => ({
  __esModule: true,
  default: {
    waitAndTap: jest.fn(),
    longPress: jest.fn(),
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

describe('isZeroAmountLabel', () => {
  it.each(['0', ' 0 ', '$0', '$0.00'])('returns true for %j', (value) => {
    expect(isZeroAmountLabel(value)).toBe(true);
  });

  it.each(['', '7.03', '$7.03', '10'])('returns false for %j', (value) => {
    expect(isZeroAmountLabel(value)).toBe(false);
  });
});

describe('PerpsDepositView keypad recovery & clearing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(PlatformDetector.isAndroid).mockReturnValue(true);
    jest
      .mocked(Assertions.expectElementToBeVisible)
      .mockResolvedValue(undefined);
    jest
      .mocked(Assertions.expectElementToHaveLabel)
      .mockResolvedValue(undefined);
    jest.mocked(Gestures.waitAndTap).mockResolvedValue(undefined);
    jest.mocked(Gestures.longPress).mockResolvedValue(undefined);
  });

  const mockAmountValueElement = (
    text: string,
    attributes: Record<string, string | null> = {},
  ): void => {
    jest
      .mocked(Matchers.getElementByID)
      .mockImplementation((id: string | RegExp) => {
        if (String(id) === TransactionPayComponentIDs.AMOUNT_VALUE) {
          return Promise.resolve({
            textContent: jest.fn().mockResolvedValue(text),
            getAttribute: jest
              .fn()
              .mockImplementation(
                async (attr: string) => attributes[attr] ?? null,
              ),
          }) as never;
        }
        return Promise.resolve({ id: String(id) }) as never;
      });
  };

  describe('ensureKeypadOpen', () => {
    it('returns immediately when deposit-keyboard is already visible', async () => {
      jest.spyOn(Utilities, 'isElementVisible').mockResolvedValueOnce(true);

      await PerpsDepositView.ensureKeypadOpen(20_000);

      expect(Gestures.waitAndTap).not.toHaveBeenCalled();
      expect(Assertions.expectElementToBeVisible).not.toHaveBeenCalled();
    });

    it('taps custom-amount-input and waits for deposit-keyboard when collapsed by prefill', async () => {
      jest.spyOn(Utilities, 'isElementVisible').mockResolvedValueOnce(false);
      mockAmountValueElement('7.03');

      await PerpsDepositView.ensureKeypadOpen(20_000);

      expect(Gestures.waitAndTap).toHaveBeenCalledWith(
        expect.any(Promise),
        expect.objectContaining({
          elemDescription: 'Custom amount display (open keypad)',
          timeout: 20_000,
        }),
      );
      expect(Assertions.expectElementToBeVisible).toHaveBeenCalledWith(
        expect.any(Promise),
        expect.objectContaining({
          description: 'Deposit keyboard is visible after tapping amount',
          timeout: 20_000,
        }),
      );
    });
  });

  describe('clearAmountIfPrefilled', () => {
    it('does nothing when amount is already 0', async () => {
      mockAmountValueElement('0', { 'content-desc': '0' });

      await PerpsDepositView.clearAmountIfPrefilled();

      expect(Gestures.longPress).not.toHaveBeenCalled();
      expect(Assertions.expectElementToHaveLabel).not.toHaveBeenCalled();
    });

    it('long-presses keypad-delete-button until amount is 0 when prefilled', async () => {
      mockAmountValueElement('7.03', { 'content-desc': '7.03' });

      await PerpsDepositView.clearAmountIfPrefilled(5_000);

      expect(Gestures.longPress).toHaveBeenCalledWith(
        expect.any(Promise),
        expect.objectContaining({
          duration: 600,
          elemDescription: 'Keypad delete button (clear prefilled amount)',
        }),
      );
      expect(Assertions.expectElementToHaveLabel).toHaveBeenCalledWith(
        expect.any(Promise),
        '0',
        expect.objectContaining({ exact: true }),
      );
    });

    it('propagates lookup errors from amountValue instead of swallowing them', async () => {
      jest
        .mocked(Matchers.getElementByID)
        .mockRejectedValueOnce(
          new Error('custom-amount-input-value not found'),
        );

      await expect(
        PerpsDepositView.clearAmountIfPrefilled(5_000),
      ).rejects.toThrow('custom-amount-input-value not found');

      expect(Gestures.longPress).not.toHaveBeenCalled();
    });
  });
});
