# ASCEND Android

The Android app is being migrated from the hosted WebView shell to native Kotlin + Jetpack Compose.

## Current native-alpha scope
- Native Compose navigation and screens for Home, Guides, Chat, Progress, and Profile.
- The full guide catalog and habit-task catalog are bundled as local JSON assets.
- Home task check-offs and XP are stored locally with Preferences DataStore.
- Barrett chat sends requests to the existing protected ASCEND API on Vercel. No provider API keys are shipped in the APK.
- The launcher icon uses `ASCEND/design-reference/textures/texture-01.png`.

## Open in Android Studio
Open this `android/` directory, allow Gradle sync to finish, then Run on an Android device or emulator.

## Build a debug APK
Build -> Generate App Bundles or APKs -> Build APK(s).

Output:
`app/build/outputs/apk/debug/app-debug.apk`

## Important
This is the first native migration milestone, not yet full feature parity with the web application. The native app currently has local daily habit progress, native guide browsing, and Barrett text chat. The 30-day plan generator, photo analysis/attachments, full chat history/mentor modes, practice timers/demos, backups, settings, and migration of existing web data remain to be ported and tested. Keep using the web app for those features until the native milestones are complete.
