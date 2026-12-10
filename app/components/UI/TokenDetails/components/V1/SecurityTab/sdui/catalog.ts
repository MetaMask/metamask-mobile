import { defineCatalog } from '@json-render/core';
import { schema } from '@json-render/react-native/schema';
import { z } from 'zod';

export const securityCheckOutcomeSchema = z.enum(['pass', 'fail', 'unknown']);
export type SecurityCheckOutcome = z.infer<typeof securityCheckOutcomeSchema>;

export const tokenSecurityCatalog = defineCatalog(schema, {
  components: {
    Stack: {
      props: z.object({
        gap: z.number().optional(),
      }),
      slots: ['default'],
      description: 'Vertical container for Security tab sections',
    },
    SecuritySection: {
      props: z.object({
        titleKey: z.string(),
        showDivider: z.boolean().optional(),
        showDetailsAction: z.boolean().optional(),
      }),
      slots: ['default'],
      description: 'Titled security section with optional divider and drill-in',
    },
    SecurityCheckRow: {
      props: z.object({
        rowKey: z.string(),
        labelKey: z.string(),
        outcome: securityCheckOutcomeSchema,
        value: z.string().nullable(),
      }),
      description: 'Contract security check row with pass/fail presentation',
    },
    RiskBanner: {
      props: z.object({
        riskCount: z.number(),
        isHighRisk: z.boolean(),
      }),
      description: 'Tappable banner summarizing detected Blockaid risks',
    },
    SecurityAttribution: {
      props: z.object({
        provider: z.string(),
      }),
      description: 'Security data provider attribution line',
    },
  },
  actions: {
    explainRow: {
      params: z.object({ rowKey: z.string() }),
      description: 'Open explainer bottom sheet for a security row',
    },
    openContractDetails: {
      params: z.object({}),
      description: 'Open the full Contract Security screen',
    },
    explainAttribution: {
      params: z.object({}),
      description: 'Open the Blockaid attribution disclaimer sheet',
    },
  },
});
