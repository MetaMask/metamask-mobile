import { useCallback, useEffect, useRef, useState } from 'react';

/** One step of the exit, collapse, and enter sequence. */
export const REMOVAL_STEP_MS = 200;

export type RemovalPhase =
  | { type: 'idle' }
  | { type: 'exit'; id: string }
  | { type: 'slide'; id: string }
  | { type: 'enter'; id: string };

export type RemovalSlotMode = 'steady' | 'exit' | 'slide' | 'enter';

const sameIds = <Item extends { id: string }>(
  left: readonly Item[],
  right: readonly Item[],
): boolean =>
  left.length === right.length &&
  left.every((item, index) => item.id === right[index]?.id);

/**
 * The rows that stay keep their order as a prefix of the target. Extras on
 * the target are replacements at the end. A restored row in the middle is
 * not this shape, and the list snaps instead of animating.
 */
const isOrderedRemoval = <Item extends { id: string }>(
  current: readonly Item[],
  target: readonly Item[],
): boolean => {
  const targetIds = new Set(target.map((item) => item.id));
  const kept = current.filter((item) => targetIds.has(item.id));
  return kept.every((item, index) => target[index]?.id === item.id);
};

export interface OrderedRemovalMotion<Item> {
  displayed: readonly Item[];
  phase: RemovalPhase;
  finishPhase: () => void;
}

/**
 * Plays a single ordered removal: the leaving row exits, the gap closes,
 * then a replacement at the end enters. `snap` jumps straight to `target`.
 */
export const useOrderedRemovalMotion = <Item extends { id: string }>(
  target: readonly Item[],
  snap: boolean,
  sameItem: (left: Item, right: Item) => boolean = () => true,
): OrderedRemovalMotion<Item> => {
  const [displayed, setDisplayed] = useState(target);
  const [phase, setPhase] = useState<RemovalPhase>({ type: 'idle' });
  const targetRef = useRef(target);
  const displayedRef = useRef(displayed);
  const phaseRef = useRef(phase);
  targetRef.current = target;
  displayedRef.current = displayed;
  phaseRef.current = phase;

  const sameItems =
    sameIds(displayed, target) &&
    displayed.every((item, index) => {
      const next = target[index];
      return next !== undefined && sameItem(item, next);
    });

  if (
    phase.type === 'idle' &&
    (snap || sameIds(displayed, target)) &&
    !sameItems
  ) {
    setDisplayed(target);
  }

  const finishPhase = useCallback(() => {
    const current = phaseRef.current;
    const nextTarget = targetRef.current;
    if (current.type === 'exit') {
      setPhase({ type: 'slide', id: current.id });
      return;
    }
    if (current.type === 'slide') {
      const without = displayedRef.current.filter(
        (item) => item.id !== current.id,
      );
      const nextNew = nextTarget.find(
        (item) => !without.some((kept) => kept.id === item.id),
      );
      if (nextNew) {
        setDisplayed([...without, nextNew]);
        setPhase({ type: 'enter', id: nextNew.id });
      } else {
        setDisplayed(without);
        setPhase({ type: 'idle' });
      }
      return;
    }
    if (current.type === 'enter') {
      setPhase({ type: 'idle' });
    }
  }, []);

  useEffect(() => {
    if (phase.type === 'idle') {
      return;
    }
    const interrupted =
      snap ||
      (phase.type === 'enter'
        ? !target.some((item) => item.id === phase.id)
        : target.some((item) => item.id === phase.id));
    if (interrupted) {
      setPhase({ type: 'idle' });
      setDisplayed(target);
    }
  }, [phase, snap, target]);

  useEffect(() => {
    if (phase.type !== 'idle' || snap) {
      return;
    }
    if (sameIds(displayed, target)) {
      return;
    }
    if (!isOrderedRemoval(displayed, target)) {
      setDisplayed(target);
      return;
    }
    const leaving = displayed.find(
      (item) => !target.some((next) => next.id === item.id),
    );
    if (!leaving) {
      setDisplayed(target);
      return;
    }
    setPhase({ type: 'exit', id: leaving.id });
  }, [displayed, phase, snap, target]);

  return { displayed, phase, finishPhase };
};
