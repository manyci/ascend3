# ASCEND for Android

This is a small native Android shell around the hosted ASCEND web application.

- Application ID: `com.manyci.ascend`
- Android minimum: API 24 (Android 7.0)
- Compile/target SDK: 36
- Android Gradle Plugin: 8.13.2
- Gradle wrapper: 8.13
- Start URL: `https://ascend3-five.vercel.app/`

## Important architecture note

The APK loads ASCEND from its HTTPS production domain in Android WebView. The AI endpoints and other server functionality remain on Vercel; no API keys or backend secrets are packaged into the APK.

An internet connection is required. WebView local storage and cookies are kept in the app's private data, so profile/chat data stored by the website remains on this device. Uninstalling the app removes that local WebView data.

When the production website is redeployed, the app receives the new web version automatically the next time it loads the site. Updating the Android APK is only necessary for native-shell changes.

## Open in Android Studio

1. Clone or download the ASCEND repository.
2. In Android Studio choose **File → Open** and select the repository's `android/` directory (not the repository root).
3. Allow Gradle sync to finish. Install Android SDK Platform 36 when prompted.
4. Connect an Android phone with USB debugging enabled, or start an emulator.
5. Press **Run** to install the app on the device.

The WebView enables JavaScript and DOM storage, keeps HTTPS-only navigation inside the app, opens external links in the browser, supports Android's system file picker for image uploads, and provides an offline/retry screen.

## Build a test APK

In Android Studio choose **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

The debug APK is written to:

`app/build/outputs/apk/debug/app-debug.apk`

The debug build uses the application ID `com.manyci.ascend.debug`; the release build uses `com.manyci.ascend`.

## Build a signed release APK

Choose **Build → Generate Signed Bundle / APK… → APK**. Create a new signing key (keystore) or select your existing one. Keep the keystore and its passwords backed up securely; do not commit them to GitHub. Select the release build variant and finish the wizard.

The signed release APK is written under:

`app/build/outputs/apk/release/`

## Notes

- The app currently points to the stable production alias. If Vercel has not yet deployed the newest GitHub commit, the APK will show the currently deployed production site until that deployment completes.
- This is an online WebView app, not an offline copy of the complete website.
