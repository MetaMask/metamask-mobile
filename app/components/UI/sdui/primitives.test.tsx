import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { Spec } from '@json-render/core';
import {
  ActionProvider,
  Renderer,
  StateProvider,
  VisibilityProvider,
} from '@json-render/react-native';
import { sduiPrimitivesRegistry } from './primitives.registry';

jest.mock('../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

jest.mock('../../../component-library/hooks', () => ({
  useStyles: () => ({
    styles: {
      firstItem: {},
      item: {},
      lastItem: {},
    },
  }),
}));

describe('sduiPrimitivesRegistry', () => {
  it('renders server-composed Stack, Text, Divider, Banner, KeyValueRow, and Button with server copy', () => {
    const onOpenUrl = jest.fn();
    const spec: Spec = {
      root: 'root',
      elements: {
        root: {
          type: 'Stack',
          props: { direction: 'column', gap: 16 },
          children: ['heading', 'divider', 'banner', 'row', 'cta'],
        },
        heading: {
          type: 'Text',
          props: { text: 'New Server Section', variant: 'headingMd' },
        },
        divider: {
          type: 'Divider',
          props: { spacing: 'md' },
        },
        banner: {
          type: 'Banner',
          props: {
            severity: 'info',
            title: 'Server Notice',
            description: 'Shipped without an app release',
          },
        },
        row: {
          type: 'KeyValueRow',
          props: {
            label: 'Audit Status',
            value: 'Verified',
            position: 'only',
          },
        },
        cta: {
          type: 'Button',
          props: {
            label: 'Learn More',
            variant: 'secondary',
            action: 'openUrl',
            actionParams: { url: 'https://metamask.io' },
          },
        },
      },
    };

    const { getByText } = render(
      <StateProvider initialState={{}}>
        <VisibilityProvider>
          <ActionProvider handlers={{ openUrl: onOpenUrl }}>
            <Renderer
              spec={spec}
              registry={sduiPrimitivesRegistry}
              includeStandard={false}
            />
          </ActionProvider>
        </VisibilityProvider>
      </StateProvider>,
    );

    expect(getByText('New Server Section')).toBeTruthy();
    expect(getByText('Server Notice')).toBeTruthy();
    expect(getByText('Shipped without an app release')).toBeTruthy();
    expect(getByText('Audit Status')).toBeTruthy();
    expect(getByText('Verified')).toBeTruthy();

    fireEvent.press(getByText('Learn More'));
    expect(onOpenUrl).toHaveBeenCalledWith({ url: 'https://metamask.io' });
  });
});
