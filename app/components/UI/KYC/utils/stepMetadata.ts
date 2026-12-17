import type { KycStep, KycStepObject } from '@metamask/kyc-controller';

/** The `metadata` of the step with this id. */
export type KycStepMetadata<Id extends KycStep> = Extract<
  KycStepObject,
  { id: Id }
>['metadata'];

/**
 * Hands a step's page its own `metadata`, whatever it holds, so the router
 * never reads the properties.
 *
 * @param step - The step kyc-api decided, if it answered.
 * @param id - The step the page is for.
 * @returns The step's `metadata`, or `undefined` when the step is another one
 * or has none.
 */
export const getStepMetadata = <Id extends KycStep>(
  step: KycStepObject | null | undefined,
  id: Id,
): KycStepMetadata<Id> =>
  // `step.id === id` does not narrow `step` while `Id` is generic.
  (step?.id === id ? step.metadata : undefined) as KycStepMetadata<Id>;
