import React from 'react';
import { Dimensions } from 'react-native';
import { perpsChartPortalStore } from './perpsChartPortalStore';

describe('perpsChartPortalStore', () => {
  beforeEach(() => {
    perpsChartPortalStore.reset();
  });

  it('starts parked with no chart, sized to the window', () => {
    expect(perpsChartPortalStore.get()).toEqual({
      chart: null,
      hostName: null,
      width: Dimensions.get('window').width,
      height: 0,
      extraHeight: 0,
      resolved: null,
      hasCrashed: false,
      resetEpoch: 0,
    });
  });

  it('merges partial updates and notifies subscribers', () => {
    const listener = jest.fn();
    perpsChartPortalStore.subscribe(listener);

    perpsChartPortalStore.set({ hostName: 'host-1' });
    perpsChartPortalStore.set({ extraHeight: 20 });

    expect(listener).toHaveBeenCalledTimes(2);
    expect(perpsChartPortalStore.get()).toMatchObject({
      hostName: 'host-1',
      extraHeight: 20,
    });
  });

  it('stops notifying after unsubscribe', () => {
    const listener = jest.fn();
    const unsubscribe = perpsChartPortalStore.subscribe(listener);

    unsubscribe();
    perpsChartPortalStore.set({ hostName: 'host-1' });

    expect(listener).not.toHaveBeenCalled();
  });

  it('reset drops the chart and the resolved series', () => {
    perpsChartPortalStore.set({
      chart: React.createElement('View'),
      hostName: 'host-1',
      resolved: { chartKey: 'k', seriesKey: 'BTC|15m', state: 'content' },
      hasCrashed: true,
    });

    perpsChartPortalStore.reset();

    expect(perpsChartPortalStore.get()).toMatchObject({
      chart: null,
      hostName: null,
      resolved: null,
      hasCrashed: false,
    });
  });
});
