import { yieldForWebViewCallback } from './yieldForWebViewCallback';

interface ScheduledTimer {
  delay: number;
  callback: () => void;
  cleared: boolean;
}

describe('yieldForWebViewCallback', () => {
  let scheduled: ScheduledTimer[];
  let nextTimerId: number;

  beforeEach(() => {
    scheduled = [];
    nextTimerId = 0;
    jest.spyOn(global, 'setTimeout').mockImplementation((callback, delay) => {
      const entry: ScheduledTimer = {
        delay: typeof delay === 'number' ? delay : 0,
        callback: () => {
          if (typeof callback === 'function') {
            callback();
          }
        },
        cleared: false,
      };
      scheduled.push(entry);
      nextTimerId += 1;
      return nextTimerId as unknown as ReturnType<typeof setTimeout>;
    });
    jest.spyOn(global, 'clearTimeout').mockImplementation((id) => {
      const entry = scheduled[Number(id) - 1];
      if (entry) {
        entry.cleared = true;
      }
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const runTimer = (delay: number): void => {
    const entry = scheduled.find((timer) => timer.delay === delay);
    if (!entry || entry.cleared) {
      return;
    }
    entry.callback();
  };

  it('stays pending until the macrotask and resolves once', async () => {
    let settled = false;
    const pending = yieldForWebViewCallback(500).then(() => {
      settled = true;
    });

    expect(settled).toBe(false);
    expect(scheduled.map((timer) => timer.delay)).toEqual([0, 500]);

    runTimer(0);
    await pending;

    expect(settled).toBe(true);
    expect(scheduled.find((timer) => timer.delay === 500)?.cleared).toBe(true);

    runTimer(500);
    expect(settled).toBe(true);
  });

  it('resolves once from the bound and cancels the macrotask', async () => {
    let settledCount = 0;
    const pending = yieldForWebViewCallback(300).then(() => {
      settledCount += 1;
    });

    expect(settledCount).toBe(0);

    runTimer(300);
    await pending;

    expect(settledCount).toBe(1);
    expect(scheduled.find((timer) => timer.delay === 0)?.cleared).toBe(true);

    runTimer(0);
    expect(settledCount).toBe(1);
  });
});
