import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';

type VaultComponent = VaultCompositionResponse['components'][number];
export type ComponentKey = VaultComponent['component_key'];

export interface MoneyVaultCompositionChartProps {
  components: VaultCompositionResponse['components'];
  isLoading?: boolean;
  isScreenTransitionComplete?: boolean;
  animationsEnabled?: boolean;
  setScrollEnabled?: (enabled: boolean) => void;
  onInteraction?: () => void;
}

export interface VaultCompositionComponentModel {
  component: VaultComponent;
  componentKey: ComponentKey;
  allocationFraction: string;
}

export interface VaultCompositionSegment
  extends VaultCompositionComponentModel {
  startX: number;
  endX: number;
  width: number;
}

type VaultCompositionChartInvalidReason =
  | 'duplicate_component_key'
  | 'invalid_allocation_fraction'
  | 'invalid_component_data';

export type VaultCompositionChartModel =
  | {
      status: 'ready';
      components: VaultCompositionComponentModel[];
      defaultActiveKey: ComponentKey;
    }
  | { status: 'empty' }
  | { status: 'invalid'; reason: VaultCompositionChartInvalidReason };

export type VaultCompositionBarModel =
  | {
      status: 'ready';
      segments: VaultCompositionSegment[];
      width: number;
    }
  | { status: 'unmeasured' }
  | { status: 'empty' }
  | { status: 'invalid'; reason: 'infeasible_geometry' | 'invalid_data' };
