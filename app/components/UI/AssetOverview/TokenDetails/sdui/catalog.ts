import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/react-native/schema';
import { z } from 'zod';

export const rowPositionSchema = z.enum(['first', 'middle', 'last', 'only']);
export type RowPosition = z.infer<typeof rowPositionSchema>;

export const statFormatSchema = z.enum([
  'currency',
  'percent',
  'supply',
  'thresholdCurrency',
]);
export type StatFormat = z.infer<typeof statFormatSchema>;

export const tokenDetailsCatalog = defineCatalog(schema, {
  components: {
    Stack: {
      props: z.object({
        gap: z.number().optional(),
      }),
      slots: ['default'],
      description: 'Vertical container stacking SDUI sections with spacing',
    },
    Section: {
      props: z.object({
        titleKey: z.string(),
      }),
      slots: ['default'],
      description: 'Titled section grouping detail rows',
    },
    Row: {
      props: z.object({
        labelKey: z.string(),
        value: z.string(),
        displayFormat: z.enum(['plain', 'shortAddress']).optional(),
        stacked: z.boolean().optional(),
        position: rowPositionSchema.optional(),
        action: z.enum(['copyToClipboard']).optional(),
        actionParams: z.object({ text: z.string() }).optional(),
      }),
      description: 'Key-value detail row with optional copy action',
    },
    MarketStatRow: {
      props: z.object({
        labelKey: z.string(),
        rawValue: z.number(),
        format: statFormatSchema,
        currency: z.string(),
        position: rowPositionSchema.optional(),
      }),
      description: 'Market statistic row formatted on-device by locale',
    },
  },
  actions: {
    copyToClipboard: {
      params: z.object({
        text: z.string(),
      }),
      description:
        'Copy text to the device clipboard and show a confirmation toast',
    },
  },
});
