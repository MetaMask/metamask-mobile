import React from 'react';
import { FlatList } from 'react-native';
import { render, screen, within } from '@testing-library/react-native';
import { Text } from '@metamask/design-system-react-native';
import { MarketList } from './MarketList';
import { MarketListTestIds } from './MarketList.testIds';

describe('MarketList', () => {
  it('forwards optional rendering limits without truncating the supplied rows', () => {
    const data = Array.from({ length: 30 }, (_, id) => ({ id: `${id}` }));
    const view = render(
      <MarketList
        data={data}
        keyExtractor={(item) => item.id}
        renderItem={(item) => <Text>{item.id}</Text>}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={5}
      />,
    );

    expect(view.UNSAFE_getByType(FlatList).props).toEqual(
      expect.objectContaining({
        data,
        initialNumToRender: 6,
        maxToRenderPerBatch: 6,
        windowSize: 5,
      }),
    );
  });

  it('renders mixed card variants in the supplied item order', () => {
    const items = [
      { id: 'standard', label: 'Standard' },
      { id: 'future', label: 'Future variant' },
    ];

    render(
      <MarketList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={(item) => (
          <Text
            testID={item.id === 'standard' ? 'standard-card' : 'future-card'}
          >
            {item.label}
          </Text>
        )}
      />,
    );

    const list = within(screen.getByTestId(MarketListTestIds.ROOT));
    const children = list.getAllByText(/Standard|Future variant/);

    expect(children[0]).toHaveTextContent('Standard');
    expect(children[1]).toHaveTextContent('Future variant');
  });

  it('spaces every pair of rows by default', () => {
    render(
      <MarketList
        data={['a', 'b', 'c']}
        keyExtractor={(item) => item}
        renderItem={(item) => <Text>{item}</Text>}
      />,
    );

    expect(screen.getAllByTestId(MarketListTestIds.SEPARATOR)).toHaveLength(2);
  });

  it('skips the gap between rows the caller keeps flush', () => {
    const isSeparated = jest.fn(
      (leading: string, trailing: string) =>
        !(leading === 'a' && trailing === 'b'),
    );
    render(
      <MarketList
        data={['a', 'b', 'c']}
        keyExtractor={(item) => item}
        renderItem={(item) => <Text>{item}</Text>}
        isSeparated={isSeparated}
      />,
    );

    expect(screen.getAllByTestId(MarketListTestIds.SEPARATOR)).toHaveLength(1);
    expect(isSeparated).toHaveBeenCalledWith('a', 'b');
    expect(isSeparated).toHaveBeenCalledWith('b', 'c');
  });

  it('keeps ItemSeparatorComponent identity stable across data updates with unchanged separator placement', () => {
    interface Row {
      id: string;
      flush: boolean;
      price: number;
    }
    const isSeparated = (leading: Row, trailing: Row) =>
      !(leading.flush && trailing.flush);
    const initialData: Row[] = [
      { id: '1', flush: true, price: 40 },
      { id: '2', flush: true, price: 60 },
      { id: '3', flush: false, price: 50 },
    ];
    const view = render(
      <MarketList
        data={initialData}
        keyExtractor={(item) => item.id}
        renderItem={(item) => <Text>{item.price}</Text>}
        isSeparated={isSeparated}
      />,
    );
    const initialSeparator =
      view.UNSAFE_getByType(FlatList).props.ItemSeparatorComponent;

    view.rerender(
      <MarketList
        data={[
          initialData[0],
          { ...initialData[1], price: 65 },
          initialData[2],
        ]}
        keyExtractor={(item) => item.id}
        renderItem={(item) => <Text>{item.price}</Text>}
        isSeparated={isSeparated}
      />,
    );

    expect(view.UNSAFE_getByType(FlatList).props.ItemSeparatorComponent).toBe(
      initialSeparator,
    );
    expect(screen.getAllByTestId(MarketListTestIds.SEPARATOR)).toHaveLength(1);
  });

  it('updates rendered separators when data changes separator placement', () => {
    interface Row {
      id: string;
      flush: boolean;
    }
    const isSeparated = (leading: Row, trailing: Row) =>
      !(leading.flush && trailing.flush);
    const view = render(
      <MarketList
        data={[
          { id: '1', flush: true },
          { id: '2', flush: true },
          { id: '3', flush: false },
        ]}
        keyExtractor={(item) => item.id}
        renderItem={(item) => <Text>{item.id}</Text>}
        isSeparated={isSeparated}
      />,
    );
    expect(screen.getAllByTestId(MarketListTestIds.SEPARATOR)).toHaveLength(1);

    view.rerender(
      <MarketList
        data={[
          { id: '1', flush: true },
          { id: '2', flush: false },
          { id: '3', flush: false },
        ]}
        keyExtractor={(item) => item.id}
        renderItem={(item) => <Text>{item.id}</Text>}
        isSeparated={isSeparated}
      />,
    );

    expect(screen.getAllByTestId(MarketListTestIds.SEPARATOR)).toHaveLength(2);
  });

  it('uses a caller-supplied test ID', () => {
    render(
      <MarketList
        testID="custom-market-list"
        data={[{ id: 'market-1', label: 'Market' }]}
        keyExtractor={(item) => item.id}
        renderItem={(item) => <Text>{item.label}</Text>}
      />,
    );

    expect(screen.getByTestId('custom-market-list')).toBeOnTheScreen();
  });

  it('renders the list header above Market rows', () => {
    render(
      <MarketList
        data={[{ id: 'market-1', label: 'Market' }]}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={<Text testID="list-header">Predict</Text>}
        renderItem={(item) => <Text>{item.label}</Text>}
      />,
    );

    const list = within(screen.getByTestId(MarketListTestIds.ROOT));
    const items = list.getAllByText(/Predict|Market/);

    expect(items[0]).toHaveTextContent('Predict');
    expect(items[1]).toHaveTextContent('Market');
  });
});
