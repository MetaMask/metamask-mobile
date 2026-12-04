import { moneyAccountMigration } from './moneyAccountMigration';
import { moneyMfaStore } from './moneyMfaStore';
import { moneyMfaHomePromptSession } from './moneyMfaHomePromptSession';
import { moneyAccountRestore } from './moneyAccountRestore';
import { moneyRecoveryRegistration } from './moneyRecoveryRegistration';

export const clearMoneyMfaDeviceState = async (): Promise<void> => {
  moneyMfaHomePromptSession.reset();
  moneyAccountRestore.reset();
  await Promise.all([
    moneyMfaStore.clear(),
    moneyAccountMigration.clear(),
    moneyRecoveryRegistration.clear(),
  ]);
};
