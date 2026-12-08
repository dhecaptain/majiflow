# MajiFlow mobile app

The customer app for MajiFlow, built with Expo (SDK 58) and Expo Router. It
lives next to the website in this repository and talks to the same backend.

It shares the website's **colours** (see `src/lib/theme.ts`) but has its own
layout and components, designed for phones first.

## What it does today

- **Map home:** every station on a map, a bottom sheet listing them, search by station or estate, category filters (the same four as the website), and "near me", which sorts by distance.
- **Station page:** opening hours, delivery fee and areas, and the full menu by category.
- **Cart:** add items from one station, including products with choices (e.g. swap an empty can), with quantity steppers. The cart is kept on the phone, and prices always come from the live menu.
- **Checkout:** delivery or pick-up, address with an optional "use my location" pin for the rider, name and phone, SMS updates, and pay on delivery. Totals use the server's exact pricing rules. Details can be saved on the phone for next time.
- **Order tracking:** status timeline that refreshes every 10 seconds while the order is moving. The home screen shows a banner for an order that's still on its way.

The app uses `GET /api/stations`, `POST /api/orders` and `GET /api/orders/:id` on the web backend, as a guest. Accounts and M-Pesa in the app come later.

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

## Before a store build

- Android needs a Google Maps API key (Maps SDK for Android) in the
  `react-native-maps` config, passed through `app.config.js` so the key
  stays out of git.
- Confirm the bundle id / package name (`tech.majiflow.app` in `app.json`).
  It can't change once the app is published.
