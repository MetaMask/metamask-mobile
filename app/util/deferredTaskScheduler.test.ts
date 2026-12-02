import { deferredTaskScheduler } from './deferredTaskScheduler';

jest.unmock('./deferredTaskScheduler');

describe('deferredTaskScheduler', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('defers work until the next JavaScript turn', () => {
    const task = jest.fn();

    deferredTaskScheduler.schedule(task);

    expect(task).not.toHaveBeenCalled();

    jest.runAllTimers();

    expect(task).toHaveBeenCalledTimes(1);
  });

  it('runs tasks in scheduling order', () => {
    const calls: number[] = [];

    deferredTaskScheduler.schedule(() => calls.push(1));
    deferredTaskScheduler.schedule(() => calls.push(2));
    deferredTaskScheduler.schedule(() => calls.push(3));

    jest.runAllTimers();

    expect(calls).toStrictEqual([1, 2, 3]);
  });

  it('cancels a pending task', () => {
    const task = jest.fn();
    const handle = deferredTaskScheduler.schedule(task);

    handle.cancel();

    jest.runAllTimers();

    expect(task).not.toHaveBeenCalled();
  });

  it('supports cancelling a pending task more than once', () => {
    const task = jest.fn();
    const handle = deferredTaskScheduler.schedule(task);

    handle.cancel();
    handle.cancel();

    jest.runAllTimers();

    expect(task).not.toHaveBeenCalled();
  });

  it('supports cancelling after a task has run', () => {
    const task = jest.fn();
    const handle = deferredTaskScheduler.schedule(task);

    jest.runAllTimers();

    expect(() => handle.cancel()).not.toThrow();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('keeps task errors visible to the caller running the queue', () => {
    const error = new Error('task failed');

    deferredTaskScheduler.schedule(() => {
      throw error;
    });

    expect(() => jest.runAllTimers()).toThrow(error);
  });
});
