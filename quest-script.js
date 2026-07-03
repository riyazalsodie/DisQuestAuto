// Modified Discord Quest Script — reports progress back to localhost:47432
// This is injected into Discord via CDP after user allows it

const REPORT_URL = 'http://127.0.0.1:47432';

async function reportToApp(data) {
  try {
    await fetch(`${REPORT_URL}/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  } catch(e) {}
}

async function reportQuests(quests) {
  try {
    await fetch(`${REPORT_URL}/quests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quests)
    });
  } catch(e) {}
}

delete window.$;
let wpRequire = webpackChunkdiscord_app.push([[Symbol()], {}, r => r]);
webpackChunkdiscord_app.pop();

let ApplicationStreamingStore = Object.values(wpRequire.c).find(x => x?.exports?.A?.__proto__?.getStreamerActiveStreamMetadata)?.exports?.A;
let RunningGameStore = Object.values(wpRequire.c).find(x => x?.exports?.Ay?.getRunningGames)?.exports?.Ay;
let QuestsStore = Object.values(wpRequire.c).find(x => x?.exports?.A?.__proto__?.getQuest)?.exports?.A;
let ChannelStore = Object.values(wpRequire.c).find(x => x?.exports?.A?.__proto__?.getAllThreadsForParent)?.exports?.A;
let GuildChannelStore = Object.values(wpRequire.c).find(x => x?.exports?.Ay?.getSFWDefaultChannel)?.exports?.Ay;
let FluxDispatcher = Object.values(wpRequire.c).find(x => x?.exports?.h?.__proto__?.flushWaitQueue)?.exports?.h;
let api = Object.values(wpRequire.c).find(x => x?.exports?.Bo?.get)?.exports?.Bo;

const supportedTasks = ["WATCH_VIDEO", "WATCH_VIDEO_ON_MOBILE", "PLAY_ON_DESKTOP", "STREAM_ON_DESKTOP", "PLAY_ACTIVITY"];
let quests = [...QuestsStore.quests.values()].filter(x =>
  x.userStatus?.enrolledAt &&
  !x.userStatus?.claimedAt &&
  new Date(x.config.expiresAt).getTime() > Date.now() &&
  supportedTasks.find(y => Object.keys((x.config.taskConfig ?? x.config.taskConfigV2).tasks).includes(y))
);

let isApp = typeof DiscordNative !== "undefined";

if (quests.length === 0) {
  reportToApp({ type: 'no_quests' });
} else {
  // Report initial quest list
  const questList = quests.map(q => {
    const taskConfig = q.config.taskConfig ?? q.config.taskConfigV2;
    const taskName = supportedTasks.find(x => taskConfig.tasks[x] != null);
    const secondsNeeded = taskConfig.tasks[taskName].target;
    const secondsDone = q.userStatus?.completedAt ? secondsNeeded : (q.userStatus?.progress?.[taskName]?.value ?? 0);
    return {
      id: q.id,
      name: q.config.messages.questName,
      appName: q.config.application.name,
      taskName,
      secondsNeeded,
      secondsDone,
      status: q.userStatus?.completedAt ? 'completed' : 'pending',
      expiresAt: q.config.expiresAt
    };
  });
  reportQuests(questList);

  const myId = Date.now();
  window.__DISQUEST_ID__ = myId;

  const processQuest = async (quest) => {
    // Re-check quest status in case it was completed in the background or by an older script
    const latestQuest = QuestsStore.quests.get(quest.id);
    if (latestQuest?.userStatus?.claimedAt != null) return;
    if (latestQuest?.userStatus?.completedAt != null) return; // Already completed, nothing to progress!

    const pid = Math.floor(Math.random() * 30000) + 1000;
    const applicationId = quest.config.application.id;
    const applicationName = quest.config.application.name;
    const questName = quest.config.messages.questName;
    const taskConfig = quest.config.taskConfig ?? quest.config.taskConfigV2;
    const taskName = supportedTasks.find(x => taskConfig.tasks[x] != null);
    const secondsNeeded = taskConfig.tasks[taskName].target;
    let secondsDone = quest.userStatus?.progress?.[taskName]?.value ?? 0;

    if (secondsDone >= secondsNeeded) {
      reportToApp({ type: 'quest_complete', questId: quest.id, questName, appName: applicationName });
      return;
    }

    reportToApp({ type: 'quest_start', questId: quest.id, questName, taskName, secondsNeeded, secondsDone, appName: applicationName });

    if (taskName === "WATCH_VIDEO" || taskName === "WATCH_VIDEO_ON_MOBILE") {
      const speed = 7;
      while (secondsDone < secondsNeeded) {
        if (window.__DISQUEST_ID__ !== myId) return; // Abort if a new script was injected

        const remaining = Math.min(speed, secondsNeeded - secondsDone);
        await new Promise(resolve => setTimeout(resolve, remaining * 1000));

        const timestamp = secondsDone + speed;
        try {
          await api.post({ url: `/quests/${quest.id}/video-progress`, body: { timestamp: Math.min(secondsNeeded, timestamp + Math.random()) } });
          secondsDone = Math.min(secondsNeeded, timestamp);
          reportToApp({ type: 'progress', questId: quest.id, questName, taskName, secondsDone, secondsNeeded, appName: applicationName });
        } catch (err) {
          reportToApp({ type: 'error', questId: quest.id, questName, message: `Video progress failed: ${err.message || err.status || 'Unknown error'}` });
          return; // Stop processing this quest
        }
      }
      try {
        await api.post({ url: `/quests/${quest.id}/video-progress`, body: { timestamp: secondsNeeded } });
      } catch (e) {}

    } else if (taskName === "PLAY_ON_DESKTOP") {
      if (!isApp) return reportToApp({ type: 'error', questId: quest.id, questName, message: 'Requires Discord desktop app' });
      
      const res = await api.get({ url: `/applications/public?application_ids=${applicationId}` });
      const appData = res.body[0];
      const exeName = appData.executables?.find(x => x.os === "win32")?.name?.replace(">", "") ?? appData.name.replace(/[\\/\\\\:*?"<>|]/g, "");

      const fakeGame = {
        cmdLine: `C:\\Program Files\\${appData.name}\\${exeName}`,
        exeName,
        exePath: `c:/program files/${appData.name.toLowerCase()}/${exeName}`,
        hidden: false,
        isLauncher: false,
        id: applicationId,
        name: appData.name,
        pid,
        pidPath: [pid],
        processName: appData.name,
        start: Date.now(),
      };
      
      const realGames = RunningGameStore.getRunningGames();
      const realGetRunningGames = RunningGameStore.getRunningGames;
      const realGetGameForPID = RunningGameStore.getGameForPID;
      
      RunningGameStore.getRunningGames = () => [fakeGame];
      RunningGameStore.getGameForPID = (p) => p === pid ? fakeGame : undefined;
      FluxDispatcher.dispatch({ type: "RUNNING_GAMES_CHANGE", removed: realGames, added: [fakeGame], games: [fakeGame] });

      await new Promise(resolve => {
        let fn = data => {
          let progress = quest.config.configVersion === 1
            ? data.userStatus.streamProgressSeconds
            : Math.floor(data.userStatus.progress.PLAY_ON_DESKTOP.value);

          reportToApp({ type: 'progress', questId: quest.id, questName, taskName, secondsDone: progress, secondsNeeded, appName: applicationName });

          if (progress >= secondsNeeded) {
            RunningGameStore.getRunningGames = realGetRunningGames;
            RunningGameStore.getGameForPID = realGetGameForPID;
            FluxDispatcher.dispatch({ type: "RUNNING_GAMES_CHANGE", removed: [fakeGame], added: [], games: [] });
            FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
            resolve();
          }
        };
        FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
      });

    } else if (taskName === "STREAM_ON_DESKTOP") {
      if (!isApp) return reportToApp({ type: 'error', questId: quest.id, questName, message: 'Requires Discord desktop app' });
      
      let realFunc = ApplicationStreamingStore.getStreamerActiveStreamMetadata;
      ApplicationStreamingStore.getStreamerActiveStreamMetadata = () => ({ id: applicationId, pid, sourceName: null });

      await new Promise(resolve => {
        let fn = data => {
          let progress = quest.config.configVersion === 1
            ? data.userStatus.streamProgressSeconds
            : Math.floor(data.userStatus.progress.STREAM_ON_DESKTOP.value);

          reportToApp({ type: 'progress', questId: quest.id, questName, taskName, secondsDone: progress, secondsNeeded, appName: applicationName });

          if (progress >= secondsNeeded) {
            ApplicationStreamingStore.getStreamerActiveStreamMetadata = realFunc;
            FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
            resolve();
          }
        };
        FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
      });

    } else if (taskName === "PLAY_ACTIVITY") {
      const channelId = ChannelStore.getSortedPrivateChannels()[0]?.id ??
        Object.values(GuildChannelStore.getAllGuilds()).find(x => x != null && x.VOCAL.length > 0)?.VOCAL[0].channel.id;
      const streamKey = `call:${channelId}:1`;

      while (secondsDone < secondsNeeded) {
        if (window.__DISQUEST_ID__ !== myId) return; // Abort if a new script was injected

        try {
          const res = await api.post({ url: `/quests/${quest.id}/heartbeat`, body: { stream_key: streamKey, terminal: false } });
          secondsDone = res.body.progress.PLAY_ACTIVITY.value;

          reportToApp({ type: 'progress', questId: quest.id, questName, taskName, secondsDone, secondsNeeded, appName: applicationName });

          if (secondsDone >= secondsNeeded) break;
          await new Promise(resolve => setTimeout(resolve, 20 * 1000));
        } catch (err) {
          reportToApp({ type: 'error', questId: quest.id, questName, message: `Activity progress failed: ${err.message || err.status || 'Unknown error'}` });
          return;
        }
      }
      try {
        await api.post({ url: `/quests/${quest.id}/heartbeat`, body: { stream_key: streamKey, terminal: true } });
      } catch (e) {}
    }

    reportToApp({ type: 'quest_complete', questId: quest.id, questName, appName: applicationName });
  };

  (async () => {
    for (const quest of quests) {
      await processQuest(quest);
    }
    reportToApp({ type: 'all_done' });
  })();

  // Poll for commands from the Electron app (like 'CLAIM' button clicks)
  if (window.__DISQUEST_INTERVAL__) clearInterval(window.__DISQUEST_INTERVAL__);
  window.__DISQUEST_INTERVAL__ = setInterval(async () => {
    if (window.__DISQUEST_ID__ !== myId) {
      clearInterval(window.__DISQUEST_INTERVAL__);
      return;
    }
    try {
      const res = await fetch('http://127.0.0.1:47432/commands');
      if (!res.ok) return;
      const cmds = await res.json();
      for (const cmd of cmds) {
        if (cmd.type === 'CLAIM') {
          console.log(`%c[DisQuestAuto] Looking for Claim Reward button in Discord UI for ${cmd.questName || cmd.questId}...`, 'color: #00ff00; font-size: 14px;');
          
          let attempts = 0;
          const tryClick = setInterval(() => {
            attempts++;
            const elements = Array.from(document.querySelectorAll('button, [role="button"], div'));
            const claimEls = elements.filter(el => {
              if (el.children.length > 2) return false;
              const text = el.innerText || el.textContent || '';
              return text.trim().toLowerCase() === 'claim reward';
            });
            
            if (claimEls.length > 0) {
              let targetBtn = claimEls[0];
              if (cmd.questName) {
                const searchName = cmd.questName.toLowerCase().split(' ')[0]; // Use first word to be safe
                for (const btn of claimEls) {
                  let parent = btn.parentElement;
                  let found = false;
                  while (parent && parent !== document.body) {
                    if ((parent.innerText || '').toLowerCase().includes(searchName)) {
                      found = true;
                      break;
                    }
                    parent = parent.parentElement;
                  }
                  if (found) {
                    targetBtn = btn;
                    break;
                  }
                }
              }
              
              const clickable = targetBtn.closest('button') || targetBtn.closest('[role="button"]') || targetBtn;
              console.log(`%c[DisQuestAuto] Found Claim Reward button! Clicking it to open modal...`, 'color: #00ff00; font-size: 16px; font-weight: bold;');
              clickable.click();
              clearInterval(tryClick);
              return;
            }
            
            if (attempts > 20) {
              console.log('%c[DisQuestAuto] Gave up waiting for Claim Reward button in Discord UI.', 'color: #ff0000; font-size: 14px;');
              clearInterval(tryClick);
            }
          }, 500);
        }
      }
    } catch (e) {}
  }, 1000);
}
