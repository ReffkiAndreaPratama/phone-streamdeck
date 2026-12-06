# Phone Stream Deck

[![Platform](https://img.shields.io/badge/platform-Windows-0078D4)](#kebutuhan)
[![PowerShell](https://img.shields.io/badge/powershell-5.1%2B-blue)](#kebutuhan)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

Ubah HP jadi stream deck untuk mengontrol PC — tanpa instal aplikasi di HP, tanpa Node/Python.
Cukup PowerShell bawaan Windows.

```
HP (browser)  ──Wi-Fi──►  Server PowerShell di PC  ──►  shortcut keyboard / app / perintah / HTTP / OBS
PC (editor)   ◄─────────  config/deck.json
```

## Kebutuhan

- Windows 10/11 dengan Windows PowerShell 5.1+
- HP dan PC di jaringan Wi-Fi yang sama

## Cara pakai

1. Double-click **`Start-StreamDeck.bat`** (paling mudah), atau jalankan di PowerShell:

   ```powershell
   .\Start-StreamDeck.ps1
   ```

   Jika muncul error *execution policy*, gunakan file `.bat` di atas, atau:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\Start-StreamDeck.ps1
   ```

2. Editor konfigurasi otomatis terbuka di PC: `http://localhost:8735/editor`
3. Di HP (Wi-Fi yang sama), buka URL yang muncul di terminal, mis. `http://192.168.1.5:8735/`
4. Tambahkan ke Home Screen HP supaya terasa seperti aplikasi.

### Opsi launcher

| Opsi           | Fungsi                                              |
| -------------- | --------------------------------------------------- |
| `-Port 8740`   | Ganti port server                                   |
| `-NoBrowser`   | Jangan buka editor otomatis                          |
| `-FirewallRule`| Tambah aturan firewall (jalankan sebagai Admin)      |

Kalau HP tidak bisa terhubung, biasanya Windows Firewall memblokir. Paling mudah:
jalankan sekali sebagai Administrator dengan `-FirewallRule`:

```powershell
Start-Process powershell -Verb RunAs -ArgumentList '-ExecutionPolicy','Bypass','-File',"$PWD\Start-StreamDeck.ps1",'-FirewallRule'
```

## Jenis aksi tombol

| Tipe        | Keterangan                                                        |
| ----------- | ----------------------------------------------------------------- |
| `hotkey`    | Kirim shortcut keyboard, mis. `ctrl+shift+m`, `win+d`, `playpause` |
| `text`      | Ketik teks ke jendela aktif                                        |
| `app`       | Buka aplikasi, file, folder, atau URL                              |
| `command`   | Jalankan perintah PowerShell tersembunyi                           |
| `http`      | Request HTTP (GET/POST/PUT/DELETE) untuk perangkat pintar / API    |
| `obs`       | Kontrol OBS lewat WebSocket v5 (ganti scene, record, stream, mute) |
| `iot`       | Kontrol perangkat di IOT Hub (lampu/relay) - hub di PC             |
| `toggle`    | Tombol ON/OFF: aksi berbeda saat ON dan OFF, indikator hijau saat ON |
| `sequence`  | Rangkaian beberapa aksi berurutan, mis. buka app → jeda → ketik    |
| `clock`     | Widget jam & tanggal (tidak bisa ditekan)                          |
| `delay`     | Jeda (milidetik) — dipakai di dalam sequence                       |

Selain itu tiap tombol bisa punya:
- **Aksi hold** — aksi lain saat tombol ditahan (±0,5 detik)
- **Konfirmasi** — harus ditekan dua kali sebelum dijalankan (aman untuk aksi berbahaya)

Contoh `command` berguna:

```powershell
rundll32.exe user32.dll,LockWorkStation                 # kunci PC
(New-Object -ComObject WScript.Shell).SendKeys([char]175) # media play/pause
shutdown /s /t 0                                        # matikan PC
```

## OBS

1. Di OBS: **Tools → WebSocket Server Settings** → aktifkan, catat port (default 4455) dan password.
2. Di editor tombol, pilih tipe **OBS WebSocket**, isi host/port/password.
3. Isi Request, mis. `ToggleRecord`, `ToggleStream`, `SetCurrentProgramScene` dengan request data
   `{"sceneName":"Main"}`.

## Fitur editor

- **Ukuran tombol**: normal, lebar (2×1), tinggi (1×2), besar (2×2)
- **Toggle ON/OFF**, **aksi hold**, **konfirmasi dua-tekan**, **widget jam**
- **Drag & drop**: urutkan tombol di grid dan halaman di panel kiri
- **Undo / redo** (`Ctrl+Z` / `Ctrl+Y`), simpan paksa `Ctrl+S`
- **Copy / paste tombol** (`Ctrl+C` / `Ctrl+V`)
- **▶ Tes**: jalankan aksi tombol langsung dari editor sebelum dipakai di HP
- **Preview**: pratinjau tampilan HP persis seperti di layar HP
- **Sequence**: gabungkan beberapa aksi + jeda dalam satu tombol
- **Grid HP**: atur jumlah kolom tampilan HP (otomatis / 2–6)
- **PIN**: kunci deck & editor dengan PIN sederhana
- **Duplikat** tombol atau halaman, impor/ekspor JSON

Di HP: geser (swipe) kiri/kanan untuk pindah halaman, indikator titik halaman di footer.
Bisa dipasang ke Home Screen (PWA) - ikon & offline shell sudah disiapkan.

## Keamanan

Atur **PIN** di panel kiri editor (bagian Keamanan). Jika diisi, semua API yang bisa
mengubah/menjalankan sesuatu (`/api/config`, `/api/press`, `/api/test`, `/api/states`)
memerlukan PIN - HP dan editor akan menampilkan layar kunci. Halaman tampilan tetap bisa
dibuka, tetapi tidak bisa mengirim aksi tanpa PIN.

PIN ini sederhana, bukan pengganti keamanan jaringan: tetap gunakan Wi-Fi rumah yang
terpercaya dan jangan buka port server ke internet.

## Tes mandiri

Jalankan sekali untuk memastikan semuanya sehat:

```powershell
powershell -ExecutionPolicy Bypass -File .\Test-Deck.ps1
```

Skrip ini menyalakan server sementara di port terpisah dan menguji API, file statis,
eksekusi aksi, error handling, dan simpan config.

## Shortcut keyboard yang didukung

Semua huruf & angka, `F1`–`F24`, dan nama: `ctrl`, `shift`, `alt`, `win`, `enter`, `tab`, `esc`,
`space`, `backspace`, `delete`, `insert`, `up/down/left/right`, `home`, `end`, `pageup`, `pagedown`,
`printscreen`, `playpause`, `nexttrack`, `prevtrack`, `volumemute`, `volumeup`, `volumedown`, dll.

Catatan: shortcut dikirim ke jendela yang sedang aktif di PC. Gunakan opsi *Fokus jendela*
untuk mengaktifkan jendela tertentu dulu.

## Struktur project

```
Start-StreamDeck.ps1      launcher + server
server/
  HttpServer.ps1          HTTP server ringan (TcpListener, tanpa admin)
  Routes.ps1              API + file statis
  Config.ps1              baca/tulis config, cari IP LAN
actions/
  Actions.ps1             dispatcher aksi
  Hotkey.ps1              shortcut & ketik teks (SendInput)
  Obs.ps1                 klien OBS WebSocket v5
public/
  index.html              tampilan HP (deck)
  editor.html             editor konfigurasi
  css/style.css
  js/deck.js
  js/editor.js
config/deck.json          konfigurasi halaman & tombol
```

Config bisa diedit lewat editor, atau langsung di `config/deck.json` (format JSON).
Gunakan tombol **Ekspor / Impor** di editor untuk backup.

## Troubleshooting

- **HP tidak bisa buka URL** → pastikan satu Wi-Fi, cek firewall (lihat di atas), coba `ping` IP PC dari HP.
- **Shortcut tidak jalan** → klik dulu jendela target di PC; atau isi *Fokus jendela*.
- **OBS gagal konek** → pastikan WebSocket server aktif & password benar.
- **Port dipakai** → jalankan dengan `-Port` lain, mis. `-Port 8740`.

## Lisensi

MIT - lihat [LICENSE](LICENSE).
