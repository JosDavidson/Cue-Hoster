# Cue - Church Presentation System

## Project Purpose Statement
“The purpose of this project is to develop a remote slide presentation control system that enables church presentations to be managed efficiently from multiple devices, improving coordination, automation, and the overall worship experience during live services.”

## Problem Your Project Solves
*   **Delayed slide transitions**: Instant synchronization between controller and projector.
*   **Dependence on a single operator**: Multiple devices can control or monitor the presentation.
*   **Miscommunication during worship**: Real-time updates and clear previewing of content.
*   **Difficulty managing presentations in large services**: Scalable architecture for large venues.
*   **Lack of mobility for presenters**: Control the presentation from a smartphone or tablet anywhere in the church.

## Main Objectives
*   Enable remote slide control through connected devices
*   Improve presentation accuracy during live worship
*   Provide a user-friendly and accessible interface
*   Reduce technical interruptions during services
*   Enhance the overall flow of church events

## How it Works
This project consists of two main interfaces that communicate through **Firebase Realtime Database**:
1.  **Admin Portal (`index.html`)**: The control center where you select pages, manage content, customize settings, and push slides live. All changes (custom pages, folder renames, page orders) are synced dynamically in real-time across all active controllers.
2.  **Projector Display (`projector.html`)**: The public-facing screen that displays the live content. It instantly listens to presentation commands and maintains styling state persistently using dedicated settings listeners.

### Architectural Flowchart
```mermaid
graph TD
    subgraph Admin_Portal ["Admin Portal (index.html)"]
        UI[Dashboard / Sidebar] -->|Auto-saves custom pages, order, folders| LS[LocalStorage Backup]
        UI -->|Triggers typing & settings updates| FS_Settings[Firebase: /projectorSettings]
        UI -->|Selects active slide & commands| FS_Command[Firebase: /projectorCommand]
        UI -->|Saves state adjustments| FS_State[Firebase: /church_app_state]
    end

    subgraph Firebase ["Firebase Realtime Database"]
        FS_Settings
        FS_Command
        FS_State
    end

    subgraph Projector_Window ["Projector Window (projector.html)"]
        FS_Settings -->|Startup/Live: Loads layout, text & gradients| PR_UI[Live Screen Display]
        FS_Command -->|Instantly displays selected slides & cleared screens| PR_UI
    end

    FS_State -.->|Real-time sync to all open admin tabs| UI
```

## Procedure to Use
1.  **Open the Admin Portal**: Navigate to the hosted URL on your control device (PC, Tablet, or Phone).
    *   *Note: Because of real-time synchronization, you can open multiple admin panels on different devices concurrently, and they will stay perfectly in sync.*
2.  **Launch the Projector**: 
    *   Click the **"Open Projector Window"** button in the Admin Portal.
    *   Move the new window to your second screen (the projector/TV) and press `F11` for full screen. The projector automatically loads current persistent settings.
3.  **Navigate & Present**:
    *   Select a page from the left sidebar.
    *   Click on any slide block to see it in the **Preview Panel**.
    *   Click **"Go Live"** to push the slide to the Projector.
    *   Use the **Arrow Keys** for seamless continuous navigation across slides and pages.
4.  **Customize**: Use the Settings panel in the bottom navbar to adjust background motions, colors, text sizing, and default church screen labels. Edits to the default screen text sync instantly on the projector display *as you type*.

## Hosting & Deployment
This project is hosted on **GitHub Pages**. Since it is a purely frontend application (HTML/JS/CSS), it requires no server-side setup other than the Firebase configuration.

## Credits & Copyright
*   **Developer**: Jose Davidson
*   **AI Collaborator**: Developed with the help of **Antigravity (Google DeepMind)**.
*   **Copyright**: © 2026 Jose Davidson. All rights reserved.

---
*Built for the glory of God and the service of His church.*
