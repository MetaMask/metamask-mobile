import { CaipChainId } from '@metamask/utils';
import { IconName } from '@metamask/design-system-react-native';
import { KeyringAccountType } from '@metamask/keyring-api';

export interface Icon {
  /**
   * Icon name to display
   */
  name: IconName;
  /**
   * Callback function to execute when the icon is pressed
   * This can be used for actions like copying the address or navigating to a different screen
   */
  callback: () => void;
  /**
   * Test ID for the icon, useful for testing purposes
   * Should be unique to each icon in the row
   */
  testId: string;
}

/**
 * Parameters for the copy operation.
 */
export interface CopyParams {
  /**
   * Callback function to execute when the copy action is successful
   */
  callback: () => Promise<void>;
}

export interface MultichainAddressRowProps {
  /**
   * Chain ID to identify the network
   */
  chainId: CaipChainId;
  /**
   * Network name to display
   */
  networkName: string;
  /**
   * Address string to display (will be truncated)
   */
  address: string;
  /**
   * Keyring account type, used to show a label such as "Native SegWit"
   * beside the network name
   */
  accountType?: KeyringAccountType;
  /**
   * Copy operation parameters
   */
  copyParams?: CopyParams;
  /**
   * Object containing icons to display in the row.
   * Each icon should have a name, a callback function, and test ID.
   * The callback will be executed when the icon is pressed.
   * Icons are displayed in the order they are provided.
   */
  icons?: Icon[];

  /**
   * Optional test ID for testing purposes
   */
  testID?: string;

  /**
   * Optional Tailwind classes for the row container. Spread onto the root
   * `Box` after the default `gap-4 p-4`, so it replaces those defaults.
   */
  className?: string;
}
