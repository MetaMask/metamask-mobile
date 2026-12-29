import { renderHook } from '@testing-library/react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useIsFocused } from '@react-navigation/native';
import { toast } from '@metamask/design-system-react-native';
import { storeArcUsageNoticeShown } from '../../../../actions/legalNotices';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { useArcUsageNoticeToast } from './useArcUsageNoticeToast';

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
  useDispatch: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(),
}));

const mockTrackEvent = jest.fn();
const mockCreateEventBuilder = jest.fn();
jest.mock('../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: mockCreateEventBuilder,
  }),
}));

const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;
const mockUseDispatch = useDispatch as jest.MockedFunction<typeof useDispatch>;
const mockUseIsFocused = useIsFocused as jest.MockedFunction<
  typeof useIsFocused
>;

function renderUseArcUsageNoticeToast({
  shouldShow,
  isFocused,
}: {
  shouldShow: boolean;
  isFocused: boolean;
}) {
  const dispatch = jest.fn();
  const built = { name: 'built' };
  const builder = {
    addProperties: jest.fn().mockReturnThis(),
    build: jest.fn(() => built),
  };
  mockCreateEventBuilder.mockReturnValue(builder);
  mockUseSelector.mockReturnValue(shouldShow);
  mockUseDispatch.mockReturnValue(dispatch);
  mockUseIsFocused.mockReturnValue(isFocused);

  renderHook(() => useArcUsageNoticeToast());
  return { dispatch, builder, built };
}

describe('useArcUsageNoticeToast', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the toast with the notice copy when focused and eligible', () => {
    renderUseArcUsageNoticeToast({
      shouldShow: true,
      isFocused: true,
    });

    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Notice',
        description:
          'Welcome to Arc! To facilitate and verify your usage of Arc chain, we may share information with the Arc team.',
      }),
    );
  });

  it('shows the toast with the spec display options when focused and eligible', () => {
    renderUseArcUsageNoticeToast({
      shouldShow: true,
      isFocused: true,
    });

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        hasNoTimeout: true,
        onClose: expect.any(Function),
      }),
    );
  });

  it('stores the shown flag when focused and eligible', () => {
    const { dispatch } = renderUseArcUsageNoticeToast({
      shouldShow: true,
      isFocused: true,
    });

    expect(dispatch).toHaveBeenCalledWith(storeArcUsageNoticeShown());
  });

  it('tracks the Viewed event with the Arc chain id when focused and eligible', () => {
    const { builder, built } = renderUseArcUsageNoticeToast({
      shouldShow: true,
      isFocused: true,
    });

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.NETWORK_USAGE_NOTICE_TOAST_VIEWED,
    );
    expect(builder.addProperties).toHaveBeenCalledWith({
      network_name: 'arc',
      chain_id_caip: 'eip155:5042',
    });
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockTrackEvent).toHaveBeenCalledWith(built);
  });

  it('tracks Interacted when the toast is closed with its close button', () => {
    const { built, builder } = renderUseArcUsageNoticeToast({
      shouldShow: true,
      isFocused: true,
    });
    mockTrackEvent.mockClear();
    mockCreateEventBuilder.mockClear();

    jest.mocked(toast).mock.calls[0][0].onClose?.();

    expect(mockCreateEventBuilder).toHaveBeenCalledWith(
      MetaMetricsEvents.NETWORK_USAGE_NOTICE_TOAST_INTERACTED,
    );
    expect(builder.addProperties).toHaveBeenCalledWith({
      network_name: 'arc',
      interaction_type: 'dismissed',
      chain_id_caip: 'eip155:5042',
    });
    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    expect(mockTrackEvent).toHaveBeenCalledWith(built);
  });

  it('does nothing when the selector is false', () => {
    const { dispatch } = renderUseArcUsageNoticeToast({
      shouldShow: false,
      isFocused: true,
    });

    expect(toast).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });

  it('does nothing while the wallet screen is not focused', () => {
    const { dispatch } = renderUseArcUsageNoticeToast({
      shouldShow: true,
      isFocused: false,
    });

    expect(toast).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });
});
