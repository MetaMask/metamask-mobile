import Matchers from '../../framework/Matchers';
import Utilities from '../../framework/Utilities';
import { CardAuthenticationSelectors } from '../../../app/components/UI/Card/Views/CardAuthentication/CardAuthentication.testIds';
import { type AppiumElement } from '../../framework';
import WalletView from '../wallet/WalletView';

/** Budget for Card login open after a wallet Card tap (noop taps can miss RN onPress). */
const CARD_LOGIN_OPEN_TIMEOUT_MS = 45_000;

class CardAuthenticationView {
  get countrySelect(): Promise<AppiumElement> {
    return Matchers.getElementByID(CardAuthenticationSelectors.COUNTRY_SELECT);
  }

  /**
   * Opens Card login from wallet and retries until the country select is ready.
   *
   * Appium can report a successful tap on `card-button` while React never runs
   * `handleCardPress` (no "Card Home Clicked", still on wallet home). Re-tap
   * only while the wallet Card button remains visible so a successful
   * navigation is not double-fired.
   *
   * Mirrors {@link CardHomeView.openFromWallet} for the authenticated Card Home
   * path — success here is the login country select instead of Add Funds.
   *
   * @param openSheet - Opens Card (typically `WalletView.tapNavbarCardButton`).
   */
  async openLoginFromWallet(
    openSheet: () => Promise<void>,
    timeout = CARD_LOGIN_OPEN_TIMEOUT_MS,
  ): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        if (await Utilities.isElementVisible(this.countrySelect, 500)) {
          return;
        }

        if (
          await Utilities.isElementVisible(WalletView.navbarCardButton, 500)
        ) {
          await openSheet();
          throw new Error('Waiting for Card login country select after tap');
        }

        throw new Error('Waiting for Card login country select');
      },
      {
        timeout,
        interval: 2_000,
        description: 'Open Card login until country select is ready',
      },
    );
  }
}

export default new CardAuthenticationView();
