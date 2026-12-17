import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/react-native/schema';
import { z } from 'zod';

export const yourBalanceCatalog = defineCatalog(schema, {
  components: {
    BalanceSection: {
      props: z.object({
        titleKey: z.string(),
        hideTitleHeading: z.boolean().optional(),
      }),
      slots: ['default'],
      description: 'Container with heading for the Your Balance section',
    },
    BalanceCard: {
      props: z.object({
        tokenName: z.string(),
        mainBalance: z.string(),
        secondaryBalance: z.string().optional(),
        priceChange: z.string().optional(),
      }),
      description: 'Token balance summary card bound to on-device wallet state',
    },
  },
  actions: {},
});
