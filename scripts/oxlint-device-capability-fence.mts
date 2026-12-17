import type { Rule } from 'eslint';

const noDirectRamReads: Rule.RuleModule = {
  meta: { schema: [] },
  create(context) {
    return {
      // Match identifiers, including imported names before aliasing, and
      // literal property access (e.g. DeviceInfo['getTotalMemorySync']).
      "Identifier[name=/^getTotalMemory(Sync)?$/], MemberExpression[computed=true][property.type='Literal'][property.value=/^getTotalMemory(Sync)?$/]"(
        node: Rule.Node,
      ) {
        context.report({
          node,
          message:
            'Read device RAM through getHardwareTier() from app/util/deviceCapability instead of react-native-device-info.',
        });
      },
    };
  },
};

export default { rules: { 'no-direct-ram-reads': noDirectRamReads } };
