import React from 'react';
import { useSelector } from 'react-redux';
import { Box, BoxFlexDirection } from '@metamask/design-system-react-native';
import type { CaipAssetType } from '@metamask/utils';
import ContentDisplay from '../../../AssetOverview/AboutAsset/ContentDisplay';
import Balance from '../../../AssetOverview/Balance';
import TokenDetailsSection from '../../../AssetOverview/TokenDetails';
import type { TokenSecurityData } from '@metamask/assets-controllers';
import { useTokenBalance } from '../../hooks/useTokenBalance';
import { useTokenPerformance } from '../../hooks/useTokenPerformance';
import { useTokenAssetDetails } from '../../queries/tokenAssetQuery';
import type { TokenMarketData } from '../../queries/tokenMarketData';
import { selectMemecoinTdpV1TokenApiBaseUrl } from '../../../../../selectors/featureFlagController/assetsMemecoinTdpV1';
import { selectCurrentCurrency } from '../../../../../selectors/currencyRateController';
import { selectPrivacyMode } from '../../../../../selectors/preferencesController';
import { selectSduiTokenDetailsEnabled } from '../../../../../selectors/featureFlagController/sduiTokenDetails';
import { SduiOverviewSectionsContainer } from './sdui/SduiOverviewSections';
import { useTokenDetailsActionTracking } from '../../hooks/useTokenDetailsActionTracking';
import {
  TokenDetailsAction,
  type TokenDetailsRouteParams,
} from '../../constants/constants';
import {
  MARKET_INSIGHTS_MIN_TOKEN_AGE_DAYS,
  default as TokenDetailsMarketInsightsSection,
} from '../sections/TokenDetailsMarketInsightsSection';
import PerformanceSection from '../sections/PerformanceSection';
import ActivitySection, {
  TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID,
} from '../sections/ActivitySection';
import { TokenDetailsIds } from '../../testIds';

export const OVERVIEW_TAB_ACTIVITY_TEST_ID =
  TOKEN_DETAILS_ACTIVITY_SECTION_TEST_ID;

const SECTION_RULE = 'mt-6 border-t border-muted pt-6';

const OverviewSection = ({
  bordered,
  children,
  testID,
  className,
}: {
  bordered: boolean;
  children: React.ReactNode;
  testID?: string;
  className?: string;
}) => {
  const content = (
    <Box testID={testID} className={className}>
      {children}
    </Box>
  );

  if (!bordered) {
    return content;
  }

  return (
    <Box testID={TokenDetailsIds.overview.sectionRule} className={SECTION_RULE}>
      {content}
    </Box>
  );
};

export interface OverviewTabProps {
  token: TokenDetailsRouteParams;
  assetId: CaipAssetType | null;
  securityData?: TokenSecurityData | null;
  marketData?: TokenMarketData | null;
}

const OverviewTab = ({
  token,
  assetId,
  securityData,
  marketData,
}: OverviewTabProps) => {
  const tokenApiBaseUrl = useSelector(selectMemecoinTdpV1TokenApiBaseUrl);
  const currentCurrency = useSelector(selectCurrentCurrency);
  const privacyMode = useSelector(selectPrivacyMode);
  const isSduiEnabled = useSelector(selectSduiTokenDetailsEnabled);
  const { asset } = useTokenAssetDetails(assetId, tokenApiBaseUrl);
  const assetDescription = asset?.launchpadData?.description?.trim();
  const tokenDescription = token.description?.trim();
  // Hide the block when neither source has text. A blank string is not a description.
  const description = assetDescription || tokenDescription || undefined;

  const performance = useTokenPerformance({
    marketData: marketData ?? null,
  });
  const hasPerformance = [
    performance.fiveMinute,
    performance.oneHour,
    performance.fourHour,
    performance.twentyFourHour,
  ].some((value) => value !== null);

  const { balance, fiatBalance, tokenFormattedBalance } =
    useTokenBalance(token);
  const hasBalanceSection = balance != null;

  const hasBalanceValue = Boolean(balance) && balance !== '0';
  const trackActionTapped = useTokenDetailsActionTracking({
    token,
    hasBalance: hasBalanceValue,
    severity: securityData?.resultType,
  });

  return (
    <Box
      flexDirection={BoxFlexDirection.Column}
      className="pb-6 pt-5"
      testID={TokenDetailsIds.overview.container}
    >
      {description ? (
        <OverviewSection
          bordered={false}
          testID={TokenDetailsIds.overview.description}
          className="px-4"
        >
          <ContentDisplay content={description} />
        </OverviewSection>
      ) : null}

      {hasPerformance ? (
        <OverviewSection bordered={Boolean(description)} className="px-4">
          <PerformanceSection performance={performance} />
        </OverviewSection>
      ) : null}

      {(() => {
        const nativeOverviewSections = (
          <>
            {hasBalanceSection ? (
              <OverviewSection
                bordered={Boolean(description) || hasPerformance}
                testID={TokenDetailsIds.overview.balance}
              >
                <Balance
                  asset={token}
                  mainBalance={fiatBalance ?? ''}
                  secondaryBalance={tokenFormattedBalance}
                />
              </OverviewSection>
            ) : null}

            <OverviewSection
              bordered={
                Boolean(description) || hasPerformance || hasBalanceSection
              }
              testID={TokenDetailsIds.overview.tokenDetails}
              className="px-4"
            >
              <TokenDetailsSection
                asset={token}
                marketData={marketData}
                onCopyAddress={() =>
                  trackActionTapped(TokenDetailsAction.CopyTokenAddress)
                }
              />
            </OverviewSection>
          </>
        );

        if (isSduiEnabled && assetId) {
          return (
            <OverviewSection
              bordered={Boolean(description) || hasPerformance}
              className="px-4"
            >
              <SduiOverviewSectionsContainer
                assetId={assetId}
                vsCurrency={currentCurrency.toLowerCase()}
                balanceState={{
                  asset: token,
                  tokenName: token.name || token.symbol,
                  mainBalance: fiatBalance ?? '',
                  secondaryBalance: tokenFormattedBalance,
                  privacyMode,
                }}
                onCopyAddress={() =>
                  trackActionTapped(TokenDetailsAction.CopyTokenAddress)
                }
                fallback={nativeOverviewSections}
              />
            </OverviewSection>
          );
        }

        return nativeOverviewSections;
      })()}

      <TokenDetailsMarketInsightsSection
        token={token}
        assetId={assetId}
        securityData={securityData ?? null}
        pricePercentChange={performance.twentyFourHour ?? 0}
        minTokenAgeDays={MARKET_INSIGHTS_MIN_TOKEN_AGE_DAYS}
        showSectionRule
      />

      <ActivitySection token={token} showSectionRule />
    </Box>
  );
};

OverviewTab.displayName = 'OverviewTab';

export default OverviewTab;
