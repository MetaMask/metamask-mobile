import '../../../../tests/component-view/mocks';
import { renderTokenList } from '../../../../tests/component-view/renderers/networkManager';
import { describeForPlatforms } from '../../../../tests/component-view/platform';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { getAssetTestId } from '../../../../tests/selectors/Wallet/WalletView.selectors';
import { WalletViewSelectorsIDs } from '../../Views/Wallet/WalletView.testIds';
import { strings } from '../../../../locales/i18n';

const waitForTokenList = async (getByTestId: (testId: string) => unknown) => {
  await waitFor(() => {
    expect(
      getByTestId(WalletViewSelectorsIDs.TOKENS_CONTAINER),
    ).toBeOnTheScreen();
  });
};

describeForPlatforms('Tokens — network filtering', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // E2E test 8: "should filter tokens by selected network from list of enabled popular networks"
  // Proves: when only Ethereum is enabled, ETH is visible and Polygon tokens are not.
  // The full selector chain filters by NetworkEnablementController.enabledNetworkMap.
  it('shows ETH when Ethereum is enabled and hides Polygon tokens', async () => {
    const { getByTestId, queryByTestId } = renderTokenList({
      enabledNetworks: { eip155: { '0x1': true } },
      activeEvmChainId: '0x1',
    });

    await waitForTokenList(getByTestId);

    const ethToken = getByTestId(getAssetTestId('ETH'));
    expect(ethToken).toBeOnTheScreen();

    // Polygon native token should NOT be visible
    await waitFor(() => {
      expect(queryByTestId(getAssetTestId('POL'))).not.toBeOnTheScreen();
    });
  });

  // E2E test 9: "should filter tokens by custom enabled networks"
  // Proves: when Sepolia (custom testnet) is enabled, mainnet tokens are NOT visible.
  it('hides mainnet tokens when custom network (Sepolia) is enabled', async () => {
    const { getByTestId, queryByTestId } = renderTokenList({
      enabledNetworks: { eip155: { '0xaa36a7': true } },
      activeEvmChainId: '0xaa36a7',
    });

    await waitForTokenList(getByTestId);

    // Mainnet tokens should NOT be visible when filtered to Sepolia
    await waitFor(() => {
      expect(queryByTestId(getAssetTestId('ETH'))).not.toBeOnTheScreen();
      expect(queryByTestId(getAssetTestId('USDC'))).not.toBeOnTheScreen();
    });
  });

  // E2E test 7: "should filter tokens by Solana" (adapted — proves USDC also appears on Ethereum)
  // Proves: both native ETH and ERC20 USDC render when Ethereum is the enabled network.
  it('shows both ETH and USDC when Ethereum is enabled', async () => {
    const { getByTestId } = renderTokenList({
      enabledNetworks: { eip155: { '0x1': true } },
      activeEvmChainId: '0x1',
    });

    await waitForTokenList(getByTestId);

    const ethToken = getByTestId(getAssetTestId('ETH'));
    expect(ethToken).toBeOnTheScreen();

    const usdcToken = getByTestId(getAssetTestId('USDC'));
    expect(usdcToken).toBeOnTheScreen();
  });
});

describeForPlatforms('Tokens — search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const renderSearchableList = async () => {
    const result = renderTokenList({
      enabledNetworks: { eip155: { '0x1': true } },
      activeEvmChainId: '0x1',
    });
    await waitForTokenList(result.getByTestId);
    return result;
  };

  it('renders the search input in full view', async () => {
    const { getByTestId } = await renderSearchableList();

    expect(
      getByTestId(WalletViewSelectorsIDs.TOKENS_SEARCH_INPUT),
    ).toBeOnTheScreen();
  });

  it('shows the skeleton until the search debounce settles', async () => {
    const { getByTestId, queryByTestId } = await renderSearchableList();

    fireEvent.changeText(
      getByTestId(WalletViewSelectorsIDs.TOKENS_SEARCH_INPUT),
      'usdc',
    );

    expect(getByTestId('token-list-skeleton')).toBeOnTheScreen();
    await waitFor(() => {
      expect(queryByTestId('token-list-skeleton')).not.toBeOnTheScreen();
    });
    expect(getByTestId(getAssetTestId('USDC'))).toBeOnTheScreen();
  });

  it('filters tokens by symbol', async () => {
    const { getByTestId, queryByTestId } = await renderSearchableList();

    fireEvent.changeText(
      getByTestId(WalletViewSelectorsIDs.TOKENS_SEARCH_INPUT),
      'usdc',
    );

    await waitFor(() => {
      expect(getByTestId(getAssetTestId('USDC'))).toBeOnTheScreen();
      expect(queryByTestId(getAssetTestId('ETH'))).not.toBeOnTheScreen();
    });
  });

  it('filters tokens by name', async () => {
    const { getByTestId, queryByTestId } = await renderSearchableList();

    fireEvent.changeText(
      getByTestId(WalletViewSelectorsIDs.TOKENS_SEARCH_INPUT),
      'ethereum',
    );

    await waitFor(() => {
      expect(getByTestId(getAssetTestId('ETH'))).toBeOnTheScreen();
      expect(queryByTestId(getAssetTestId('USDC'))).not.toBeOnTheScreen();
    });
  });

  it('shows the no-results state when nothing matches', async () => {
    const { getByTestId, getByText, queryByTestId } =
      await renderSearchableList();

    fireEvent.changeText(
      getByTestId(WalletViewSelectorsIDs.TOKENS_SEARCH_INPUT),
      'zzzz',
    );

    await waitFor(() => {
      expect(
        getByText(strings('wallet.no_tokens_match_search')),
      ).toBeOnTheScreen();
    });
    expect(queryByTestId(getAssetTestId('ETH'))).not.toBeOnTheScreen();
  });

  it('restores the list when the no-results state is cleared', async () => {
    const { getByTestId, getByText } = await renderSearchableList();
    fireEvent.changeText(
      getByTestId(WalletViewSelectorsIDs.TOKENS_SEARCH_INPUT),
      'zzzz',
    );

    await waitFor(() => {
      expect(getByText(strings('wallet.clear_search'))).toBeOnTheScreen();
    });
    fireEvent.press(getByText(strings('wallet.clear_search')));

    await waitFor(() => {
      expect(getByTestId(getAssetTestId('ETH'))).toBeOnTheScreen();
      expect(getByTestId(getAssetTestId('USDC'))).toBeOnTheScreen();
    });
  });
});
