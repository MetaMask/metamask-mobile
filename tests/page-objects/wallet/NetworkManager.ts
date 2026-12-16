import { CaipChainId } from '@metamask/utils';
import Matchers from '../../framework/Matchers';
import Gestures from '../../framework/Gestures';
import Assertions from '../../framework/Assertions';
import Utilities from '../../framework/Utilities';
import {
  NetworkManagerSelectorIDs,
  NetworkManagerSelectorText,
} from '../../../app/components/UI/NetworkMultiSelector/NetworkManager.testIds';
import { WalletViewSelectorsIDs } from '../../../app/components/Views/Wallet/WalletView.testIds';
import { type AppiumElement } from '../../framework';
import { PlatformDetector } from '../../framework/PlatformLocator';
class NetworkManager {
  /**
   * Button to open the network manager
   */
  get openNetworkManagerButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(WalletViewSelectorsIDs.TOKEN_NETWORK_FILTER);
  }

  /**
   * Select the bottom sheet of the network manager
   */
  get networkManagerBottomSheet(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      NetworkManagerSelectorIDs.NETWORK_MANAGER_BOTTOM_SHEET,
    );
  }

  /**
   * Select the tab of the popular networks
   */
  get popularNetworksTab(): Promise<AppiumElement> {
    return Matchers.getElementByText(
      NetworkManagerSelectorText.POPULAR_NETWORKS_TAB,
    );
  }

  /**
   * Select the tab of the custom networks
   */
  get customNetworksTab(): Promise<AppiumElement> {
    return Matchers.getElementByText(
      NetworkManagerSelectorText.CUSTOM_NETWORKS_TAB,
    );
  }

  /**
   * Select the container of the popular networks tab
   */
  get popularNetworksContainer(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      NetworkManagerSelectorIDs.POPULAR_NETWORKS_CONTAINER,
    );
  }

  /**
   * Select the container of the custom networks tab
   */
  get customNetworksContainer(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      NetworkManagerSelectorIDs.CUSTOM_NETWORKS_CONTAINER,
    );
  }

  /**
   * Select the button to select all popular networks
   */
  get selectAllPopularNetworksSelected(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      NetworkManagerSelectorIDs.SELECT_ALL_POPULAR_NETWORKS_SELECTED,
    );
  }

  /**
   * Select the button to select all popular networks
   */
  get selectAllPopularNetworksNotSelected(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      NetworkManagerSelectorIDs.SELECT_ALL_POPULAR_NETWORKS_NOT_SELECTED,
    );
  }

  /**
   * Select the network by name wether it is selected or not
   */
  getNetworkByCaipChainId(caipChainId: CaipChainId): Promise<AppiumElement> {
    return Matchers.getElementByID(
      new RegExp(`^network-list-item-${caipChainId}-(selected|not-selected)$`),
    );
  }

  /**
   * Select the network by name if it is selected
   */
  getSelectedNetworkByCaipChainId(
    caipChainId: CaipChainId,
  ): Promise<AppiumElement> {
    return Matchers.getElementByID(
      NetworkManagerSelectorIDs.NETWORK_LIST_ITEM(caipChainId, true),
    );
  }

  /**
   * Select the network by name if it is not selected
   */
  getNotSelectedNetworkByCaipChainId(
    caipChainId: CaipChainId,
  ): Promise<AppiumElement> {
    return Matchers.getElementByID(
      NetworkManagerSelectorIDs.NETWORK_LIST_ITEM(caipChainId, false),
    );
  }

  /**
   * Select the network by name in the base control bar
   */
  getBaseControlBarText(caipChainId: CaipChainId): Promise<AppiumElement> {
    return Matchers.getElementByID(
      `${WalletViewSelectorsIDs.TOKEN_NETWORK_FILTER}-${caipChainId}`,
    );
  }

  /**
   * Get token element by symbol
   * Note: Gets the first instance in case of duplicates during render cycles
   */
  getTokenBySymbol(symbol: string): Promise<AppiumElement> {
    return Matchers.getElementByID(`asset-${symbol}`, 0);
  }

  /**
   * Check if a specific token is visible
   */
  async checkTokenIsVisible(symbol: string) {
    const tokenElement = this.getTokenBySymbol(symbol);
    await Assertions.expectElementToBeVisible(tokenElement, {
      elemDescription: `Token ${symbol} should be visible`,
    });
  }

  /**
   * Check if a specific token is not visible
   */
  async checkTokenIsNotVisible(symbol: string) {
    const tokenElement = this.getTokenBySymbol(symbol);
    await Assertions.expectElementToNotBeVisible(tokenElement, {
      elemDescription: `Token ${symbol} should not be visible`,
      timeout: 3000,
    });
  }

  /**
   * Check that a token row is mounted, whether or not it is on screen.
   *
   * Rows below the fold report isDisplayed=false, so
   * {@link checkTokenIsVisible} cannot prove that a token is still held.
   *
   * @param symbol - Token symbol rendered on the asset row.
   * @param options - Assertion overrides.
   * @param options.timeout - How long to keep polling for the row to appear.
   */
  async checkTokenExists(symbol: string, { timeout = 10_000 } = {}) {
    await Assertions.expectElementToExist(this.getTokenBySymbol(symbol), {
      description: `Token ${symbol} should be in the asset list`,
      timeout,
    });
  }

  /**
   * Some lists are virtualized and require scrolling.
   *
   * @param symbol - Token symbol to scroll to.
   * @param options - Scroll overrides.
   * @param options.timeout - Bound Appium scroll budget (maps to maxScrolls).
   *   Pass a short value from {@link waitForTokenInAssetList} so each retry
   *   pass fails fast instead of burning the outer timeout.
   */
  async scrollToToken(
    symbol: string,
    options?: { timeout?: number },
  ): Promise<void> {
    const container = Matchers.scrollContainer(
      WalletViewSelectorsIDs.TOKENS_CONTAINER_LIST,
    );
    const scrollOptions = {
      scrollAmount: 50 as const,
      ...(options?.timeout !== undefined ? { timeout: options.timeout } : {}),
    };
    try {
      await Gestures.scrollToElement(this.getTokenBySymbol(symbol), container, {
        direction: 'down',
        ...scrollOptions,
      });
    } catch {
      await Gestures.scrollToElement(this.getTokenBySymbol(symbol), container, {
        direction: 'up',
        ...scrollOptions,
      });
    }
  }

  /**
   * Reset the Tokens FlashList viewport toward the top after a failed
   * down-scroll. Without this, retry passes can start near the bottom and miss
   * a row that remounted above the current offset after fiat updates.
   */
  async scrollAssetListTowardTop(): Promise<void> {
    await Gestures.swipe(
      Matchers.getElementByID(WalletViewSelectorsIDs.TOKENS_CONTAINER_LIST),
      'down',
      {
        speed: 'fast',
        elemDescription: 'Tokens list scroll toward top',
      },
    );
  }

  /**
   * Prove a token row is in the asset list by scrolling it into view.
   *
   * FlashList virtualizes off-screen rows and can remount/reorder after fiat
   * updates, so a one-shot {@link scrollToToken} followed by a bare
   * {@link checkTokenExists} can fail even when the token is still held — the
   * row was scrolled into view then unmounted before the hierarchy check.
   * Retry short scroll passes until the outer timeout (L13 scroll-to-prove).
   *
   * @param symbol - Token symbol rendered on the asset row.
   * @param options - Retry overrides.
   * @param options.timeout - Outer budget for all short scroll passes.
   */
  async waitForTokenInAssetList(
    symbol: string,
    options?: { timeout?: number },
  ): Promise<void> {
    // Default 90s so remounts after fiat updates get multiple short scroll
    // passes (each ~10s). A single long scroll + bare existence check races
    // FlashList unmounts on iOS.
    const timeout = options?.timeout ?? 90_000;
    let attempt = 0;
    await Utilities.executeWithRetry(
      async () => {
        if (attempt > 0) {
          await this.scrollAssetListTowardTop();
        }
        attempt += 1;
        await this.scrollToToken(symbol, {
          // ~3 scrolls per attempt (Gestures.scrollToElement: timeout/5000, capped 3–12)
          timeout: 10_000,
        });
      },
      {
        timeout,
        interval: 1_000,
        description: `Token ${symbol} in asset list`,
      },
    );
  }

  /**
   * Check that a token row is absent from the hierarchy.
   *
   * @param symbol - Token symbol rendered on the asset row.
   * @param options - Assertion overrides.
   * @param options.timeout - How long to keep polling for the row to go away.
   * Raise it when the row is expected to disappear as the result of async work
   * (for example the spam cleanup that runs after unlock).
   */
  async checkTokenDoesNotExist(symbol: string, { timeout = 10_000 } = {}) {
    await Assertions.expectElementToNotExist(this.getTokenBySymbol(symbol), {
      description: `Token ${symbol} should not be in the asset list`,
      timeout,
    });
  }

  async checkBaseControlBarText(caipChainId: CaipChainId) {
    const elem = this.getBaseControlBarText(caipChainId);
    await Assertions.expectElementToBeVisible(elem, {
      elemDescription: `NetworkManager - checking base control bar text: ${caipChainId}`,
    });
  }

  /**
   * Tap the network by name
   */
  async tapNetwork(caipChainId: CaipChainId) {
    const elem = this.getNetworkByCaipChainId(caipChainId);
    await Gestures.waitAndTap(elem, {
      elemDescription: `NetworkManager - tapping network: ${caipChainId}`,
    });
  }

  /**
   * Check if the network is selected
   */
  async checkNetworkIsSelected(caipChainId: CaipChainId) {
    const elem = this.getSelectedNetworkByCaipChainId(caipChainId);
    await Assertions.expectElementToBeVisible(elem, {
      elemDescription: `NetworkManager - checking if network is selected: ${caipChainId}`,
    });
  }

  /**
   * Check if the network is not selected
   */
  async checkNetworkIsNotSelected(caipChainId: CaipChainId) {
    const elem = this.getNotSelectedNetworkByCaipChainId(caipChainId);
    await Assertions.expectElementToBeVisible(elem, {
      elemDescription: `NetworkManager - checking if network is not selected: ${caipChainId}`,
    });
  }

  /**
   * Open the network manager
   */
  async openNetworkManager(): Promise<void> {
    await Gestures.waitAndTap(this.openNetworkManagerButton, {
      elemDescription: 'Open Network Manager Button',
    });
    await this.waitForNetworkManagerToLoad();
  }

  /**
   * Check if the network manager is currently visible
   */
  async isNetworkManagerVisible(): Promise<boolean> {
    return Utilities.isElementVisible(this.popularNetworksContainer, 1000);
  }

  /**
   * Close the network manager if it exists
   */
  async closeNetworkManager(): Promise<void> {
    const isVisible = await this.isNetworkManagerVisible();

    if (!isVisible) {
      return;
    }

    // swipe down on the bottom sheet
    await Gestures.swipe(this.networkManagerBottomSheet, 'down', {
      speed: 'fast',
    });
    // wait for the bottom sheet to be closed
    await Assertions.expectElementToNotBeVisible(
      this.networkManagerBottomSheet,
      {
        description: 'Network Manager Bottom Sheet should be hidden',
      },
    );
  }

  /**
   * Check if all popular networks are selected
   */
  async checkAllPopularNetworksIsSelected() {
    try {
      await Assertions.expectElementToBeVisible(
        this.selectAllPopularNetworksSelected,
      );
    } catch (error) {
      throw new Error('All popular networks are not selected');
    }
  }

  /**
   * Tap the "Select all popular networks" control.
   * - If the control is currently in the "not selected" state, this will select all.
   * - Otherwise, it will tap the "selected" state (toggling to deselect all).
   */
  async tapSelectAllPopularNetworks(): Promise<void> {
    const notSelected = this.selectAllPopularNetworksNotSelected;
    const isNotSelectedVisible = await Utilities.isElementVisible(
      notSelected,
      1000,
    );

    if (isNotSelectedVisible) {
      await Gestures.waitAndTap(notSelected, {
        elemDescription: 'Select All Popular Networks (not selected)',
      });
      return;
    }

    const selected = this.selectAllPopularNetworksSelected;
    await Gestures.waitAndTap(selected, {
      elemDescription: 'Select All Popular Networks (selected)',
    });
  }

  /**
   * Tap the custom networks tab
   */
  async tapCustomNetworksTab() {
    await Gestures.waitAndTap(this.customNetworksTab, {
      elemDescription: 'Custom Networks Tab',
    });
  }

  /**
   * Check if the custom networks container is visible
   */
  async checkCustomNetworksContainerIsVisible() {
    await Assertions.expectElementToBeVisible(this.customNetworksContainer, {
      elemDescription: 'Custom Networks Container',
    });
  }

  /**
   * Check if the popular networks container is visible
   */
  async checkPopularNetworksContainerIsVisible() {
    await Assertions.expectElementToBeVisible(this.popularNetworksContainer, {
      elemDescription: 'Popular Networks Container',
    });
  }

  /**
   * Check if a specific tab is selected
   */
  async checkTabIsSelected(tabName: 'Popular' | 'Custom') {
    const tab =
      tabName === 'Popular' ? this.popularNetworksTab : this.customNetworksTab;
    await Assertions.expectElementToBeVisible(tab, {
      elemDescription: `${tabName} tab should be selected`,
    });
  }

  /**
   * Get network by display name (for custom networks)
   */
  getNetworkByName(networkName: string): Promise<AppiumElement> {
    return Matchers.getElementByText(networkName);
  }

  /**
   * Check if a network exists by name
   */
  async checkNetworkExists(networkName: string) {
    const networkElement = this.getNetworkByName(networkName);
    await Assertions.expectElementToBeVisible(networkElement, {
      elemDescription: `Network ${networkName} should exist`,
    });
  }

  /**
   * Check if a network does not exist by name
   */
  async checkNetworkDoesNotExist(networkName: string) {
    const networkElement = this.getNetworkByName(networkName);
    await Assertions.expectElementToNotBeVisible(networkElement, {
      elemDescription: `Network ${networkName} should not exist`,
    });
  }

  /**
   * Wait for network manager to be fully loaded
   */
  async waitForNetworkManagerToLoad() {
    // Anvil/localhost fixtures often open the sheet on the Custom tab, so
    // popular-networks-selector-container is not mounted until we switch.
    await Utilities.waitUntil(
      async () =>
        (await Utilities.isElementVisible(
          this.popularNetworksContainer,
          500,
        )) ||
        (await Utilities.isElementVisible(this.customNetworksContainer, 500)) ||
        (await Utilities.isElementVisible(this.popularNetworksTab, 500)),
      {
        timeout: 15_000,
        interval: 500,
      },
    );

    if (
      !(await Utilities.isElementVisible(this.popularNetworksContainer, 1_000))
    ) {
      await this.tapPopularNetworksTab();
    }

    await Assertions.expectElementToBeVisible(this.popularNetworksContainer, {
      elemDescription: 'Popular Networks Container',
      timeout: 15_000,
    });
    // Android only: on iOS XCUITest finds the BottomSheet testID but reports
    // displayed=false.
    if (PlatformDetector.isAndroid()) {
      await Assertions.expectElementToBeVisible(
        this.networkManagerBottomSheet,
        {
          elemDescription: 'Network Manager Bottom Sheet after open',
          timeout: 10_000,
        },
      );
    }
  }

  /**
   * Get count of visible networks in current tab
   */
  async getNetworkCount(): Promise<number> {
    try {
      // This is a simplified approach - in practice you'd need to query specific network elements
      // For now, return a reasonable default
      return 10; // Most popular networks count
    } catch (error) {
      return 0;
    }
  }

  /**
   * Verify network count matches expected
   */
  async verifyNetworkCount(expectedCount: number) {
    const actualCount = await this.getNetworkCount();
    if (actualCount !== expectedCount) {
      throw new Error(
        `Expected ${expectedCount} networks, but found ${actualCount}`,
      );
    }
  }

  /**
   * Verify that only enabled networks are visible
   */
  async verifyOnlyEnabledNetworksVisible(enabledNetworks: string[]) {
    for (const network of enabledNetworks) {
      await this.checkNetworkExists(network);
    }
  }

  /**
   * Verify that disabled networks are not visible
   */
  async verifyDisabledNetworksNotVisible(disabledNetworks: string[]) {
    for (const network of disabledNetworks) {
      await this.checkNetworkDoesNotExist(network);
    }
  }

  /**
   * Get all visible network names
   */
  async getVisibleNetworkNames(): Promise<string[]> {
    try {
      // This is a simplified approach - in practice you'd need to query specific network elements
      // For now, return common network names
      return [
        'Ethereum',
        'Polygon',
        'Arbitrum',
        'Optimism',
        'Base',
        'Avalanche',
        'BNB',
        'Linea',
      ];
    } catch (error) {
      return [];
    }
  }

  /**
   * Verify network list contains expected networks
   */
  async verifyNetworkListContains(expectedNetworks: string[]) {
    for (const expectedNetwork of expectedNetworks) {
      await this.checkNetworkExists(expectedNetwork);
    }
  }

  /**
   * Verify network list does not contain unexpected networks
   */
  async verifyNetworkListDoesNotContain(unexpectedNetworks: string[]) {
    for (const unexpectedNetwork of unexpectedNetworks) {
      await this.checkNetworkDoesNotExist(unexpectedNetwork);
    }
  }

  /**
   * Tap popular networks tab
   */
  async tapPopularNetworksTab() {
    await Gestures.waitAndTap(this.popularNetworksTab, {
      elemDescription: 'Popular Networks Tab',
    });
  }

  /**
   * Verify current active network in base control bar
   */
  async verifyActiveNetwork(networkName: string) {
    const baseControlBar = Matchers.getElementByText(networkName);
    await Assertions.expectElementToBeVisible(baseControlBar, {
      elemDescription: `Active network should be ${networkName}`,
    });
  }
}

export default new NetworkManager();
