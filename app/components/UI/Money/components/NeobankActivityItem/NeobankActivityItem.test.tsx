import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import Routes from '../../../../../constants/navigation/Routes';
import type { NeobankBankTransferActivity } from '../../types/moneyActivity';
import { selectMoneyEnableActivityDetailsFlag } from '../../selectors/featureFlags';
import NeobankActivityItem from './NeobankActivityItem';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

jest.mock('../../selectors/featureFlags', () => ({
  selectMoneyEnableActivityDetailsFlag: jest.fn(() => true),
}));

jest.mock('../MoneyActivityItem/ActivityRowView', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({
      id,
      display,
      onPress,
    }: {
      id: string;
      display: { label: string; status: string };
      onPress?: (id: string) => void;
    }) => (
      <Pressable
        testID={`neobank-row-${id}`}
        onPress={onPress ? () => onPress(id) : undefined}
      >
        <Text testID="neobank-row-label">{display.label}</Text>
      </Pressable>
    ),
  };
});

const mockSelectActivityDetailsEnabled = jest.mocked(
  selectMoneyEnableActivityDetailsFlag,
);

const buildActivity = (status: string): NeobankBankTransferActivity => ({
  id: 'neo-1',
  autorampId: 'ar-1',
  status,
  time: Date.parse('2026-10-14T00:12:00.000Z'),
  destinationAmount: '15',
});

describe('NeobankActivityItem', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectActivityDetailsEnabled.mockReturnValue(true);
  });

  it('shows Below minimum and does not navigate on press for RejectedMinAmount', () => {
    const activity = buildActivity('RejectedMinAmount');
    const { getByTestId } = render(<NeobankActivityItem activity={activity} />);

    expect(getByTestId('neobank-row-label')).toHaveTextContent('Below minimum');

    fireEvent.press(getByTestId('neobank-row-neo-1'));

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it.each(['Failed', 'RejectedAml', 'RejectedFraud'])(
    'shows Deposit failed and navigates to details on press for %s',
    (status) => {
      const activity = buildActivity(status);
      const { getByTestId } = render(
        <NeobankActivityItem activity={activity} />,
      );

      expect(getByTestId('neobank-row-label')).toHaveTextContent(
        'Deposit failed',
      );

      fireEvent.press(getByTestId('neobank-row-neo-1'));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.MONEY.CARD_TRANSACTION_DETAILS,
        { neobankActivity: activity },
      );
    },
  );

  it('does not navigate when activity details flag is disabled', () => {
    mockSelectActivityDetailsEnabled.mockReturnValue(false);
    const activity = buildActivity('Failed');
    const { getByTestId } = render(<NeobankActivityItem activity={activity} />);

    fireEvent.press(getByTestId('neobank-row-neo-1'));

    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
