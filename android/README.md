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
- Progress photo archive with before/after comparison, private blur mode, and backup import/export including images.
- R10's 16 achievements, locally persisted and restored through backups.
- Native 30-day plan generation and revision using the existing plan API, including active plan merge behavior; progression mode is forwarded as the R10 cultureMode to mentor and plan endpoints.
- All 37 R10 practice routines and 106 steps, with repetitions/sets, timers, phase selection, animated native movement diagrams, session stats, and resumable progress.
- Progress photo archive with before/after comparison, private blur mode, and backup import/export including images.
- Daily Android reminders at a user-selected local time, skipped when all daily tasks are complete and restored after reboot.
- Theme, language, Standard/Looksmaxxing progression mode, privacy toggles, local data erase, and JSON backup export/import.

## Build

Open the android/ directory in Android Studio, install Android SDK Platform 36, sync Gradle, and run the app configuration.

For a debug APK run: cd android && ./gradlew assembleDebug

Output: app/build/outputs/apk/debug/app-debug.apk.

The debug package uses the application ID com.manyci.ascend.debug. The production package ID is com.manyci.ascend.

## Data and privacy notes

Plan state, chat history, profile, and progress are stored locally on the device. Message text and any explicitly consented image are sent to the ASCEND server and then to the configured AI provider to produce a response. Photo data is not sent merely by selecting a file.

## Migration status

The native app is an incremental port. Browser-only features that have not yet been reimplemented natively must not be described as complete. Remaining parity work includes matching the website's full-fidelity SVG/anatomical demo engine and completing end-to-end testing on physical Android devices across notification permission, alarm/reboot behavior, chat interruption, backup restoration, and plan lifecycle. The native migration remains an open draft and is not feature-complete until those checks pass.
