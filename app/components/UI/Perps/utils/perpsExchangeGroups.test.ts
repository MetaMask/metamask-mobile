import {
  groupRowsByExchange,
  PERPS_EXCHANGE_LABELS,
} from './perpsExchangeGroups';

describe('perpsExchangeGroups', () => {
  it('labels the exchanges as the design does', () => {
    expect(PERPS_EXCHANGE_LABELS).toEqual({
      hyperliquid: 'Hyperliquid',
      lighter: 'Lighter',
    });
  });

  it('groups rows by their providerId in display order', () => {
    const rows = [
      { id: 'a', providerId: 'lighter' as const },
      { id: 'b', providerId: 'hyperliquid' as const },
      { id: 'c', providerId: 'lighter' as const },
    ];

    expect(groupRowsByExchange(rows)).toEqual([
      { providerId: 'hyperliquid', items: [rows[1]] },
      { providerId: 'lighter', items: [rows[0], rows[2]] },
    ]);
  });

  it('assigns untagged rows to the fallback exchange', () => {
    const rows = [{ id: 'a' }, { id: 'b', providerId: 'lighter' as const }];

    expect(groupRowsByExchange(rows)).toEqual([
      { providerId: 'hyperliquid', items: [rows[0]] },
      { providerId: 'lighter', items: [rows[1]] },
    ]);
    expect(groupRowsByExchange(rows, 'lighter')).toEqual([
      { providerId: 'lighter', items: [rows[0], rows[1]] },
    ]);
  });

  it('returns no groups for an empty list', () => {
    expect(groupRowsByExchange([])).toEqual([]);
  });
});
