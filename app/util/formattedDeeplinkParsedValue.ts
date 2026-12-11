import { toDecimalString } from '@metamask/utils';

const formattedDeeplinkParsedValue = (value: string) =>
  BigInt(toDecimalString(value)).toString();

export default formattedDeeplinkParsedValue;
