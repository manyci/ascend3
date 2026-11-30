# ASCEND Native Android (R10 migration)

This project is the standalone Kotlin + Jetpack Compose Android implementation of ASCEND. It does not embed the website in a WebView.

## Source of truth

The native client is being ported against the ASCEND R10 web application and uses the existing protected Vercel API for mentor conversations and personalized plan generation. API provider secrets are never packaged in the app.

## Current native implementation

- Native Compose navigation for Home, Guides, Chat, Progress, and Profile.
- R10 content catalog bundled locally: 37 guides, 18 habit tasks, and 7 guide categories.
- Local device storage for XP, daily check-offs, studied guides, favorites, streaks, achievement unlocks, chat histories, custom mentor groups, resumable practice sessions, and the 30-day personal plan.
- Barrett, Chico, Sean, Duo, Trio, and custom mentor groups use the existing server chat endpoints.
- Chat message editing, answer regeneration, retry, partial Duo/Trio recovery, and configurable autonomous group continuation.
- Photo attachment picker with explicit consent before transmitting an image to an AI provider.
- R10's 16 achievements, locally persisted and restored through backups.
- Native 30-day plan generation and revision using the existing plan API, including active plan merge behavior; progression mode is forwarded as the R10 cultureMode to mentor and plan endpoints.
- All 37 R10 practice routines and 106 steps, with repetitions/sets, timers, phase selection, session stats, and resumable progress.
- Native AndroidSVG rendering for all 30 registered R10 anatomical SVG rigs, including source-defined views and phase variants; a native phase loop switches between the three technique states.
- Dedicated native Compose Canvas demos for eye tracking, near/far focus, lymphatic drainage, under-eye/jawline/cheek/forehead/masseter massage, and neck curls, with phase-specific movement and anatomical focus zones.
- Progress photo archive with before/after comparison, private blur mode, and backup import/export including images.
- Daily Android reminders at a user-selected local time, skipped when all daily tasks are complete and restored after reboot.
- Theme and Russian/English interface localization across navigation, profile/settings, guides, practice, chat, plans, achievements, and the progress-photo flows; Standard/Looksmaxxing progression mode, privacy toggles, local data erase, and JSON backup export/import.

## Build

Open the android/ directory in Android Studio, install Android SDK Platform 36, sync Gradle, and run the app configuration.

For full anatomical demo assets, run `node android/scripts/generate-practice-demos.cjs` from the repository root (Node.js 22). The Android CI runs this automatically before compiling.

For a debug APK run: cd android && ./gradlew assembleDebug

Output: app/build/outputs/apk/debug/app-debug.apk.

The debug package uses the application ID com.manyci.ascend.debug. The production package ID is com.manyci.ascend.

## Data and privacy notes

Plan state, chat history, profile, and progress are stored locally on the device. Message text and any explicitly consented image are sent to the ASCEND server and then to the configured AI provider to produce a response. Photo data is not sent merely by selecting a file.

## Migration status

The native app is an incremental port. Browser-only features that have not yet been reimplemented natively must not be described as complete. Remaining parity work includes translating all long-form guide/catalog descriptions and edge-case content, tuning the new Compose Canvas demonstrations against the website's exact geometry and timing, and reproducing continuous per-element CSS keyframe motion exactly (the native SVG port currently cycles through discrete source-defined phases). Some non-rig routine steps still use a shared native movement diagram rather than a dedicated per-exercise illustration. Physical-device end-to-end checks are also still required for notification permission, alarm/reboot and time-zone behavior, chat interruption, backup restoration, photo permissions, and plan lifecycle. The native migration remains an open draft and is not feature-complete until those checks pass.
