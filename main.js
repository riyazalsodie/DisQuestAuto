const { app, BrowserWindow, ipcMain, shell } = require('electron');
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { exec } = require('child_process');
const WebSocket = require('ws');

const PORT = 47432;

let mainWindow;
let questData = {};
let pendingCommands = [];

// ─────────────────────────────────────────────────────────────────────────────
// Express HTTP server — receives progress POSTed by the injected script
// ─────────────────────────────────────────────────────────────────────────────
const expressApp = express();
expressApp.use(express.json());
expressApp.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

expressApp.post('/quests', (req, res) => {
  const quests = req.body;
  quests.forEach(q => {
    questData[q.id] = {
      id: q.id,
      name: q.name,
      appName: q.appName,
      taskName: q.taskName,
      secondsDone: q.secondsDone,
      secondsNeeded: q.secondsNeeded,
      status: q.status || 'pending',
      expiresAt: q.expiresAt
    };
  });
  if (mainWindow) mainWindow.webContents.send('quests-init', Object.values(questData));
  res.json({ ok: true });
});

expressApp.get('/commands', (req, res) => {
  res.json(pendingCommands);
  pendingCommands = [];
});

expressApp.post('/progress', (req, res) => {
  const data = req.body;

  if (data.type === 'progress' && data.questId) {
    if (!questData[data.questId]) {
      questData[data.questId] = { id: data.questId, name: data.questName, appName: data.appName, taskName: data.taskName, secondsDone: 0, secondsNeeded: data.secondsNeeded, status: 'running' };
    }
    questData[data.questId].secondsDone = data.secondsDone;
    questData[data.questId].secondsNeeded = data.secondsNeeded;
    questData[data.questId].status = 'running';
    if (mainWindow) mainWindow.webContents.send('quest-progress', questData[data.questId]);
  }

  if (data.type === 'quest_start' && data.questId) {
    if (!questData[data.questId]) {
      questData[data.questId] = { id: data.questId, name: data.questName, appName: data.appName, taskName: data.taskName, secondsDone: data.secondsDone, secondsNeeded: data.secondsNeeded, status: 'running' };
    }
    questData[data.questId].status = 'running';
    if (mainWindow) mainWindow.webContents.send('quest-start', questData[data.questId]);
  }

  if (data.type === 'quest_complete' && data.questId) {
    if (questData[data.questId]) {
      questData[data.questId].status = 'completed';
      questData[data.questId].secondsDone = questData[data.questId].secondsNeeded;
    }
    if (mainWindow) mainWindow.webContents.send('quest-complete', { questId: data.questId });
  }

  if (data.type === 'no_quests') {
    if (mainWindow) mainWindow.webContents.send('no-quests', {});
  }

  if (data.type === 'all_done') {
    if (mainWindow) mainWindow.webContents.send('all-done', {});
  }

  if (data.type === 'error') {
    if (questData[data.questId]) questData[data.questId].status = 'error';
    if (mainWindow) mainWindow.webContents.send('quest-error', { questId: data.questId, message: data.message });
  }

  res.json({ ok: true });
});

const server = http.createServer(expressApp);
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
  ws.on('message', (message) => {
    try {
      const parsed = JSON.parse(message);
      
      if (parsed.type === 'quests') {
        parsed.quests.forEach(q => {
          questData[q.id] = { id: q.id, name: q.name, appName: q.appName, taskName: q.taskName, secondsDone: q.secondsDone, secondsNeeded: q.secondsNeeded, status: q.status || 'pending', expiresAt: q.expiresAt };
        });
        if (mainWindow) mainWindow.webContents.send('quests-init', Object.values(questData));
      }
      
      if (parsed.type === 'progress' && parsed.questId) {
        if (!questData[parsed.questId]) questData[parsed.questId] = { id: parsed.questId, name: parsed.questName, appName: parsed.appName, taskName: parsed.taskName, secondsDone: 0, secondsNeeded: parsed.secondsNeeded, status: 'running' };
        questData[parsed.questId].secondsDone = parsed.secondsDone;
        questData[parsed.questId].secondsNeeded = parsed.secondsNeeded;
        questData[parsed.questId].status = 'running';
        if (mainWindow) mainWindow.webContents.send('quest-progress', questData[parsed.questId]);
      }
      
      if (parsed.type === 'quest_start' && parsed.questId) {
        if (!questData[parsed.questId]) questData[parsed.questId] = { id: parsed.questId, name: parsed.questName, appName: parsed.appName, taskName: parsed.taskName, secondsDone: parsed.secondsDone, secondsNeeded: parsed.secondsNeeded, status: 'running' };
        questData[parsed.questId].status = 'running';
        if (mainWindow) mainWindow.webContents.send('quest-start', questData[parsed.questId]);
      }
      
      if (parsed.type === 'quest_complete' && parsed.questId) {
        if (questData[parsed.questId]) {
          questData[parsed.questId].status = 'completed';
          questData[parsed.questId].secondsDone = questData[parsed.questId].secondsNeeded;
        }
        if (mainWindow) mainWindow.webContents.send('quest-complete', { questId: parsed.questId });
      }
      
      if (parsed.type === 'no_quests' && mainWindow) mainWindow.webContents.send('no-quests', {});
      if (parsed.type === 'all_done' && mainWindow) mainWindow.webContents.send('all-done', {});
      if (parsed.type === 'error') {
        if (questData[parsed.questId]) questData[parsed.questId].status = 'error';
        if (mainWindow) mainWindow.webContents.send('quest-error', { questId: parsed.questId, message: parsed.message });
      }
    } catch(e) {}
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[Server] Listening on http://127.0.0.1:${PORT}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// ─────────────────────────────────────────────────────────────────────────────
// Inject via PowerShell keyboard automation
// Steps: focus Discord → Ctrl+Shift+I (DevTools) → Ctrl+Shift+J (Console)
//        → type "allow pasting" + Enter → Ctrl+V (paste script) + Enter
// ─────────────────────────────────────────────────────────────────────────────
async function injectViaKeyboard(scriptCode) {
  // Write script to a temp file to avoid any escaping issues
  const tempJsPath = path.join(os.tmpdir(), 'dqa_quest_script.js').replace(/\\/g, '\\\\');
  const tempPs1Path = path.join(os.tmpdir(), 'dqa_inject.ps1');

  fs.writeFileSync(path.join(os.tmpdir(), 'dqa_quest_script.js'), scriptCode, 'utf8');

  // Build the PowerShell script
  const ps1 = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName Microsoft.VisualBasic

# Read script and put it on clipboard
$scriptText = [System.IO.File]::ReadAllText('${tempJsPath}')
[System.Windows.Forms.Clipboard]::SetText($scriptText)

# Try to activate Discord window (all variants)
$shell = New-Object -ComObject WScript.Shell
$activated = $false
foreach ($title in @('Discord', 'DiscordCanary', 'DiscordPTB', 'Discord Canary', 'Discord PTB')) {
  try {
    if ($shell.AppActivate($title)) {
      $activated = $true
      break
    }
  } catch {}
}

if (-not $activated) {
  # Try finding by process name
  $proc = Get-Process | Where-Object { $_.Name -like '*Discord*' -and $_.MainWindowTitle -ne '' } | Select-Object -First 1
  if ($proc) {
    $shell.AppActivate($proc.Id)
    $activated = $true
  }
}

if (-not $activated) {
  Write-Output 'DISCORD_NOT_FOUND'
  exit 1
}

Start-Sleep -Milliseconds 800

# Open DevTools with Ctrl+Shift+I
[System.Windows.Forms.SendKeys]::SendWait('^+i')
Start-Sleep -Milliseconds 2800

# Switch to Console tab with Ctrl+Shift+J (direct shortcut to console)
[System.Windows.Forms.SendKeys]::SendWait('^+j')
Start-Sleep -Milliseconds 1000

# Type "allow pasting" to unlock DevTools paste restriction, then Enter
[System.Windows.Forms.SendKeys]::SendWait('allow pasting')
Start-Sleep -Milliseconds 200
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep -Milliseconds 700

# Paste the script with Ctrl+V, then Enter to run it
[System.Windows.Forms.SendKeys]::SendWait('^v')
Start-Sleep -Milliseconds 400
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep -Milliseconds 800

Write-Output 'SUCCESS'
`;

  fs.writeFileSync(tempPs1Path, ps1, 'utf8');

  return new Promise((resolve) => {
    exec(`powershell -ExecutionPolicy Bypass -NonInteractive -File "${tempPs1Path}"`,
      { timeout: 20000 },
      (err, stdout, stderr) => {
        const out = (stdout || '').trim();
        console.log('[PS] Output:', out, stderr || '');
        if (out.includes('DISCORD_NOT_FOUND')) {
          resolve({ ok: false, reason: 'Discord window not found. Please open Discord first.' });
        } else {
          resolve({ ok: true });
        }
      }
    );
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// IPC: User clicked Allow
// ─────────────────────────────────────────────────────────────────────────────
ipcMain.on('user-allowed', async () => {
  const scriptPath = path.join(__dirname, 'quest-script.js');
  const scriptCode = fs.readFileSync(scriptPath, 'utf8');

  // Step 1 — warn user: switching to Discord
  if (mainWindow) mainWindow.webContents.send('inject-status', { status: 'launching' });
  await sleep(2500); // Give user time to read the "don't touch keyboard" message

  // Step 2 — run keyboard injection
  if (mainWindow) mainWindow.webContents.send('inject-status', { status: 'waiting_discord' });

  const result = await injectViaKeyboard(scriptCode);

  if (!result.ok) {
    if (mainWindow) mainWindow.webContents.send('inject-status', { status: 'failed', message: result.reason });
    return;
  }

  // Step 3 — bring our app back to front
  if (mainWindow) mainWindow.webContents.send('inject-status', { status: 'injecting' });
  await sleep(1000);

  if (mainWindow) {
    mainWindow.focus();
    mainWindow.setAlwaysOnTop(true);
    await sleep(300);
    mainWindow.setAlwaysOnTop(false);
  }

  // Step 4 — done, transition to dashboard
  if (mainWindow) mainWindow.webContents.send('inject-status', { status: 'success' });
});

ipcMain.on('play-beep', () => {
  shell.beep();
});

ipcMain.on('focus-discord', () => {
  // Focus Discord
  exec(`powershell -ExecutionPolicy Bypass -NonInteractive -Command "$shell = New-Object -ComObject WScript.Shell; foreach ($t in @('Discord', 'DiscordCanary', 'DiscordPTB', 'Discord Canary', 'Discord PTB')) { if ($shell.AppActivate($t)) { break } } if (!$?) { $proc = Get-Process | Where-Object { $_.Name -like '*Discord*' -and $_.MainWindowTitle -ne '' } | Select-Object -First 1; if ($proc) { $shell.AppActivate($proc.Id) } }"`);
});

ipcMain.on('claim-reward', (event, questId) => {
  // Add to command queue for the Discord script
  const q = questData[questId];
  const questName = q ? q.name : '';
  pendingCommands.push({ type: 'CLAIM', questId, questName });

  // Focus Discord
  exec(`powershell -ExecutionPolicy Bypass -NonInteractive -Command "$shell = New-Object -ComObject WScript.Shell; foreach ($t in @('Discord', 'DiscordCanary', 'DiscordPTB', 'Discord Canary', 'Discord PTB')) { if ($shell.AppActivate($t)) { break } } if (!$?) { $proc = Get-Process | Where-Object { $_.Name -like '*Discord*' -and $_.MainWindowTitle -ne '' } | Select-Object -First 1; if ($proc) { $shell.AppActivate($proc.Id) } }"`);
  
  // Deep link to quests
  setTimeout(() => {
    shell.openExternal('discord://-/discovery/quests').catch(() => {});
  }, 300);
});

// ─────────────────────────────────────────────────────────────────────────────
// Electron App
// ─────────────────────────────────────────────────────────────────────────────
app.whenReady().then(() => {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 800,
    minHeight: 600,
    frame: false,
    transparent: false,
    backgroundColor: '#0f0f1a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    show: false,
  });

  mainWindow.loadFile('index.html');
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
});

ipcMain.on('minimize-window', () => mainWindow?.minimize());
ipcMain.on('close-window', () => app.quit());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
