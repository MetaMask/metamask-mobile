import {
  getNextModifyRouteStatus,
  type ModifyRouteEvent,
  type ModifyRouteStatus,
} from './usePerpsModifyRouteLifecycle';

describe('getNextModifyRouteStatus', () => {
  it.each<[ModifyRouteStatus, ModifyRouteEvent, ModifyRouteStatus]>([
    ['idle', { type: 'actionStarted' }, 'preparing'],
    ['idle', { type: 'dismissed' }, 'left'],
    ['preparing', { type: 'dismissed' }, 'preparingDismissed'],
    ['preparing', { type: 'orderSettled', opened: false }, 'idle'],
    ['preparing', { type: 'orderSettled', opened: true }, 'preparing'],
    ['preparing', { type: 'blurred' }, 'covered'],
    ['preparingDismissed', { type: 'orderSettled', opened: false }, 'left'],
    [
      'preparingDismissed',
      { type: 'orderSettled', opened: true },
      'preparingDismissed',
    ],
    ['preparingDismissed', { type: 'blurred' }, 'covered'],
    ['covered', { type: 'focused' }, 'left'],
  ])('moves from %s on %o to %s', (status, event, expected) => {
    expect(getNextModifyRouteStatus(status, event)).toBe(expected);
  });

  it.each<[ModifyRouteStatus, ModifyRouteEvent]>([
    ['idle', { type: 'blurred' }],
    ['idle', { type: 'focused' }],
    ['idle', { type: 'orderSettled', opened: false }],
    ['preparing', { type: 'actionStarted' }],
    ['preparing', { type: 'focused' }],
    ['preparingDismissed', { type: 'dismissed' }],
    ['covered', { type: 'dismissed' }],
    ['covered', { type: 'actionStarted' }],
    ['covered', { type: 'blurred' }],
  ])('stays %s on %o', (status, event) => {
    expect(getNextModifyRouteStatus(status, event)).toBe(status);
  });

  it.each<ModifyRouteEvent>([
    { type: 'actionStarted' },
    { type: 'dismissed' },
    { type: 'orderSettled', opened: false },
    { type: 'blurred' },
    { type: 'focused' },
  ])('never leaves the final status on %o', (event) => {
    expect(getNextModifyRouteStatus('left', event)).toBe('left');
  });
});
