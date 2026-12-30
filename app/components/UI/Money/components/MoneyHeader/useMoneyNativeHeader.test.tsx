import { StyleSheet, View } from 'react-native';
import {
  act,
  fireEvent,
  render,
  renderHook,
} from '@testing-library/react-native';
import type { NativeStackHeaderItem } from '@react-navigation/native-stack';
import StorageWrapper from '../../../../../store/storage-wrapper';
import { useNativeHeader } from '../../../../hooks/useNativeHeader';
import { MoneyHeaderTestIds } from './MoneyHeader.testIds';
import { MoneyMfaTestIds } from '../MoneyMfa/MoneyMfa.testIds';
import {
  clearMoneyTitleInsetCache,
  resetMoneyTitleInsetCacheForTests,
  useMoneyNativeHeader,
  type MoneyNativeHeaderParams,
} from './useMoneyNativeHeader';

jest.mock('../../../../hooks/useNativeHeader', () => ({
  useNativeHeader: jest.fn(() => true),
}));

jest.mock('../../../../../store/storage-wrapper', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  getItemSync: jest.fn(),
  setItem: jest.fn(),
  getAllKeys: jest.fn(),
  removeItem: jest.fn(),
  onKeyChange: jest.fn(() => jest.fn()),
}));

const baseParams: MoneyNativeHeaderParams = {
  onMenuPress: jest.fn(),
  isEnabled: true,
};

const renderItems = (overrides: Partial<MoneyNativeHeaderParams> = {}) => {
  renderHook(() => useMoneyNativeHeader({ ...baseParams, ...overrides }));
  const config = jest.mocked(useNativeHeader).mock.calls.at(-1)?.[0];
  return {
    isEnabled: config?.isEnabled,
    leftItems: config?.leftItems?.() ?? [],
    rightItems: config?.rightItems?.() ?? [],
  };
};

const mockUiKitInset = (x: number) =>
  jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((cb) => {
    cb(x, 0, 0, 0);
  });

const getTitleOpacity = (rendered: ReturnType<typeof render>) =>
  StyleSheet.flatten(
    rendered.getByTestId(MoneyHeaderTestIds.TITLE_CONTAINER).props.style,
  )?.opacity;

const getTitleTranslation = (rendered: ReturnType<typeof render>) =>
  StyleSheet.flatten(
    rendered.getByTestId(MoneyHeaderTestIds.TITLE_ROW).props.style,
  )?.transform?.[0]?.translateX;

const renderCustom = (item: NativeStackHeaderItem | undefined) => {
  if (item?.type !== 'custom') {
    throw new Error('Expected a custom header item');
  }
  return render(item.element);
};

describe('useMoneyNativeHeader', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetMoneyTitleInsetCacheForTests();
    jest.mocked(StorageWrapper.getItemSync).mockReturnValue(null);
    jest.mocked(StorageWrapper.setItem).mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('passes the screen gate through', () => {
    expect(renderItems({ isEnabled: false }).isEnabled).toBe(false);
  });

  it('hides the UIKit scroll edge effect, since the screen draws its own backdrop', () => {
    renderItems();

    expect(
      jest.mocked(useNativeHeader).mock.calls.at(-1)?.[0]
        ?.hidesScrollEdgeEffect,
    ).toBe(true);
  });

  it.each([
    [16, 0],
    [20, -4],
    [24, -8],
  ])(
    'positions the Money tab title 16pt from a %ipt UIKit inset',
    (nativeInset, expectedMargin) => {
      jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((cb) => {
        cb(nativeInset, 0, 0, 0);
      });

      const { leftItems } = renderItems();
      const renderedTitle = renderCustom(leftItems[0]);
      const title = renderedTitle.getByTestId(MoneyHeaderTestIds.TITLE);

      expect(leftItems).toHaveLength(1);
      expect(leftItems[0]).toStrictEqual(
        expect.objectContaining({
          type: 'custom',
          hidesSharedBackground: true,
        }),
      );
      expect(title).toBeOnTheScreen();
      expect(getTitleTranslation(renderedTitle) ?? 0).toBe(expectedMargin);
    },
  );

  it('keeps the Money tab title hidden until UIKit has placed it', () => {
    let reportMeasurement: ((x: number) => void) | undefined;
    jest
      .spyOn(View.prototype, 'measureInWindow')
      .mockImplementation((callback) => {
        reportMeasurement = (x) => callback(x, 0, 0, 0);
      });
    const rendered = renderCustom(renderItems().leftItems[0]);

    expect(getTitleOpacity(rendered)).toBe(0);

    act(() => {
      reportMeasurement?.(26);
    });

    expect(getTitleOpacity(rendered)).toBeUndefined();
    expect(getTitleTranslation(rendered)).toBe(-10);
  });

  it('draws a remounted Money tab title in place, without waiting for UIKit', () => {
    mockUiKitInset(26);
    const first = renderCustom(renderItems().leftItems[0]);
    first.unmount();

    const second = renderCustom(renderItems().leftItems[0]);

    expect(getTitleOpacity(second)).toBeUndefined();
    expect(getTitleTranslation(second)).toBe(-10);
    expect(StorageWrapper.setItem).toHaveBeenCalledTimes(1);
  });

  it('shows an unplaced title uncorrected and does not remember the reading', () => {
    const frames: FrameRequestCallback[] = [];
    jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
    mockUiKitInset(0);
    const first = renderCustom(renderItems().leftItems[0]);

    act(() => {
      while (frames.length > 0) {
        frames.shift()?.(0);
      }
    });

    expect(getTitleOpacity(first)).toBeUndefined();
    expect(getTitleTranslation(first)).toBeUndefined();

    first.unmount();
    expect(getTitleOpacity(renderCustom(renderItems().leftItems[0]))).toBe(0);
    expect(StorageWrapper.setItem).not.toHaveBeenCalled();
  });

  it('recalls a persisted inset before the first measurement', () => {
    jest.mocked(StorageWrapper.getItemSync).mockReturnValue('26');
    const measureSpy = jest.spyOn(View.prototype, 'measureInWindow');

    const rendered = renderCustom(renderItems().leftItems[0]);

    expect(getTitleOpacity(rendered)).toBeUndefined();
    expect(getTitleTranslation(rendered)).toBe(-10);
    expect(measureSpy).toHaveBeenCalled();
  });

  it('clears only persisted Money title inset readings', async () => {
    jest
      .mocked(StorageWrapper.getAllKeys)
      .mockResolvedValue([
        'unrelated-key',
        'moneyTitleUiKitInset:ios-26:390',
        'moneyTitleUiKitInset:ios-26:430',
      ]);
    jest.mocked(StorageWrapper.removeItem).mockResolvedValue(undefined);

    await clearMoneyTitleInsetCache();

    expect(StorageWrapper.removeItem).toHaveBeenCalledTimes(2);
    expect(StorageWrapper.removeItem).toHaveBeenCalledWith(
      'moneyTitleUiKitInset:ios-26:390',
    );
    expect(StorageWrapper.removeItem).toHaveBeenCalledWith(
      'moneyTitleUiKitInset:ios-26:430',
    );
    expect(StorageWrapper.removeItem).not.toHaveBeenCalledWith('unrelated-key');
  });

  it('shows a plain inline title on the Money tab', () => {
    const { leftItems } = renderItems();

    expect(leftItems).toHaveLength(1);
    expect(leftItems[0]).toStrictEqual(
      expect.objectContaining({ type: 'custom', hidesSharedBackground: true }),
    );
    const title = renderCustom(leftItems[0]).getByTestId(
      MoneyHeaderTestIds.TITLE,
    );
    expect(title).toBeOnTheScreen();
  });

  it('shows the 2-step verification shield next to the title and opens the sheet', () => {
    const onMfaBadgePress = jest.fn();
    const { leftItems } = renderItems({ isMfaEnabled: true, onMfaBadgePress });

    fireEvent.press(
      renderCustom(leftItems[0]).getByTestId(MoneyMfaTestIds.HEADER_BADGE),
    );

    expect(onMfaBadgePress).toHaveBeenCalledTimes(1);
  });

  it('omits the shield when 2-step verification is off', () => {
    const { leftItems } = renderItems();
    const rendered = renderCustom(leftItems[0]);

    expect(rendered.queryByTestId(MoneyMfaTestIds.HEADER_BADGE)).toBeNull();
    expect(
      rendered.getByTestId(MoneyHeaderTestIds.MFA_BADGE_SLOT, {
        includeHiddenElements: true,
      }),
    ).toHaveProp('pointerEvents', 'none');
  });

  it('adds a separate back button when pushed over another flow', () => {
    const onBack = jest.fn();
    const [backItem] = renderItems({ onBack }).leftItems;
    if (backItem?.type !== 'button') {
      throw new Error('Expected a back button item');
    }

    backItem.onPress();

    expect(backItem.sharesBackground).toBe(false);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(
      getTitleTranslation(renderCustom(renderItems({ onBack }).leftItems[1])),
    ).toBeUndefined();
  });

  it('shows only the menu when the Pro button is unavailable', () => {
    const { rightItems } = renderItems();
    const { getByTestId } = renderCustom(rightItems[0]);

    fireEvent.press(getByTestId(MoneyHeaderTestIds.MENU_BUTTON));

    expect(rightItems).toHaveLength(1);
    expect(baseParams.onMenuPress).toHaveBeenCalledTimes(1);
  });
});
