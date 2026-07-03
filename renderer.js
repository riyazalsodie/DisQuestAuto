// renderer.js — DisQuestAuto

const api = window.electronAPI;

// ─── State ───────────────────────────────────────────────────────────────────
let quests = {}; // questId → { id, name, appName, taskName, secondsDone, secondsNeeded, status }

// ─── Screens ─────────────────────────────────────────────────────────────────
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => {
    if (s.id === id) s.classList.remove('hidden');
    else s.classList.add('hidden');
  });
}

// ─── Titlebar controls ───────────────────────────────────────────────────────
document.getElementById('btn-close').addEventListener('click', () => api.close());
document.getElementById('btn-min').addEventListener('click',   () => api.minimize());

// ─── Allow button ─────────────────────────────────────────────────────────────
document.getElementById('btn-allow').addEventListener('click', () => {
  document.getElementById('btn-allow').disabled = true;
  showScreen('screen-loading');
  api.allow();
});

// ─── Injection status updates ─────────────────────────────────────────────────
const stepIds = {
  launching:        ['step-launch',  'si-launch'],
  waiting_discord:  ['step-connect', 'si-connect'],
  connecting:       ['step-connect', 'si-connect'],
  injecting:        ['step-inject',  'si-inject'],
  success:          ['step-done',    'si-done'],
  failed:           null,
};

function setStep(stepEl, iconEl, state) {
  const step = document.getElementById(stepEl);
  const icon = document.getElementById(iconEl);
  step.className = 'step-item ' + state;
  if (state === 'active')    icon.innerHTML = '<span class="step-spin">⟳</span>';
  else if (state === 'done') icon.innerHTML = '✓';
  else if (state === 'error')icon.innerHTML = '✕';
}

function markPreviousDone(currentKey) {
  const order = ['step-launch', 'step-connect', 'step-inject', 'step-done'];
  const iconOrder = ['si-launch', 'si-connect', 'si-inject', 'si-done'];
  const currentStep = stepIds[currentKey]?.[0];
  const idx = order.indexOf(currentStep);
  for (let i = 0; i < idx; i++) {
    setStep(order[i], iconOrder[i], 'done');
  }
}

api.onInjectStatus(data => {
  const msg = document.getElementById('loading-msg');

  const messages = {
    launching:       '🔄 Relaunching Discord…',
    waiting_discord: '⏳ Waiting for Discord to start…',
    connecting:      '🔌 Connecting to DevTools…',
    injecting:       '💉 Injecting quest script…',
    success:         '✅ Script injected! Fetching quests…',
    failed:          `❌ ${data.message}`,
  };

  msg.textContent = messages[data.status] || data.status;

  if (data.status === 'failed') {
    // Mark current step as error
    document.querySelectorAll('.step-item').forEach(s => {
      if (s.classList.contains('active')) s.classList.add('error');
    });
    return;
  }

  const stepInfo = stepIds[data.status];
  if (stepInfo) {
    markPreviousDone(data.status);
    setStep(stepInfo[0], stepInfo[1], 'active');
  }

  if (data.status === 'success') {
    // Mark all done after a moment then go to dashboard
    setTimeout(() => {
      ['step-launch','step-connect','step-inject','step-done'].forEach((s,i) => {
        setStep(s, ['si-launch','si-connect','si-inject','si-done'][i], 'done');
      });
      setTimeout(() => showScreen('screen-dashboard'), 800);
    }, 600);
  }
});

// ─── Quest helpers ────────────────────────────────────────────────────────────
const taskLabels = {
  WATCH_VIDEO:          '📺 Watch Video',
  WATCH_VIDEO_ON_MOBILE:'📱 Watch Video (Mobile)',
  PLAY_ON_DESKTOP:      '🎮 Play on Desktop',
  STREAM_ON_DESKTOP:    '📡 Stream on Desktop',
  PLAY_ACTIVITY:        '🎯 Play Activity',
};

const appEmojis = ['🎮','🕹️','⚔️','🏆','🎯','🌟','🎲','🔮','🎪','🎭'];
function getEmoji(name) {
  let h = 0;
  for (const c of (name || '')) h = (h * 31 + c.charCodeAt(0)) & 0xffff;
  return appEmojis[h % appEmojis.length];
}

function fmtTime(seconds) {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function getPct(done, needed) {
  if (!needed) return 0;
  return Math.min(100, Math.round((done / needed) * 100));
}

function buildCard(quest) {
  const pct = getPct(quest.secondsDone, quest.secondsNeeded);
  const remaining = Math.max(0, quest.secondsNeeded - quest.secondsDone);
  const status = quest.status || 'pending';

  const card = document.createElement('div');
  card.className = `quest-card ${status}`;
  card.id = `qcard-${quest.id}`;

  card.innerHTML = `
    <div class="quest-card-top">
      <div class="quest-app-icon">${getEmoji(quest.appName)}</div>
      <div class="quest-info">
        <div class="quest-name" title="${quest.name}">${quest.name}</div>
        <div class="quest-app">${quest.appName || ''} <span style="font-size: 10px; color: var(--text-3); font-family: monospace; margin-left: 6px;">[ID: ${quest.id}]</span></div>
      </div>
      <div class="quest-status-badge badge-${status}">${status}</div>
    </div>
    <div class="quest-task-type">${taskLabels[quest.taskName] || quest.taskName}</div>
    <div class="quest-progress-area">
      <div class="quest-progress-labels">
        <div class="quest-pct">${pct}%</div>
        <div class="quest-time-left">
          <span class="quest-time-val">${fmtTime(remaining)}</span>
          <span style="font-size:10px;color:var(--text-3)">remaining</span>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" id="pf-${quest.id}" style="width:${pct}%"></div>
      </div>
      <div class="quest-seconds">${Math.round(quest.secondsDone)} / ${quest.secondsNeeded} seconds</div>
    </div>
    <button class="btn-allow btn-claim" id="btn-claim-${quest.id}" style="display: ${status === 'completed' ? 'block' : 'none'}; margin-top: 15px; font-size: 13px; padding: 8px 16px; width: 100%;">🎁 Claim Reward</button>
  `;
  
  // Attach event listener after adding to DOM?
  // We return HTML here, so we must attach after insertion.
  return card;
}

function updateStats() {
  const all = Object.values(quests);
  const running = all.filter(q => q.status === 'running').length;
  const done    = all.filter(q => q.status === 'completed').length;
  const pending = all.filter(q => q.status === 'pending').length;
  document.getElementById('stat-running').textContent = `${running} Running`;
  document.getElementById('stat-done').textContent    = `${done} Done`;
  document.getElementById('stat-pending').textContent = `${pending} Pending`;
}

function updateCardUI(quest) {
  const card = document.getElementById(`qcard-${quest.id}`);
  if (!card) return;
  const pct = getPct(quest.secondsDone, quest.secondsNeeded);
  const remaining = Math.max(0, quest.secondsNeeded - quest.secondsDone);
  const status = quest.status;

  card.className = `quest-card ${status}`;
  card.querySelector('.quest-status-badge').className = `quest-status-badge badge-${status}`;
  card.querySelector('.quest-status-badge').textContent = status;
  card.querySelector('.quest-pct').textContent = `${pct}%`;
  card.querySelector('.quest-time-val').textContent = fmtTime(remaining);
  card.querySelector('.quest-seconds').textContent = `${Math.round(quest.secondsDone)} / ${quest.secondsNeeded} seconds`;
  const fill = document.getElementById(`pf-${quest.id}`);
  if (fill) fill.style.width = `${pct}%`;
  
  const claimBtn = document.getElementById(`btn-claim-${quest.id}`);
  if (claimBtn) {
    if (status === 'completed') {
      claimBtn.style.display = 'block';
    } else {
      claimBtn.style.display = 'none';
    }
  }
}

function setLog(text) {
  const el = document.getElementById('log-text');
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = 'slideLog 0.4s ease';
  el.textContent = text;
}

function renderEmpty(msg, emoji, sub) {
  const grid = document.getElementById('quest-grid');
  grid.innerHTML = `
    <div class="empty-state">
      <div class="big-emoji">${emoji}</div>
      <h3>${msg}</h3>
      <p>${sub}</p>
    </div>
  `;
}

// ─── IPC handlers ─────────────────────────────────────────────────────────────
api.onQuestsInit(list => {
  quests = {};
  const grid = document.getElementById('quest-grid');
  grid.innerHTML = '';

  if (!list || list.length === 0) {
    renderEmpty('No Active Quests', '📭', 'You have no enrolled quests right now. Enroll in a Discord Quest and re-open the app.');
    setLog('No active quests found.');
    return;
  }

  list.forEach((q, i) => {
    quests[q.id] = q;
    setTimeout(() => {
      const card = buildCard(q);
      grid.appendChild(card);
      
      // Attach claim button listener
      const claimBtn = document.getElementById(`btn-claim-${q.id}`);
      if (claimBtn) {
        claimBtn.addEventListener('click', () => {
          api.claimReward(q.id);
        });
      }
    }, i * 80);
  });

  updateStats();
  setLog(`Found ${list.length} active quest${list.length > 1 ? 's' : ''} — script is running!`);
});

api.onQuestStart(q => {
  if (quests[q.id]) {
    quests[q.id] = { ...quests[q.id], ...q, status: 'running' };
    updateCardUI(quests[q.id]);
  } else {
    quests[q.id] = { ...q, status: 'running' };
    const card = buildCard(quests[q.id]);
    document.getElementById('quest-grid').appendChild(card);
    
    // Attach listener
    const claimBtn = document.getElementById(`btn-claim-${q.id}`);
    if (claimBtn) claimBtn.addEventListener('click', () => {
      api.claimReward(q.id);
    });
  }
  updateStats();
  setLog(`▶ Started: ${q.name}`);
});

api.onQuestProgress(q => {
  if (!quests[q.id]) return;
  quests[q.id].secondsDone = q.secondsDone;
  quests[q.id].status = 'running';
  updateCardUI(quests[q.id]);
  updateStats();
  const pct = getPct(q.secondsDone, q.secondsNeeded);
  setLog(`📊 ${q.name} — ${pct}% (${Math.round(q.secondsDone)}/${q.secondsNeeded}s)`);
});

api.onQuestComplete(({ questId }) => {
  if (!quests[questId]) return;
  quests[questId].status = 'completed';
  quests[questId].secondsDone = quests[questId].secondsNeeded;
  updateCardUI(quests[questId]);
  updateStats();
  setLog(`🎉 Completed: ${quests[questId].name}`);
});

api.onQuestError(({ questId, message }) => {
  if (!quests[questId]) return;
  quests[questId].status = 'error';
  const card = document.getElementById(`qcard-${questId}`);
  if (card) {
    card.className = 'quest-card error';
    card.querySelector('.quest-status-badge').className = 'quest-status-badge badge-error';
    card.querySelector('.quest-status-badge').textContent = 'error';
  }
  updateStats();
  setLog(`❌ Error on ${quests[questId].name}: ${message}`);
});

api.onNoQuests(() => {
  showScreen('screen-dashboard');
  renderEmpty('No Active Quests', '📭', "You don't have any enrolled quests. Enroll in a Discord Quest first.");
  setLog('No active quests found.');
});

api.onAllDone(() => {
  setLog('🏆 All quests completed! Great success.');
  api.playBeep();
});

// ─── Realtime UI Simulation ───────────────────────────────────────────────────
setInterval(() => {
  let updated = false;
  Object.values(quests).forEach(q => {
    if (q.status === 'running' && q.secondsDone < q.secondsNeeded) {
      q.secondsDone += 1;
      if (q.secondsDone > q.secondsNeeded) q.secondsDone = q.secondsNeeded;
      updateCardUI(q);
      updated = true;
    }
  });
  if (updated) updateStats();
}, 1000);
