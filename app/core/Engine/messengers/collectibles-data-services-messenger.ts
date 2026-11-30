import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { RootMessenger } from '../types';
import type { PackPartnerDataServiceMessenger } from '../../../components/UI/Collectibles/services/data/PackPartnerDataService';

export const getPackPartnerDataServiceMessenger = (
  root: RootMessenger<
    MessengerActions<PackPartnerDataServiceMessenger>,
    MessengerEvents<PackPartnerDataServiceMessenger>
  >,
): PackPartnerDataServiceMessenger =>
  new Messenger({ namespace: 'PackPartnerDataService', parent: root });
