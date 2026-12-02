export interface DeferredTaskHandle {
  cancel: () => void;
}

/** Schedules work on the next JavaScript event-loop turn. */
export const deferredTaskScheduler = {
  /** Returns a handle that cancels a task that has not started. */
  schedule(task: () => void): DeferredTaskHandle {
    let immediateHandle: ReturnType<typeof setImmediate> | undefined;

    immediateHandle = setImmediate(() => {
      immediateHandle = undefined;
      task();
    });

    return {
      cancel: () => {
        if (immediateHandle === undefined) {
          return;
        }

        clearImmediate(immediateHandle);
        immediateHandle = undefined;
      },
    };
  },
};
