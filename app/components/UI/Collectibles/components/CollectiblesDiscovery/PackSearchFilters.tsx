import React, { useState } from 'react';
import {
  Box,
  ButtonIcon,
  IconName,
  TextFieldSearch,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useAvailableCollectiblesPackTypes } from '../../hooks/presentation/useAvailableCollectiblesPackTypes';
import { type CollectiblesListFilters } from '../../services/clients/CollectiblesApi.types';
import { COLLECTIBLES_SEARCH_MAX_LENGTH } from '../../services/clients/CollectiblesApi.constants';
import DiscoveryOptionsSheet from './DiscoveryOptionsSheet';

/** Name and MetaMask category filters for indexed, server-ranked pack lists. */
export const PackSearchFilters = ({
  filters,
  onChange,
}: {
  filters: CollectiblesListFilters;
  onChange: (filters: CollectiblesListFilters) => void;
}): React.ReactElement => {
  const [open, setOpen] = useState(false);
  const { categories } = useAvailableCollectiblesPackTypes(
    {},
    { enabled: open },
  );
  const label = strings('collectibles_discovery.search_packs');
  return (
    <Box twClassName="flex-row items-center gap-2 px-4 pb-3">
      <Box twClassName="flex-1">
        <TextFieldSearch
          value={filters.text ?? ''}
          onChangeText={(text) => onChange({ ...filters, text })}
          onPressClearButton={() => onChange({ ...filters, text: '' })}
          placeholder={label}
          inputAccessibilityLabel={label}
          inputProps={{ maxLength: COLLECTIBLES_SEARCH_MAX_LENGTH }}
        />
      </Box>
      <ButtonIcon
        iconName={IconName.Filter}
        accessibilityLabel={strings(
          'collectibles_discovery.filter_by_category',
        )}
        accessibilityState={{ selected: Boolean(filters.category) }}
        onPress={() => setOpen(true)}
      />
      {open && (
        <DiscoveryOptionsSheet
          title={strings('collectibles_discovery.filter_by_category')}
          value={filters.category ?? ''}
          options={[
            { value: '', label: strings('collectibles.packs.all_collections') },
            ...categories.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          onSelect={(category) =>
            onChange({ ...filters, category: category || undefined })
          }
          onClose={() => setOpen(false)}
        />
      )}
    </Box>
  );
};
