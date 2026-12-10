import { AccountGroupObject } from '@metamask/account-tree-controller';
import type { AccountAvatarVariant } from '../../avatarAccountVariant';

export interface AccountListCellProps {
  accountGroup: AccountGroupObject;
  avatarAccountType: AccountAvatarVariant;
  isSelected: boolean;
  onSelectAccount: (accountGroup: AccountGroupObject) => void;
  showCheckbox?: boolean;
  chainId?: string;
  hideMenu?: boolean;
  onMenuPress?: (accountGroup: AccountGroupObject) => void;
  /** TMCU-1969 prototype: shows the "Social" tag on this row. */
  isLinked?: boolean;
  /** Hide the balance on the right of the cell. */
  hideBalance?: boolean;
}
