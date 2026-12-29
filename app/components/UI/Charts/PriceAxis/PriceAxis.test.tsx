import React from 'react';
import { render, screen } from '@testing-library/react-native';
import Svg from 'react-native-svg';
import PriceAxis, {
  getPriceAxisWidth,
  PRICE_AXIS_EDGE_INSET,
  PriceAxisSelectorsIDs,
  type PriceAxisLevel,
} from './PriceAxis';

const LEVELS: PriceAxisLevel[] = [
  { value: 100, label: '$100.00' },
  { value: 110, label: '$110.00' },
  { value: 120, label: '$120.00' },
];

const toY = (value: number): number => 200 - value;

const renderAxis = (
  props: Partial<React.ComponentProps<typeof PriceAxis>>,
): ReturnType<typeof render> =>
  render(
    <Svg width={300} height={200}>
      <PriceAxis levels={LEVELS} y={toY} width={300} {...props} />
    </Svg>,
  );

/** SVG text lands in a nested TSpan's `content` prop, so `getByText` cannot see it. */
const renderedLabels = (): string[] =>
  screen
    .getByTestId(PriceAxisSelectorsIDs.CONTAINER)
    .findAll(
      (node) =>
        typeof node.type === 'string' && typeof node.props.content === 'string',
    )
    .map((node) => node.props.content);

describe('PriceAxis', () => {
  it('renders a label for each tick', () => {
    renderAxis({});

    expect(renderedLabels()).toEqual(['$100.00', '$110.00', '$120.00']);
  });

  it('places each label at its tick value', () => {
    renderAxis({});

    const label = screen.getByTestId(PriceAxisSelectorsIDs.label(1));

    expect(Number(label.props.y)).toBeGreaterThan(toY(110));
    expect(Number(label.props.y)).toBeLessThan(toY(100));
  });

  it('drops a label that repeats the one below it', () => {
    renderAxis({
      levels: [
        { value: 1, label: '$1.00' },
        { value: 1.001, label: '$1.00' },
        { value: 1.01, label: '$1.01' },
      ],
    });

    expect(renderedLabels()).toEqual(['$1.00', '$1.01']);
  });

  it('draws a grid line only for labels that are shown', () => {
    renderAxis({
      levels: [
        { value: 1, label: '$1' },
        { value: 1.001, label: '$1' },
        { value: 1.01, label: '$1.01' },
      ],
    });

    expect(
      screen.getByTestId(PriceAxisSelectorsIDs.gridLine(0)),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PriceAxisSelectorsIDs.gridLine(1)),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByTestId(PriceAxisSelectorsIDs.gridLine(2)),
    ).toBeOnTheScreen();
  });

  it('ends each grid line before the label column', () => {
    renderAxis({});

    const gridLine = screen.getByTestId(PriceAxisSelectorsIDs.gridLine(0));

    expect(Number(gridLine.props.x2)).toBeLessThan(
      300 - getPriceAxisWidth(LEVELS),
    );
  });

  it('renders nothing before the chart provides a scale', () => {
    renderAxis({ y: undefined });

    expect(
      screen.queryByTestId(PriceAxisSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('renders nothing without levels', () => {
    renderAxis({ levels: [] });

    expect(
      screen.queryByTestId(PriceAxisSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
  });
});

describe('getPriceAxisWidth', () => {
  it('returns zero without levels', () => {
    const result = getPriceAxisWidth([]);

    expect(result).toBe(0);
  });

  it('grows with the longest label', () => {
    const short = getPriceAxisWidth([{ value: 1, label: '$1' }]);

    const long = getPriceAxisWidth([
      { value: 1, label: '$1' },
      { value: 67123.45, label: '$67,123.45' },
    ]);

    expect(long).toBeGreaterThan(short);
    expect(short).toBeGreaterThan(PRICE_AXIS_EDGE_INSET);
  });
});
