import { getDefaultPackPartnerState } from './state';

describe('getDefaultPackPartnerState', () => {
  it('creates a new empty operation journal on each call', () => {
    const state = getDefaultPackPartnerState();

    expect(state).toStrictEqual({ operations: {}, sales: {} });
    expect(state).not.toBe(getDefaultPackPartnerState());
  });
});
