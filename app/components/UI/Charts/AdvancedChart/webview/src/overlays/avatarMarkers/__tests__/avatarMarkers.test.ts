/**
 * @jest-environment jsdom
 */
import { __resetAvatarMarkersForTests, handleSetAvatarMarkers } from '../index';
import {
  AVATAR_SIZE,
  COUNT_BADGE_FONT_SIZE,
  COUNT_BADGE_OFFSET_BOTTOM_PX,
  COUNT_BADGE_OFFSET_RIGHT_PX,
  COUNT_BADGE_SIZE,
  MARKER_GAP_PX,
  OVERLAY_ID,
} from '../constants';
import {
  __resetStateForTests,
  setChartReady,
  setOhlcvData,
  setTheme,
  setWidget,
} from '../../../core/state';
import type {
  ChartTheme,
  OHLCVBar,
  TVActiveChart,
  TVChartingLibraryWidget,
} from '../../../core/types';
import type { AvatarMarker } from '../../../messages/contract';

const theme = {
  backgroundColor: 'rgb(255, 255, 255)',
  borderColor: 'rgb(200, 200, 200)',
  borderDefaultColor: 'rgb(148, 149, 150)',
  textDefaultColor: 'rgb(0, 0, 0)',
  primaryColor: 'rgb(0, 0, 255)',
  successColor: 'rgb(0, 128, 0)',
  errorColor: 'rgb(255, 0, 0)',
} as ChartTheme;

const bar = (time: number, high: number): OHLCVBar => ({
  time,
  open: 1,
  high,
  low: 1,
  close: 1,
});

const chart = {
  getTimeScale: () => ({
    barSpacing: () => 40,
    rightOffset: () => 0,
    width: () => 300,
  }),
  getPanes: () => [
    {
      getHeight: () => 200,
      getMainSourcePriceScale: () => ({
        getVisiblePriceRange: () => ({ from: 0, to: 200 }),
      }),
    },
  ],
} as unknown as TVActiveChart;

const marker = (
  id: string,
  time: number,
  rank: number,
  intent: AvatarMarker['intent'],
): AvatarMarker => ({
  id,
  time,
  rank,
  intent,
  traderName: id,
  avatarUrl: `https://cdn/${id}.png`,
});

const faces = (): HTMLElement[] =>
  Array.from(
    document.getElementById(OVERLAY_ID)?.children ?? [],
  ) as HTMLElement[];

describe('avatar markers overlay', () => {
  let postMessage: jest.Mock;

  beforeEach(() => {
    document.body.innerHTML = '<div id="tv_chart_container"></div>';
    postMessage = jest.fn();
    (
      window as unknown as { ReactNativeWebView: { postMessage: jest.Mock } }
    ).ReactNativeWebView = { postMessage };
    setTheme(theme);
    setWidget({ activeChart: () => chart } as TVChartingLibraryWidget);
    setChartReady(true);
    setOhlcvData([bar(1_000, 100), bar(2_000, 150)]);
  });

  afterEach(() => {
    __resetAvatarMarkersForTests();
    __resetStateForTests();
  });

  it('draws one face per candle with a buy/sell ring and a count badge', () => {
    handleSetAvatarMarkers({
      markers: [
        marker('small', 1_100, 1, 'exit'),
        marker('big', 1_200, 0, 'enter'),
        marker('solo', 2_100, 2, 'exit'),
      ],
      avatars: { 'https://cdn/big.png': 'data:image/png;base64,AAA' },
    });

    const [first, second] = faces();
    expect(faces()).toHaveLength(2);

    const [firstCircle, firstBadge] = Array.from(
      first.children,
    ) as HTMLElement[];
    expect(firstCircle.style.borderColor).toBe(theme.successColor);
    expect(firstCircle.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/png;base64,AAA',
    );
    expect(firstBadge.textContent).toBe('2');
    expect(firstBadge.style.display).toBe('flex');

    const [secondCircle, secondBadge] = Array.from(
      second.children,
    ) as HTMLElement[];
    expect(secondCircle.style.borderColor).toBe(theme.errorColor);
    expect(secondCircle.textContent).toBe('S');
    expect(secondBadge.style.display).toBe('none');
  });

  it('places the face above the candle high', () => {
    handleSetAvatarMarkers({
      markers: [marker('big', 1_200, 0, 'enter')],
    });

    // x = 300 - (0 + 1 + 0.5) * 40 = 240; high 100 → y 100;
    // center = 100 - MARKER_GAP_PX - AVATAR_SIZE / 2. translate is the
    // top-left corner: center - AVATAR_SIZE / 2.
    const half = AVATAR_SIZE / 2;
    const left = 240 - half;
    const top = 100 - MARKER_GAP_PX - half - half;
    expect(faces()[0].style.transform).toBe(`translate(${left}px,${top}px)`);
  });

  it('styles the count badge as a small pill at the bottom-right', () => {
    handleSetAvatarMarkers({
      markers: [
        marker('small', 1_100, 1, 'exit'),
        marker('big', 1_200, 0, 'enter'),
      ],
    });

    const badge = faces()[0].children[1] as HTMLElement;
    expect(badge.style.height).toBe(`${COUNT_BADGE_SIZE}px`);
    expect(badge.style.minWidth).toBe(`${COUNT_BADGE_SIZE}px`);
    expect(badge.style.right).toBe(`${COUNT_BADGE_OFFSET_RIGHT_PX}px`);
    expect(badge.style.bottom).toBe(`${COUNT_BADGE_OFFSET_BOTTOM_PX}px`);
    expect(badge.style.fontSize).toBe(`${COUNT_BADGE_FONT_SIZE}px`);
    expect(badge.style.lineHeight).toBe(`${COUNT_BADGE_FONT_SIZE}px`);
    expect(badge.style.fontWeight).toBe('500');
    expect(badge.style.borderRadius).toBe('9999px');
    expect(badge.style.zIndex).toBe('10');
    expect(badge.style.border).toContain(theme.borderDefaultColor);
  });

  it('posts every trade id on the candle when the face is tapped', () => {
    handleSetAvatarMarkers({
      markers: [
        marker('small', 1_100, 1, 'exit'),
        marker('big', 1_200, 0, 'enter'),
      ],
    });

    faces()[0].click();

    expect(JSON.parse(postMessage.mock.calls.at(-1)[0])).toEqual({
      type: 'AVATAR_MARKER_PRESSED',
      payload: { ids: ['small', 'big'] },
    });
  });

  it('removes every face when markers are cleared', () => {
    handleSetAvatarMarkers({ markers: [marker('big', 1_200, 0, 'enter')] });
    handleSetAvatarMarkers({ markers: null });

    expect(faces()).toHaveLength(0);
  });
});
