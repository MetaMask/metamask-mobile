import { PredictMarket, PredictOutcomeToken } from '../../types';

export interface PredictGameDetailsContentProps {
  market: PredictMarket;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  updatedAnnouncement?: string;
  onBetPress: (token: PredictOutcomeToken) => void;
  onClaimPress?: () => void;
  claimableAmount?: number;
  isLoading?: boolean;
  isClaimPending?: boolean;
  nonRegTimeSportsMarketTypes?: string[];
}
