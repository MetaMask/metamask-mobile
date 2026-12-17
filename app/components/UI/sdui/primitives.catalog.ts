import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/react-native/schema';
import { z } from 'zod';

const rowPositionSchema = z.enum(['first', 'middle', 'last', 'only']);

export const sduiPrimitivesCatalog = defineCatalog(schema, {
  components: {
    Stack: {
      props: z.object({
        direction: z.enum(['column', 'row']).optional(),
        gap: z.number().nonnegative().optional(),
        align: z.enum(['start', 'center', 'end', 'stretch']).optional(),
        justify: z.enum(['start', 'center', 'end', 'between']).optional(),
      }),
      slots: ['default'],
      description: 'Flex layout container for composing arbitrary sections',
    },
    Text: {
      props: z.object({
        text: z.string().optional(),
        textKey: z.string().min(1).optional(),
        variant: z
          .enum([
            'headingMd',
            'headingSm',
            'bodyMd',
            'bodyMdMedium',
            'bodySm',
            'bodySmMedium',
          ])
          .optional(),
        color: z
          .enum(['default', 'alternative', 'success', 'error', 'primary'])
          .optional(),
      }),
      description:
        'Design system text supporting server-driven copy or i18n keys',
    },
    Divider: {
      props: z.object({
        spacing: z.enum(['none', 'sm', 'md', 'lg']).optional(),
      }),
      description: 'Horizontal muted divider between sections',
    },
    Banner: {
      props: z.object({
        severity: z.enum(['info', 'warning', 'danger', 'success']),
        title: z.string().optional(),
        titleKey: z.string().min(1).optional(),
        description: z.string().optional(),
        descriptionKey: z.string().min(1).optional(),
        action: z.enum(['copyToClipboard', 'openUrl']).optional(),
        actionParams: z.record(z.string(), z.unknown()).optional(),
      }),
      description: 'Server-driven alert banner with optional tap action',
    },
    Button: {
      props: z.object({
        label: z.string().optional(),
        labelKey: z.string().min(1).optional(),
        variant: z.enum(['primary', 'secondary', 'tertiary']).optional(),
        action: z.enum(['copyToClipboard', 'openUrl']),
        actionParams: z.record(z.string(), z.unknown()).optional(),
      }),
      description: 'Design system button wired to a generic SDUI action',
    },
    KeyValueRow: {
      props: z.object({
        label: z.string().optional(),
        labelKey: z.string().min(1).optional(),
        value: z.string(),
        displayFormat: z.enum(['shortAddress', 'plain']).optional(),
        stacked: z.boolean().optional(),
        position: rowPositionSchema.optional(),
        action: z.enum(['copyToClipboard', 'openUrl']).optional(),
        actionParams: z.record(z.string(), z.unknown()).optional(),
        labelAction: z.string().min(1).optional(),
        labelActionParams: z.record(z.string(), z.unknown()).optional(),
      }),
      description:
        'Generic label/value row supporting server-driven labels and actions',
    },
  },
  actions: {
    copyToClipboard: {
      params: z.object({
        text: z.string().min(1),
      }),
      description: 'Copy text to clipboard and show confirmation toast',
    },
    openUrl: {
      params: z.object({
        url: z.string().url(),
      }),
      description: 'Open an external HTTPS URL',
    },
  },
});
