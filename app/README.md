# Nightcap 21 for Android: local test builds only

By the owner's decision this app is not published on Google Play. It is built and installed on a phone for testing, nothing more.

The same game as the website, packed inside an app with Capacitor 8. There is one copy of the game: `build-www.mjs` copies it from the folder above.
What differs in the app: its two fonts are inside, the phone's back button closes the Menu and then leaves, it draws behind the phone's bars, and it asks for no permissions, not even the internet.

## Build (Android Studio with the Android 16 SDK, Node 22 or newer)

    npm ci
    npm run sync                                  # copies the game in
    cd android
    ./gradlew assembleDebug                       # app/build/outputs/apk/debug/app-debug.apk, to try on a phone

Run `npm run sync` again after every change to the game. `py icons.py` redraws the icons from the game's own web icons.

