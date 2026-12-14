import { mockTheme } from '../../../../../../util/theme';
import styleSheet from './custom-amount-info.styles';

describe('custom-amount-info.styles', () => {
  describe('amountCaption', () => {
    it('stays in normal layout flow so alerts do not overlap bottomBlock', () => {
      const styles = styleSheet({ theme: mockTheme });

      expect(styles.amountCaption.position).toBeUndefined();
      expect(styles.amountCaption.minHeight).toBe(24);
    });
  });

  describe('bottomBlock', () => {
    it('applies 16dp paddingBottom on every platform', () => {
      const styles = styleSheet({ theme: mockTheme });

      expect(styles.bottomBlock.paddingBottom).toBe(16);
    });
  });
});
