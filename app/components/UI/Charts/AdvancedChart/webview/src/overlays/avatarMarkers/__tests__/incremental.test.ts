/**
 * @jest-environment jsdom
 */
import {
  __resetAvatarMarkerRefreshForTests,
  clearAvatarMarkers,
  handleSetAvatarMarkers,
} from '../index';
import { __resetAvatarMarkerStateForTests } from '../state';
import { OVERLAY_ID } from '../constants';
import { __resetPaneMarginsForTests } from '../../../widget/paneMargins';
import {
  __resetStateForTests,
  setChartReady,
  setOhlcvData,
  setTheme,
  setWidget,
} from '../../../core/state';
import type { AvatarMarker } from '../../../messages/contract';
import type {
  ChartTheme,
  OHLCVBar,
  TVActiveChart,
  TVChartingLibraryWidget,
} from '../../../core/types';

const theme: ChartTheme = {
  backgroundColor: 'rgb(0,0,0)',
  borderColor: 'rgb(17,17,17)',
  textColor: 'rgb(255,255,255)',
  textDefaultColor: 'rgb(255,255,255)',
  sectionBackgroundColor: 'rgb(34,34,34)',
  crosshairBackgroundColor: 'rgb(51,51,51)',
  crosshairTextColor: 'rgb(238,238,238)',
  legendTextColor: 'rgb(170,170,170)',
  textAlternativeColor: 'rgb(187,187,187)',
  successColor: 'rgb(0,255,0)',
  lineColor: 'rgb(171,205,239)',
  errorColor: 'rgb(255,0,0)',
  primaryColor: 'rgb(0,51,255)',
  currentPriceColor: 'rgb(34,34,0)',
};

const PLOT_WIDTH = 1000;
/** Wide bars so markers on different candles never merge into one group. */
const BAR_SPACING = 80;
const bars: OHLCVBar[] = Array.from({ length: 10 }, (_, i) => ({
  time: (i + 1) * 60_000,
  open: 1,
  high: 50,
  low: 1,
  close: 40,
}));

const URL_A = 'https://cdn.example/a.png';
const URL_B = 'https://cdn.example/b.png';
const DATA_A1 = 'data:image/png;base64,QTE=';
const DATA_A2 = 'data:image/png;base64,QTI=';
const DATA_B = 'data:image/png;base64,Qg==';

function setup(): void {
  const priceScale = {
    getVisiblePriceRange: (): { from: number; to: number } => ({
      from: 0,
      to: 100,
    }),
    getMode: (): number => 0,
    isInverted: (): boolean => false,
  };
  const chart = {
    getVisibleBarsRange: (): { from: number; to: number } => ({
      from: 60,
      to: 600,
    }),
    getTimeScale: (): Record<string, () => number> => ({
      width: (): number => PLOT_WIDTH,
      barSpacing: (): number => BAR_SPACING,
      rightOffset: (): number => 0,
    }),
    getPanes: (): unknown[] => [
      {
        getHeight: (): number => 400,
        getMainSourcePriceScale: (): typeof priceScale => priceScale,
      },
    ],
  } as unknown as TVActiveChart;
  setWidget({
    activeChart: () => chart,
    applyOverrides: jest.fn(),
  } as unknown as TVChartingLibraryWidget);
  setChartReady(true);
  setTheme(theme);
  setOhlcvData(bars);
  const container = document.createElement('div');
  container.id = 'tv_chart_container';
  document.body.appendChild(container);
}

function marker(id: string, barIdx: number, avatarUrl?: string): AvatarMarker {
  return {
    id,
    time: bars[barIdx].time,
    intent: 'enter',
    traderName: id,
    avatarUrl,
  };
}

function faces(): HTMLElement[] {
  return Array.from(
    document.getElementById(OVERLAY_ID)?.children ?? [],
  ) as HTMLElement[];
}

function images(): HTMLImageElement[] {
  return Array.from(document.querySelectorAll('img'));
}

describe('avatar marker incremental updates', () => {
  beforeEach(() => {
    __resetStateForTests();
    __resetAvatarMarkerStateForTests();
    __resetAvatarMarkerRefreshForTests();
    __resetPaneMarginsForTests();
    clearAvatarMarkers();
    document.body.innerHTML = '';
    setup();
  });

  it('keeps existing face nodes and appends only the new ones on a superset update', () => {
    const page1 = [marker('a', 2), marker('b', 5)];
    handleSetAvatarMarkers({ markers: page1 });
    const before = faces();
    expect(before).toHaveLength(2);

    handleSetAvatarMarkers({ markers: [...page1, marker('c', 8)] });

    const after = faces();
    expect(after).toHaveLength(3);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(before).not.toContain(after[2]);
    expect(after[2].textContent).toContain('C');
  });

  it('removes only the faces whose markers left', () => {
    handleSetAvatarMarkers({
      markers: [marker('a', 2), marker('b', 5), marker('c', 8)],
    });
    const [faceA, , faceC] = faces();

    handleSetAvatarMarkers({ markers: [marker('a', 2), marker('c', 8)] });

    expect(faces()).toEqual([faceA, faceC]);
  });

  it('updates img.src in place when only the avatars table changes', () => {
    const markers = [marker('a', 2, URL_A), marker('b', 5, URL_B)];
    handleSetAvatarMarkers({
      markers,
      avatars: { [URL_A]: DATA_A1, [URL_B]: DATA_B },
    });
    const before = faces();
    const [imgA, imgB] = images();
    expect(imgA.src).toBe(DATA_A1);

    handleSetAvatarMarkers({
      markers,
      avatars: { [URL_A]: DATA_A2, [URL_B]: DATA_B },
    });

    expect(faces()).toEqual(before);
    const [nextA, nextB] = images();
    expect(nextA).toBe(imgA);
    expect(nextA.src).toBe(DATA_A2);
    expect(nextB).toBe(imgB);
    expect(nextB.src).toBe(DATA_B);
  });

  it('swaps initials for the image in place once an avatar resolves', () => {
    const markers = [marker('a', 2, URL_A)];
    handleSetAvatarMarkers({ markers, avatars: {} });
    const [face] = faces();
    expect(images()).toHaveLength(0);
    expect(face.textContent).toContain('A');

    handleSetAvatarMarkers({ markers, avatars: { [URL_A]: DATA_A1 } });

    expect(faces()).toEqual([face]);
    expect(images()).toHaveLength(1);
    expect(images()[0].src).toBe(DATA_A1);
    expect(face.querySelector('span')).toBeNull();
  });

  it('falls back to initials when an avatar leaves the table', () => {
    const markers = [marker('a', 2, URL_A)];
    handleSetAvatarMarkers({ markers, avatars: { [URL_A]: DATA_A1 } });
    const [face] = faces();

    handleSetAvatarMarkers({ markers, avatars: {} });

    expect(faces()).toEqual([face]);
    expect(images()).toHaveLength(0);
    expect(face.textContent).toContain('A');
  });

  it('adds a count badge to a kept group when more trades land on its candle', () => {
    handleSetAvatarMarkers({ markers: [marker('a', 2)] });
    expect(faces()).toHaveLength(1);

    handleSetAvatarMarkers({
      markers: [marker('a', 2), marker('b', 2), marker('c', 2), marker('d', 2)],
    });

    // 3 faces drawn for the merged candle group + a "4" count disc.
    expect(faces()).toHaveLength(3);
    expect(document.getElementById(OVERLAY_ID)?.textContent).toContain('4');
  });

  it('clears everything when markers go empty', () => {
    handleSetAvatarMarkers({ markers: [marker('a', 2), marker('b', 5)] });

    handleSetAvatarMarkers({ markers: null });

    expect(faces()).toHaveLength(0);
  });
});
