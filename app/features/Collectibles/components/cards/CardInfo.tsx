import React, { useEffect, useState } from 'react';
import {
  ButtonIcon,
  ButtonIconSize,
  FontWeight,
  IconName,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import ClipboardManager from '#app/core/ClipboardManager';
import { View } from '#app/components/UI/primitives/View';
import type { ApiCard } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';

interface RowProps {
  label: string;
  value?: string | null;
}

function InfoRow({ label, value }: RowProps) {
  return (
    <View className="flex-row items-start justify-between gap-4">
      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="flex-1"
      >
        {label}
      </Text>
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        className="flex-1 text-right"
      >
        {value === ''
          ? strings('collectibles.collection.no_value')
          : (value ?? strings('collectibles.collection.no_value'))}
      </Text>
    </View>
  );
}

interface CopyRowProps {
  label: string;
  value: string;
  copyLabel: string;
}

function CopyRow({ label, value, copyLabel }: CopyRowProps) {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) {
      return;
    }

    const timer = setTimeout(() => setIsCopied(false), 1600);

    return () => clearTimeout(timer);
  }, [isCopied]);

  async function copy() {
    await ClipboardManager.setString(value);
    setIsCopied(true);
  }

  return (
    <View className="flex-row items-center justify-between gap-4">
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {label}
      </Text>
      <View className="min-w-0 flex-1 flex-row items-center justify-end gap-1">
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
          ellipsizeMode="middle"
          className="shrink"
        >
          {value}
        </Text>
        <ButtonIcon
          iconName={isCopied ? IconName.Check : IconName.Copy}
          size={ButtonIconSize.Sm}
          accessibilityLabel={
            isCopied ? strings('collectibles.card_details.copied') : copyLabel
          }
          onPress={() => {
            copy().catch(() => undefined);
          }}
        />
      </View>
    </View>
  );
}

interface SectionProps {
  title: string;
  children: React.ReactNode;
}

function InfoSection({ title, children }: SectionProps) {
  return (
    <View className="gap-4 border-t border-muted pt-6">
      <Text variant={TextVariant.HeadingSm} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

interface Props {
  card: Pick<
    ApiCard,
    | 'set'
    | 'gradingCompany'
    | 'gradingId'
    | 'grade'
    | 'external_id'
    | 'nftStandard'
    | 'owner'
  >;
}

export function CardInfo({ card }: Props) {
  return (
    <View className="gap-6 pt-6">
      <InfoSection title={strings('collectibles.card_details.details')}>
        <InfoRow
          label={strings('collectibles.card_details.set')}
          value={card.set}
        />
        {card.owner && (
          <CopyRow
            label={strings('collectibles.card_details.owner')}
            value={card.owner}
            copyLabel={strings('collectibles.card_details.copy_owner')}
          />
        )}
      </InfoSection>

      <InfoSection title={strings('collectibles.card_details.grading')}>
        <InfoRow
          label={strings('collectibles.card_details.grading_company')}
          value={card.gradingCompany}
        />
        <InfoRow
          label={strings('collectibles.card_details.grading_id')}
          value={card.gradingId}
        />
        <InfoRow
          label={strings('collectibles.revealed_card.grade')}
          value={card.grade}
        />
      </InfoSection>

      <InfoSection title={strings('collectibles.card_details.token_details')}>
        {card.external_id ? (
          <CopyRow
            label={strings('collectibles.card_details.token_id')}
            value={card.external_id}
            copyLabel={strings('collectibles.card_details.copy_token_id')}
          />
        ) : (
          <InfoRow label={strings('collectibles.card_details.token_id')} />
        )}
        <InfoRow
          label={strings('collectibles.card_details.token_standard')}
          value={card.nftStandard}
        />
      </InfoSection>
    </View>
  );
}

export function CardInfoSkeleton() {
  return (
    <View className="gap-6 pt-6">
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-32 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </View>
  );
}
