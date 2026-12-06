# Changelog

All notable changes to Phone Stream Deck are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## 1.0.0 - 2026-12-06

First public release.

### Added

- Phone stream deck served by a dependency-free PowerShell HTTP server on Windows.
- Button action types: `hotkey`, `text`, `app`, `command`, `http`, `obs` (WebSocket v5),
  `iot`, `toggle`, `sequence`, `clock` and `delay`, plus hold actions and two-press
  confirmation.
- Web config editor with drag & drop, undo/redo, copy/paste, live preview, phone grid
  size, button testing, import/export and PIN lock.
- PWA shell (manifest, icon, service worker) so the deck installs to the phone home
  screen, with swipe navigation between pages.
- Monitor widget (live CPU / RAM / disk).
- Self test (`Test-Deck.ps1`, 8 checks) and GitHub Actions CI.
- English and Indonesian documentation.
