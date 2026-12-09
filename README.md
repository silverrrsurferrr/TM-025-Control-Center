<div align="center">

# TM-025 Control Center
### The software your Saiggi TM-025 mouse deserves

**Polling rate · DPI · Button remapping · Macros · Profiles · Battery: in one fast, free app for Windows.**

[![Download for Windows](https://img.shields.io/badge/Download-Windows%20.exe-2fe0b0?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases/latest)
[![Latest release](https://img.shields.io/github/v/release/silverrrsurferrr/TM-025-Control-Center?style=for-the-badge&color=4d8dff)](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/silverrrsurferrr/TM-025-Control-Center/total?style=for-the-badge&color=ff4dff)](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases)

![TM-025 Control Center: Performance page with polling rate and DPI stages](docs/performance.png)

</div>

---

## Unlock what your TM-025 can really do

Bought the **Saiggi TM-025** wireless ergonomic mouse, the one with the **side display** showing DPI, polling rate and battery, and couldn't find a decent driver for it? This is it.

**TM-025 Control Center** is a single, portable `.exe`. Download it, double-click it, and you can control your mouse completely. There's no installer, no account, no ads and no telemetry (the only thing it contacts is GitHub, to check for updates).

- 🎯 **Switch to 1000 Hz** for the lowest input lag, or drop to 125 Hz to stretch the battery
- 🖱️ **Remap all 9 buttons**, including the thumb wheel, side buttons and the top buttons
- ⚡ **Record macros** and put them on any button
- ✥ **Gesture button:** hold a button and swipe to switch desktops, open Task view, control media and more
- 🎮 **Per-game profiles** that switch automatically when you open a game or app
- 🔋 **Battery level in your tray**, with an alert before it dies
- 🔄 **Updates itself** from GitHub, checked against GitHub's checksum, with a button in Settings if you'd rather choose when
- 🪶 **Near-zero background use:** the tray service uses about 0% CPU and a few MB of RAM

> Settings are saved **on the mouse itself**, so they keep working on any PC, even without the app.

---

## Features

### Performance: polling rate and DPI
- **Polling rate:** 125 Hz (max battery), 250 Hz, 500 Hz, 1000 Hz (lowest latency)
- **Up to 7 DPI stages**, 100 to 8000 DPI, each with its own colour
- **Separate X / Y DPI** for players who want different horizontal and vertical sensitivity
- **One-click presets:** Office, FPS, MOBA, Design
- **On-screen DPI pop-up** when you press the DPI button, so you always know which stage you're on
- **Sensor tuning:** Motion Sync, angle snapping and ripple control
- **Sleep timer:** choose how long the mouse waits before sleeping to save battery
- **Live status** read straight from the mouse: polling rate, active DPI stage, battery and connection

### Customize: button remapping
![Customize page: click any button on the mouse to remap it](docs/customize.png)

Click a button on the picture (or in the list) and choose what it does:

| Category | Actions |
| --- | --- |
| **Mouse** | Left, right, middle click, back, forward, triple click |
| **Scroll** | Scroll up / down / left / right |
| **Sensitivity** | DPI cycle, DPI up, DPI down |
| **Media** | Play / pause, next, previous, stop, mute, volume up / down |
| **Windows** | Show desktop, close / minimize / maximize window, Run, This PC, Mail, Calculator |
| **Editing** | Copy, paste, cut, select all, undo, save, new, open, print |
| **Shortcuts** | Any key combination, such as Ctrl + Shift + Esc |
| **Software actions** | Play a macro, type text, launch a program, open a website, gestures |

### Gesture button
Turn any button into a gesture button: **hold it, move the mouse up, down, left or right, and let go.** A press without moving counts as a click. Each of the five can do something different:

- **Windows:** Task view, Alt + Tab, show desktop, next / previous virtual desktop, snap left / right, maximize, minimize, close window, File Explorer, screenshot
- **Browser:** back, forward, new tab, close tab, reopen closed tab, next / previous tab
- **Editing:** copy, paste, undo, redo
- **Media:** play / pause, next / previous track, volume up / down, mute
- **Any of your macros**

The default setup: click = Task view, swipe left / right = switch virtual desktop, up = maximize, down = show desktop.

### Macros
- **Record** keystrokes and mouse clicks with real timing, then edit every step
- Playback modes: **play once**, **repeat N times**, **repeat while held**, **toggle on / off**
- Put any macro on any button. It runs instantly through a lightweight background service.

### Profiles and automatic switching
- Create as many profiles as you like (Work, Valorant, Photoshop…)
- **Link a profile to an app:** it switches the moment that app comes to the front, then switches back

### Pointer and scroll
- Windows pointer speed, *Enhance pointer precision*, scroll lines per notch, page scrolling, horizontal scroll and double-click speed, all in one place, with a double-click tester

### Polling test
- Measure the **real report rate** your mouse is sending, with a live graph to spot wireless interference

### Built to be light
- The settings window only exists while it's open. Close it and only a tiny native tray service remains.
- That service runs in Windows **efficiency mode** and sleeps until the mouse actually reports something.
- Resizable window with **Windows snap**, rounded corners and a dark, modern look

---

## Download and install

1. Go to **[Releases](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases/latest)** and download **`TM-025-Control-Center.exe`**.
2. Plug in the TM-025's 2.4 GHz USB receiver and double-click the exe.
3. Change what you like and press **Apply to mouse** (or **Ctrl + S**).

**Requirements:** Windows 10 or 11 (64-bit) and a Saiggi TM-025 with its 2.4 GHz receiver. The WebView2 runtime is built into Windows 11 and most Windows 10 PCs.

> **"Windows protected your PC"?** The exe isn't code-signed yet, so SmartScreen may warn you the first time. Click **More info → Run anyway**. The full source code is in this repository if you'd rather check it or build it yourself.

> **Tip:** close the official GamingMS driver before using this app so the two don't send conflicting settings.

---

## FAQ

**Is there a Saiggi TM-025 driver or software download?**
Yes, this one. TM-025 Control Center does everything the stock software does and more: macros, per-app profiles and a battery tray icon.

**How do I change the polling rate on the Saiggi TM-025?**
Open the app → **Performance** → pick 125, 250, 500 or 1000 Hz → **Apply to mouse**.

**How do I change the DPI on the TM-025?**
On **Performance**, set up to 7 DPI stages. The DPI button on the mouse cycles through the stages you've switched on, and a pop-up shows the current value on screen.

**Does the TM-025 have a gesture button?**
It does with this app. Pick any button on **Customize** → **Gestures**, then choose what a click and each swipe direction does.

**Can I remap the thumb wheel and side buttons?**
Yes. All 9 buttons can be remapped on the **Customize** page, including the thumb wheel's up and down movement.

**The side display / screen on my mouse went dark. How do I get it back?**
Press **Apply to mouse** once. The app always keeps the side display enabled.

**Does it work with other mice?**
It's made specifically for the Saiggi TM-025 (2.4 GHz receiver). Other mice won't be detected.

**How do I update TM-025 Control Center?**
You don't have to. From version 1.2.0 the app checks its GitHub releases a few times a day and updates itself while its window is closed, keeping all your profiles and settings. You can also press **Check for updates** in **Settings → Updates**, or turn automatic installs off there. Every download is checked against the SHA-256 checksum GitHub publishes before it replaces anything. Older versions (before 1.2.0) need one manual download from the [Releases page](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases/latest).

**Does it need to stay running?**
No. Polling rate, DPI and button mappings are stored on the mouse. The tray service is only needed for macros, software actions, per-app profiles, the DPI pop-up and battery alerts.

---

## Build from source

```powershell
git clone https://github.com/silverrrsurferrr/TM-025-Control-Center.git
cd TM-025-Control-Center
pip install -r requirements.txt
python app.py            # open the app
python app.py --tray     # start in the tray only
```

Build the single-file exe:

```powershell
pip install pyinstaller
python -m PyInstaller --noconfirm --windowed --onefile --name "TM-025 Control Center" --icon icon.ico --add-data "ui;ui" --add-data "icon.ico;." --exclude-module pystray --exclude-module tkinter app.py
```

<details>
<summary>Project layout</summary>

| File | Purpose |
| --- | --- |
| `app.py` | Entry point |
| `service.py` | Background tray service: hotkeys, profiles, DPI pop-up, battery |
| `control_ui.py` | Settings window |
| `tm025_protocol.py` | USB HID protocol for the TM-025 |
| `core.py` | Settings storage and shared helpers |
| `macros.py` | Macro playback |
| `winframe.py` | Window resizing and snapping |
| `winmouse.py`, `rawinput_meter.py` | Windows pointer settings and report-rate meter |
| `ui/` | Interface (HTML / CSS / JS) |

</details>

---

<sub>TM-025 Control Center is an independent, unofficial project and is not affiliated with or endorsed by Saiggi. Product names are used only to identify compatible hardware.</sub>

<sub>Keywords: Saiggi TM-025 software, Saiggi TM025 driver, TM-025 mouse driver download, Saiggi wireless mouse software, Saiggi mouse polling rate, change DPI Saiggi mouse, TM-025 macro software, ergonomic wireless mouse with display, 1000 Hz wireless mouse software, mouse button remapping Windows.</sub>
