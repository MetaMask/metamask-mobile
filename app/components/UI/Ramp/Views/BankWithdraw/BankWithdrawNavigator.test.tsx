import React from 'react';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { act, render } from '@testing-library/react-native';
import BankWithdrawNavigator from './BankWithdrawNavigator';
import {
  BANK_WITHDRAW_ACCOUNT_SELECTOR,
  BANK_WITHDRAW_STATE_SELECTOR,
  BankWithdrawRoutes,
  type BankWithdrawParamList,
} from './routes';

jest.mock('./BankWithdrawPlaceholder', () => () => null);
jest.mock('./BankWithdrawAccounts', () => () => null);
jest.mock('./BankWithdrawAccountSheet', () => () => null);
jest.mock('./BankWithdrawAmount', () => () => null);
jest.mock('./BankWithdrawReview', () => () => null);
jest.mock('../Modals/OptionSelectorModal', () => () => null);
jest.mock('./BankWithdrawAddUsAccount', () => {
  const { Text } = jest.requireActual('react-native');
  return () => <Text>add US account form</Text>;
});

describe('BankWithdrawNavigator', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('opens the saved accounts when no screen is named', () => {
    const navigationRef = createNavigationContainerRef<BankWithdrawParamList>();

    render(
      <NavigationContainer ref={navigationRef}>
        <BankWithdrawNavigator />
      </NavigationContainer>,
    );

    expect(navigationRef.getCurrentRoute()?.name).toBe(
      BankWithdrawRoutes.ACCOUNTS,
    );
  });

  it('opens the saved accounts for the user’s own account when given no params', () => {
    const navigationRef = createNavigationContainerRef<BankWithdrawParamList>();

    render(
      <NavigationContainer ref={navigationRef}>
        <BankWithdrawNavigator />
      </NavigationContainer>,
    );

    expect(navigationRef.getCurrentRoute()?.params).toStrictEqual({
      recipient: 'own',
    });
  });

  it('registers every withdrawal step', () => {
    const navigationRef = createNavigationContainerRef<BankWithdrawParamList>();

    render(
      <NavigationContainer ref={navigationRef}>
        <BankWithdrawNavigator />
      </NavigationContainer>,
    );

    expect(navigationRef.getRootState().routeNames).toStrictEqual([
      ...Object.values(BankWithdrawRoutes),
      BANK_WITHDRAW_STATE_SELECTOR,
      BANK_WITHDRAW_ACCOUNT_SELECTOR,
    ]);
  });

  it('opens a step with its params', () => {
    const navigationRef = createNavigationContainerRef<BankWithdrawParamList>();

    render(
      <NavigationContainer ref={navigationRef}>
        <BankWithdrawNavigator />
      </NavigationContainer>,
    );
    act(() => {
      navigationRef.navigate(BankWithdrawRoutes.REVIEW, {
        accountId: 'account-1',
        musdAmount: '25',
      });
    });

    expect(navigationRef.getCurrentRoute()).toStrictEqual(
      expect.objectContaining({
        name: BankWithdrawRoutes.REVIEW,
        params: { accountId: 'account-1', musdAmount: '25' },
      }),
    );
  });

  it('opens the form for adding a US account', () => {
    const navigationRef = createNavigationContainerRef<BankWithdrawParamList>();

    const { getByText } = render(
      <NavigationContainer ref={navigationRef}>
        <BankWithdrawNavigator />
      </NavigationContainer>,
    );
    act(() => {
      navigationRef.navigate(BankWithdrawRoutes.ADD_US_ACCOUNT, {
        recipient: 'own',
      });
    });

    expect(getByText('add US account form')).toBeOnTheScreen();
  });
});
