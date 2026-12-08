import type { KycStep } from '@metamask/kyc-controller';

/**
 * The `metadata` each step carries, by step id. `undefined` means the step
 * has none.
 *
 * TODO: Delete this local mirror and import `KycStepMetadataById` and
 * `KycStepData` from `@metamask/kyc-controller` once the release with
 * MetaMask/core#12016 is adopted.
 */
export type KycStepMetadataById = {
  [Id in KycStep]: undefined;
};

/**
 * A step as kyc-api sends it: the step `id` and, for a step that has data,
 * its `metadata`. Narrow on `id` to reach that step's metadata type.
 *
 * TODO: Import from `@metamask/kyc-controller` with the bump above.
 */
export type KycStepData = {
  [Id in KycStep]: KycStepMetadataById[Id] extends undefined
    ? { id: Id; metadata?: Record<string, never> }
    : { id: Id; metadata: KycStepMetadataById[Id] };
}[KycStep];

/** The `metadata` of the step with this id. */
export type KycStepMetadata<Id extends KycStep> = Extract<
  KycStepData,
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
export const getKalshiStepMetadata = <Id extends KycStep>(
  step: KycStepData | null | undefined,
  id: Id,
): KycStepMetadata<Id> =>
  (step?.id === id ? step.metadata : undefined) as KycStepMetadata<Id>;
