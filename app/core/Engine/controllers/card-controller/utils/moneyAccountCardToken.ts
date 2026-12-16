import {
  CardFundingToken,
  DelegationSettingsResponse,
  FundingStatus,
} from '../../../../../components/UI/Card/types';
import {
  getVedaTokenConfig,
  isVedaToken,
  MONEY_ACCOUNT_DELEGATION_TOKEN_KEY,
  MONEY_ACCOUNT_DISPLAY_SYMBOL,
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
  /** pvmUSD address from the premium vault config. */
  premiumTokenAddress?: string | null;
}

const sameAddress = (
  left: string | null | undefined,
  right: string | null | undefined,
): boolean =>
  Boolean(left && right && left.toLowerCase() === right.toLowerCase());

const isPremiumVaultToken = (
  token: {
    address?: string | null;
    stagingTokenAddress?: string | null;
  },
  premiumTokenAddress: string | null | undefined,
): boolean =>
  sameAddress(token.address, premiumTokenAddress) ||
  sameAddress(token.stagingTokenAddress, premiumTokenAddress);

const isApprovedForMoneyAccount = (
  token: CardFundingToken,
  moneyAccountAddress: string,
  vedaConfig: VedaTokenConfig | null,
  premiumTokenAddress: string | null | undefined,
): boolean =>
  token.walletAddress?.toLowerCase() === moneyAccountAddress.toLowerCase() &&
  token.fundingStatus !== FundingStatus.NotEnabled &&
  (isVedaToken(token, vedaConfig) ||
    isPremiumVaultToken(token, premiumTokenAddress));

export const isMoneyAccountDelegatedForCard = ({
  fundingTokens,
  moneyAccountAddress,
  vedaConfig,
  premiumTokenAddress,
}: MoneyAccountDelegatedForCardParams): boolean => {
  if (!moneyAccountAddress || (!vedaConfig && !premiumTokenAddress)) {
    return false;
  }
  return fundingTokens.some((token) =>
    isApprovedForMoneyAccount(
      token,
      moneyAccountAddress,
      vedaConfig,
      premiumTokenAddress,
    ),
  );
};

export const areBothMoneyAccountVaultsApproved = ({
  fundingTokens,
  moneyAccountAddress,
  vedaConfig,
  premiumTokenAddress,
}: MoneyAccountDelegatedForCardParams): boolean => {
  if (!moneyAccountAddress || !vedaConfig?.address || !premiumTokenAddress) {
    return false;
  }
  const approved = (tokenAddress: string): boolean =>
    fundingTokens.some(
      (token) =>
        token.walletAddress?.toLowerCase() ===
          moneyAccountAddress.toLowerCase() &&
        token.fundingStatus !== FundingStatus.NotEnabled &&
        (sameAddress(token.address, tokenAddress) ||
          sameAddress(token.stagingTokenAddress, tokenAddress) ||
          (sameAddress(tokenAddress, vedaConfig.address) &&
            isVedaToken(token, vedaConfig))),
    );
  return approved(vedaConfig.address) && approved(premiumTokenAddress);
};

export const isAnyMoneyAccountDelegatedForCard = ({
  fundingTokens,
  vedaConfig,
  premiumTokenAddress,
}: {
  fundingTokens: CardFundingToken[];
  vedaConfig: VedaTokenConfig | null;
  premiumTokenAddress?: string | null;
}): boolean =>
  fundingTokens.some(
    (token) =>
      token.fundingStatus !== FundingStatus.NotEnabled &&
      (isVedaToken(token, vedaConfig) ||
        isPremiumVaultToken(token, premiumTokenAddress)),
  );
