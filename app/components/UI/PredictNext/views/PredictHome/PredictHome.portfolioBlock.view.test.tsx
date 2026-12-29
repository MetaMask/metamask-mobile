import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { renderPredictNext } from '../../../../../../tests/component-view/renderers/predictNext';
import { createComponentViewQueryClient } from '../../../../../../tests/component-view/render';
import {
  configurePredictNextFeeds,
  makePredictNextPosition,
  messengerCall,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { strings } from '../../../../../../locales/i18n';
import { PredictPortfolioScreenTestIds } from '../PredictPortfolio/PredictPortfolioScreen.testIds';
import { PredictHomeTestIds } from './PredictHome.testIds';

const positionsFamily = ['PredictPortfolioService:getPositions', 'kalshi'];

/** `count` distinct open Positions, one per Market. */
const openPositions = (count: number, offset = 0) =>
  Array.from({ length: count }, (_, index) =>
    makePredictNextPosition({ marketId: `KXMARKET-${offset + index}` }),
  );

const positionsReads = () =>
  messengerCall.mock.calls.filter(
    ([action]) => action === 'PredictPortfolioService:getPositions',
  );

const positionsTile = (view: ReturnType<typeof renderPredictNext>) =>
  view.getByTestId(PredictHomeTestIds.POSITIONS);

describe('PredictHome portfolio block', () => {
  beforeEach(() => {
    messengerCall.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows the balance above the actions, with the Positions badge counting open Positions', async () => {
    configurePredictNextFeeds({
      positions: [
        ...openPositions(3),
        makePredictNextPosition({ marketId: 'KXCLAIM', status: 'claimable' }),
      ],
    });
    const view = renderPredictNext();

    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    await view.findByTestId(PredictHomeTestIds.BALANCE_PNL);
    const badge = view.getByTestId(PredictHomeTestIds.POSITIONS_BADGE);

    expect(badge).toHaveTextContent('3');
    expect(within(badge).getByText('3')).toHaveStyle({ lineHeight: 12 });
    expect(
      within(positionsTile(view)).getByTestId(
        PredictHomeTestIds.POSITIONS_BADGE,
      ),
    ).toBe(badge);
    expect(positionsTile(view)).toHaveAccessibilityValue({ text: '3' });
    expect(
      view.getByRole('button', {
        name: strings('predict_next.portfolio.positions'),
      }),
    ).toBe(positionsTile(view));
    expect(
      view.getByTestId(PredictHomeTestIds.BALANCE_AMOUNT),
    ).toHaveTextContent('$168.13');
    expect(view.getByTestId(PredictHomeTestIds.BALANCE_PNL)).toHaveTextContent(
      '+$3.75 (+9.09%) · $123.13 available',
    );
    expect(view.getByTestId(PredictHomeTestIds.TITLE_SECTION)).toHaveStyle({
      paddingTop: 24,
      paddingBottom: 12,
    });
    expect(positionsReads()[0][2]).toEqual({ status: ['open'], limit: 50 });
  });

  it('holds the summary skeleton and hides the badge while Positions load, then shows both', async () => {
    let resolvePositions: (page: unknown) => void = () => undefined;
    configurePredictNextFeeds();
    const callFixture = messengerCall.getMockImplementation();
    messengerCall.mockImplementation((action: string, ...params: unknown[]) =>
      action === 'PredictPortfolioService:getPositions'
        ? new Promise((resolve) => {
            resolvePositions = resolve;
          })
        : callFixture?.(action, ...params),
    );
    const view = renderPredictNext();
    await waitFor(() => expect(positionsReads()).toHaveLength(1));
    await waitFor(() =>
      expect(
        messengerCall.mock.calls.some(
          ([action]) =>
            action === 'PredictPortfolioService:getPortfolioSummary',
        ),
      ).toBe(true),
    );

    expect(
      view.getByTestId(PredictHomeTestIds.BALANCE_LOADING),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.POSITIONS_BADGE),
    ).not.toBeOnTheScreen();

    await act(async () => {
      resolvePositions({ venueId: 'kalshi', positions: openPositions(2) });
    });

    await waitFor(() =>
      expect(
        view.getByTestId(PredictHomeTestIds.POSITIONS_BADGE),
      ).toHaveTextContent('2'),
    );
    await view.findByTestId(PredictHomeTestIds.BALANCE_PNL);
    expect(view.getByTestId(PredictHomeTestIds.BALANCE_PNL)).toBeOnTheScreen();
  });

  it('shows a Summary failure while Positions are still loading', async () => {
    configurePredictNextFeeds({ summary: new Error('Summary failed') });
    const callFixture = messengerCall.getMockImplementation();
    messengerCall.mockImplementation((action: string, ...params: unknown[]) =>
      action === 'PredictPortfolioService:getPositions'
        ? new Promise(() => undefined)
        : callFixture?.(action, ...params),
    );
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.BALANCE_RETRY),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictHomeTestIds.BALANCE_LOADING),
    ).not.toBeOnTheScreen();
  });

  it('keeps the PnL line from the Summary and hides the badge when Positions fail', async () => {
    configurePredictNextFeeds({ positions: new Error('Positions failed') });
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.BALANCE_PNL),
    ).toHaveTextContent('+$3.75 (+9.09%) · $123.13 available');
    expect(
      view.queryByTestId(PredictHomeTestIds.POSITIONS_BADGE),
    ).not.toBeOnTheScreen();
  });

  it('hides the badge when the user holds no open Positions', async () => {
    configurePredictNextFeeds({ positions: [] });
    const view = renderPredictNext();
    await view.findByTestId(PredictHomeTestIds.BALANCE_AMOUNT);
    await waitFor(() => expect(positionsReads()).toHaveLength(1));

    await act(async () => undefined);

    expect(
      view.queryByTestId(PredictHomeTestIds.POSITIONS_BADGE),
    ).not.toBeOnTheScreen();
    expect(positionsTile(view)).toHaveAccessibilityValue({});
  });

  it('moves the count once when a Position closes, and hides it at zero', async () => {
    configurePredictNextFeeds({ positions: openPositions(2) });
    const queryClient = createComponentViewQueryClient();
    const view = renderPredictNext(false, { queryClient });
    expect(
      await view.findByTestId(PredictHomeTestIds.POSITIONS_BADGE),
    ).toHaveTextContent('2');

    configurePredictNextFeeds({ positions: openPositions(1) });
    let refresh: Promise<void> = Promise.resolve();
    await act(async () => {
      refresh = queryClient.invalidateQueries({ queryKey: positionsFamily });
    });
    expect(
      view.getByTestId(PredictHomeTestIds.POSITIONS_BADGE),
    ).toHaveTextContent(/^[12]$/);
    await act(async () => {
      await refresh;
    });

    await waitFor(() =>
      expect(
        view.getByTestId(PredictHomeTestIds.POSITIONS_BADGE),
      ).toHaveTextContent('1'),
    );

    configurePredictNextFeeds({ positions: [] });
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: positionsFamily });
    });

    await waitFor(() =>
      expect(
        view.queryByTestId(PredictHomeTestIds.POSITIONS_BADGE),
      ).not.toBeOnTheScreen(),
    );
  });

  it('hides the cached count when a refresh of Positions fails', async () => {
    configurePredictNextFeeds({ positions: openPositions(2) });
    const queryClient = createComponentViewQueryClient();
    const view = renderPredictNext(false, { queryClient });
    await view.findByTestId(PredictHomeTestIds.POSITIONS_BADGE);

    configurePredictNextFeeds({ positions: new Error('Positions failed') });
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: positionsFamily });
    });

    await waitFor(() =>
      expect(
        view.queryByTestId(PredictHomeTestIds.POSITIONS_BADGE),
      ).not.toBeOnTheScreen(),
    );
    expect(positionsTile(view)).toBeOnTheScreen();
  });

  it('counts open Positions across pages', async () => {
    configurePredictNextFeeds({
      positionPages: [
        { positions: openPositions(50), nextCursor: 'page-2' },
        { cursor: 'page-2', positions: openPositions(10, 50) },
      ],
    });
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.POSITIONS_BADGE),
    ).toHaveTextContent('60');
    expect(positionsReads()).toHaveLength(2);
  });

  it('caps the badge at 99+ and stops reading pages there', async () => {
    configurePredictNextFeeds({
      positionPages: [
        { positions: openPositions(50), nextCursor: 'page-2' },
        {
          cursor: 'page-2',
          positions: openPositions(50, 50),
          nextCursor: 'page-3',
        },
        { cursor: 'page-3', positions: openPositions(5, 100) },
      ],
    });
    const view = renderPredictNext();

    expect(
      await view.findByTestId(PredictHomeTestIds.POSITIONS_BADGE),
    ).toHaveTextContent('99+');
    expect(positionsReads()).toHaveLength(2);
  });

  it('keeps the badge and the Positions action on glass tiles under the brand refresh', async () => {
    configurePredictNextFeeds({ positions: openPositions(4) });
    const view = renderPredictNext(false, {
      remoteFeatureFlags: {
        predictBrandRefresh: { enabled: true, minimumVersion: '0.0.0' },
      },
    });

    expect(
      await view.findByTestId(PredictHomeTestIds.POSITIONS_BADGE),
    ).toHaveTextContent('4');

    fireEvent.press(positionsTile(view));

    expect(
      await view.findByTestId(PredictPortfolioScreenTestIds.CONTAINER),
    ).toBeOnTheScreen();
  });
});
