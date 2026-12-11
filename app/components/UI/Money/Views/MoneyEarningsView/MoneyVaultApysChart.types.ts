import type { ApyDirection } from '@metamask/money-account-api-data-service';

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
  selectedRangeApyChangeDirection?: ApyDirection | null;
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
