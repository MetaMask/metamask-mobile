import {
  AccountGroupObject,
  AccountWalletObject,
} from '@metamask/account-tree-controller';
import { RefObject } from 'react';
import { FlashListProps, FlashListRef } from '@shopify/flash-list';
import { AccountWalletId } from '@metamask/account-api';

/**
 * Account section data structure
 */
export interface AccountSection {
  title: string;
  wallet: AccountWalletObject;
  data: AccountGroupObject[];
}

/**
 * Flattened item type for the account list
 */
export type FlattenedMultichainAccountListItem =
  | { type: 'cell'; data: AccountGroupObject; walletName: string }
  | { type: 'header'; data: { title: string; walletName: string } }
  | { type: 'footer'; data: { walletName: string; walletId: AccountWalletId } }
  | {
      type: 'external';
      data: { address: string; isValid: boolean };
    };

/**
 * Props for MultichainAccountSelectorList component
 */
export interface MultichainAccountSelectorListProps
  extends Partial<FlashListProps<FlattenedMultichainAccountListItem>> {
  /**
   * Callback when an account is selected
   */
  onSelectAccount?: (accountGroup: AccountGroupObject) => void;
  /**
   * Selected account group
   */
  selectedAccountGroups: AccountGroupObject[];
  /**
   * Test ID for the component
   */
  testID?: string;
  /**
   * Reference to the FlashList component
   */
  listRef?: RefObject<FlashListRef<FlattenedMultichainAccountListItem>>;
  /**
   * Optional boolean to show checkbox
   */
  showCheckbox?: boolean;
  /**
   * Optional boolean to show footer
   */
  showFooter?: boolean;
  /**
   * Optional boolean to set keyboard avoiding view enabled
   */
  setKeyboardAvoidingViewEnabled?: (enabled: boolean) => void;
  /**
   * Optional account sections to override the default account sections from selector
   * Should be in the same format as selectAccountGroupsByWallet returns
   */
  accountSections?: AccountSection[];
  /**
   * Optional chain ID that determines which account address and network avatar to display
   */
  chainId?: string;
  /**
   * Optional boolean to hide the account cell menu
   */
  hideAccountCellMenu?: boolean;
  /** TMCU-1969 prototype: pins the "Social" tag to the first account row. */
  isLinkedAccount?: boolean;
  /**
   * Optional handler for the account cell menu (⋮). When omitted, the menu
   * opens the account group actions screen directly.
   */
  onAccountMenuPress?: (accountGroup: AccountGroupObject) => void;
  /** Optional boolean to hide the search field (do not combine with `selectedExternalAddress`) */
  hideSearch?: boolean;
  /** Called when the search field takes focus. */
  onSearchFocus?: () => void;
  /** Called once a non-empty query has settled and the list reflects it. */
  onSearchSettled?: (query: string) => void;
  /**
   * Optional boolean to show the external account on empty search
   */
  showExternalAccountOnEmptySearch?: boolean;
  /**
   * Optional callback to trigger when external account is selected
   */
  onSelectExternalAccount?: (address: string) => void;
  /**
   * Optional pre-selected external address to show in search and mark as selected.
   * Should only be provided if the address is NOT in the user's accounts.
   * The parent component is responsible for determining if an address is external.
   */
  selectedExternalAddress?: string;
  /** Hide the balance shown on the right of each account cell. */
  hideBalance?: boolean;
  /** Hide wallet section headers so accounts render as a flat list. */
  hideSectionHeaders?: boolean;
  /** Size the list to its content instead of expanding to fill the parent. */
  contentSized?: boolean;
}

/**
 * Wallet section data structure
 */
export interface WalletSection {
  title: string;
  data: AccountGroupObject[];
  walletName: string;
  walletId: AccountWalletId;
}
