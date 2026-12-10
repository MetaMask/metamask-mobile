import {
  clearPendingReactionResume,
  registerReactionOpener,
  resumePendingReaction,
  setPendingReactionResume,
  takePendingReactionResume,
} from './reactionResume';

describe('reactionResume', () => {
  afterEach(() => {
    clearPendingReactionResume();
  });

  describe('takePendingReactionResume', () => {
    it('returns true for the pending post and clears it', () => {
      // Arrange
      setPendingReactionResume('post-1');

      // Act
      const first = takePendingReactionResume('post-1');
      const second = takePendingReactionResume('post-1');

      // Assert
      expect(first).toBe(true);
      expect(second).toBe(false);
    });

    it('does not take the pending entry for a different post', () => {
      // Arrange
      setPendingReactionResume('post-1');

      // Act
      const other = takePendingReactionResume('post-2');
      const own = takePendingReactionResume('post-1');

      // Assert
      expect(other).toBe(false);
      expect(own).toBe(true);
    });

    it('returns false when nothing is pending', () => {
      // Act
      const result = takePendingReactionResume('post-1');

      // Assert
      expect(result).toBe(false);
    });
  });

  describe('resumePendingReaction', () => {
    it('opens the mounted row for the pending post and clears the entry', () => {
      // Arrange
      const open = jest.fn();
      const unregister = registerReactionOpener('post-1', open);
      setPendingReactionResume('post-1');

      // Act
      const resumed = resumePendingReaction();
      const again = resumePendingReaction();

      // Assert
      expect(resumed).toBe(true);
      expect(open).toHaveBeenCalledTimes(1);
      expect(again).toBe(false);
      unregister();
    });

    it('keeps the pending entry when no row is mounted for it', () => {
      // Arrange
      setPendingReactionResume('post-1');

      // Act
      const resumed = resumePendingReaction();

      // Assert
      expect(resumed).toBe(false);
      expect(takePendingReactionResume('post-1')).toBe(true);
    });

    it('does nothing when nothing is pending', () => {
      // Arrange
      const open = jest.fn();
      const unregister = registerReactionOpener('post-1', open);

      // Act
      const resumed = resumePendingReaction();

      // Assert
      expect(resumed).toBe(false);
      expect(open).not.toHaveBeenCalled();
      unregister();
    });

    it('does not open a row that was unregistered', () => {
      // Arrange
      const open = jest.fn();
      const unregister = registerReactionOpener('post-1', open);
      unregister();
      setPendingReactionResume('post-1');

      // Act
      const resumed = resumePendingReaction();

      // Assert
      expect(resumed).toBe(false);
      expect(open).not.toHaveBeenCalled();
    });

    it('keeps a newer registration when an older row unregisters', () => {
      // Arrange
      const oldOpen = jest.fn();
      const newOpen = jest.fn();
      const unregisterOld = registerReactionOpener('post-1', oldOpen);
      const unregisterNew = registerReactionOpener('post-1', newOpen);
      setPendingReactionResume('post-1');

      // Act
      unregisterOld();
      const resumed = resumePendingReaction();

      // Assert
      expect(resumed).toBe(true);
      expect(oldOpen).not.toHaveBeenCalled();
      expect(newOpen).toHaveBeenCalledTimes(1);
      unregisterNew();
    });
  });

  it('forgets the pending entry after clear', () => {
    // Arrange
    setPendingReactionResume('post-1');

    // Act
    clearPendingReactionResume();

    // Assert
    expect(takePendingReactionResume('post-1')).toBe(false);
  });
});
