import { mockTheme } from '../../../../../../util/theme';
import styleSheet from './custom-amount-info.styles';

describe('custom-amount-info.styles', () => {
  describe('bottomBlock', () => {
    it('applies 16dp paddingBottom on every platform', () => {
      const styles = styleSheet({ theme: mockTheme });

      expect(styles.bottomBlock.paddingBottom).toBe(16);
    });
  });
});
