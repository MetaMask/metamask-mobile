/**
 * Component view tests for PerpsTransactionsView.
 * State-driven via Redux and stream overrides; no hook mocks.
 * Run with: yarn test:view --testPathPattern="PerpsTransactionsView.view.test"
 */
import '../../../../../../tests/component-view/mocks';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import { renderPerpsTransactionsView } from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { buildActivityCvPerpsOverviewEngineSeed } from '../../../../../../tests/component-view/presets/activity';
import Engine from '../../../../../core/Engine';
import { PerpsTransactionSelectorsIDs } from '../../Perps.testIds';

describe('PerpsTransactionsView', () => {
  it('renders filter tabs when connected', async () => {
    renderPerpsTransactionsView();

    expect(
      await screen.findByText(strings('perps.transactions.tabs.trades')),
    ).toBeOnTheScreen();
  });

  it('switching tabs shows Orders then Funding then Deposits labels', async () => {
    renderPerpsTransactionsView();

    const tradesTab = await screen.findByText(
      strings('perps.transactions.tabs.trades'),
    );
    expect(tradesTab).toBeOnTheScreen();

    const ordersTab = await screen.findByText(
      strings('perps.transactions.tabs.orders'),
    );
    fireEvent.press(ordersTab);
    expect(
      screen.getByText(strings('perps.transactions.tabs.orders')),
    ).toBeOnTheScreen();

    const fundingTab = await screen.findByText(
      strings('perps.transactions.tabs.funding'),
    );
    fireEvent.press(fundingTab);
    expect(
      screen.getByText(strings('perps.transactions.tabs.funding')),
    ).toBeOnTheScreen();

    const depositsTab = await screen.findByText(
      strings('perps.transactions.tabs.deposits'),
    );
    fireEvent.press(depositsTab);
    expect(
      screen.getByText(strings('perps.transactions.tabs.deposits')),
    ).toBeOnTheScreen();
  });

  it('after switching to Funding tab, can switch back to Trades', async () => {
    renderPerpsTransactionsView();

    const fundingTab = await screen.findByText(
      strings('perps.transactions.tabs.funding'),
    );
    fireEvent.press(fundingTab);
    expect(
      screen.getByText(strings('perps.transactions.tabs.funding')),
    ).toBeOnTheScreen();

    const tradesTab = await screen.findByText(
      strings('perps.transactions.tabs.trades'),
    );
    fireEvent.press(tradesTab);
    expect(
      screen.getByText(strings('perps.transactions.tabs.trades')),
    ).toBeOnTheScreen();
  });

  it('shows the Aggregated checkbox on Trades and hides it on Orders', async () => {
    renderPerpsTransactionsView();

    expect(
      await screen.findByText(strings('perps.transactions.aggregated')),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByText(strings('perps.transactions.tabs.orders')),
    );

    await waitFor(() => {
      expect(
        screen.queryByText(strings('perps.transactions.aggregated')),
      ).toBeNull();
    });
  });
});

describeForPlatforms('PerpsTransactionsView', () => {
  afterEach(() => {
    const controller = Engine.context.PerpsController;
    jest
      .mocked(controller.getActiveProviderOrNull)
      .mockReset()
      .mockReturnValue(null);
    jest.mocked(controller.getOrderFills).mockReset().mockResolvedValue([]);
    jest.mocked(controller.getFunding).mockReset().mockResolvedValue([]);
  });

  it('shows trades from both venues when the funding read fails', async () => {
    const { fills } = buildActivityCvPerpsOverviewEngineSeed();
    const controller = Engine.context.PerpsController;
    jest
      .mocked(controller.getActiveProviderOrNull)
      .mockReturnValue(controller.getActiveProvider());
    jest.mocked(controller.getOrderFills).mockResolvedValue([
      { ...fills[2], providerId: 'hyperliquid' },
      { ...fills[3], providerId: 'lighter' },
    ]);
    jest
      .mocked(controller.getFunding)
      .mockRejectedValue(new Error('Funding unavailable'));

    const { getAllByTestId } = renderPerpsTransactionsView({
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: { activeProvider: 'aggregated' },
          },
        },
      },
    });

    await waitFor(() => {
      expect(
        getAllByTestId(PerpsTransactionSelectorsIDs.TRANSACTION_ITEM),
      ).toHaveLength(2);
    });
  });
});
