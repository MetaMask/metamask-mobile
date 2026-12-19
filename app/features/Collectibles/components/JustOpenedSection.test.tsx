import React from 'react';
import { useIsFocused } from '@react-navigation/native';
import { AccessibilityInfo, type NativeScrollEvent } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { createOpening } from '../testUtils/packPartnerFixtures';
import { useJustOpened } from '#app/features/Collectibles/hooks/useJustOpened';
import { JustOpenedSection } from './JustOpenedSection';

jest.mock('#app/features/Collectibles/hooks/useJustOpened');
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(),
}));

// Narrow wiring contract: queue/timing uses the real hook's fake-clock tests;
// content and navigation use the real hooks in JustOpenedSection.view.test.tsx.
const useOpeningsMock = jest.mocked(useJustOpened);
const pause = jest.fn();
const resume = jest.fn();
const scroll = (
  x: number,
): { nativeEvent: Pick<NativeScrollEvent, 'contentOffset'> } => ({
  nativeEvent: { contentOffset: { x, y: 0 } },
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(useIsFocused).mockReturnValue(true);
  useOpeningsMock.mockReturnValue({
    data: [createOpening()],
    isPending: false,
    isRefetching: false,
    isError: false,
    isPaused: false,
    pendingCount: 0,
    pause,
    resume,
    refresh: jest.fn(),
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function renderFeed(): Promise<void> {
  renderWithProvider(<JustOpenedSection />);
  // Flush FlashList's initial animation frame and the screen reader lookup.
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
}

it('keeps insertion paused until the screen reader is disabled', async () => {
  jest
    .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
    .mockResolvedValue(true);
  const accessibilityEvents: {
    addEventListener: (
      event: 'screenReaderChanged',
      listener: (enabled: boolean) => void,
    ) => ReturnType<typeof AccessibilityInfo.addEventListener>;
  } = AccessibilityInfo;
  const subscribe = jest.spyOn(accessibilityEvents, 'addEventListener');
  renderWithProvider(<JustOpenedSection />);

  const listener = subscribe.mock.calls.find(
    ([event]) => event === 'screenReaderChanged',
  )?.[1];
  expect(useOpeningsMock).toHaveBeenLastCalledWith(
    {},
    expect.objectContaining({ pauseInsertion: true }),
  );
  act(() => listener?.(false));

  await waitFor(() =>
    expect(useOpeningsMock).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ pauseInsertion: false }),
    ),
  );
});

it('pauses insertion while inspecting cards and resumes only at the start', async () => {
  await renderFeed();
  const list = (): ReturnType<typeof screen.getByTestId> =>
    screen.getByTestId(collectiblesTestIds.justOpenedList);

  fireEvent(list(), 'touchStart');
  fireEvent(list(), 'scrollBeginDrag');
  fireEvent.scroll(list(), scroll(100));
  fireEvent(list(), 'touchEnd');
  fireEvent(list(), 'scrollEndDrag', scroll(100));

  expect(pause).toHaveBeenCalled();
  expect(resume).not.toHaveBeenCalled();

  fireEvent(list(), 'scrollBeginDrag');
  fireEvent.scroll(list(), scroll(0));
  fireEvent(list(), 'momentumScrollEnd', scroll(0));

  expect(resume).toHaveBeenCalledTimes(1);
});

it('resumes insertion after a touch is cancelled at the start', async () => {
  await renderFeed();

  fireEvent(
    screen.getByTestId(collectiblesTestIds.justOpenedList),
    'touchStart',
  );
  fireEvent(
    screen.getByTestId(collectiblesTestIds.justOpenedList),
    'touchCancel',
  );

  expect(pause).toHaveBeenCalledTimes(1);
  expect(resume).toHaveBeenCalledTimes(1);
});

it.each([
  { reason: 'tab change', isActive: false, focused: true },
  { reason: 'route blur', isActive: true, focused: false },
])(
  'keeps the list mounted and suspends the feed on $reason',
  async ({ isActive, focused }) => {
    await renderFeed();
    const list = screen.getByTestId(collectiblesTestIds.justOpenedList);

    jest.mocked(useIsFocused).mockReturnValue(focused);
    screen.rerender(<JustOpenedSection isActive={isActive} />);

    expect(screen.getByTestId(collectiblesTestIds.justOpenedList)).toBe(list);
    expect(useOpeningsMock).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ enabled: false }),
    );

    jest.mocked(useIsFocused).mockReturnValue(true);
    screen.rerender(<JustOpenedSection />);

    expect(screen.getByTestId(collectiblesTestIds.justOpenedList)).toBe(list);
    expect(useOpeningsMock).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ enabled: true }),
    );
  },
);
