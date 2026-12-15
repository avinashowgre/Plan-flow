# Plan-flow
Local-first personal schedule and progress tracker.

A hybrid mobile app for Android and iPhone, built with Capacitor. You pick any PDF with dates in it (a syllabus, project plan, meeting agenda, travel itinerary or bill list), and the app:

1. **Reads the PDF on the phone.** Nothing is uploaded.
2. **Finds the dated items** (deadlines, meetings, appointments, events, exams, readings, tasks) and lets you review them before adding.
3. **Adds prep sessions** 7, 3 and 1 days before each exam (3 and 1 days before a quiz), and a "start working on it" reminder 3 days before work deadlines like reports and proposals.
4. **Schedules native notifications.** These arrive even when the app is closed, and each has **Mark done** and **Snooze 1 hour** buttons.
5. **Tracks progress** with a wavy progress ring and a timeline of every task (filled when done, with a Today marker), plus breakdowns by week, by type and by document.

## Screenshots

<p>
  <img src="docs/screenshots/today.png" width="200" alt="Today screen">
  <img src="docs/screenshots/schedule.png" width="200" alt="Schedule screen">
  <img src="docs/screenshots/progress.png" width="200" alt="Progress screen">
  <img src="docs/screenshots/today-dark.png" width="200" alt="Today screen in dark mode">
</p>

The UI follows **Material 3 Expressive**, Google's current Android design language. It uses tonal color surfaces, a bento-style Today screen with a wavy progress ring, rounded shapes for each task type, a floating toolbar, and springy motion. [All screens](docs/screenshots/overview.png) · [Before / after](docs/screenshots/before-after.png)

## What you need

- Node.js 20 or newer
- **Android:** Android Studio (latest)
- **iPhone:** a Mac with Xcode 16+ and CocoaPods; an Apple developer account to install on a real phone

## Run it

```bash
npm install
npm test                 # parser + reminder tests
npm run dev              # try the UI in a desktop browser (notifications use the browser's)

# Android
npx cap add android
npm run android          # builds, syncs, opens Android Studio → press Run

# iPhone
npx cap add ios
npm run ios              # builds, syncs, opens Xcode → pick your phone → Run
```

After you change anything in `src/`, run `npm run sync` and rebuild from Android Studio or Xcode.

## Get the APK from GitHub (no Android Studio needed)

Every push to `main` builds the app on GitHub (see `.github/workflows/android-apk.yml`). To get it:

1. Open the repo's **Actions** tab and click the latest **Build Android APK** run.
2. Under **Artifacts**, download **plan-flow-debug-apk** and unzip it to get `app-debug.apk`.
3. Copy it to your phone and open it. Android asks you to allow installs from that source the first time.

To rebuild without pushing, use **Actions → Build Android APK → Run workflow**. If you push a tag such as `v1.0.0` (`git tag v1.0.0 && git push origin v1.0.0`), the APK is also attached to a GitHub Release.

### Optional: signed release APK

The debug APK is fine for your own phone. To share the app, or to keep updating it over time, add a signing key once:

```bash
keytool -genkey -v -keystore planflow.keystore -alias planflow -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 planflow.keystore > keystore.txt     # macOS: base64 -i planflow.keystore -o keystore.txt
```

Then go to **Settings → Secrets and variables → Actions → New repository secret** and add four secrets:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the contents of `keystore.txt` |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password you chose |
| `ANDROID_KEY_ALIAS` | `planflow` (or the alias you used) |
| `ANDROID_KEY_PASSWORD` | the key password (often the same as the keystore password) |

After that, each run also produces **plan-flow-release-apk**. Keep `planflow.keystore` and its passwords somewhere safe and never commit them: every future update must be signed with the same key.

## One-time native setup

### Android: exact reminder times
On Android 12 and newer, reminders can arrive a few minutes late unless the app may use exact alarms. Add this line to `android/app/src/main/AndroidManifest.xml`, inside `<manifest>`:

```xml
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
```

Android 14 and newer turn that permission off by default. The app shows an **Allow exact alarms** button under Settings, which opens the system switch. The notification permission itself (Android 13+) is requested inside the app the first time you import tasks.

*Optional:* to use your own status-bar icon, add a white-on-transparent drawable named `ic_stat_notify` to `android/app/src/main/res/drawable/`. Then add `"smallIcon": "ic_stat_notify"` under `plugins.LocalNotifications` in `capacitor.config.json`.

### iPhone
Nothing extra is required. iOS asks for notification permission the first time. iOS keeps at most 64 pending notifications per app, so the app always schedules the nearest 60. It tops them back up every time you open the app.

### App name and ID
Before you publish to a store, change `appId` (currently `com.example.planflow`) and `appName` in `capacitor.config.json`. Then run `npx cap add` again.

## How PDF reading works (`src/parser.js`)

| In the PDF | Becomes |
|---|---|
| `Jan 21`, `January 21, 2027`, `21 Jan`, `1/21`, `2027-01-21` | that date (the year is inferred when it's missing) |
| `Week 3`, then `Tue …` | Tuesday of week 3. Set **Week 1 starts on** when the app asks. |
| A date alone on a line, with items under it | every item under it gets that date |
| `11:59 pm`, `10:00 am`, `14:00`, `noon` | the due time |
| Table rows (`Date \| Topic \| Reading \| Due`) | one task per cell |
| exam / quiz / test / certification | **Exam / test** |
| due / deadline / submit / pay / bill / renew / report / proposal | **Deadline** |
| meeting / call / sync / interview / class / workshop / webinar | **Meeting / class** |
| appointment / doctor / flight / trip / party / launch / delivery | **Appointment / event** |
| read / chapter / Ch. / pp. / article | **Reading** |
| review / study / prepare / practice | **Prep session** |
| anything else with a date | **Task** |

In a table row, cells with none of these words (a "Notes" or "Location" column, say) are attached to the row's item as notes. They don't become tasks of their own.

Dates like `3/4` are read as March 4 by default. Switch to "3 April" in Settings for day-first dates.

**Scanned PDFs** (photos of paper) contain no text layer. The app says so, and you can add those tasks with the **+** button. To handle them automatically, add on-device OCR (for example `@capacitor-mlkit/text-recognition`) in `src/pdf.js`.

## Default reminder times (editable in Settings)

| Type | Reminders before it's due |
|---|---|
| Exam / test | 7 days, 2 days, 1 day, 2 hours |
| Deadline | 2 days, 1 day, 3 hours (due 11:59 pm unless the PDF gives a time) |
| Meeting / class | 30 minutes |
| Appointment / event | 1 day, 1 hour |
| Reading / Prep session / Task | at the scheduled time (9:00 am by default) |

There is also an optional **morning summary** at 7:30 am listing the day's tasks. **Quiet hours** move any reminder that would fire between 10 pm and 7 am to 9 pm the evening before.

## Project layout

```
index.html              screens and sheets
src/main.js             app logic and rendering
src/parser.js           PDF text → tasks (pure, tested)
src/reminders.js        tasks → notification times (pure, tested)
src/native.js           Capacitor: notifications, storage, app resume
src/pdf.js              pdf.js text extraction (v3, for older Android WebViews)
src/style.css           styles (light + dark)
test/                   node tests; `npm run test:pdf` parses the sample PDF
resources/sample-plan.pdf
```

Data is stored on the device with `@capacitor/preferences`. If you later want sync across devices, replace `load`/`save` in `src/native.js` with a backend call.
