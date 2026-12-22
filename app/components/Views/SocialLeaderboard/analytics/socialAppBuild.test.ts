describe('socialAppBuild', () => {
  const load = async () => {
    jest.resetModules();
    return import('./socialAppBuild');
  };
  beforeEach(() => {
    jest.doMock('../../../../constants/ota', () => ({
      OTA_VERSION: 'vX.XX.X',
    }));
  });
  it('omits the property when the native version is not a string', async () => {
    jest.doMock('react-native-device-info', () => ({
      getVersion: () => Promise.resolve('version'),
    }));
    const { readSocialAppBuild, withSocialAppBuild } = await load();
    expect(readSocialAppBuild()).toBeUndefined();
    expect(withSocialAppBuild({ screen_name: 'trending' })).toEqual({
      screen_name: 'trending',
    });
  });
  it('attaches the formatted version and reads it once', async () => {
    const getVersion = jest.fn(() => '7.57.0');
    jest.doMock('react-native-device-info', () => ({ getVersion }));
    const { readSocialAppBuild, withSocialAppBuild } = await load();
    expect(withSocialAppBuild({ screen_name: 'trending' })).toEqual({
      screen_name: 'trending',
      app_build: '7.57.0-test',
    });
    getVersion.mockReturnValue('9.0.0');
    expect(readSocialAppBuild()).toBe('7.57.0-test');
    expect(getVersion).toHaveBeenCalledTimes(1);
  });
  it('attaches the OTA version when an OTA hotfix is applied', async () => {
    jest.doMock('react-native-device-info', () => ({
      getVersion: () => '8.21.0',
    }));
    jest.doMock('../../../../constants/ota', () => ({
      OTA_VERSION: 'v8.21.2',
    }));
    const { withSocialAppBuild } = await load();
    expect(withSocialAppBuild({ screen_name: 'trending' })).toEqual({
      screen_name: 'trending',
      app_build: '8.21.2-test',
    });
    jest.dontMock('../../../../constants/ota');
  });
});
