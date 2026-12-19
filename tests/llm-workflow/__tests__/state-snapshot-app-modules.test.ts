/* eslint-disable import-x/no-nodejs-modules */
import { existsSync } from 'fs';
import path from 'path';
import { APP_MODULES } from '../capabilities/state-snapshot';

jest.mock('@metamask/client-mcp-core', () => ({}));

describe('app modules read by the mobile state capability', () => {
  it.each(Object.values(APP_MODULES))(
    '%s is a file of the app',
    (modulePath) => {
      expect(existsSync(path.resolve(__dirname, '../../..', modulePath))).toBe(
        true,
      );
    },
  );
});
