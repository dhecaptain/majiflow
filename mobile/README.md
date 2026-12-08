# MajiFlow mobile app

The customer app for MajiFlow, built with Expo (SDK 58) and Expo Router. It
lives next to the website in this repository and talks to the same backend.

It shares the website's **colours** (see `src/lib/theme.ts`) but has its own
layout and components, designed for phones first.

## What it does today

- **Map home:** opens on you and the stations that deliver to you, with price tags on the map, search by station or estate, and category filters (the same four as the website). A station whose delivery area doesn't reach you isn't offered.
- **Station page:** opening hours, delivery fee and areas, and the full menu by category.
- **Cart:** add items from one station, including products with choices (e.g. swap an empty can), with quantity steppers. The cart is kept on the phone, and prices always come from the live menu.
- **Checkout:** delivery or pick-up, an address filled in from your location, name and phone, SMS updates, and pay on delivery. Totals use the server's exact pricing rules.
- **Order tracking:** a status timeline that refreshes every 10 seconds while the order is moving, and a banner on home for an order that's still on its way.
- **Account:** sign in with your phone number and a texted code. Your orders show on any phone, and guest orders placed on this phone with the same number move into your account.

The app uses the web backend's public stations, orders and phone sign-in APIs. Signed in, it sends the session as `Authorization: Bearer <token>`. M-Pesa in the app comes later.

## Run it

Expo SDK 58 needs Node 22.13 or newer (`nvm use 24`).

```bash
cd mobile
npm install
npx expo start
```

Scan the QR code with **Expo Go** on your phone (Android or iOS). The map,
location and everything else used here run in Expo Go, so no native build is
needed yet.

By default the app reads production data. To use a dev server on your
computer, copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_API_URL` to
its LAN address (for example `http://192.168.1.20:3000`). A phone can't reach
`localhost`.

## Checks

```bash
npm run typecheck
npx expo lint
npx expo-doctor
```

## Builds for testers

Expo Go is fine for development. Testers who don't have it get an installable
app built by EAS (Expo's build service). Profiles are in `eas.json`:

| Profile | What you get | Talks to |
| --- | --- | --- |
| `preview` | Android APK to install directly; iOS ad-hoc build | production |
| `production` | Store builds (Android App Bundle, iOS archive) | production |
| `development` | A dev client, for native debugging | your `.env.local` |

### One-time setup

1. Sign in to your Expo account (create one at expo.dev if needed), then link the project. `eas init` writes the project id into `app.json`; commit that.
   ```bash
   npx eas-cli login
   npx eas-cli init
   ```
2. **Google Maps key for Android.** Without it, the map is blank in Android builds (Expo Go has its own key, which is why it works there).
   - In Google Cloud Console, enable **Maps SDK for Android** and create an API key.
   - Restrict it to Android apps with package `tech.majiflow.app` and the SHA-1 fingerprint EAS shows under `npx eas-cli credentials`.
   - Store it in EAS, not in git:
     ```bash
     npx eas-cli env:set --name GOOGLE_MAPS_ANDROID_API_KEY --value <key> --environment preview --environment production --visibility sensitive
     ```
   `app.config.ts` reads it at build time. iOS uses Apple Maps and needs no key.
3. **Confirm the app id.** `tech.majiflow.app` (in `app.json`) can't change once the app is in a store. Change it before the first store upload if you want a different one.

### Make a tester build

```bash
npx eas-cli build --profile preview --platform android
```

When it finishes, EAS prints a link and a QR code. Testers open it on their phone and install the APK (Android asks them to allow installing from that source).

iOS testers need an Apple Developer account ($99/year): `--platform ios` with the `preview` profile builds for registered devices (`npx eas-cli device:create`), or use the `production` profile with TestFlight.

Production can't text sign-in codes until an SMS provider (e.g. Africa's Talking) is configured on the server, so testers on the live server can browse and order as guests but can't sign in yet.
