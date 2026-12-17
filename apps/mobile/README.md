# MixMatch Onchain — Mobile

Expo (React Native) app for the MixMatch Onchain payments wallet: send and
receive Stellar payments, scan a payment QR code, follow transaction status in
real time over Server-Sent Events, and manage your account.

## Prerequisites

- Node.js 22+ and the repository's pinned pnpm (`packageManager` in the root
  `package.json`).
- Xcode with a simulator, Android Studio with an emulator, or Expo Go.

## Setup

From the repository root:

```bash
pnpm install
pnpm --filter @mixmatch/shared build   # the app imports the shared package's dist
pnpm --filter @mixmatch/tokens build   # same for design tokens
cp apps/mobile/.env.example apps/mobile/.env
pnpm --filter mobile start
```

Then press `i` (iOS simulator), `a` (Android emulator), or scan the QR code
with Expo Go.

## Environment

| Variable | Meaning |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Base URL of the API the app talks to |
| `EXPO_PUBLIC_STELLAR_NETWORK` | `testnet` or `public` |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | EAS project id; required for push tokens |

Per-target development URLs:

| Running on | `EXPO_PUBLIC_API_URL` |
| --- | --- |
| iOS Simulator | `http://localhost:8000` |
| Android Emulator | `http://10.0.2.2:8000` |
| Physical device | `http://<LAN IP>:8000` on the same network |
| Release builds | `https://api.mixmatch.app` (https only) |

Dev builds allow cleartext http through the `expo-build-properties` plugin;
release builds must use https.

## Commands

Run inside `apps/mobile` (or with `pnpm --filter mobile <script>`):

| Script | Purpose |
| --- | --- |
| `start` / `ios` / `android` | Expo dev servers |
| `test` | Jest unit and component tests |
| `lint` | ESLint, fails on any warning (`--max-warnings 0`) |
| `check-types` | `tsc --noEmit` |
| `format` / `format:fix` | Prettier check / write |

## Shared build prerequisite

`@mixmatch/shared` and `@mixmatch/tokens` publish from `dist/`; build them
before the first dev server or test run on a fresh clone (the commands above
do this). The shared package also installs a `prepare` hook that builds it on
install.

## Project structure

| Path | Contents |
| --- | --- |
| `src/components` | Screens and widgets (auth shell, payment form, history list, QR scanner, settings) |
| `src/hooks` | `useAuth` session management |
| `src/services` | API clients (auth, payments with SSE streaming, settings, wallet) |
| `src/theme`, `src/palette.ts` | Theme context and token-driven palettes |
| `src/i18n-context.tsx` | Locale context backed by `@mixmatch/shared` catalogues |
| `src/__tests__` | Jest suites for components and clients |
