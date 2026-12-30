import {
  CardFundingToken,
  DelegationSettingsResponse,
  FundingStatus,
} from '../../../../../components/UI/Card/types';
import {
  getVedaTokenConfig,
  isPremiumVaultToken,
  isVedaToken,
  MONEY_ACCOUNT_DELEGATION_TOKEN_KEY,
  MONEY_ACCOUNT_DISPLAY_SYMBOL,
  type PremiumVaultTokenConfig,
  type VedaTokenConfig,
} from '../../../../../components/UI/Card/util/vedaToken';

interface MoneyAccountCardRequirementsParams {
  isMoneyAccountEnabled: boolean;
  vaultConfig: unknown;
  moneyAccountAddress?: string | null;
}

export const hasMoneyAccountCardRequirements = ({
  isMoneyAccountEnabled,
  vaultConfig,
  moneyAccountAddress,
}: MoneyAccountCardRequirementsParams): boolean =>
  Boolean(isMoneyAccountEnabled && vaultConfig && moneyAccountAddress);

export const resolveMoneyAccountCardToken = (
  delegationSettings: DelegationSettingsResponse | null | undefined,
): CardFundingToken | null => {
  const vedaConfig = getVedaTokenConfig(delegationSettings);
  if (!vedaConfig) {
    return null;
  }

  return {
    address: vedaConfig.address,
    symbol: MONEY_ACCOUNT_DELEGATION_TOKEN_KEY,
    name: MONEY_ACCOUNT_DELEGATION_TOKEN_KEY,
    decimals: vedaConfig.decimals,
    caipChainId: vedaConfig.caipChainId,
    walletAddress: undefined,
    fundingStatus: FundingStatus.NotEnabled,
    spendableBalance: '0',
    delegationContract: vedaConfig.delegationContract,
    priority: undefined,
    stagingTokenAddress: undefined,
    displaySymbol: MONEY_ACCOUNT_DISPLAY_SYMBOL,
  };
};

interface MoneyAccountDelegatedForCardParams {
  fundingTokens: CardFundingToken[];
  moneyAccountAddress?: string | null;
  vedaConfig: VedaTokenConfig | null;
  premiumConfig?: PremiumVaultTokenConfig | null;
}

const sameAddress = (
  left: string | null | undefined,
  right: string | null | undefined,
): boolean =>
  Boolean(left && right && left.toLowerCase() === right.toLowerCase());

const isApprovedForMoneyAccount = (
  token: CardFundingToken,
  moneyAccountAddress: string,
  vedaConfig: VedaTokenConfig | null,
  premiumConfig: PremiumVaultTokenConfig | null | undefined,
): boolean =>
  token.walletAddress?.toLowerCase() === moneyAccountAddress.toLowerCase() &&
  token.fundingStatus !== FundingStatus.NotEnabled &&
  (isVedaToken(token, vedaConfig) || isPremiumVaultToken(token, premiumConfig));

export const isMoneyAccountDelegatedForCard = ({
  fundingTokens,
  moneyAccountAddress,
  vedaConfig,
  premiumConfig,
}: MoneyAccountDelegatedForCardParams): boolean => {
  if (!moneyAccountAddress || (!vedaConfig && !premiumConfig)) {
    return false;
  }
  return fundingTokens.some((token) =>
    isApprovedForMoneyAccount(
      token,
      moneyAccountAddress,
      vedaConfig,
      premiumConfig,
    ),
  );
};

export const areBothMoneyAccountVaultsApproved = ({
  fundingTokens,
  moneyAccountAddress,
  vedaConfig,
  premiumConfig,
}: MoneyAccountDelegatedForCardParams): boolean => {
  if (!moneyAccountAddress || !vedaConfig || !premiumConfig) {
    return false;
  }
  const approved = fundingTokens.filter(
    (token) =>
      sameAddress(token.walletAddress, moneyAccountAddress) &&
      token.fundingStatus !== FundingStatus.NotEnabled,
  );
  return (
    approved.some((token) => isVedaToken(token, vedaConfig)) &&
    approved.some((token) => isPremiumVaultToken(token, premiumConfig))
  );
};

export const isAnyMoneyAccountDelegatedForCard = ({
  fundingTokens,
  vedaConfig,
  premiumConfig,
}: {
  fundingTokens: CardFundingToken[];
  vedaConfig: VedaTokenConfig | null;
  premiumConfig?: PremiumVaultTokenConfig | null;
}): boolean =>
  fundingTokens.some(
    (token) =>
      token.fundingStatus !== FundingStatus.NotEnabled &&
      (isVedaToken(token, vedaConfig) ||
        isPremiumVaultToken(token, premiumConfig)),
  );
