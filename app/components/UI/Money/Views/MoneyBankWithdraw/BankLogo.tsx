/**
 * DESIGN PROTOTYPE ONLY: bundled logos for the mock banks. Falls back to the
 * generic bank icon when a bank has no logo or the image fails to load.
 */
import React, { useState } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import {
  AvatarIcon,
  AvatarIconSize,
  Icon,
  IconColor,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';
import chaseLogo from './bankLogos/chase.png';
import wellsFargoLogo from './bankLogos/wellsfargo.png';
import bankOfAmericaLogo from './bankLogos/bankofamerica.png';
import nubankLogo from './bankLogos/nubank.png';
import itauLogo from './bankLogos/itau.png';
import { useTheme } from '../../../../../util/theme';

const LOGOS: { match: RegExp; source: ImageSourcePropType }[] = [
  { match: /chase/i, source: chaseLogo },
  { match: /wells fargo/i, source: wellsFargoLogo },
  {
    match: /bank of america/i,
    source: bankOfAmericaLogo,
  },
  { match: /^nu\b|nubank/i, source: nubankLogo },
  { match: /ita[uú]/i, source: itauLogo },
];

export function bankLogoSource(
  bankName?: string,
): ImageSourcePropType | undefined {
  if (!bankName) return undefined;
  return LOGOS.find((l) => l.match.test(bankName))?.source;
}

/**
 * Logo centered in a 40px circle (AvatarIcon Lg size) on background.muted,
 * with a 24px logo, like Ramp's PaymentMethodListItem iconCircle.
 */
export const BankAvatar = ({ bankName }: { bankName?: string }) => {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const source = bankLogoSource(bankName);
  if (!source || failed) {
    return <AvatarIcon iconName={IconName.Bank} size={AvatarIconSize.Lg} />;
  }
  return (
    <View
      // eslint-disable-next-line react-native/no-inline-styles
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: colors.background.muted,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <Image
        source={source}
        onError={() => setFailed(true)}
        // eslint-disable-next-line react-native/no-inline-styles
        style={{ width: 24, height: 24, borderRadius: 4 }}
        accessible={false}
      />
    </View>
  );
};

/** Same 16px slot as the small bank Icon (routing lookup result). */
export const BankLogoSm = ({ bankName }: { bankName?: string }) => {
  const [failed, setFailed] = useState(false);
  const source = bankLogoSource(bankName);
  if (!source || failed) {
    return (
      <Icon
        name={IconName.Bank}
        size={IconSize.Sm}
        color={IconColor.IconAlternative}
      />
    );
  }
  return (
    <Image
      source={source}
      onError={() => setFailed(true)}
      // eslint-disable-next-line react-native/no-inline-styles
      style={{ width: 16, height: 16, borderRadius: 4 }}
      accessible={false}
    />
  );
};
