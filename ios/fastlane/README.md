# Fastlane TestFlight Deployment

This Fastlane configuration handles uploading iOS builds to TestFlight via GitHub Actions.

## Overview

The `upload_to_testflight_only` lane uploads pre-built IPA files to TestFlight and distributes them to external testing groups.

## GitHub Actions

Use the **Upload to TestFlight** workflow (`.github/workflows/upload-to-testflight.yml`) to build iOS and upload to TestFlight. Run it manually from the Actions tab (**workflow_dispatch**).

- **Environment:** `exp`, `beta`, or `rc` (builds `main-exp`, `main-beta`, or `main-rc`)
- **TestFlight group:** e.g. MetaMask BETA & Release Candidates, MM Card Team, Ramp Provider Testing, FIME Apple Pay Cert
- **Additional groups:** in **Build and upload to TestFlight**, tick the `Also distribute to …` checkboxes to add more groups on top of the primary one. Under the hood, groups are passed to the lane as a comma-separated list (`groups:"Group A,Group B"`).

The workflow runs the Build Mobile App workflow (build.yml) for the iOS build and version bump, then uploads the resulting IPA to TestFlight.

## Documentation

- [Fastlane Documentation](https://docs.fastlane.tools)
- [App Store Connect API](https://developer.apple.com/documentation/appstoreconnectapi)
