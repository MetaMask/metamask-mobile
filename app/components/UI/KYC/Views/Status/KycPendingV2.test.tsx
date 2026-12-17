import React from 'react';
import { render } from '@testing-library/react-native';
import KycPendingV2 from './KycPendingV2';

describe('KycPendingV2', () => {
  it('reports the pending result as viewed through the supplied callback', () => {
    const onResultViewed = jest.fn();

    render(
      <KycPendingV2 onLeave={jest.fn()} onResultViewed={onResultViewed} />,
    );

    expect(onResultViewed).toHaveBeenCalledTimes(1);
  });
});
