#!/bin/bash

set -o pipefail

# ${BASH_SOURCE[0]//\\//} normalizes backslashes: Yarn on Windows/Git Bash
# spawns `bash C:\...\scripts\build.sh`, and without this the directory
# resolution fails, leaving __DIRNAME__ empty. No-op on macOS/Linux.
readonly __DIRNAME__="$( cd "$( dirname "${BASH_SOURCE[0]//\\//}" )" && pwd )"
readonly REPO_ROOT_DIR="$(dirname "${__DIRNAME__}")"

PLATFORM=$1
MODE=$2
ENVIRONMENT=$3
PRE_RELEASE=false
JS_ENV_FILE=".js.env"
ANDROID_ENV_FILE=".android.env"
IOS_ENV_FILE=".ios.env"
IS_LOCAL=false
SHOULD_CLEAN_WATCHER_CACHE=false
WATCHER_PORT=${WATCHER_PORT:-8081}

loadJSEnv(){
	# Load JS specific env variables
	if [ "$PRE_RELEASE" = false ] ; then
		if [ -e $JS_ENV_FILE ]
		then
			# Strip CR so a CRLF .js.env (common on Windows/Git Bash) doesn't
			# leave trailing \r in exported values. No-op on LF files.
			# eval, not `source <(...)`: macOS bash 3.2 silently reads zero
			# bytes when sourcing a process substitution.
			eval "$(tr -d '\r' < "$JS_ENV_FILE")"
		fi
	fi
}

# Load JS env variables
loadJSEnv

if [ "$PLATFORM" != "watcher" ]; then
	# Use the values from the environment variables when platform is watcher
	export METAMASK_BUILD_TYPE=${MODE:-"$METAMASK_BUILD_TYPE"}
	export METAMASK_ENVIRONMENT=${ENVIRONMENT:-"$METAMASK_ENVIRONMENT"}
fi

# Enable Sentry to auto upload source maps and debug symbols
export SENTRY_DISABLE_AUTO_UPLOAD=${SENTRY_DISABLE_AUTO_UPLOAD:-"true"}
export EXPO_NO_TYPESCRIPT_SETUP=1

echo "PLATFORM = $PLATFORM"
echo "MODE = $METAMASK_BUILD_TYPE"
echo "ENVIRONMENT = $METAMASK_ENVIRONMENT"

envFileMissing() {
	FILE="$1"
	echo "'$FILE' is missing, you'll need to add it to the root of the project."
	echo "For convenience you can rename '$FILE.example' and fill in the parameters."
	echo ""
	exit 1
}

displayHelp() {
	echo ''
	echo "Usage: $0 {platform} ${--device}" >&2
	echo ''
	echo "Platform is required. Can be android or ios"
	echo ''
	echo "Mode is required. Can be debug or release"
	echo ''
	echo "Target is optional and valid for iOS only"
	echo ''
	echo "examples: $0 ios debug"
	echo ''
	echo "          $0 ios debug --device"
	echo ''
	echo "          $0 android debug"
	echo ''
	echo "          $0 android release"
	echo ''
	exit 1
}

printTitle(){
	echo ''
	echo '-------------------------------------------'
	echo ''
	echo "  🚀 BUILDING $PLATFORM for $METAMASK_BUILD_TYPE target with $METAMASK_ENVIRONMENT environment" | tr [a-z] [A-Z]
	echo ''
	echo '-------------------------------------------'
	echo ''
}


printError(){
	ERROR_ICON=$'\342\235\214'
	echo ''
	echo "  $ERROR_ICON   $1"
	echo ''
}

checkParameters(){
	if [ "$#" -eq  "0" ]
	then
		printError 'Platform is a required parameter'
		displayHelp
		exit 0;
	elif [ "$1"  == "--help" ]
	then
		displayHelp
		exit 0;
	elif [ "$1" == "-h" ]
	then
		displayHelp
		exit 0;
	elif [ -z "$1" ]
	then
		displayHelp
		exit 0;
	elif [ -z "$1" ]
	then
		printError 'No platform supplied'
		displayHelp
		exit 0;
	fi

	# Check if the --pre flag is present
	if [[ "$*" == *"--pre"* ]]; then
		PRE_RELEASE=true
	fi

	# Check if the --local flag is present
	if [[ "$*" == *"--local"* ]]; then
		# Script is running locally
		IS_LOCAL=true
	fi

	# Check if the --clean flag is present
	if [[ "$*" == *"--clean"* ]]; then
		# Clean watcher cache
		SHOULD_CLEAN_WATCHER_CACHE=true
	fi

	# Check if the METAMASK_ENVIRONMENT is valid
	VALID_METAMASK_ENVIRONMENTS="production|beta|rc|exp|test|e2e|dev"
	case "${METAMASK_ENVIRONMENT}" in
		production|beta|rc|exp|test|e2e|dev)
			# Valid environment - continue
			;;
		*)
			# Invalid environment - exit with error
			printError "METAMASK_ENVIRONMENT '${METAMASK_ENVIRONMENT}' is not valid. Please set it to one of the following: ${VALID_METAMASK_ENVIRONMENTS}"
			exit 1
	esac

	VALID_METAMASK_BUILD_TYPES="main|flask"
	# Check if the METAMASK_BUILD_TYPE is valid
	case "${METAMASK_BUILD_TYPE}" in
		main|flask)
			# Valid build type - continue
			;;
		*)
			# Invalid build type - exit with error
			printError "METAMASK_BUILD_TYPE '${METAMASK_BUILD_TYPE}' is not valid. Please set it to one of the following: ${VALID_METAMASK_BUILD_TYPES}"
			exit 1
	esac
	
	#TODO: Add check for valid METAMASK_BUILD_TYPE once commands are fully refactored
}

# ─────────────────────────────────────────────────────────────────────────────
# Load build configuration from builds.yml
# Used when GITHUB_ACTIONS is set (workflow already set secrets; this fills CONFIGURATION, IS_SIM_BUILD, etc.)
# ─────────────────────────────────────────────────────────────────────────────
loadBuildConfig() {
	local build_type="$1"
	local environment="$2"

	# GitHub Actions passes the concrete builds.yml key (e.g. main-e2e-bs-with-srp).
	# Without this, `main e2e` always resolves to generic `main-e2e` (simulator-only),
	# while CI steps still expect BrowserStack/device artifacts — IPAs never export.
	local build_name
	if [ -n "${BUILD_CONFIG_NAME:-}" ]; then
		build_name="$BUILD_CONFIG_NAME"
		echo ""
		echo "📦 Using BUILD_CONFIG_NAME from environment: '${build_name}'"
	else
		# Normalize environment name (production -> prod for build name)
		local normalized_env="$environment"
		case "$environment" in
			production) normalized_env="prod" ;;
		esac
		build_name="${build_type}-${normalized_env}"
	fi

	echo ""
	echo "📦 Loading configuration from builds.yml for '${build_name}'..."
	echo ""

	# Load config using apply-build-config.js
	local config_output
	config_output=$(node "${__DIRNAME__}/apply-build-config.js" "${build_name}" --export 2>&1)
	local exit_code=$?

	if [ $exit_code -ne 0 ]; then
		echo "❌ Failed to load build configuration"
		echo ""
		echo "Error: ${config_output}"
		echo ""
		echo "Available builds can be found in builds.yml"
		echo "Run 'node scripts/validate-build-config.js' to check config validity."
		return 1
	fi

	# Apply the configuration (exports environment variables)
	eval "$config_output"

	echo "✅ Configuration loaded from builds.yml"
	echo "   Build: ${build_name}"
	echo ""

	return 0
}

prebuild_ios(){
	# Generate xcconfig files for CircleCI
	if [ "$PRE_RELEASE" = true ] ; then
		echo "" > ios/debug.xcconfig
		echo "" > ios/release.xcconfig
	fi
	# Required to install mixpanel dep
	git submodule update --init --recursive
	unset PREFIX
  # Create GoogleService-Info.plist file to be used by the Firebase services.
  # MetaMask Internal has its own Firebase app (io.metamask.MetaMask-Internal). CI passes it as
  # GOOGLE_SERVICES_B64_IOS; local builds can set GOOGLE_SERVICES_B64_IOS_INTERNAL in .js.env.
  if [ "$MM_APP_VARIANT" = "internal" ] && [ -n "$GOOGLE_SERVICES_B64_IOS_INTERNAL" ]; then
    GOOGLE_SERVICES_B64_IOS="$GOOGLE_SERVICES_B64_IOS_INTERNAL"
  fi
  # Check if GOOGLE_SERVICES_B64_IOS is set
  if [ ! -z "$GOOGLE_SERVICES_B64_IOS" ]; then
    echo -n $GOOGLE_SERVICES_B64_IOS | base64 -d > ./ios/GoogleServices/GoogleService-Info.plist
    echo "GoogleService-Info.plist has been created successfully."
    # Ensure the file has read and write permissions
    chmod 664 ./ios/GoogleServices/GoogleService-Info.plist
  else
    echo "GOOGLE_SERVICES_B64_IOS is not set in the .env file."
    exit 1
  fi
}

prebuild_android(){
	# Copy JS files for injection
	yes | cp -rf app/core/InpageBridgeWeb3.js android/app/src/main/assets/.
	# Copy fonts with iconset
	yes | cp -rf ./app/fonts/Metamask.ttf ./android/app/src/main/assets/fonts/Metamask.ttf

	#Create google-services.json file to be used by the Firebase services.
	# Check if GOOGLE_SERVICES_B64_ANDROID is set
	if [ ! -z "$GOOGLE_SERVICES_B64_ANDROID" ]; then
		echo -n $GOOGLE_SERVICES_B64_ANDROID | base64 -d > ./android/app/google-services.json
		echo "google-services.json has been created successfully."
		# Ensure the file has read and write permissions
		chmod 664 ./android/app/google-services.json
	else
		echo "GOOGLE_SERVICES_B64_ANDROID is not set in the .env file."
		exit 1
	fi

	if [ "$PRE_RELEASE" = false ] ; then
		if [ -e $ANDROID_ENV_FILE ]
		then
			source $ANDROID_ENV_FILE
		fi
	fi
}

# MM_APP_VARIANT=internal packages the MetaMask Internal app (builds.yml *-internal builds),
# or runs its debug variant locally (yarn start:ios:internal / start:android:internal).
checkAppVariant(){
	if [ -z "$MM_APP_VARIANT" ] ; then
		return
	fi
	if [ "$MM_APP_VARIANT" != "internal" ] ; then
		printError "MM_APP_VARIANT '${MM_APP_VARIANT}' is not recognized! Only internal is supported"
		exit 1
	fi
}

# Builds and installs the Main APK for local development
buildAndroidMainLocal(){
	prebuild_android
	#react-native run-android --port=$WATCHER_PORT --variant=prodDebug --active-arch-only
	yarn expo run:android --no-install --port $WATCHER_PORT --variant 'prodDebug' --device
}

# Builds and installs the MetaMask Internal APK for local development
buildAndroidInternalLocal(){
	prebuild_android
	yarn expo run:android --no-install --port $WATCHER_PORT --variant 'internalDebug' --app-id io.metamask.internal --device
}

# Builds and installs the Flask APK for local development
buildAndroidFlaskLocal(){
	prebuild_android
	#react-native run-android --port=$WATCHER_PORT --variant=flaskDebug --active-arch-only
	yarn expo run:android --no-install  --port $WATCHER_PORT --variant 'flaskDebug' --device
}

# Builds and installs the Main iOS app for local development
buildIosMainLocal(){
	prebuild_ios
	yarn expo run:ios --no-install --configuration Debug --port $WATCHER_PORT --scheme "MetaMask" --device "$IOS_SIMULATOR"
}

# Builds and installs the MetaMask Internal iOS app for local development
buildIosInternalLocal(){
	prebuild_ios
	yarn expo run:ios --no-install --configuration Debug-Internal --port $WATCHER_PORT --scheme "MetaMask-Internal" --device "$IOS_SIMULATOR"
}

# Builds and installs the Flask iOS app for local development
buildIosFlaskLocal(){
	prebuild_ios
	yarn expo run:ios --no-install --configuration Debug --port $WATCHER_PORT --scheme "MetaMask-Flask" --device "$IOS_SIMULATOR"
}

# Generates the iOS binary for the given scheme and configuration
# Optional second argument overrides CONFIGURATION (e.g. Release-Internal for the MetaMask-Internal scheme)
generateIosBinary() {
	scheme="$1"
	configuration="${2:-${CONFIGURATION:-"Release"}}"

	# Check if configuration is valid
	if [ "$configuration" != "Debug" ] && [ "$configuration" != "Release" ] && [ "$configuration" != "Release-Internal" ] ; then
		# Configuration is not recognized
		echo "Configuration $configuration is not recognized! Only Debug, Release, and Release-Internal are supported"
		exit 1
	fi

	# Check if scheme is valid
	if [ "$scheme" != "MetaMask" ] && [ "$scheme" != "MetaMask-Flask" ] && [ "$scheme" != "MetaMask-Internal" ] ; then
		# Scheme is not recognized
		echo "Scheme $scheme is not recognized! Only MetaMask, MetaMask-Flask, and MetaMask-Internal are supported"
		exit 1
	fi

	# PROFILE: 'development' or 'release' (set in builds.yml, defaults to 'release')
	local profile="${PROFILE:-release}"

	if [ "$scheme" = "MetaMask" ] ; then
		if [ "$profile" = "development" ] ; then
			exportOptionsPlist="MetaMask/IosExportOptionsMetaMaskDevelopment.plist"
		else
			exportOptionsPlist="MetaMask/IosExportOptionsMetaMaskRelease.plist"
		fi
	elif [ "$scheme" = "MetaMask-Flask" ] ; then
		if [ "$profile" = "development" ] ; then
			exportOptionsPlist="MetaMask/IosExportOptionsMetaMaskFlaskDevelopment.plist"
		else
			exportOptionsPlist="MetaMask/IosExportOptionsMetaMaskFlaskRelease.plist"
		fi
	elif [ "$scheme" = "MetaMask-Internal" ] ; then
		if [ "$profile" = "development" ] ; then
			echo "PROFILE=development is not supported for MetaMask-Internal; only App Store (TestFlight) signing is configured"
			exit 1
		fi
		exportOptionsPlist="MetaMask/IosExportOptionsMetaMaskInternalRelease.plist"
	fi

	echo "exportOptionsPlist: $exportOptionsPlist"
	echo "Generating archive packages for $scheme in $configuration configuration"
	# E2E builds compile AppDelegate's `#elseif E2E` deeplink fallback (keyless Branch drops custom-scheme URLs)
	local -a e2eOverrides=()
	if [ "$METAMASK_ENVIRONMENT" = "e2e" ]; then
		e2eOverrides=('SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) E2E')
	fi

	if [ "$IS_SIM_BUILD" = "true" ]; then
    	echo "Binary build type: Simulator"
		xcodebuild -workspace MetaMask.xcworkspace -scheme $scheme -configuration $configuration -sdk iphonesimulator -derivedDataPath build "${e2eOverrides[@]}"
	fi
	
	if [ "$IS_DEVICE_BUILD" = "true" ] || [ "$IS_SIM_BUILD" != "true" ]; then
		echo "Binary build type: Device"

		# When SKIP_SIGNING=true (CI split compile/sign), archive unsigned (iOS SDK
		# rejects ad-hoc `CODE_SIGN_IDENTITY=-`), and defer signing + IPA export to
		# the trusted sign job.
		local -a archiveOverrides=()
		if [ "${SKIP_SIGNING:-false}" = "true" ]; then
			archiveOverrides=(
				CODE_SIGNING_ALLOWED=NO
				CODE_SIGNING_REQUIRED=NO
				"CODE_SIGN_IDENTITY="
				"PROVISIONING_PROFILE_SPECIFIER="
			)
			echo "SKIP_SIGNING=true: archiving unsigned (signing and export deferred to sign job)"
		elif [ "$profile" = "development" ] && [ "$configuration" = "Release" ]; then
			archiveOverrides=(
				CODE_SIGN_STYLE=Manual
				"PROVISIONING_PROFILE_SPECIFIER=development-metamask"
				"CODE_SIGN_IDENTITY=Apple Development"
			)
			echo "Overriding signing: using development certificate and profile for Release archive"
		fi

		# CI passes the UUID of the profile it installed, so the profile can be renamed
		# in the Apple Developer portal without editing the Xcode project.
		if [ "${SKIP_SIGNING:-false}" != "true" ] && [ "$scheme" = "MetaMask-Internal" ] && [ -n "${IOS_PROVISIONING_PROFILE_UUID:-}" ]; then
			archiveOverrides=("PROVISIONING_PROFILE_SPECIFIER=$IOS_PROVISIONING_PROFILE_UUID")
			exportOptionsPlist="$(mktemp -d)/IosExportOptionsMetaMaskInternalRelease.plist"
			cp MetaMask/IosExportOptionsMetaMaskInternalRelease.plist "$exportOptionsPlist"
			/usr/libexec/PlistBuddy -c "Set :provisioningProfiles:io.metamask.MetaMask-Internal $IOS_PROVISIONING_PROFILE_UUID" "$exportOptionsPlist"
			echo "Overriding signing: using provisioning profile $IOS_PROVISIONING_PROFILE_UUID"
		fi

		# MetaMask Internal shows its environment on the icon (AppIcon-Internal-<environment>).
		# The suffix is a custom setting so Pods resource bundles don't look for the icon set.
		if [ "$scheme" = "MetaMask-Internal" ] && [ -d "MetaMask/Images.xcassets/AppIcon-Internal-$METAMASK_ENVIRONMENT.appiconset" ]; then
			archiveOverrides+=("MM_INTERNAL_APP_ICON_SUFFIX=-$METAMASK_ENVIRONMENT")
			echo "Using app icon AppIcon-Internal-$METAMASK_ENVIRONMENT"
		fi

		xcodebuild -workspace MetaMask.xcworkspace -scheme "$scheme" -configuration "$configuration" archive -archivePath "build/$scheme.xcarchive" -destination generic/platform=ios "${archiveOverrides[@]}" "${e2eOverrides[@]}" || return 1
		if [ "${SKIP_SIGNING:-false}" = "true" ]; then
			echo "SKIP_SIGNING=true: skipping IPA export (handled by trusted sign job)"
		else
			echo "Generating ipa for $scheme"
			xcodebuild -exportArchive -archivePath build/$scheme.xcarchive -exportPath build/output -exportOptionsPlist $exportOptionsPlist
		fi
	fi

}

# Generates the Android binary for the given scheme and configuration
generateAndroidBinary() {
	# Prod, Flask
	local flavor="$1"
	# Lowercase flavor string
	local lowercaseFlavor=$(echo "$flavor" | tr '[:upper:]' '[:lower:]')
	# Debug or Release configuration
	local configuration="${CONFIGURATION:-"Release"}"
	# Lowercase configuration string
	local lowercaseConfiguration=$(echo "$configuration" | tr '[:upper:]' '[:lower:]')
	# Construct assemble task
	local assembleApkTask="app:assemble${flavor}${configuration}"
	# Construct checksum command
	local checkSumCommand="build:android:checksum:${lowercaseFlavor}"
	# Create assemble test APK task
	local assembleTestApkTask=""
	# Define React Native Architecture arg
	local reactNativeArchitecturesArg=""
	# Define Test build type arg
	local testBuildTypeArg=""
	# Define Gradle logging flags for E2E builds
	local gradleLoggingFlags=""
	# Optional Gradle init script used by Namespace remote build cache trials.
	local -a gradleInitScriptArg=()

	# Check if configuration is valid
	if [ "$configuration" != "Debug" ] && [ "$configuration" != "Release" ] ; then
		# Configuration is not recognized
		echo "Configuration $configuration is not recognized! Only Debug and Release are supported"
		exit 1
	fi

	# Check if flavor is valid
	if [ "$flavor" != "Prod" ] && [ "$flavor" != "Flask" ] && [ "$flavor" != "Internal" ] ; then
		# Flavor is not recognized
		echo "Flavor $flavor is not recognized! Only Prod, Flask, Internal are supported"
		exit 1
	fi

	if [ -n "${GRADLE_INIT_SCRIPT:-}" ] ; then
		gradleInitScriptArg=(--init-script "$GRADLE_INIT_SCRIPT")
	fi

	if [ "$configuration" = "Debug" ] || [ "$METAMASK_ENVIRONMENT" = "e2e" ] ; then
		# Define assemble test APK task
		assembleTestApkTask="app:assemble${flavor}${configuration}AndroidTest"
		# Define test build type arg
		testBuildTypeArg="-DtestBuildType=${lowercaseConfiguration}"

		# Memory optimization for E2E builds (Keep an eye out if this breaks outside of E2E CI builds)
		# BrowserStack builds target real ARM devices, so skip x86_64-only restriction.
		if [ "$METAMASK_ENVIRONMENT" = "e2e" ] && [ "${IS_BROWSERSTACK_BUILD:-false}" != "true" ] ; then
			# CI restricts to x86_64 emulators unless a build explicitly opts into arm64
			# (e.g. the scheduled build for Apple Silicon emulators). Local builds always
			# include both so they run on Apple Silicon.
			if [ "${CI:-false}" = "true" ] && [ "${E2E_INCLUDE_ARM64:-false}" != "true" ] ; then
				reactNativeArchitecturesArg="-PreactNativeArchitectures=x86_64"
			else
				reactNativeArchitecturesArg="-PreactNativeArchitectures=x86_64,arm64-v8a"
			fi
			# Enable verbose logging for E2E builds to help diagnose build failures
			gradleLoggingFlags="--stacktrace --info"
			# Disable expo-updates delay-load-app to prevent ANR on release-like E2E builds.
			# expo-updates defaults this to true, which causes a blocking launchAssetFile
			# call when useDeveloperSupport=false (main-e2e / Appium builds).
			exUpdatesArgs="-PEX_UPDATES_ANDROID_DELAY_LOAD_APP=false"
		fi
	fi

	# Generate Android APKs
	echo "Generating Android binary for ($flavor) flavor with ($configuration) configuration"
	./gradlew "${gradleInitScriptArg[@]}" $assembleApkTask $assembleTestApkTask $testBuildTypeArg $reactNativeArchitecturesArg $gradleLoggingFlags $exUpdatesArgs

	# Only build the AAB for production (Play Store distribution).
	# All non-prod environments (rc, beta, exp, test, e2e, dev) skip the AAB to
	# save CI time — they are distributed via APK or BrowserStack, not Play Store.
	if [ "$configuration" = "Release" ] && [ "$METAMASK_ENVIRONMENT" = "production" ] ; then
		# Generate AAB bundle
		bundleConfiguration="bundle${flavor}Release"
		echo "Generating AAB bundle for ($flavor) flavor with ($configuration) configuration"
		./gradlew $bundleConfiguration

		# Generate checksum (skipped when unsigned; sign job produces final signed AAB)
		if [ "${SKIP_SIGNING:-false}" != "true" ]; then
			echo "Generating checksum for ($flavor) flavor with ($configuration) configuration"
			yarn $checkSumCommand
		fi
	fi

	# Verify APK files were created
	echo ""
	echo "📦 Verifying APK outputs..."
	local appApkPath="app/build/outputs/apk/${lowercaseFlavor}/${lowercaseConfiguration}/app-${lowercaseFlavor}-${lowercaseConfiguration}.apk"
	if [ "${SKIP_SIGNING:-false}" = "true" ] && [ ! -f "$appApkPath" ]; then
		appApkPath="app/build/outputs/apk/${lowercaseFlavor}/${lowercaseConfiguration}/app-${lowercaseFlavor}-${lowercaseConfiguration}-unsigned.apk"
	fi
	local testApkPath="app/build/outputs/apk/androidTest/${lowercaseFlavor}/${lowercaseConfiguration}/app-${lowercaseFlavor}-${lowercaseConfiguration}-androidTest.apk"
	if [ "${SKIP_SIGNING:-false}" = "true" ] && [ ! -f "$testApkPath" ]; then
		testApkPath="app/build/outputs/apk/androidTest/${lowercaseFlavor}/${lowercaseConfiguration}/app-${lowercaseFlavor}-${lowercaseConfiguration}-androidTest-unsigned.apk"
	fi
	
	# Verify APK exists
	if [ -f "$appApkPath" ]; then
		echo "✅ App APK found: $appApkPath ($(du -h "$appApkPath" | cut -f1))"
	else
		echo "❌ App APK NOT found at: $appApkPath"
		cd ..
		return 1
	fi
	
	# Only verify test APK if it was supposed to be built
	if [ -n "$assembleTestApkTask" ]; then
		# Verify test APK exists
		if [ -f "$testApkPath" ]; then
			echo "✅ Test APK found: $testApkPath ($(du -h "$testApkPath" | cut -f1))"
		else
			echo "❌ Test APK NOT found at: $testApkPath"
			cd ..
			return 1
		fi
	fi
	echo ""

	# Change directory back out
	cd ..
}

createEnvFile() {
	echo "📝 Creating .env file from environment variables..."

	# Derive build name from current METAMASK_BUILD_TYPE + METAMASK_ENVIRONMENT
	local build_type="${METAMASK_BUILD_TYPE:-main}"
	local environment="${METAMASK_ENVIRONMENT:-production}"
	local normalized_env="$environment"
	case "$environment" in
		production) normalized_env="prod" ;;
	esac
	local build_name="${build_type}-${normalized_env}"

	# Read env keys from builds.yml. Any env var set in the shell (from builds.yml,
	# workflow, or feature flags) that matches a key in builds.yml will be written to .env.
	# Secrets stay out of .env: the workflow step already has them in its environment.
	local builds_yml_keys
	builds_yml_keys=$(node -e "
		const yaml = require('js-yaml');
		const fs = require('fs');
		const config = yaml.load(fs.readFileSync('${__DIRNAME__}/../builds.yml', 'utf8'));
		const build = config.builds['${build_name}'];
		if (!build) { console.error('Build not found: ${build_name}'); process.exit(1); }
		Object.keys(build.env || {}).forEach(k => console.log(k));
	")

	if [ $? -ne 0 ]; then
		echo "❌ Failed to read builds.yml for build '${build_name}'"
		return 1
	fi

	> .env
	local exported_count=0
	while IFS= read -r var; do
		if [ -n "${!var+x}" ]; then
			value="${!var}"
			echo "${var}=${value}" >> .env
			exported_count=$((exported_count + 1))
		fi
	done <<< "$builds_yml_keys"

	echo "📄 .env file created with ${exported_count} variables (from build: ${build_name})"
}

buildExpoUpdate() {
	echo "Build Expo Update $METAMASK_BUILD_TYPE started..."
	
	# Create .env file and export environment variables
	createEnvFile
	
	# Verify .env file was created and source it
	if [ -f ".env" ]; then
		echo "✅ .env file exists at $(pwd)/.env"
		echo "📊 .env file contains $(wc -l < .env | tr -d ' ') lines"
		# Show first few variables (without values for security)
		echo "📝 Sample variables in .env:"
		head -n 5 .env | cut -d= -f1 | sed 's/^/  - /'
		
		# Source the .env file to ensure variables are loaded
		echo "🔄 Sourcing .env file to load variables..."
		set -a  # automatically export all variables
		source .env
		set +a  # turn off automatic export
		echo "✅ .env file sourced successfully"
	else
		echo "⚠️ WARNING: .env file was not created!"
	fi
	
	if [ -z "${EXPO_TOKEN}" ]; then
		echo "::error title=Missing EXPO_TOKEN::EXPO_TOKEN secret is not configured. Cannot authenticate with Expo." >&2
		exit 1
	fi

	# Validate required Expo Update environment variables
	if [ -z "${EXPO_CHANNEL}" ]; then
		echo "::error title=Missing EXPO_CHANNEL::EXPO_CHANNEL environment variable is not set. Cannot publish update." >&2
		exit 1
	fi

	if [ -z "${EXPO_KEY_PRIV}" ]; then
		echo "::error title=Missing EXPO_KEY_PRIV::EXPO_KEY_PRIV secret is not configured. Cannot sign update." >&2
		exit 1
	fi

	# Prepare Expo update signing key
	mkdir -p keys
	echo "Writing Expo private key to ./keys/private-key.pem"
	printf '%s' "${EXPO_KEY_PRIV}" > keys/private-key.pem

	if [ ! -f keys/private-key.pem ]; then
		echo "::error title=Missing signing key::keys/private-key.pem not found. Ensure the signing key step ran successfully." >&2
		exit 1
	fi

	echo "🚀 Publishing EAS update..."

	echo "ℹ️ Git head: $(git rev-parse HEAD)"
	echo "ℹ️ Checking for eas script in package.json..."
	if ! grep -q '"eas": "eas"' package.json; then
		echo "::error title=Missing eas script::package.json does not include an \"eas\" script. Commit hash: $(git rev-parse HEAD)." >&2
		exit 1
	fi

	echo "ℹ️ Available yarn scripts containing eas:"
	yarn run --json | grep '"name":"eas"' || true

	# Run platforms based on OTA_PUSH_PLATFORM environment variable (default: all)
	# Run sequentially to avoid LavaMoat lockdown serializer conflicts
	# when bundling multiple platforms simultaneously
	#
	# --clear-cache is required: Babel inlines process.env (secrets included) at
	# transform time, and Expo CLI disables Metro's resetCache unless --clear is
	# passed. The transform cache is not keyed on env, so a cache written by any
	# earlier bundle without the secrets would otherwise ship them as undefined.
	OTA_PUSH_PLATFORM="${OTA_PUSH_PLATFORM:-all}"
	
	# Track exit codes to ensure failures propagate
	local ios_exit_code=0
	local android_exit_code=0
	
	if [ "$OTA_PUSH_PLATFORM" = "all" ] || [ "$OTA_PUSH_PLATFORM" = "ios" ]; then
		echo "📱 Publishing iOS update..."
		yarn run eas update \
			--platform ios \
			--channel "${EXPO_CHANNEL}" \
			--private-key-path "./keys/private-key.pem" \
			--message "${UPDATE_MESSAGE}" \
			--non-interactive \
			--clear-cache \
			--emit-metadata
		ios_exit_code=$?
		
		if [ $ios_exit_code -ne 0 ]; then
			echo "::error title=iOS update failed::iOS EAS update command failed with exit code ${ios_exit_code}" >&2
		fi
	fi

	if [ "$OTA_PUSH_PLATFORM" = "all" ] || [ "$OTA_PUSH_PLATFORM" = "android" ]; then
		echo "🤖 Publishing Android update..."
		yarn run eas update \
			--platform android \
			--channel "${EXPO_CHANNEL}" \
			--private-key-path "./keys/private-key.pem" \
			--message "${UPDATE_MESSAGE}" \
			--non-interactive \
			--clear-cache \
			--emit-metadata
		android_exit_code=$?
		
		if [ $android_exit_code -ne 0 ]; then
			echo "::error title=Android update failed::Android EAS update command failed with exit code ${android_exit_code}" >&2
		fi
	fi

	# Check for failures and exit accordingly
	if [ $ios_exit_code -ne 0 ] || [ $android_exit_code -ne 0 ]; then
		echo "::error title=EAS update failed::One or more platform updates failed. iOS exit code: ${ios_exit_code}, Android exit code: ${android_exit_code}" >&2
		exit 1
	fi
	
	if [ "$OTA_PUSH_PLATFORM" = "all" ]; then
		echo "✅ EAS updates published for both platforms"
	else
		echo "✅ EAS update published for ${OTA_PUSH_PLATFORM}"
	fi
}

buildAndroid() {
	echo "Build Android $METAMASK_BUILD_TYPE started..."
	if [ "$METAMASK_BUILD_TYPE" == "main" ] ; then
		checkAppVariant
		if [ "$IS_LOCAL" = true ] ; then
			if [ "$MM_APP_VARIANT" = "internal" ] ; then
				buildAndroidInternalLocal
			else
				buildAndroidMainLocal
			fi
		else
			# Prepare Android dependencies
			prebuild_android
			# Go to android directory
			cd android
			# Generate Android binary
			if [ "$MM_APP_VARIANT" = "internal" ] ; then
				generateAndroidBinary "Internal"
			else
				generateAndroidBinary "Prod"
			fi
		fi
	elif [ "$METAMASK_BUILD_TYPE" == "flask" ] ; then
		if [ "$IS_LOCAL" = true ] ; then
			buildAndroidFlaskLocal
		else
			# Prepare Android dependencies
			prebuild_android
			# Go to android directory
			cd android
			# Generate Android binary
			generateAndroidBinary "Flask"
		fi
	else
		printError "METAMASK_BUILD_TYPE '${METAMASK_BUILD_TYPE}' is not recognized."
		exit 1
	fi
}

buildIos() {
	echo "Build iOS $METAMASK_BUILD_TYPE started..."
	if [ "$METAMASK_BUILD_TYPE" == "main" ] ; then
		checkAppVariant
		if [ "$IS_LOCAL" = true ] ; then
			if [ "$MM_APP_VARIANT" = "internal" ] ; then
				buildIosInternalLocal
			else
				buildIosMainLocal
			fi
		else
			# Prepare iOS dependencies
			prebuild_ios
			# Go to ios directory
			cd ios
			# Generate iOS binary
			if [ "$MM_APP_VARIANT" = "internal" ] ; then
				generateIosBinary "MetaMask-Internal" "Release-Internal"
			else
				generateIosBinary "MetaMask"
			fi
		fi
	elif [ "$METAMASK_BUILD_TYPE" == "flask" ] ; then
		if [ "$IS_LOCAL" = true ] ; then
			buildIosFlaskLocal
		else
			# Prepare iOS dependencies
			prebuild_ios
			# Go to ios directory
			cd ios
			# Generate iOS binary
			generateIosBinary "MetaMask-Flask"
		fi
	else
		printError "METAMASK_BUILD_TYPE '${METAMASK_BUILD_TYPE}' is not recognized"
		exit 1
	fi
}

startWatcher() {
	if [ "$SHOULD_CLEAN_WATCHER_CACHE" = true ]; then
		# Clean watcher cache, then start the watcher
		echo "Cleaning watcher cache and starting the watcher..."
		watchman watch-del-all
		rm -rf $TMPDIR/metro-cache
		yarn expo start --port $WATCHER_PORT --clear
	else
		# Start the watcher
		echo "Starting the watcher..."
		yarn expo start --port $WATCHER_PORT
	fi
}

# TODO: Refactor this check to be environment specific
checkAuthToken() {
	local propertiesFileName="$1"

	if [ -n "${MM_SENTRY_AUTH_TOKEN}" ]; then
		# Use | as delimiter to avoid conflicts with special characters in auth token (e.g., /)
		sed -i'' -e "s|auth.token.*|auth.token=${MM_SENTRY_AUTH_TOKEN}|" "./${propertiesFileName}";
	elif ! grep -qE '^auth.token=[[:alnum:]]+$' "./${propertiesFileName}"; then
		if [ "$METAMASK_ENVIRONMENT" == "production" ]; then
			printError "Missing auth token in '${propertiesFileName}'; add the token, or set it as MM_SENTRY_AUTH_TOKEN"
			exit 1
		else
			echo "Missing auth token in '${propertiesFileName}'; add the token, or set it as MM_SENTRY_AUTH_TOKEN"
		fi
	fi

	if [ ! -e "./${propertiesFileName}" ]; then
		if [ -n "${MM_SENTRY_AUTH_TOKEN}" ]; then
			cp "./${propertiesFileName}.example" "./${propertiesFileName}"
			# Use | as delimiter to avoid conflicts with special characters in auth token (e.g., /)
			sed -i'' -e "s|auth.token.*|auth.token=${MM_SENTRY_AUTH_TOKEN}|" "./${propertiesFileName}";
		else
			if [ "$METAMASK_ENVIRONMENT" == "production" ]; then
				printError "Missing '${propertiesFileName}' file (see '${propertiesFileName}.example' or set MM_SENTRY_AUTH_TOKEN to generate)"
				exit 1
			else
				echo "Missing '${propertiesFileName}' file (see '${propertiesFileName}.example' or set MM_SENTRY_AUTH_TOKEN to generate)"
			fi
		fi
	fi
}

checkParameters "$@"


printTitle

# ─────────────────────────────────────────────────────────────────────────────
# Load build configuration from builds.yml (all platforms including expo-update).
# GHA sets secrets via the workflow; local dev sources .js.env for overrides.
# Local: .js.env is applied after loadBuildConfig so it overrides (see below).
# ─────────────────────────────────────────────────────────────────────────────

BUILD_TYPE_FOR_CONFIG=$(echo "$METAMASK_BUILD_TYPE" | tr '[:upper:]' '[:lower:]')
if ! loadBuildConfig "$BUILD_TYPE_FOR_CONFIG" "$METAMASK_ENVIRONMENT"; then
	echo "❌ Build configuration failed. Exiting."
	exit 1
fi

# Local builds: .js.env overrides builds.yml (takes precedence)
if [ -z "${GITHUB_ACTIONS:-}" ] && [ -e "$JS_ENV_FILE" ]; then
	source "$JS_ENV_FILE"
fi

# Native-build-specific flags (not needed for expo-update)
if [ "$PLATFORM" != "expo-update" ]; then
	# Set flags for main builds
	if [ "$METAMASK_BUILD_TYPE" == "main" ]; then
		export GENERATE_BUNDLE=true # Used only for Android
		export PRE_RELEASE=true # Used mostly for iOS, for Android only deletes old APK and installs new one
	fi
fi

if [ "$METAMASK_ENVIRONMENT" == "e2e" ]; then
	export IGNORE_BOXLOGS_DEVELOPMENT="true"
fi

if [ "$METAMASK_ENVIRONMENT" == "production" ]; then
	echo "RELEASE SENTRY PROPS"
	checkAuthToken 'sentry.release.properties'
	export SENTRY_PROPERTIES="${REPO_ROOT_DIR}/sentry.release.properties"
else
	echo "DEBUG SENTRY PROPS"
	checkAuthToken 'sentry.debug.properties'
	export SENTRY_PROPERTIES="${REPO_ROOT_DIR}/sentry.debug.properties"
fi

# Update Expo channel configuration based on environment
# Skip when running Expo updates, as channel is managed externally in that flow
if [ "$PLATFORM" != "expo-update" ]; then
	echo "Updating Expo channel configuration..."
	node "${__DIRNAME__}/update-expo-channel.js"
fi

if [ "$PLATFORM" == "ios" ]; then
	# we don't care about env file in CI
	if [ -f "$IOS_ENV_FILE" ] || [ "$CI" = true ]; then
		buildIos
	else
		envFileMissing $IOS_ENV_FILE
	fi
elif [ "$PLATFORM" == "android" ]; then
	# we don't care about env file in CI
	if [ -f "$ANDROID_ENV_FILE" ] || [ "$CI" = true ]; then
		buildAndroid
	else
		envFileMissing $ANDROID_ENV_FILE
	fi
elif [ "$PLATFORM" == "expo-update" ]; then
	# we don't care about env file in CI
	buildExpoUpdate
elif [ "$PLATFORM" == "watcher" ]; then
	startWatcher
fi
