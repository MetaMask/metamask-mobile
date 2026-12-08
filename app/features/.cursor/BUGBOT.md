# Feature folders (`app/features`)

Apply these rules to changes under `app/features`:

- [Design system UI review rules](../../../.cursor/bugbot/design-system-ui.md) for UI
  code: components, screens, sheets, modals, and styles.
- [Component view test review rules](../../../.cursor/bugbot/component-view.md) for
  `*.view.test.tsx` files.

New E2E specs belong in `tests/smoke-appium/<feature>/`, not in the feature folder.
Unit test rules come from the root `.cursor/BUGBOT.md`.
