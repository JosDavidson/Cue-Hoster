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
This project consists of two main interfaces:
1.  **Admin Portal (`index.html`)**: The control center where you select pages, manage content, and push slides live.
2.  **Projector Display (`projector.html`)**: The public-facing screen that shows the live content.

The system uses **Firebase Realtime Database** to synchronize commands instantly between the Admin Portal and the Projector.

## Procedure to Use
1.  **Open the Admin Portal**: Navigate to the hosted URL on your control device (PC, Tablet, or Phone).
2.  **Launch the Projector**: 
    *   Click the **"Open Projector Window"** button in the Admin Portal.
    *   Move the new window to your second screen (the projector/TV) and press `F11` for full screen.
3.  **Navigate & Present**:
    *   Select a page from the left sidebar.
    *   Click on any slide block to see it in the **Preview Panel**.
    *   Click **"Go Live"** to push the slide to the Projector.
    *   Use the **Arrow Keys** for seamless continuous navigation across slides and pages.
4.  **Customize**: Use the Settings panel to adjust background motions, colors, and font sizes in real-time.

## Hosting & Deployment
This project is hosted on **GitHub Pages**. Since it is a purely frontend application (HTML/JS/CSS), it requires no server-side setup other than the Firebase configuration.

## Credits & Copyright
*   **Developer**: Jose Davidson
*   **AI Collaborator**: Developed with the help of **Antigravity (Google DeepMind)**.
*   **Copyright**: © 2026 Jose Davidson. All rights reserved.

---
*Built for the glory of God and the service of His church.*
