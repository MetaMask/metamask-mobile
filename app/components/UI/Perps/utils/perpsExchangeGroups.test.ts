import { groupRowsByExchange } from './perpsExchangeGroups';

describe('perpsExchangeGroups', () => {
  it('groups rows by their providerId in the order the rows arrive', () => {
    const rows = [
      { id: 'a', providerId: 'lighter' as const },
      { id: 'b', providerId: 'hyperliquid' as const },
      { id: 'c', providerId: 'lighter' as const },
    ];

    expect(groupRowsByExchange(rows)).toEqual([
      { providerId: 'lighter', items: [rows[0], rows[2]] },
      { providerId: 'hyperliquid', items: [rows[1]] },
    ]);
  });

  it('assigns untagged rows to the fallback exchange', () => {
    const rows = [{ id: 'a' }, { id: 'b', providerId: 'lighter' as const }];

    expect(groupRowsByExchange(rows)).toEqual([
      { providerId: 'lighter', items: [rows[1]] },
    ]);
    expect(groupRowsByExchange(rows, 'lighter')).toEqual([
      {
        providerId: 'lighter',
        items: [{ ...rows[0], providerId: 'lighter' }, rows[1]],
      },
    ]);
  });

  it('returns no groups for an empty list', () => {
    expect(groupRowsByExchange([])).toEqual([]);
  });
});
