# ASCEND Native Android (R10 migration)

This project is the standalone Kotlin + Jetpack Compose Android implementation of ASCEND. It does not embed the website in a WebView.

## Source of truth

The native client is being ported against the ASCEND R10 web application and uses the existing protected Vercel API for mentor conversations and personalized plan generation. API provider secrets are never packaged in the app.

## Current native implementation

- Native Compose navigation for Home, Guides, Chat, Progress, and Profile.
- R10 content catalog bundled locally: 37 guides, 18 habit tasks, and 7 guide categories.
- Local device storage for XP, daily check-offs, studied guides, favorites, streaks, chat histories, custom mentor groups, and the 30-day personal plan.
- Barrett, Chico, Sean, Duo, Trio, and custom mentor groups use the existing server chat endpoints.
- Photo attachment picker with explicit consent before transmitting an image to an AI provider.
- Progress photo archive with before/after comparison, private blur mode, and backup import/export including images.
- R10's 16 achievements, locally persisted and restored through backups.
- Native 30-day plan generation and revision using the existing plan API.
- Native guide detail and guided practice step timer.
- Theme, language, privacy toggles, local data erase, and JSON backup export.

## Build

Open the android/ directory in Android Studio, install Android SDK Platform 36, sync Gradle, and run the app configuration.

For a debug APK run: cd android && ./gradlew assembleDebug

Output: app/build/outputs/apk/debug/app-debug.apk.

The debug package uses the application ID com.manyci.ascend.debug. The production package ID is com.manyci.ascend.

## Data and privacy notes

Plan state, chat history, profile, and progress are stored locally on the device. Message text and any explicitly consented image are sent to the ASCEND server and then to the configured AI provider to produce a response. Photo data is not sent merely by selecting a file.

## Migration status

The native app is an incremental port. Browser-only features that have not yet been reimplemented natively must not be described as complete. Remaining parity work includes advanced guided demos/animations, notification scheduling, and full chat actions such as edit/regenerate/retry, partial-success recovery, and autonomous group turns. These must be completed and tested before calling the native migration feature-complete.
