# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Use GitHub's private
vulnerability reporting (**Security** tab → **Report a vulnerability**), or contact the
maintainer via their GitHub profile.

## Scope and threat model

Phone Stream Deck turns a phone into a remote control for a PC - it can send keystrokes,
run commands and call HTTP endpoints. That power is the point, and it is why:

- The server is meant for a **trusted home network**. A PIN can protect the mutating API
  (`/api/config`, `/api/press`, `/api/test`, `/api/states`), but the network itself is the
  main boundary.
- It must never be exposed to the internet. Use a trusted VPN for remote access.
- Anyone with access to the PC account can edit `config/deck.json` - treat that file as
  trusted input only.
- `command` buttons run arbitrary PowerShell on the PC by design. Only import configs you
  trust.

In scope: bypassing the PIN, path traversal, JSON injection that runs unexpected actions,
or crashes/hangs triggered by the phone. Out of scope: "the API is reachable on my LAN
without a PIN when I did not set one".

## Supported versions

The latest commit on `main` is supported.
