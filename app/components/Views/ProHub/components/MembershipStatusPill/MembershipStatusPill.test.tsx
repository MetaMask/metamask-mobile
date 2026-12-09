import React from 'react';
import { render } from '@testing-library/react-native';
import { SUBSCRIPTION_STATUSES } from '@metamask/subscription-controller';
import { mockTheme } from '../../../../../util/theme';
import { strings } from '../../../../../../locales/i18n';
import { ProHubTestIds } from '../../ProHub.testIds';
import MembershipStatusPill from './MembershipStatusPill';
import {
  getMembershipBannerModel,
  MembershipStatusKind,
  type MembershipBannerModel,
} from '../MembershipBanner/MembershipBanner.utils';

jest.mock(
  '../../../../../component-library/components-temp/CapsuleGlass',
  () => {
    const { View } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({
        children,
        testID,
      }: {
        children: React.ReactNode;
        testID?: string;
      }) => <View testID={testID}>{children}</View>,
    };
  },
);

jest.mock('./StatusDot', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ color, testID }: { color: string; testID?: string }) => (
      <View testID={testID} accessibilityHint={color} />
    ),
  };
});

const createModel = (
  status: Parameters<typeof getMembershipBannerModel>[0] extends infer S
    ? S extends { status: infer T }
      ? T
      : never
    : never,
): MembershipBannerModel =>
  getMembershipBannerModel({
    id: 'sub-plus',
    status,
    products: [],
  } as unknown as Parameters<typeof getMembershipBannerModel>[0]);

describe('MembershipStatusPill', () => {
  it('shows Active with a green dot for an active membership', () => {
    const model = createModel(SUBSCRIPTION_STATUSES.active);

    const { getByTestId } = render(
      <MembershipStatusPill model={model} isGlass={false} />,
    );

    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_LABEL),
    ).toHaveTextContent(strings('pro_hub.membership_status.active'));
    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_DOT).props.accessibilityHint,
    ).toBe(mockTheme.colors.success.default);
  });

  it('shows Active with a green dot for a free trial membership', () => {
    const model: MembershipBannerModel = {
      statusKind: MembershipStatusKind.FreeTrial,
      statusKey: 'pro_hub.membership_status.free_trial',
    };

    const { getByTestId } = render(
      <MembershipStatusPill model={model} isGlass={false} />,
    );

    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_LABEL),
    ).toHaveTextContent(strings('pro_hub.membership_status.active'));
    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_DOT).props.accessibilityHint,
    ).toBe(mockTheme.colors.success.default);
  });

  it('shows Active with a green dot for a period-end cancellation that can still be resumed', () => {
    const model = getMembershipBannerModel({
      id: 'sub-plus',
      status: SUBSCRIPTION_STATUSES.active,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: '2999-01-01T00:00:00.000Z',
      products: [],
    } as unknown as Parameters<typeof getMembershipBannerModel>[0]);

    const { getByTestId } = render(
      <MembershipStatusPill model={model} isGlass={false} />,
    );

    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_LABEL),
    ).toHaveTextContent(strings('pro_hub.membership_status.active'));
    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_DOT).props.accessibilityHint,
    ).toBe(mockTheme.colors.success.default);
  });

  it('shows Deactivated with a red dot for an ended cancellation', () => {
    const model = createModel(SUBSCRIPTION_STATUSES.canceled);

    const { getByTestId } = render(
      <MembershipStatusPill model={model} isGlass={false} />,
    );

    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_LABEL),
    ).toHaveTextContent(strings('pro_hub.membership_status.deactivated'));
    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_DOT).props.accessibilityHint,
    ).toBe(mockTheme.colors.error.default);
  });

  it('shows Deactivated with a red dot for a past due plan', () => {
    const model = createModel(SUBSCRIPTION_STATUSES.pastDue);

    const { getByTestId } = render(
      <MembershipStatusPill model={model} isGlass={false} />,
    );

    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_LABEL),
    ).toHaveTextContent(strings('pro_hub.membership_status.deactivated'));
    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_DOT).props.accessibilityHint,
    ).toBe(mockTheme.colors.error.default);
  });

  it('shows Deactivated with a red dot when the status is unavailable', () => {
    const model = getMembershipBannerModel(undefined);

    const { getByTestId } = render(
      <MembershipStatusPill model={model} isGlass={false} />,
    );

    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_LABEL),
    ).toHaveTextContent(strings('pro_hub.membership_status.deactivated'));
    expect(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_DOT).props.accessibilityHint,
    ).toBe(mockTheme.colors.error.default);
  });

  it('renders inside the glass capsule when the header is glass', () => {
    const model = createModel(SUBSCRIPTION_STATUSES.active);

    const { getByTestId } = render(
      <MembershipStatusPill model={model} isGlass />,
    );

    expect(getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_PILL)).toContainElement(
      getByTestId(ProHubTestIds.MEMBERSHIP_STATUS_LABEL),
    );
  });
});
