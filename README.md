# LAKSHYA Web · 1.1

Any Book. Any Exam. Unlimited Mock Tests.

A React + TypeScript website adapted from the supplied LAKSHYA project. The new default is a ChatGPT-inspired neutral dark workspace with original LAKSHYA branding, a collapsible desktop sidebar, mobile menu, quick actions, recent books and customizable light/dark/AMOLED themes. Existing saved preferences remain intact; choose **Neutral** in Settings to use the new palette.

## Start on Windows (PowerShell)

Install a Node.js version supported by the project dependencies (Node 22.13+ or newer). Extract this ZIP and open the extracted project directory in VS Code, then:

```powershell
npm install
npm run dev
```

Open http://localhost:3000. No API key is required for local question extraction or mocks. Onboarding supports a local guest profile. Optional starter practice packs are explicitly opt-in.

### Optional AI

Copy the example file and enter a valid Gemini API key and model in the resulting `.env.local` file:

```powershell
Copy-Item .env.example .env.local
```

Restart the server. The key is server-side; don't publish it or prefix it with `VITE_`. AI requests require a connection and user consent. Provider availability, model access and billing depend on your account. Never share private study material without authorization.

### Production

```powershell
npm run lint
npm run test:engine
npm run build
$env:NODE_ENV = 'production'
npm start
```

Host the Express service behind HTTPS for public deployment. Static-only hosting does not provide the AI endpoints. `PORT` can be set in the environment. Browser data is origin-specific; export a backup before switching hosts or ports.

## Existing modules retained

- PDF.js text extraction and page previews, rule-based question and answer parsing, QR detection, TXT/image imports and verification editor.
- IndexedDB local question bank, library, mocks, timers, question palette, scoring, results, bookmarks, mistakes, revisions, analytics, optional AI tutor and backup/restore.
- Offline practice-bot duel; clearly labeled, without a fake online room code.
- Theme settings, font scaling and existing English/Hindi interface strings.

## Verification and limitations

- `test:engine`: 24 TypeScript/TSX source files syntax-transpiled and 7 answer-check assertions passed using available TypeScript 5.8.3. This is not a full type check or browser integration test.
- Full dependency installation was attempted but the sandbox could not resolve registry.npmjs.org (EAI_AGAIN). The production build, browser UI and live AI endpoints could not be verified here. The original dependency versions are retained.
- Import quality depends on the document. Scanned/handwritten PDFs do not have a comprehensive offline OCR engine; review or manually correct extraction, and confirm answer keys and QR associations. The app's original parser cannot guarantee accurate conversion of all books.
- Local data is persisted in IndexedDB, but the website has not been packaged as a fully offline-relaunch PWA. Keep the local server running or load the site while connected. Browser storage can be cleared by the user or browser.
- The supplied project is not the complete 45-section production specification. Real cloud login, multi-device sync, multiplayer, admin backend, billing, advanced OCR and comprehensive accessibility/security testing are not implemented. Local email profile is not authenticated.
- This revision does not include deployment credentials, a hosted URL, or a generated Android APK.
