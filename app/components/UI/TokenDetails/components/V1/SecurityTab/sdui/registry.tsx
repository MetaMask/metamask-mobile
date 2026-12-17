import React from 'react';
import { TouchableOpacity } from 'react-native';
import { defineRegistry, useActions } from '@json-render/react-native';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  SectionDivider,
  SectionHeader,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';
import SecurityAttribution from '../../SecurityAttribution/SecurityAttribution';
import SecurityRow from '../components/SecurityRow';
import { resolveCheckPresentation } from '../SecurityTab.constants';
import { SecurityTabSelectors } from '../SecurityTab.testIds';
import {
  CONTRACT_CHECK_KEYS,
  type ContractCheckKey,
  type SecurityRowKey,
} from '../SecurityTab.types';
import { tokenSecurityCatalog } from './catalog';

export const { registry: tokenSecurityRegistry } = defineRegistry(
  tokenSecurityCatalog,
  {
    components: {
      Stack: ({ children }) => (
        <Box className="gap-6 px-4 pb-6 pt-4">{children}</Box>
      ),

      SecuritySection: ({ props, children }) => {
        const { execute } = useActions();

        return (
          <Box>
            {props.showDivider ? (
              <SectionDivider
                marginVertical={0}
                className="-mx-4 mb-6"
                testID={SecurityTabSelectors.SECTION_DIVIDER}
              />
            ) : null}
            <SectionHeader
              title={strings(props.titleKey)}
              titleProps={{ accessibilityRole: 'header' }}
              className="px-0 pb-3 pt-0"
              onPress={
                props.showDetailsAction
                  ? () => {
                      void execute({
                        action: 'openContractDetails',
                        params: {},
                      });
                    }
                  : undefined
              }
            />
            <Box>{children}</Box>
          </Box>
        );
      },

      SecurityCheckRow: ({ props }) => {
        const { execute } = useActions();
        const presentation = (
          CONTRACT_CHECK_KEYS as readonly string[]
        ).includes(props.rowKey)
          ? resolveCheckPresentation(
              props.rowKey as ContractCheckKey,
              props.outcome,
            )
          : { icon: undefined, valueColor: undefined };

        return (
          <SecurityRow
            rowKey={props.rowKey as SecurityRowKey}
            label={strings(props.labelKey)}
            value={props.outcome === 'unknown' ? null : props.value}
            icon={presentation.icon}
            valueColor={presentation.valueColor}
            onExplain={(rowKey) => {
              void execute({
                action: 'explainRow',
                params: { rowKey },
              });
            }}
          />
        );
      },

      RiskBanner: ({ props }) => {
        const { execute } = useActions();

        return (
          <TouchableOpacity
            onPress={() => {
              void execute({
                action: 'openContractDetails',
                params: {},
              });
            }}
            accessibilityRole="button"
            testID={SecurityTabSelectors.RISK_BANNER}
          >
            <BannerAlert
              severity={
                props.isHighRisk
                  ? BannerAlertSeverity.Danger
                  : BannerAlertSeverity.Warning
              }
              title={strings('token_details_v1.security_tab.risk_banner', {
                count: props.riskCount,
              })}
              titleProps={{ variant: TextVariant.BodySm }}
            />
          </TouchableOpacity>
        );
      },

      SecurityAttribution: () => {
        const { execute } = useActions();

        return (
          <SecurityAttribution
            fetchedMinutesAgo={null}
            testID={SecurityTabSelectors.SCAN_META}
            className="pt-2"
            onPress={() => {
              void execute({
                action: 'explainAttribution',
                params: {},
              });
            }}
          />
        );
      },
    },
  },
);
