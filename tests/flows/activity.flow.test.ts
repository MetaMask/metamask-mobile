import { PlatformDetector } from '../framework';
import { recreateSharedSessionNow } from '../framework/services/appium/sessionRecovery';
import TabBarComponent from '../page-objects/wallet/TabBarComponent';
import {
  dismissToWalletHomePlaywright,
  waitForWalletHomePlaywright,
} from './wallet.flow';
import { openActivityAfterMmPaySettlePlaywright } from './activity.flow';

jest.mock('../framework/services/appium/sessionRecovery', () => ({
  recreateSharedSessionNow: jest.fn(),
}));

jest.mock('./wallet.flow', () => ({
  dismissToWalletHomePlaywright: jest.fn(),
  waitForWalletHomePlaywright: jest.fn(),
}));

jest.mock('../page-objects/wallet/TabBarComponent', () => ({
  __esModule: true,
  default: {
    tapActivity: jest.fn(),
  },
}));

describe('openActivityAfterMmPaySettlePlaywright', () => {
  const recreateMock = recreateSharedSessionNow as jest.MockedFunction<
    typeof recreateSharedSessionNow
  >;
  const dismissMock = dismissToWalletHomePlaywright as jest.MockedFunction<
    typeof dismissToWalletHomePlaywright
  >;
  const waitHomeMock = waitForWalletHomePlaywright as jest.MockedFunction<
    typeof waitForWalletHomePlaywright
  >;
  const tapActivityMock = TabBarComponent.tapActivity as jest.MockedFunction<
    typeof TabBarComponent.tapActivity
  >;

  beforeEach(() => {
    jest.clearAllMocks();
    dismissMock.mockResolvedValue(undefined);
    waitHomeMock.mockResolvedValue(undefined);
    tapActivityMock.mockResolvedValue(undefined);
    recreateMock.mockResolvedValue({
      sessionId: 'recreated',
    } as WebdriverIO.Browser);
  });

  it('dismisses, recreates the session, then opens Activity on Android', async () => {
    jest.spyOn(PlatformDetector, 'isAndroid').mockReturnValue(true);

    await openActivityAfterMmPaySettlePlaywright(12_000);

    expect(dismissMock).toHaveBeenCalledWith(12_000);
    expect(recreateMock).toHaveBeenCalledTimes(1);
    expect(waitHomeMock).not.toHaveBeenCalled();
    expect(tapActivityMock).toHaveBeenCalledTimes(1);
  });

  it('waits for wallet home then opens Activity on iOS without recreating', async () => {
    jest.spyOn(PlatformDetector, 'isAndroid').mockReturnValue(false);

    await openActivityAfterMmPaySettlePlaywright();

    expect(waitHomeMock).toHaveBeenCalledTimes(1);
    expect(dismissMock).not.toHaveBeenCalled();
    expect(recreateMock).not.toHaveBeenCalled();
    expect(tapActivityMock).toHaveBeenCalledTimes(1);
  });

  it('still opens Activity when no recreate handler is registered', async () => {
    jest.spyOn(PlatformDetector, 'isAndroid').mockReturnValue(true);
    recreateMock.mockResolvedValue(undefined);

    await openActivityAfterMmPaySettlePlaywright();

    expect(recreateMock).toHaveBeenCalledTimes(1);
    expect(tapActivityMock).toHaveBeenCalledTimes(1);
  });
});
