import React from 'react';
import { render } from '@testing-library/react-native';
import { BannerBaseActionButtonLayout } from '@metamask/design-system-react-native';
import {
  PREDICT_INFO_TOAST_ACCESSORY,
  PREDICT_PENDING_TOAST_ACCESSORY,
  buildPredictInlineToastAction,
} from './predictToasts';

describe('predictToasts', () => {
  describe('PREDICT_PENDING_TOAST_ACCESSORY', () => {
    it('renders without crashing', () => {
      const { toJSON } = render(PREDICT_PENDING_TOAST_ACCESSORY);

      expect(toJSON()).not.toBeNull();
    });
  });

  describe('PREDICT_INFO_TOAST_ACCESSORY', () => {
    it('renders without crashing', () => {
      const { toJSON } = render(<>{PREDICT_INFO_TOAST_ACCESSORY}</>);

      expect(toJSON()).not.toBeNull();
    });
  });

  describe('buildPredictInlineToastAction', () => {
    it('returns an end-aligned action without a close button', () => {
      const onPress = jest.fn();

      const result = buildPredictInlineToastAction('View', onPress);

      expect(result).toEqual({
        actionButtonLabel: 'View',
        actionButtonOnPress: onPress,
        actionButtonLayout: BannerBaseActionButtonLayout.End,
        showCloseButton: false,
      });
    });
  });
});
