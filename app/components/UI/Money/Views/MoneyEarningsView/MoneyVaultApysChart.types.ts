import type {
  VaultApyHistoryDailyPoint,
  VaultApyHistoryDirection,
  VaultApyHistoryResponse,
} from '../../types/moneyHistoricalVaultApys';

export type MoneyVaultApysChartRange = '1W' | '1M' | '3M' | '6M' | 'All';

export interface MoneyVaultApysChartPoint {
  timestamp: string;
  apyPercent: number;
}

export interface MoneyVaultApysDateRange {
  start: string;
  end: string;
}

export interface MoneyVaultApysChartModel {
  points: MoneyVaultApysChartPoint[];
  minApyPercent: number;
  maxApyPercent: number;
  currentApyPercent?: number;
  currentApyChangePercent?: number;
  currentApyDateRange?: MoneyVaultApysDateRange;
  selectedRangeApyChangePercent?: number;
  selectedRangeApyChangeDirection?: VaultApyHistoryDirection | null;
  selectedRangeApyDateRange?: MoneyVaultApysDateRange;
}

export interface MoneyVaultApysChartCoordinate
  extends MoneyVaultApysChartPoint {
  x: number;
  y: number;
}

export interface MoneyVaultApysChartGeometry {
  coordinates: MoneyVaultApysChartCoordinate[];
  minApyPercent: number;
  maxApyPercent: number;
}

export type MoneyVaultApysChartResponse = VaultApyHistoryResponse | undefined;

export type MoneyVaultApysDailyPoint = VaultApyHistoryDailyPoint;
