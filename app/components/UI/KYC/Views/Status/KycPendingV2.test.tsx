import React from 'react';
import { render } from '@testing-library/react-native';
import KycPendingV2 from './KycPendingV2';
import { useTrackKycResultViewed } from '../../hooks/useTrackKycResultViewed';

jest.mock('../../hooks/useTrackKycResultViewed');

describe('KycPendingV2', () => {
  it('reports the pending result as viewed', () => {
    render(<KycPendingV2 onLeave={jest.fn()} />);

    expect(useTrackKycResultViewed).toHaveBeenCalledWith('pending');
  });
});
