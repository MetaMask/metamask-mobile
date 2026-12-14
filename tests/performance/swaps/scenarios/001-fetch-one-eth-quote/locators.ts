import { KeypadTestIds } from '../../../../../app/components/Base/Keypad/Keypad.testIds';
import { BridgeViewSelectorsIDs } from '../../../../../app/components/UI/Bridge/Views/BridgeView/BridgeView.testIds';
import { BridgeTokenSelectorSelectorsIDs } from '../../../../../app/components/UI/Bridge/components/BridgeTokenSelector/BridgeTokenSelector.testIds';
import { getTokenSelectorItemTestId } from '../../../../../app/components/UI/Bridge/components/TokenSelectorItem.testIds';
import { HomepageActionButtonsGridTestIds } from '../../../../../app/components/Views/Homepage/components/HomepageActionButtonsGrid/HomepageActionButtonsGrid.testIds';
import { WalletViewSelectorsIDs } from '../../../../../app/components/Views/Wallet/WalletView.testIds';
import { TEXTFIELD_TEST_ID } from '../../../../../app/component-library/components/Form/TextField/TextField.constants';

export const SCENARIO_001_LOCATORS = {
  openSwaps: [
    WalletViewSelectorsIDs.WALLET_SWAP_BUTTON,
    HomepageActionButtonsGridTestIds.SWAP_BUTTON,
  ],
  swapsBack: BridgeViewSelectorsIDs.BACK_BUTTON,
  tokenSelectorBack: BridgeTokenSelectorSelectorsIDs.BACK_BUTTON,
  allNetworks: BridgeTokenSelectorSelectorsIDs.ALL_NETWORKS,
  // iOS exposes the pressable wrapper; tapping it focuses the search input.
  tokenSearch: TEXTFIELD_TEST_ID,
  sourceTokenSelector: BridgeViewSelectorsIDs.SOURCE_TOKEN_AREA,
  sourceAmountInput: BridgeViewSelectorsIDs.SOURCE_TOKEN_INPUT,
  destinationTokenSelector: BridgeViewSelectorsIDs.DESTINATION_TOKEN_AREA,
  destinationAmountInput: BridgeViewSelectorsIDs.DESTINATION_TOKEN_INPUT,
  ethereumUsdc: getTokenSelectorItemTestId('0x1', 'USDC'),
  keypadDigitOne: KeypadTestIds.KEY_1,
} as const;
