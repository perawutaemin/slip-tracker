# slip-tracker

Turn Thai bank transfer slips into an expense tracker, automatically and for free.

**Live app:** https://perawutaemin.github.io/slip-tracker/ (open it and choose "Add to Home Screen")

## Features
- **Read slips on-device:** pick one or more slip images. Tesseract.js OCR (Thai + English) extracts the date, amount, payee and category.
- **Private by default:** no account and no server. All data stays in your browser (localStorage).
- **Android share target:** share a slip straight from your banking app or gallery.
- **Backup / restore:** export and import your data as a `.json` file.
- **Smart corrections:** remembers the payee names and categories you fix. Transfers between your own accounts are not counted as expenses.

## Tech
React + Vite PWA · Tesseract.js · deployed to GitHub Pages via GitHub Actions.
The legacy pipeline (iOS Shortcuts → Google Apps Script → Google Sheets) is in `apps-script/` and `docs/ios-shortcut.md`.

## Development
```bash
cd app && npm install && npm run dev   # run the app locally
npm test                               # run the slip parser tests (from the repo root)
```
