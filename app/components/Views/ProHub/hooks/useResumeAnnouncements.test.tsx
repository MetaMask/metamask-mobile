import { AccessibilityInfo } from 'react-native';
import { renderHook } from '@testing-library/react-native';
import { strings } from '../../../../../locales/i18n';
import { useResumeAnnouncements } from './useResumeAnnouncements';

describe('useResumeAnnouncements', () => {
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('announces the resume in progress while resuming', () => {
    renderHook(() => useResumeAnnouncements(true, undefined));

    expect(announceSpy).toHaveBeenCalledWith(
      strings('pro_hub.membership.resume_in_progress'),
    );
  });

  it('announces nothing while idle', () => {
    renderHook(() => useResumeAnnouncements(false, undefined));

    expect(announceSpy).not.toHaveBeenCalled();
  });

  it('announces the error message when a resume fails', () => {
    renderHook(() => useResumeAnnouncements(false, 'Resume failed'));

    expect(announceSpy).toHaveBeenCalledWith('Resume failed');
  });
});
