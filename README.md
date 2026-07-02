# DisQuestAuto

DisQuestAuto is an automated tool built with Electron that helps you complete Discord Quests silently in the background without needing to actually play the required games or stream to your friends.

## Features
- **Zero-Touch Automation**: Automatically completes all eligible Discord quests (Watch Video, Play on Desktop, Stream on Desktop, Play Activity).
- **No Discord Restarts**: Uses PowerShell UI automation to inject into your running Discord instance without logging you out or restarting the app.
- **Bypass CSP Restrictions**: Uses a local Express server with Private Network Access (PNA) headers to seamlessly bypass Chrome's strict Content Security Policies.
- **Real-time Dashboard**: A beautiful, modern Electron dashboard that simulates smooth real-time progress updates.

---

## How It Works Behind the Scenes

Discord tracks quest progress by looking for specific "heartbeat" API calls that are sent while a game is running or a video is playing. This app automates that process in a safe, undetectable way.

### 1. The Injection Flow
Because launching Discord with a remote debugging port forces a security logout, DisQuestAuto uses a clever workaround:
1. **PowerShell Automation**: When you click "Allow & Start", the app runs a PowerShell script that finds your open Discord window and brings it to the front.
2. **Keyboard Emulation**: It simulates pressing `Ctrl+Shift+I` to open Discord's Developer Tools, then `Ctrl+Shift+J` to jump to the console.
3. **Pasting the Payload**: It types `allow pasting` to bypass Discord's self-XSS warning, and then pastes the automation script (`quest-script.js`) directly into the console.

### 2. The Injected Script
Once the script is running inside Discord, it accesses Discord's internal Webpack modules (`FluxDispatcher`, `RunningGameStore`, etc.):
- It fetches your currently active, enrolled quests.
- For **Play on Desktop** quests, it spoofs a fake running game process in Discord's internal state.
- For **Stream on Desktop** quests, it spoofs an active stream.
- For **Video** quests, it simulates video watch time and sends the required API calls.
- It intercepts Discord's successful heartbeat events to track true progress.

### 3. Local Express Server & CSP Bypass
Discord's desktop app uses Chrome's strict security policies, which normally block scripts from sending HTTP requests to `localhost`. 
To fix this, DisQuestAuto runs a local Express server on port `47432` with **Private Network Access (PNA)** headers (`Access-Control-Allow-Private-Network: true`). The injected script uses standard `fetch` requests to POST progress updates back to this local server.

### 4. Real-time UI Simulation
Discord only sends quest progress heartbeats every 15 to 30 seconds to save bandwidth. To make the dashboard feel snappy and responsive, the Electron app features a real-time simulation loop. If a quest is marked as "running", the UI artificially ticks the progress bar forward by 1 second every second. Whenever a true update arrives from Discord via the Express server, the UI syncs to the exact accurate value.

---

## How to Use

1. **Enroll in Quests**: Open Discord, go to User Settings > Gift Inventory, and Accept/Enroll in any active quests.
2. **Start the App**: Run `npm start` in this folder to open the DisQuestAuto dashboard.
3. **Keep Discord Open**: Make sure your Discord app is open and visible on your screen (not minimized to the tray).
4. **Click Allow**: Click "Allow & Start" in the app.
5. **Hands Off**: Do not touch your keyboard or mouse for about 8 seconds! The app will automatically take control, open Discord's dev tools, and inject the script.
6. **Watch Progress**: The app will snap back into focus and show your real-time quest progress!

## Requirements
- Windows OS (requires PowerShell for window automation)
- Discord Desktop App
- Node.js & npm
