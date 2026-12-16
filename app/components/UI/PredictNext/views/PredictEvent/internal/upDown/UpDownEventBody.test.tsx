import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import cryptoUpDownDeterminedEvent from '../../../../contracts/v1/fixtures/crypto-up-down-determined-event.json';
import cryptoUpDownSettledEvent from '../../../../contracts/v1/fixtures/crypto-up-down-settled-event.json';
import { parsePredictEvent } from '../../../../contracts/v1/marketData';
import { getEventLiveWindow } from '../../../../events/window';
import type { PredictEvent } from '../../../../types';
import { UpDownEventBody } from './UpDownEventBody';
import { UpDownEventBodyTestIds } from './UpDownEventBody.testIds';
import {
  WINDOW_RESULT_MAX_ATTEMPTS,
  WINDOW_RESULT_REFRESH_MS,
} from './useWindowResultRefresh';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(() => false),
}));
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn(async () => undefined) }),
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
}));
jest.mock('../../../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => 'WIFI',
}));
jest.mock('../../../../../../../util/deviceCapability', () => ({
  getHardwareTier: () => 'HIGH',
}));
jest.mock('../useEventPositions', () => ({
  useEventPositions: () => [],
}));
// The live section owns the index watch; this suite covers the page's reads.
jest.mock('./UpDownLiveSection', () => ({
  UpDownLiveSection: () => null,
}));

/** Kalshi determined the window ("Down won") before the settled price came. */
const awaitingSettledPrice = (): PredictEvent => {
  const event = parsePredictEvent(cryptoUpDownDeterminedEvent);
  return {
    ...event,
    window: event.window && { ...event.window, settledPrice: undefined },
  };
};

const renderBody = (event: PredictEvent, onRefresh: jest.Mock) => {
  const liveWindow = getEventLiveWindow(event);
  if (!liveWindow) {
    throw new Error('the fixture has no live window');
  }
  return render(
    <UpDownEventBody
      event={event}
      liveWindow={liveWindow}
      onOrder={jest.fn()}
      onCashOut={jest.fn()}
      onRefresh={onRefresh}
      onNextRound={jest.fn()}
    />,
  );
};

describe('UpDownEventBody reads after the close', () => {
  let appState: AppStateStatus;

  beforeEach(() => {
    jest.useFakeTimers();
    appState = 'active';
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation(() => ({ remove: jest.fn() }));
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      get: () => appState,
    });
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('reads the Event every interval until the settled price arrives', () => {
    const onRefresh = jest.fn(async () => undefined);
    renderBody(awaitingSettledPrice(), onRefresh);

    expect(onRefresh).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS);
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 2);
    });
    expect(onRefresh).toHaveBeenCalledTimes(3);
  });

  it('says to pull down once the reads stop, and pulling starts them again', async () => {
    const onRefresh = jest.fn(async () => undefined);
    renderBody(awaitingSettledPrice(), onRefresh);

    act(() => {
      jest.advanceTimersByTime(
        WINDOW_RESULT_REFRESH_MS * (WINDOW_RESULT_MAX_ATTEMPTS + 3),
      );
    });

    expect(onRefresh).toHaveBeenCalledTimes(WINDOW_RESULT_MAX_ATTEMPTS);
    expect(
      screen.getByTestId(UpDownEventBodyTestIds.RESULT_HINT),
    ).toHaveTextContent(
      'This is taking longer than usual. Pull down to check again.',
    );

    await act(async () => {
      fireEvent(
        screen.getByTestId(UpDownEventBodyTestIds.SCROLL_VIEW),
        'accessibilityAction',
        { nativeEvent: { actionName: 'activate' } },
      );
    });
    expect(onRefresh).toHaveBeenCalledTimes(WINDOW_RESULT_MAX_ATTEMPTS + 1);
    expect(
      screen.queryByTestId(UpDownEventBodyTestIds.RESULT_HINT),
    ).not.toBeOnTheScreen();

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS);
    });
    expect(onRefresh).toHaveBeenCalledTimes(WINDOW_RESULT_MAX_ATTEMPTS + 2);
  });

  it('reads nothing more once the window has its result and settled price', () => {
    const onRefresh = jest.fn(async () => undefined);
    renderBody(parsePredictEvent(cryptoUpDownSettledEvent), onRefresh);

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 3);
    });

    expect(onRefresh).not.toHaveBeenCalled();
  });
});
