# Cue - Church Presentation System (v2)

## Project Purpose Statement
"The purpose of this project is to develop a remote slide presentation control system that enables church presentations to be managed efficiently from multiple devices, improving coordination, automation, and the overall worship experience during live services."

## Problem My Project Solves
*   **Delayed slide transitions**: Instant synchronization between controller and projector.
*   **Dependence on a single operator**: Multiple devices can control or monitor the presentation.
*   **Miscommunication during worship**: Real-time updates and clear previewing of content.
*   **Difficulty managing presentations in large services**: Scalable architecture for large venues.
*   **Lack of mobility for presenters**: Control the presentation from a smartphone or tablet anywhere in the church.

## What's New in v2

### 1. Refined Portal UI & Flexible Stage Controls
*   **Docked Preview Stage (Desktop)**: The **Preview** and **On Screen** panels, **Go Live** / **Clear Screen** buttons, and controls row stay visible at the top while the slide grid scrolls independently below.
*   **Clear Preview vs. Live Indicators**: Separate `PREVIEW` (blue) and `LIVE` (emerald) states on both the dual preview boxes and slide cards, live slide counter (`2 / 8`), source badge (`Library` / `Bible` / `Lyrics`), and background/text mirroring inside previews.
*   **Resizable Sidebar & Stage Size Toggle**: Drag the splitter between the sidebar and main area (`260px–480px`), and expand/compact the preview panels to fit any screen size.
*   **Text Alignment Control**: Switch between **Left**, **Center**, and **Justify** right from the controls bar (synced to the projector).
*   **Quick Color Presets & Keyboard Shortcuts**: One-click dark worship gradients, high-contrast text color swatches, folder item counts, search clear button, and a `?` keyboard shortcuts popover.

### 2. Live Tamil O.V. BSI Bible Integration (`Bible` Tab)
*   Powered by fast, CORS-enabled, zero-rate-limit **jsDelivr CDN** JSON books (`aruljohn/Bible-tamil` & `aruljohn/Bible-kjv`) with **`bolls.life` static archives** (`TAMOVR` & full-Bible keyword search):
    *   **Tamil O.V. BSI (`TBSI`)** — Classic Tamil Old Version Bible (default)
    *   **Tamil O.V. Revised (`TAMOVR`)** — பரிசுத்த வேதாகமம் O.V.
    *   **English (`KJV`)** — King James Version
    *   **Bilingual (`TBSI` + `KJV`)** — Displays Tamil and English together on one slide
*   **Instant Cascading Pickers**: Select **Book → Chapter → Verse** directly with dynamic chapter & verse dropdowns (all 66 books / 1,189 chapters). Picking a book fetches it once from CDN so switching chapters and verses is instantaneous.
*   **Smart Reference & Keyword Search**: Search by reference (e.g. `John 3:16`, `யோவான் 3:16`, `சங்.23:1-6`, `Ps 23`) or search Tamil/English keywords across the entire Bible.
*   **Direct-to-Projector Flow**: Selecting a chapter loads it onto the main slide stage (1 slide per verse with per-slide references), selecting a verse jumps straight to Preview, and double-clicking goes live with the formatted reference pill.
*   **Offline Fallback**: Collapsible **Manual Quick Display** box for pasting verses when offline.

### 3. Built-in Tamil Christian Song Lyrics Database (`Lyrics` Tab)
*   Replaced the blocked `corsproxy.io` / `tamilchristiansongs.in` scraper with **1,129 clean Tamil Christian songs** in [tamil_songs.json](tamil_songs.json) sourced from the Apache 2.0 open-source **[mcruncher/worshipsongs-db-dev](https://github.com/mcruncher/worshipsongs-db-dev)** repository (~638 KB gzipped, works completely offline inside church with zero CORS/403/429 issues!).
*   **Collections Included**: ஜெபத்தோட்ட ஜெயகீதங்கள் (`429`), செயல்வீரர் கீதங்கள் (`237`), கீதங்களும் கீர்த்தனைகளும் (`60`), த.வ.மா பாடல் புத்தகம் (`44`), கிறிஸ்தவ ஐக்கிய கீதங்கள் (`6`), plus `353` classic & modern Tamil worship songs.
*   **Display Modes**: Switch instantly between **தமிழ் Only**, **Tanglish Only** (Romanized), and **தமிழ் + Tanglish** bilingual slides.
*   **Instant Search & Filter**: Filter by songbook and search as you type by Tamil title, Tanglish/English title, author, or any lyrics line. Click to stage, double-click to go live, or click **Save to Library** to keep in a folder.

### 4. Background Images & Videos (`Bg Media` Tab)
*   Support for **None (Gradient)**, **Image**, and **Video** backgrounds behind slides and the default church screen.
*   **URL Backgrounds**: Synced via Firebase Realtime Database to all connected devices and the projector.
*   **Local File Picker**: Previews immediately on the current browser and its same-browser projector window via `BroadcastChannel('cue_local_media')` without bloating Firebase Realtime Database.
*   **Readability Controls**: Adjustable **Overlay Dim** (`0%–90%`), **Blur** (`0px–16px`), **Loop video**, and **Mute audio** toggles.

### 5. Events, New Year Countdown & Special Event Animations (`Events` & `Default Text` Tabs)
*   **Default Screen Text Presets**: Built-in **Regular**, **Christmas**, and **New Year** presets plus the ability to **create, save, and delete custom presets** synced via Firebase (`church_app_state.customTextPresets`).
*   **New Year / Event Countdown**:
    *   Quick target buttons (`New Year 2027`, `Christmas`, `+1 Min Test`) and custom date/time picker.
    *   Two projector modes: **Corner Timer** (keeps showing while songs/slides run) and **Full Screen** (glowing stage countdown with pulsing final `10 → 1` seconds and automatic transition to your celebration greeting + grand fireworks at `00:00`).
    *   Live header countdown pill in the Admin Portal while active.
*   **Graphical Canvas Event Animations**: Lightweight HTML5 Canvas & CSS effects on the projector for **Christmas** (glowing Bethlehem star, emerald/crimson/gold sheen, title shimmer, falling gold stars & snow), **New Year** (gold shimmer sweep & firework bursts), and **Special Events** (golden rising sparkles), plus manual one-click FX trigger buttons (`Fireworks`, `Christmas Star`, `Sparkles`).

### 6. Projector Fixes & Improvements
*   Cancelled pending slide show/clear timers cleanly so rapid **Clear Screen** after **Go Live** never leaves stale slides stuck on screen.
*   Prevented particle DOM rebuilds on every keystroke when editing Default Screen Text.
*   Persisted `fontSize` and `textAlign` across projector reloads.
*   Added background image/video, dim overlay, Bible verse reference pill, countdown overlay, and timestamp-guarded `trigger_fx` layers (keeping the default screen unchanged when unused).

## How It Works
This project consists of two main interfaces that communicate through **Firebase Realtime Database**:
1.  **Admin Portal (`index.html`)**: The control center where you manage Library pages, search Bible verses (`TBSI`/`TAMOVR`/`KJV`) & Tamil lyrics, configure backgrounds/presets/countdowns, and push slides live.
2.  **Projector Display (`projector.html`)**: The public-facing screen that listens to live presentation commands, persistent styling settings, event countdowns, and graphical animations.

### Architectural Flowchart
```mermaid
graph TD
    subgraph External_APIs ["CDN & Open Data Sources"]
        BibleCDN["jsDelivr CDN: aruljohn/Bible-tamil & Bible-kjv"]
        BollsStatic["bolls.life Static Archive: TAMOVR & Search"]
        LyricsDB["tamil_songs.json (1,129 Songs, Apache 2.0)"]
    end

    subgraph Admin_Portal ["Admin Portal (index.html)"]
        UI["Sidebar: Library | Bible | Lyrics"] -->|Auto-saves custom pages, order, folders, presets| LS[LocalStorage Backup]
        UI -->|Syncs settings, media URLs, themes & countdown| FS_Settings["Firebase: /projectorSettings"]
        UI -->|Pushes slides, refs, clear & FX commands| FS_Command["Firebase: /projectorCommand"]
        UI -->|Saves app state adjustments| FS_State["Firebase: /church_app_state"]
        UI -.->|Same-browser local image/video preview| BC["BroadcastChannel: cue_local_media"]
    end

    BibleCDN -->|Zero-429 Per-Book JSON| UI
    BollsStatic -->|Cached Static JSON| UI
    LyricsDB -->|Instant Offline Search| UI

    subgraph Firebase ["Firebase Realtime Database"]
        FS_Settings
        FS_Command
        FS_State
    end

    subgraph Projector_Window ["Projector Window (projector.html)"]
        FS_Settings -->|Live layout, bg media, presets & countdown| PR_UI[Live Screen & FX Canvas]
        FS_Command -->|Instant slides, verse refs & trigger_fx| PR_UI
        BC -.->|Local media blob preview| PR_UI
    end

    FS_State -.->|Real-time sync across admin devices| UI
```

## Procedure to Use
1.  **Open the Admin Portal**: Navigate to the hosted URL on your control device (PC, Tablet, or Phone) and sign in.
    *   *Because of real-time synchronization, multiple admin panels stay perfectly in sync.*
2.  **Launch the Projector**:
    *   Click **Open Projector** in the bottom-right corner of the Admin Portal.
    *   Move the new window to your second screen (projector/TV) and press `F11` for full screen.
3.  **Present Content**:
    *   **Library**: Choose a page from your folders, click a slide to preview, click **Go Live** (or double-click) to display, and use **Arrow Keys** (`←` / `→`) to navigate continuously.
    *   **Bible**: Pick a translation (`TBSI`, `TAMOVR`, `KJV`, or `Bilingual`), search a reference or keyword, and project single verses or load whole passages onto the stage.
    *   **Lyrics**: Search Tamil or English songs, click a result to load stanzas onto the stage, and project live or save to a folder.
4.  **Customize & Celebrate**:
    *   Use the bottom navbar for **Text Animation**, **Motion**, **Bg Color**, **Bg Media** (images/videos), **Text Color**, **Default Text** (Regular / Christmas / New Year / custom presets), and **Events** (New Year countdown & FX triggers).

## Hosting & Deployment
This project is hosted on **GitHub Pages** (`https://github.com/JosDavidson/Cue-Hoster`). Since it is a purely frontend application (HTML/JS/CSS), it requires no server-side setup other than Firebase configuration.

## Credits & Copyright
*   **Developer**: Jose Davidson
*   **AI Collaborator**: Developed with the help of **Antigravity (Google DeepMind)**.
*   **Bible Data**: Served via fast **jsDelivr CDN** (`aruljohn/Bible-tamil` for Tamil O.V. BSI & `aruljohn/Bible-kjv` for KJV) plus **[bolls.life](https://bolls.life/)** static archives (`TAMOVR` & full-Bible keyword search).
*   **Tamil Lyrics Data**: **1,129 Tamil Christian songs** in [tamil_songs.json](tamil_songs.json) extracted from **[mcruncher/worshipsongs-db-dev](https://github.com/mcruncher/worshipsongs-db-dev)** (Apache License 2.0).
*   **Copyright**: © 2026 Jose Davidson. All rights reserved.

---
*Built for the glory of God and the service of His church.*
