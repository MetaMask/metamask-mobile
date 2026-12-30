import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import type { AutorampDepositInstructions } from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { selectUsableVbaAutoramp } from '../../../../../selectors/rampsController';
import Logger from '../../../../../util/Logger';
import {
  getCachedDepositInstructions,
  setCachedDepositInstructions,
} from '../VirtualBankAccount/vbaDepositInstructionsCache';

const readHolder = (instructions: AutorampDepositInstructions | null) =>
  instructions && 'accountHolder' in instructions
    ? instructions.accountHolder
    : undefined;

/**
 * The name on the user's own deposit account, which is the name they were
 * verified with. Best-effort: undefined until it loads or when it can't.
 *
 * @param isEnabled - False when the name is not needed, so nothing loads.
 * @returns The account holder.
 */
export function useDepositAccountHolder(
  isEnabled: boolean,
): string | undefined {
  const autorampId = useSelector(selectUsableVbaAutoramp)?.id;
  const networkTier = useNetworkTier();
  const [holder, setHolder] = useState(() =>
    readHolder(getCachedDepositInstructions(autorampId)),
  );

  useEffect(() => {
    if (!isEnabled || !autorampId || holder || networkTier === 'NONE') {
      return undefined;
    }
    let isCurrent = true;
    Engine.context.NeoBankService.getDepositInstructions(autorampId)
      .then((instructions) => {
        if (isCurrent && instructions) {
          setCachedDepositInstructions(autorampId, instructions);
          setHolder(readHolder(instructions));
        }
      })
      .catch((error) => {
        Logger.error(error as Error, {
          tags: { feature: 'bank-withdraw' },
          context: { name: 'useDepositAccountHolder' },
        });
      });
    return () => {
      isCurrent = false;
    };
  }, [autorampId, holder, isEnabled, networkTier]);

  return isEnabled ? holder : undefined;
}
