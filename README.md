# Phone Stream Deck

[![Platform](https://img.shields.io/badge/platform-Windows-0078D4)](#requirements)
[![PowerShell](https://img.shields.io/badge/powershell-5.1%2B-blue)](#requirements)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

Turn your phone into a stream deck to control your PC - no app to install on the phone,
no Node/Python. Just the PowerShell that ships with Windows.

```
Phone (browser)  ──Wi-Fi──►  PowerShell server on PC  ──►  keyboard shortcut / app / command / HTTP / OBS
PC (editor)      ◄─────────  config/deck.json
```

## Requirements

- Windows 10/11 with Windows PowerShell 5.1+
- Phone and PC on the same Wi-Fi network

## Usage

1. Double-click **`Start-StreamDeck.bat`** (easiest), or run in PowerShell:

   ```powershell
   .\Start-StreamDeck.ps1
   ```

   If you get an *execution policy* error, use the `.bat` file above, or:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\Start-StreamDeck.ps1
   ```

2. The config editor opens automatically on the PC: `http://localhost:8735/editor`
3. On the phone (same Wi-Fi), open the URL shown in the terminal, e.g. `http://192.168.1.5:8735/`
4. Add it to the phone's Home Screen so it feels like an app.

### Launcher options

| Option           | Function                                            |
| ---------------- | --------------------------------------------------- |
| `-Port 8740`     | Use a different server port                         |
| `-NoBrowser`     | Don't open the editor automatically                 |
| `-FirewallRule`  | Add a firewall rule (run as Admin)                   |

If the phone cannot connect, Windows Firewall is usually blocking it. Easiest: run once as
Administrator with `-FirewallRule`:

```powershell
Start-Process powershell -Verb RunAs -ArgumentList '-ExecutionPolicy','Bypass','-File',"$PWD\Start-StreamDeck.ps1",'-FirewallRule'
```

## Button action types

| Type        | Description                                                       |
| ----------- | ----------------------------------------------------------------- |
| `hotkey`    | Send a keyboard shortcut, e.g. `ctrl+shift+m`, `win+d`, `playpause` |
| `text`      | Type text into the active window                                   |
| `app`       | Open an application, file, folder or URL                          |
| `command`   | Run a hidden PowerShell command                                   |
| `http`      | HTTP request (GET/POST/PUT/DELETE) for smart devices / APIs       |
| `obs`       | Control OBS over WebSocket v5 (switch scene, record, stream, mute) |
| `iot`       | Control devices in IOT Hub (lights/relays) - hub on the PC         |
| `toggle`    | ON/OFF button: different action when ON and OFF, green indicator when ON |
| `sequence`  | A series of actions, e.g. open app → wait → type                   |
| `clock`     | Clock & date widget (not pressable)                                |
| `delay`     | Pause (milliseconds) - used inside a sequence                      |

Each button can also have:
- **Hold action** - another action while the button is held (±0.5 s)
- **Confirmation** - must be pressed twice before running (safe for dangerous actions)

Useful `command` examples:

```powershell
rundll32.exe user32.dll,LockWorkStation                 # lock the PC
(New-Object -ComObject WScript.Shell).SendKeys([char]175) # media play/pause
shutdown /s /t 0                                        # shut down the PC
```

## OBS

1. In OBS: **Tools → WebSocket Server Settings** → enable, note the port (default 4455) and password.
2. In the button editor, pick the **OBS WebSocket** type, fill in host/port/password.
3. Fill in the Request, e.g. `ToggleRecord`, `ToggleStream`, `SetCurrentProgramScene` with request
   data `{"sceneName":"Main"}`.

## Editor features

- **Button size**: normal, wide (2×1), tall (1×2), big (2×2)
- **Toggle ON/OFF**, **hold action**, **two-press confirmation**, **clock widget**
- **Drag & drop**: reorder buttons in the grid and pages in the left panel
- **Undo / redo** (`Ctrl+Z` / `Ctrl+Y`), force save `Ctrl+S`
- **Copy / paste buttons** (`Ctrl+C` / `Ctrl+V`)
- **▶ Test**: run a button action right from the editor before using it on the phone
- **Preview**: phone view exactly as it looks on the phone screen
- **Sequence**: combine several actions + delays in one button
- **Phone grid**: set the number of columns on the phone (auto / 2–6)
- **PIN**: lock the deck & editor with a simple PIN
- **Duplicate** buttons or pages, import/export JSON

On the phone: swipe left/right to change pages, page dots in the footer.
Can be installed to the Home Screen (PWA) - icon & offline shell included.

## Security

Set a **PIN** in the left panel of the editor (Security section). If set, all APIs that can
change/execute something (`/api/config`, `/api/press`, `/api/test`, `/api/states`) require the
PIN - the phone and editor show a lock screen. The display page can still be opened, but cannot
send actions without the PIN.

The PIN is simple and not a replacement for network security: use a trusted home Wi-Fi and
never expose the server port to the internet.

## Self test

Run once to make sure everything is healthy:

```powershell
powershell -ExecutionPolicy Bypass -File .\Test-Deck.ps1
```

The script starts a temporary server on a separate port and tests the API, static files,
action execution, error handling and config saving.

## Supported keyboard shortcuts

All letters & digits, `F1`–`F24`, and names: `ctrl`, `shift`, `alt`, `win`, `enter`, `tab`, `esc`,
`space`, `backspace`, `delete`, `insert`, `up/down/left/right`, `home`, `end`, `pageup`, `pagedown`,
`printscreen`, `playpause`, `nexttrack`, `prevtrack`, `volumemute`, `volumeup`, `volumedown`, etc.

Note: shortcuts are sent to the window that is active on the PC. Use the *Focus window* option
to activate a specific window first.

## Project structure

```
Start-StreamDeck.ps1      launcher + server
server/
  HttpServer.ps1          lightweight HTTP server (TcpListener, no admin)
  Routes.ps1              API + static files
  Config.ps1              read/write config, find LAN IP
actions/
  Actions.ps1             action dispatcher
  Hotkey.ps1              shortcuts & text typing (SendInput)
  Obs.ps1                 OBS WebSocket v5 client
public/
  index.html              phone view (deck)
  editor.html             config editor
  css/style.css
  js/deck.js
  js/editor.js
config/deck.json          pages & buttons configuration
```

Config can be edited through the editor, or directly in `config/deck.json` (JSON format).
Use the **Export / Import** buttons in the editor for backup.

## Troubleshooting

- **Phone can't open the URL** → make sure it's the same Wi-Fi, check the firewall (see above), try `ping` the PC IP from the phone.
- **Shortcut doesn't work** → click the target window on the PC first; or fill in *Focus window*.
- **OBS fails to connect** → make sure the WebSocket server is enabled & the password is right.
- **Port in use** → run with another `-Port`, e.g. `-Port 8740`.

## License

MIT - see [LICENSE](LICENSE).
