import { ethers } from 'ethers';
import { inspectMissingRequirements } from './inspectMissingRequirements';
import type { V2AllowanceRequirement } from './v2AllowanceRequirements';

const maxAllowance = ethers.constants.MaxUint256.toBigInt();

const requirements: V2AllowanceRequirement[] = [
  {
    type: 'erc20-allowance',
    tokenAddress: '0x1000000000000000000000000000000000000000',
    spender: '0x2000000000000000000000000000000000000000',
  },
  {
    type: 'erc20-allowance',
    tokenAddress: '0x1000000000000000000000000000000000000000',
    spender: '0x3000000000000000000000000000000000000000',
  },
  {
    type: 'erc1155-operator',
    tokenAddress: '0x4000000000000000000000000000000000000000',
    operator: '0x5000000000000000000000000000000000000000',
  },
];

describe('inspectMissingRequirements', () => {
  it('returns an empty array when nothing is missing', async () => {
    const missing = await inspectMissingRequirements({
      address: '0x1111111111111111111111111111111111111111',
      requirements,
      readAllowance: jest.fn().mockResolvedValue(maxAllowance),
      readIsApprovedForAll: jest.fn().mockResolvedValue(true),
    });

    expect(missing).toEqual([]);
  });

  it('returns missing erc20 requirements in input order', async () => {
    const readAllowance = jest
      .fn()
      .mockResolvedValueOnce(0n)
      .mockResolvedValueOnce(maxAllowance);

    const missing = await inspectMissingRequirements({
      address: '0x1111111111111111111111111111111111111111',
      requirements,
      readAllowance,
      readIsApprovedForAll: jest.fn().mockResolvedValue(true),
    });

    expect(missing).toEqual([requirements[0]]);
  });

  it('returns the erc20 requirement when the allowance is one below the maximum', async () => {
    const missing = await inspectMissingRequirements({
      address: '0x1111111111111111111111111111111111111111',
      requirements: [requirements[0]],
      readAllowance: jest.fn().mockResolvedValue(maxAllowance - 1n),
    });

    expect(missing).toEqual([requirements[0]]);
  });

  it('returns missing erc1155 requirements', async () => {
    const readIsApprovedForAll = jest.fn().mockResolvedValue(false);

    const missing = await inspectMissingRequirements({
      address: '0x1111111111111111111111111111111111111111',
      requirements,
      readAllowance: jest.fn().mockResolvedValue(maxAllowance),
      readIsApprovedForAll,
    });

    expect(missing).toEqual([requirements[2]]);
    expect(readIsApprovedForAll).toHaveBeenCalledWith({
      tokenAddress: '0x4000000000000000000000000000000000000000',
      owner: '0x1111111111111111111111111111111111111111',
      operator: '0x5000000000000000000000000000000000000000',
    });
  });

  it('returns mixed missing requirements without reordering', async () => {
    const readAllowance = jest
      .fn()
      .mockResolvedValueOnce(0n)
      .mockResolvedValueOnce(0n);

    const missing = await inspectMissingRequirements({
      address: '0x1111111111111111111111111111111111111111',
      requirements,
      readAllowance,
      readIsApprovedForAll: jest.fn().mockResolvedValue(false),
    });

    expect(missing).toEqual(requirements);
  });
});
