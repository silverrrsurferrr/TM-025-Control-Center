<div align="center">

# TM-025 Control Center
### The software your TM-025 mouse deserves

**Polling rate · DPI · Button remapping · Gestures · Macros · Calibration · Pairing · Per-app profiles: in one fast, free app for Windows 10 and 11.**

<sub>For the ergonomic wireless mouse with the OLED side display, sold as **Saiggi**, **MiniLuxis**, **avakot**, **TSQQST**, **SIBEITU** and unbranded.</sub>

[![Download for Windows](https://img.shields.io/badge/Download-Windows%20.exe-2fe0b0?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases/latest)
[![Latest release](https://img.shields.io/github/v/release/silverrrsurferrr/TM-025-Control-Center?style=for-the-badge&color=4d8dff)](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/silverrrsurferrr/TM-025-Control-Center/total?style=for-the-badge&color=ff4dff)](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases)

![TM-025 Control Center: polling rate, DPI stages and live status for the TM-025 wireless mouse](docs/performance.png)

</div>

---

## Get everything out of your TM-025

The **TM-025** is a great ergonomic mouse: an **OLED side display** showing DPI, polling rate and battery, an **infinite scroll wheel**, a **side scroll wheel** and nine buttons. The software it ships with doesn't do it justice. **TM-025 Control Center** replaces it with a modern app that controls everything the mouse can do, and adds features it never had.

It's a single, portable `.exe`. Download it, double-click it, and you're in control. There's no installer, no account, no ads and no telemetry.

- 🎯 **1000 Hz polling** for the lowest input lag, or 125 Hz to stretch the battery
- 🖱️ **Remap all 9 buttons**, including the thumb wheel, side buttons and top buttons
- ✥ **Gesture button:** hold a button and swipe to switch desktops, open Task view, control media and more
- 📏 **Calibration suite:** measure your real DPI, rate your mouse pad, match sensitivity across games, and test your buttons and scroll wheels
- 📡 **Pairing tool:** reconnect the mouse to its receiver in seconds, with a live guide that works from the keyboard
- ⚡ **Macros** recorded with real timing, on any button
- 🎮 **Per-game profiles** that switch automatically when you open a game or app
- 🔋 **Battery in your tray**, with an alert before it runs out
- 🔄 **Updates itself** from GitHub, checked against GitHub's checksum
- 🪶 **Near-zero background use:** the tray service uses about 0% CPU and a few MB of RAM

> Polling rate, DPI and button mappings are saved **on the mouse itself**, so they keep working on any PC, even without the app.

Not sure you have this mouse? See **[Is this my mouse?](#is-this-my-mouse)**

---

## Features

### Performance: polling rate and DPI
- **Polling rate:** 125 Hz (max battery), 250 Hz, 500 Hz or 1000 Hz (lowest latency)
- **Up to 7 DPI stages** from 100 to 8000 DPI, each with its own colour, plus **separate X / Y DPI**
- **One-click presets:** Office, FPS, MOBA and Design
- **Sensor tuning:** Motion Sync, angle snapping and ripple control
- **Sleep timer** to balance battery life against wake-up time
- **Live status** read straight from the mouse: polling rate, active DPI stage, battery and connection
- **On-screen DPI pop-up** when you press the DPI button, so you always know which stage you're on

### Button remapping
![Remap any button on the TM-025 by clicking it on the picture](docs/customize.png)

Click a button on the picture, or in the list, and choose what it does:

| Category | Actions |
| --- | --- |
| **Mouse** | Left, right and middle click, back, forward, triple click |
| **Scroll** | Scroll up, down, left or right |
| **Sensitivity** | DPI cycle, DPI up, DPI down |
| **Media** | Play / pause, next, previous, stop, mute, volume up / down |
| **Windows** | Show desktop, close / minimize / maximize window, Run, This PC, Mail, Calculator |
| **Editing** | Copy, paste, cut, select all, undo, save, new, open, print |
| **Shortcuts** | Any key combination, such as Ctrl + Shift + Esc |
| **Software actions** | Play a macro, type text, launch a program, open a website, **gestures** |

### Gesture button
Turn any button into a gesture button: **hold it, move the mouse up, down, left or right, and let go.** A press without moving counts as a click, so one button does five jobs:

| | Choose from |
| --- | --- |
| **Windows** | Task view, Alt + Tab, show desktop, next / previous virtual desktop, snap left / right, maximize, minimize, close window, File Explorer, screenshot |
| **Browser** | Back, forward, new tab, close tab, reopen closed tab, next / previous tab |
| **Editing and media** | Copy, paste, undo, redo, play / pause, next / previous track, volume, mute |
| **Macros** | Any macro you've recorded |

Out of the box: click = Task view, left / right = switch virtual desktop, up = maximize, down = show desktop.

### Calibration
![Calibration: surface tracking test scoring a mouse pad](docs/calibration.png)

Six tools that measure your actual mouse instead of trusting the box:

| Tool | What it tells you |
| --- | --- |
| **DPI accuracy** | Slide the mouse along a bank card or ruler 3 times to measure your **real DPI** (budget sensors are often 5–10% off), then correct every DPI stage in one click |
| **Surface tracking** | Swipe for 8 seconds and get a score for your pad and connection: **skipped reports** (wireless interference), **jumps and reversals** (surface problems) and top speed, with advice |
| **Sensitivity matcher** | Your **cm/360** and **eDPI**, and sensitivity converted between CS2, Valorant, Apex Legends, Overwatch 2, Call of Duty and more, using your measured DPI |
| **Button chatter** | Catches a **worn switch** that turns one click into two |
| **Scroll wheel** | Finds notches that **skip or scroll the wrong way** on both wheels |
| **Straight lines** | Shows how much your swipes **tilt and wobble**, and whether angle snapping would help |

> The TM-025's sensor has no lift-off or surface-tuning setting, so surface calibration here measures how well your pad and connection track; it doesn't change the sensor.

### Pairing
![Pairing tool: guided steps to pair the TM-025 with its 2.4 GHz receiver](docs/pairing.png)

Mouse stopped connecting, or using a replacement receiver? The **Pairing** page reconnects them:

- **Guided steps** with a live check that the receiver is plugged in, and an animation of the three buttons to hold
- **Works from the keyboard:** press <kbd>Enter</kbd> to start and <kbd>Esc</kbd> to cancel, because the pointer can't move while the mouse is pairing
- **Live countdown** that notices the moment the mouse connects (it checks 4 times a second; the official tool checks once a second)
- **Sends your profile to the mouse** straight after pairing, so polling rate, DPI and buttons are right immediately
- **Clear troubleshooting** if it doesn't connect, and a one-click link to Windows Bluetooth settings for Bluetooth mode
- **Live connection panel:** receiver, mouse link and battery at a glance. When the mouse isn't connecting, the status in the sidebar takes you straight to Pairing.

### Macros
- **Record** keystrokes and mouse clicks with their real timing, then edit every step
- Play **once**, **N times**, **while held** or **toggled** on and off
- Put any macro on any button or gesture

### Profiles and automatic switching
- Create as many profiles as you like (Work, Valorant, Photoshop…)
- **Link a profile to an app:** it switches the moment that app comes to the front, then switches back

### Tray, notifications and updates
![Settings: tray, notifications and automatic updates](docs/settings.png)

- **Battery level in the tray**, and a Windows notification when it drops below the level you choose
- **On-screen display** for DPI and profile changes
- **Starts with Windows**, hidden in the tray
- **Automatic updates** from this repository's releases, each checked against GitHub's SHA-256 checksum before it installs

### Pointer, scroll and polling test
- Windows pointer speed, *Enhance pointer precision*, scroll lines, horizontal scroll and double-click speed in one place, with a double-click tester
- **Polling test** that measures the real report rate your mouse sends, with a live graph

### Built to be light
- The settings window only exists while it's open. Close it and only a tiny tray service remains.
- That service runs in Windows **efficiency mode** and sleeps until the mouse actually reports something.
- Resizable window with **Windows Snap**, rounded corners and a dark, modern look

---

## Download and install

1. Go to **[Releases](https://github.com/silverrrsurferrr/TM-025-Control-Center/releases/latest)** and download **`TM-025-Control-Center.exe`**.
2. Plug in the mouse's 2.4 GHz USB receiver and double-click the exe.
3. Change what you like and press **Apply to mouse** (or <kbd>Ctrl</kbd> + <kbd>S</kbd>).

**Requirements:** Windows 10 or 11 (64-bit) and a TM-025 mouse (any brand) with its 2.4 GHz receiver. The WebView2 runtime is built into Windows 11 and most Windows 10 PCs.

> **"Windows protected your PC"?** The exe isn't code-signed yet, so SmartScreen may warn you the first time. Click **More info → Run anyway**. The full source code is in this repository if you'd rather check it or build it yourself.

> **Tip:** close the official GamingMS driver before using this app so the two don't send conflicting settings.

---

## Is this my mouse?

The TM-025 is made by one factory and sold under different brand names. You most likely have one if it matches this:

- **OLED screen** on the side by the thumb, showing DPI, polling rate (e.g. 1000Hz), battery and "2.4"
- An **infinite (free-spinning) metal scroll wheel** on top, plus a **side scroll wheel** under your thumb
- Two buttons behind the scroll wheel (one marked **DPI**), and two side buttons
- **PixArt PAW3220** sensor, 2.4 GHz USB receiver plus Bluetooth, USB-C charging
- Model **TM-025** on the label, or FCC ID **2AW3G-TM-025**

| Sold as | Typical listing title |
|

---

## FAQ

**Is there a driver or software download for the TM-025 (Saiggi, MiniLuxis, avakot, TSQQST, SIBEITU)?**
Yes, this one. TM-025 Control Center does everything the stock software does and more: macros, per-app profiles and a battery tray icon.

**How do I change the polling rate on the TM-025?**
Open the app → **Performance** → pick 125, 250, 500 or 1000 Hz → **Apply to mouse**.

**How do I change the DPI on the TM-025?**
On **Performance**, set up to 7 DPI stages. The DPI button on the mouse cycles through the stages you've switched on, and a pop-up shows the current value on screen.

**Does the TM-025 have a gesture button?**
It does with this app. Pick any button on **Customize** → **Gestures**, then choose what a click and each swipe direction does.

**How do I pair the TM-025 with its receiver?**
Open the app → **Pairing**. Hold **Left + Middle (wheel) + Right** on the mouse for 3 seconds until the pairing light flashes, then press **Start pairing** (or **Enter**). The app tells you the moment it connects and sends your settings to the mouse.

**Can I remap the thumb wheel and side buttons?**
Yes. All 9 buttons can be remapped on the **Customize** page, including the thumb wheel's left and right movement.

**The side display / screen on my mouse went dark. How do I get it back?**
Press **Apply to mouse** once. The app always keeps the side display enabled.

**Can I measure my mouse's real DPI or test my mouse pad?**
Yes. The **Calibration** page measures real DPI against a bank card or ruler, scores your pad and wireless connection, and tests buttons and scroll wheels for faults.

**Does it work with other mice?**
It's made for the TM-025, which is sold under several brand names (see [Is this my mouse?](#is-this-my-mouse)). Any of those versions with the same USB receiver is detected automatically. Other mice won't be detected.

**Does it work with the MiniLuxis vertical mouse?**
MiniLuxis also sells a vertical mouse listed with the same model number. It hasn't been tested. If you try it, please [open an issue](https://github.com/silverrrsurferrr/TM-025-Control-Center/issues) and say whether it was detected.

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
| `updater.py` | Self-update from GitHub releases, verified by SHA-256 |
| `winmouse.py`, `rawinput_meter.py` | Windows pointer settings, report-rate meter and calibration recorder |
| `ui/` | Interface (HTML / CSS / JS), including the calibration tools |

</details>

---

<sub>TM-025 Control Center is an independent, unofficial project and is not affiliated with or endorsed by Saiggi, MiniLuxis, avakot, TSQQST, SIBEITU or the mouse's manufacturer. Brand names are used only to identify compatible hardware.</sub>

<sub>Keywords: TM-025 mouse software, TM-025 pairing, TM-025 receiver pairing, re-pair wireless mouse receiver, TM-025 mouse not connecting, TM-025 calibration, mouse DPI accuracy test, mouse pad tracking test, cm/360 sensitivity converter, mouse gesture button Windows, TM025 driver, TM-025 mouse driver download, Saiggi TM-025 software, Saiggi mouse driver, MiniLuxis mouse software, MiniLuxis ergonomic mouse driver, avakot mouse software, avakot ergonomic wireless mouse driver, TSQQST mouse software, SIBEITU mouse software, ergonomic wireless mouse with OLED display software, infinite scroll side scroll mouse driver, PixArt 3220 wireless mouse software, OLED mouse polling rate, change DPI OLED mouse, 1000 Hz wireless mouse software, mouse button remapping Windows.</sub>
