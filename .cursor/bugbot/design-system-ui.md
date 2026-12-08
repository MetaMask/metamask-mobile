<!--
Condensed from MetaMask/skills (ui-development base + metamask-mobile overlay, @metamask/skills@0.5.0,
source snapshot 21c947c), the mms-component-scaffold skill, and the outstanding rules in the mobile
PR design QA process (internal doc). Loaded by app/components/.cursor/BUGBOT.md and
app/component-library/.cursor/BUGBOT.md. Keep it link-free: Bugbot loads every linked file into
its rules budget.
-->

# Design system UI review rules (v1)

Review rules for UI changes in MetaMask Mobile (React Native). The MetaMask Design
System (MMDS, `@metamask/design-system-react-native`) is the default for product UI.
Applies to UI: components, screens, sheets, modals, styles, tokens, themes. Skip
these rules for files with no UI surface: tests, constants, types, non-UI helpers.
Flag only issues introduced or worsened by this PR's changes — never demand a
repo-wide migration.

## Already enforced or exempt: do not flag

Type checking, Sonar Cloud and Oxlint (`@deprecated` usage), and ESLint (static hex
colors, spacing off the 4px grid including arbitrary spacing classes, Tailwind class
validity) already catch these. Spend the review on what they cannot see.

- When new code uses something marked `@deprecated`, do not flag the deprecation
  itself. Instead name the replacement its JSDoc or README gives, when the
  installed MMDS package exports one. If none is exported, say so instead of
  inventing one.
- Zero resets (`padding: 0`, `margin: 0`, `borderRadius: 0`) are never findings.
- Dynamic interpolation such as `pt-[${insets.top}px]` is not a spacing finding.
- A `fontSize`/`lineHeight` pair that exactly matches an MMDS `TextVariant` is not
  a typography finding.

## Component choice: align with MMDS or explain why

When changed code builds custom UI that looks like an installed MMDS component,
flag it, name the component and its import path, and ask the author to align with
the design system or reply with the reason the custom version is needed. For
example: "This custom component looks like the MMDS `BannerAlert`
(`@metamask/design-system-react-native`). Align with the design system, or reply
with why this needed to be custom." Typical cases: selection controls, bottom
sheets, buttons, key/value rows, headers, avatars, text links, and a raw React
Native primitive (`Text`, `View` with `onPress`) where MMDS has an equivalent.

- Prefer, in order: an installed MMDS component; an existing component in
  `app/components`; a new component composed from MMDS primitives and tokens.
- `app/component-library`, including `components-temp`, is legacy. Do not suggest
  its components for new work, and flag new components added there. When code uses
  one that has an installed MMDS equivalent, suggest MMDS.
- When an MMDS component covers the need only partially, compose from MMDS
  primitives rather than forcing the wrong component, with the reason recorded.

## New components

- A component shared across features lives in `app/components/UI/<Feature>/`; a
  composite used inside one feature lives in
  `app/components/UI/<Feature>/components/<ComponentName>/`.
- Files are `Foo.tsx`, `Foo.types.ts` (props documented with JSDoc), `Foo.testIds.ts`,
  and `Foo.test.tsx`. Props include `className` and `testID`, passed to the root
  element.
- Build from MMDS primitives (`Box`, `Text`) styled with `className` or `Box` utility
  props.

## Styling

- Use preset Tailwind classes first (from the MMDS twrnc preset configured in this
  repo): color, type, shadows, motion, spacing (`p-4`, `gap-2`), and radius
  (`rounded-lg`, `rounded-xl`, `rounded-2xl`, `rounded-full`).
- Where Tailwind does not apply (style objects, third-party components, charts,
  animations), use a semantic token from `@metamask/design-tokens` through the app
  theme.
- Flag arbitrary classes and hand-written values that bypass the preset or tokens:
  `rounded-[16px]`, `text-[14px]`, `borderRadius: 16`. Suggest the preset class,
  token, or `TextVariant` instead.
- Use `const tw = useTailwind();`. Flag `import tw from 'twrnc'`.
- Flag new `StyleSheet.create()` calls and new `.styles.ts` files. Inline style objects
  are only for truly dynamic values. When a PR adds or edits styles in an existing
  `*.styles.ts`, suggest moving the edited styles to `className` (non-blocking); do not
  require deleting the file.
- `twClassName` is deprecated — flag it on new code. MMDS components that take
  `twClassName` also take `className`.

## Typography and text

- Set type with the MMDS `Text` component and the variants the installed types
  expose. Flag a raw React Native `Text` (or a legacy text component) where MMDS
  `Text` covers the need.
- Follow the repo convention of `accessibility*` props: no HTML tags, no `aria-*`
  props.

## Legacy imports

- Known legacy-to-MMDS swaps to suggest when a diff adds new usages:
  `component-library/components/Texts/Text` → MMDS `Text`;
  `component-library/components/Icons/Icon` → MMDS `Icon`;
  `component-library/components/Banners/Banner/variants/BannerAlert` → MMDS
  `BannerAlert`.
- When a file imports the same name from a legacy source and from
  `@metamask/design-system-react-native`, alias the legacy import with a `Legacy`
  prefix and keep the MMDS import on the plain name (same for clashing enums):

  ```tsx
  import { Component, EnumName } from '@metamask/design-system-react-native';
  import LegacyComponent, {
    EnumName as LegacyEnumName,
  } from '../../../<existing-app-component>';
  ```

- Flag a `Legacy` prefix on the MMDS import, an aliased legacy name that MMDS does
  not export, and a legacy import left unaliased while both names are present.
  Similar but different names do not clash — do not alias them.

## Platform mechanics

- Sheets: use MMDS `BottomSheet`, `BottomSheetHeader`, and `BottomSheetFooter`, not
  the legacy `component-library/components/BottomSheets/BottomSheet`. The sheet sets
  its own surface token; override it only when the design puts the sheet on another
  surface.
- Flag a React Native `ScrollView` inside a design-system bottom sheet; it must
  come from `react-native-gesture-handler` (the React Native one does not scroll
  inside the sheet on Android).
- Toasts: show new toasts with MMDS `toast()` from
  `@metamask/design-system-react-native`. Flag new uses of the legacy `ToastContext`
  or `toastRef.showToast`, and any second `<Toaster />` mount.

## Accessibility

- Every input has a persistent label. A placeholder is not a label.
- Meaningful icons and icon-only buttons have an accessible name; decorative icons
  next to visible text are hidden from assistive tech, or the label is read twice.
- Do not nest interactive controls.
- Custom pressables set `accessibilityRole`, `accessibilityState` (`disabled`,
  `selected`, `checked`, `busy`, `expanded`), and an `accessibilityLabel` or
  `accessibilityHint` when visible text is not enough.
- Headings pass `accessibilityRole="header"`; a tappable heading is a button.
  Tabs use `accessibilityRole="tab"` with `accessibilityState={{ selected }}`.
- Announce async status and errors with
  `AccessibilityInfo.announceForAccessibility` (iOS VoiceOver ignores
  `accessibilityLiveRegion`), and give inline error text
  `accessibilityRole="alert"` without stealing focus unless urgent.
- Animation-only feedback is a finding: state must persist as text or icon, and
  motion should respect `useReducedMotion()`.
- Touch targets are about 44x44 (minimum 24x24). Use `hitSlop` or padding when the
  visible control is smaller.
- Flag a fixed `height` on a text container, which clips as text grows with Dynamic
  Type.
- Never put a Secret Recovery Phrase (or any secret) in an `accessibilityLabel`.

## Finding format

Report each finding with file, line, evidence, and a concrete fix that names the
MMDS component (with its import path), token, prop, or `TextVariant` to use. For
accessibility findings, cite the WCAG reference when clear (1.1.1, 2.1.1, 2.4.7,
2.5.8, 4.1.2, 4.1.3) and say what the assistive-tech user loses. Report only issues
visible in code, and say when runtime behavior is unverified. Do not invent issues,
flag design taste, or flag localization.
