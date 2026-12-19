import {
  CURRENCY_SYMBOL_BY_CHAIN_ID,
  NETWORKS_CHAIN_ID,
} from '../../constants/network';
import imageIcons from '../../images/image-icons';
import { CustomNetworkImgMapping, NETWORK_CHAIN_ID } from './customNetworks';

describe('GOAL Chain', () => {
  it('uses chain ID 716777 and native symbol GCM', () => {
    expect(NETWORK_CHAIN_ID.GOAL_MAINNET).toBe('0xaefe9');
    expect(NETWORKS_CHAIN_ID.GOAL_MAINNET).toBe(NETWORK_CHAIN_ID.GOAL_MAINNET);
    expect(CURRENCY_SYMBOL_BY_CHAIN_ID[NETWORK_CHAIN_ID.GOAL_MAINNET]).toBe('GCM');
  });

  it('uses the same logo for its network and native coin', () => {
    expect(CustomNetworkImgMapping[NETWORK_CHAIN_ID.GOAL_MAINNET]).toBe(
      imageIcons.GCM,
    );
  });
});
