# Android APK Build Guide — WorkForce Hub

This app is configured as both a **production PWA** (installable directly from Chrome on Android) and an **APK-ready Capacitor project** (`capacitor.config.json` + automated GitHub Actions workflow).

> Note: An `.apk` binary cannot be compiled directly inside the sandbox because Java, Gradle, and the Android SDK are not installed in this environment. Use one of the three options below to generate your installable `.apk`.

---

## Option 1 — Fastest & Recommended (PWABuilder / TWA)

**Best choice if your owners, admins, or workers use Google Sign-In.**  
A Trusted Web Activity (TWA) APK runs inside Chrome under the hood, so **Firebase Google Sign-In (`signInWithPopup`)**, **microphone voice notes**, and **automatic updates** all work out of the box.

1. Publish your app to get a permanent HTTPS URL.
2. Open [https://www.pwabuilder.com](https://www.pwabuilder.com).
3. Paste your published HTTPS URL and click **Start**.
4. Confirm the manifest and icons pass (all required `192x192`, `512x512`, and `maskable` icons are already bundled in `/public`).
5. Click **Package for Stores** → **Android** → **Generate Package**.
6. Download the ZIP containing your signed **`.apk`** (for direct phone installation) and **`.aab`** (for Google Play Store).
7. Add the signing key's **SHA-256 fingerprint** to `assetlinks.json` (included in the PWABuilder download) if you want the browser URL bar hidden.

---

## Option 2 — Automated Cloud APK (GitHub Actions + Capacitor)

1. Push/sync this repository to GitHub (the workflow lives at `.github/workflows/build-android-apk.yml`).
2. On GitHub, open the **Actions** tab → select **Build Android APK** → click **Run workflow**.
3. Wait ~4–6 minutes for the build to finish.
4. Download the **`WorkForce-Android-APK`** artifact ZIP and extract **`app-debug.apk`**.
5. Transfer `app-debug.apk` to your Android phone and install it (allow "Install unknown apps" for your browser/files app).

The workflow automatically injects:
- `android.permission.INTERNET`
- `android.permission.RECORD_AUDIO` (for owner & worker voice notes)
- `android.permission.MODIFY_AUDIO_SETTINGS`

---

## Option 3 — Local Build with Android Studio

If you prefer building and signing a release APK on your computer (requires Node 20+, Java 21, and Android Studio):

```bash
npm install
npm run build
npm install --no-save @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7
npx cap add android
npx cap sync android
```

Open `android/app/src/main/AndroidManifest.xml` and add inside `<manifest>`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
```

Then open Android Studio:

```bash
npx cap open android
```

In Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)** (or **Generate Signed Bundle / APK** for Play Store / production release).

---

## Important Firebase & Android Notes

1. **Google Sign-In in Capacitor WebView (Options 2 & 3):**
   - Standard browser popups (`signInWithPopup`) work cleanly in **Option 1 (PWABuilder TWA)** and Chrome PWA install.
   - Inside a standalone **Capacitor WebView**, Google blocks/breaks popup OAuth. Use **Email/Password login**, choose **Option 1 (TWA)**, or add native Google Sign-In (`@capacitor-firebase/authentication`) along with your APK's **SHA-1 fingerprint** in Firebase Console → Project Settings → Android app.
2. **Firebase Authorized Domains:**
   - Ensure your published domain and `localhost` (for Capacitor `https://localhost`) are listed in **Firebase Console → Authentication → Settings → Authorized domains**.
3. **Voice Notes Microphone Permission:**
   - Android will prompt users for microphone permission the first time they tap Record on a task voice note. Grant **Allow while using the app** to record owner instructions and worker progress updates.
