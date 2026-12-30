import React from 'react';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { act, render } from '@testing-library/react-native';
import BankWithdrawNavigator from './BankWithdrawNavigator';
import { BankWithdrawRoutes, type BankWithdrawParamList } from './routes';

jest.mock('./BankWithdrawPlaceholder', () => () => null);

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

    expect(navigationRef.getRootState().routeNames).toStrictEqual(
      Object.values(BankWithdrawRoutes),
    );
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
});
