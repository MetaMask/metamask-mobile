import {
  PERPS_EVENT_PROPERTY,
  type Position,
} from '@metamask/perps-controller';
import {
  getCrossMarginSummaryProperties,
  getMarginTypeNotionalProperties,
} from './crossMarginAnalytics';

const createPosition = (
  type: 'cross' | 'isolated',
  positionValue: string,
): Position =>
  ({ symbol: 'BTC', positionValue, leverage: { type, value: 10 } }) as Position;

describe('getCrossMarginSummaryProperties', () => {
  it('maps the account ratio and leverage', () => {
    // Act
    const properties = getCrossMarginSummaryProperties({
      accountRatio: 0.42,
      accountLeverage: 3.5,
    });

    // Assert
    expect(properties).toStrictEqual({
      [PERPS_EVENT_PROPERTY.MARGIN_RATIO]: 0.42,
      [PERPS_EVENT_PROPERTY.ACCOUNT_LEVERAGE]: 3.5,
    });
  });

  it('leaves out values the summary cannot compute', () => {
    // Act
    const properties = getCrossMarginSummaryProperties({
      accountRatio: undefined,
      accountLeverage: undefined,
    });

    // Assert
    expect(properties).toStrictEqual({});
  });
});

describe('getMarginTypeNotionalProperties', () => {
  it('sums notional separately for cross and isolated positions', () => {
    // Arrange
    const positions = [
      createPosition('cross', '1000'),
      createPosition('cross', '250.5'),
      createPosition('isolated', '400'),
    ];

    // Act
    const properties = getMarginTypeNotionalProperties(positions);

    // Assert
    expect(properties).toStrictEqual({
      [PERPS_EVENT_PROPERTY.CROSS_NOTIONAL_USD]: 1250.5,
      [PERPS_EVENT_PROPERTY.ISOLATED_NOTIONAL_USD]: 400,
    });
  });

  it('skips a position without a numeric value', () => {
    // Arrange
    const positions = [
      createPosition('cross', 'n/a'),
      createPosition('isolated', '100'),
    ];

    // Act
    const properties = getMarginTypeNotionalProperties(positions);

    // Assert
    expect(properties).toStrictEqual({
      [PERPS_EVENT_PROPERTY.CROSS_NOTIONAL_USD]: 0,
      [PERPS_EVENT_PROPERTY.ISOLATED_NOTIONAL_USD]: 100,
    });
  });
});
