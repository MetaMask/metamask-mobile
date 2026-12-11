import { act, renderHook } from '@testing-library/react-native';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import { MetaMetricsEvents } from '../../../../../../../core/Analytics';
import { selectHasConfirmedCrossMargin } from '../../../../selectors/crossMarginConfirmation';
import { selectPerpsSelectedAccountAddress } from '../../../../selectors/selectedAccountAddress';
import { usePerpsProCrossMarginConfirm } from './usePerpsProCrossMarginConfirm';

const ACCOUNT_A = '0xaaa';
const ACCOUNT_B = '0xbbb';

const mockDispatch = jest.fn();
const mockSelectorValues = new Map<unknown, unknown>();

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector: unknown) => mockSelectorValues.get(selector),
}));

const mockTrack = jest.fn();
jest.mock('../../../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: mockTrack }),
}));

const setSelectedAccount = (address: string | undefined) =>
  mockSelectorValues.set(selectPerpsSelectedAccountAddress, address);

const renderConfirmHook = () => {
  const onMarginModeSelect = jest.fn();
  const hook = renderHook(() =>
    usePerpsProCrossMarginConfirm({
      marginMode: 'isolated',
      onMarginModeSelect,
      symbol: 'BTC',
    }),
  );
  return { ...hook, onMarginModeSelect };
};

/** Pick Cross in the margin mode sheet, then let that sheet finish closing. */
const requestCross = (
  result: ReturnType<typeof renderConfirmHook>['result'],
) => {
  act(() => result.current.onMarginModeSelect('cross'));
  act(() => result.current.onMarginModeSheetClosed());
};

describe('usePerpsProCrossMarginConfirm', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockTrack.mockClear();
    mockSelectorValues.clear();
    mockSelectorValues.set(selectHasConfirmedCrossMargin, false);
    setSelectedAccount(ACCOUNT_A);
  });

  // The view tests cover the confirm journey. These cases need the margin mode
  // sheet to stay open across an account switch, or no selected account,
  // which the view test environment cannot produce.
  it('drops a pending Cross request when the account changes before the sheet closes', () => {
    const { result, rerender, onMarginModeSelect } = renderConfirmHook();
    act(() => result.current.onMarginModeSelect('cross'));

    setSelectedAccount(ACCOUNT_B);
    rerender({});
    act(() => result.current.onMarginModeSheetClosed());

    expect(result.current.isCrossConfirmVisible).toBe(false);
    expect(onMarginModeSelect).not.toHaveBeenCalled();
  });

  it('selects Cross without storing a confirmation when no account is selected', () => {
    setSelectedAccount(undefined);
    const { result, onMarginModeSelect } = renderConfirmHook();
    requestCross(result);

    act(() => result.current.confirmCrossMargin());

    expect(mockDispatch).not.toHaveBeenCalled();
    expect(onMarginModeSelect).toHaveBeenCalledWith('cross');
  });

  it('tracks the first-time confirmation as shown, then as accepted', () => {
    const { result } = renderConfirmHook();

    requestCross(result);
    act(() => result.current.confirmCrossMargin());

    expect(mockTrack).toHaveBeenNthCalledWith(
      1,
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE
            .CROSS_FIRST_TIME_CONFIRMATION_SHOWN,
        [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
      },
    );
    expect(mockTrack).toHaveBeenNthCalledWith(
      2,
      MetaMetricsEvents.PERPS_UI_INTERACTION,
      {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE
            .CROSS_FIRST_TIME_CONFIRMATION_ACCEPTED,
        [PERPS_EVENT_PROPERTY.ASSET]: 'BTC',
      },
    );
  });

  it('does not track an acceptance when the confirmation is dismissed', () => {
    const { result } = renderConfirmHook();

    requestCross(result);
    act(() => result.current.closeCrossConfirm());

    expect(mockTrack).toHaveBeenCalledTimes(1);
  });
});
