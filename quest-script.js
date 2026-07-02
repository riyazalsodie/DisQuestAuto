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

const supportedTasks = ["WATCH_VIDEO", "PLAY_ON_DESKTOP", "STREAM_ON_DESKTOP", "PLAY_ACTIVITY"];
let quests = [...QuestsStore.quests.values()].filter(x =>
  x.userStatus?.enrolledAt &&
  !x.userStatus?.completedAt &&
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
    const secondsDone = q.userStatus?.progress?.[taskName]?.value ?? 0;
    return {
      id: q.id,
      name: q.config.messages.questName,
      appName: q.config.application.name,
      taskName,
      secondsNeeded,
      secondsDone,
      status: 'pending',
      expiresAt: q.config.expiresAt
    };
  });
  reportQuests(questList);

  let doJob = function() {
    const quest = quests.pop();
    if (!quest) {
      reportToApp({ type: 'all_done' });
      return;
    }

    const pid = Math.floor(Math.random() * 30000) + 1000;
    const applicationId = quest.config.application.id;
    const applicationName = quest.config.application.name;
    const questName = quest.config.messages.questName;
    const taskConfig = quest.config.taskConfig ?? quest.config.taskConfigV2;
    const taskName = supportedTasks.find(x => taskConfig.tasks[x] != null);
    const secondsNeeded = taskConfig.tasks[taskName].target;
    let secondsDone = quest.userStatus?.progress?.[taskName]?.value ?? 0;

    reportToApp({ type: 'quest_start', questId: quest.id, questName, taskName, secondsNeeded, secondsDone, appName: applicationName });

    if (taskName === "WATCH_VIDEO" || taskName === "WATCH_VIDEO_ON_MOBILE") {
      const speed = 7;
      let fn = async () => {
        while (true) {
          const remaining = Math.min(speed, secondsNeeded - secondsDone);
          await new Promise(resolve => setTimeout(resolve, remaining * 1000));

          const timestamp = secondsDone + speed;
          const res = await api.post({ url: `/quests/${quest.id}/video-progress`, body: { timestamp: Math.min(secondsNeeded, timestamp + Math.random()) } });
          const completed = res.body.completed_at != null;
          secondsDone = Math.min(secondsNeeded, timestamp);

          reportToApp({ type: 'progress', questId: quest.id, questName, taskName, secondsDone, secondsNeeded, appName: applicationName });

          if (timestamp >= secondsNeeded) break;
        }
        if (secondsDone < secondsNeeded) {
          await api.post({ url: `/quests/${quest.id}/video-progress`, body: { timestamp: secondsNeeded } });
        }
        reportToApp({ type: 'quest_complete', questId: quest.id, questName, appName: applicationName });
        doJob();
      };
      fn();

    } else if (taskName === "PLAY_ON_DESKTOP") {
      if (!isApp) {
        reportToApp({ type: 'error', questId: quest.id, questName, message: 'Requires Discord desktop app' });
      } else {
        api.get({ url: `/applications/public?application_ids=${applicationId}` }).then(res => {
          const appData = res.body[0];
          const exeName = appData.executables?.find(x => x.os === "win32")?.name?.replace(">", "") ?? appData.name.replace(/[\/\\:*?"<>|]/g, "");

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
          const fakeGames = [fakeGame];
          const realGetRunningGames = RunningGameStore.getRunningGames;
          const realGetGameForPID = RunningGameStore.getGameForPID;
          RunningGameStore.getRunningGames = () => fakeGames;
          RunningGameStore.getGameForPID = (pid) => fakeGames.find(x => x.pid === pid);
          FluxDispatcher.dispatch({ type: "RUNNING_GAMES_CHANGE", removed: realGames, added: [fakeGame], games: fakeGames });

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
              reportToApp({ type: 'quest_complete', questId: quest.id, questName, appName: applicationName });
              doJob();
            }
          };
          FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
        });
      }

    } else if (taskName === "STREAM_ON_DESKTOP") {
      if (!isApp) {
        reportToApp({ type: 'error', questId: quest.id, questName, message: 'Requires Discord desktop app' });
      } else {
        let realFunc = ApplicationStreamingStore.getStreamerActiveStreamMetadata;
        ApplicationStreamingStore.getStreamerActiveStreamMetadata = () => ({ id: applicationId, pid, sourceName: null });

        let fn = data => {
          let progress = quest.config.configVersion === 1
            ? data.userStatus.streamProgressSeconds
            : Math.floor(data.userStatus.progress.STREAM_ON_DESKTOP.value);

          reportToApp({ type: 'progress', questId: quest.id, questName, taskName, secondsDone: progress, secondsNeeded, appName: applicationName });

          if (progress >= secondsNeeded) {
            ApplicationStreamingStore.getStreamerActiveStreamMetadata = realFunc;
            FluxDispatcher.unsubscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
            reportToApp({ type: 'quest_complete', questId: quest.id, questName, appName: applicationName });
            doJob();
          }
        };
        FluxDispatcher.subscribe("QUESTS_SEND_HEARTBEAT_SUCCESS", fn);
      }

    } else if (taskName === "PLAY_ACTIVITY") {
      const channelId = ChannelStore.getSortedPrivateChannels()[0]?.id ??
        Object.values(GuildChannelStore.getAllGuilds()).find(x => x != null && x.VOCAL.length > 0)?.VOCAL[0].channel.id;
      const streamKey = `call:${channelId}:1`;

      let fn = async () => {
        while (true) {
          const res = await api.post({ url: `/quests/${quest.id}/heartbeat`, body: { stream_key: streamKey, terminal: false } });
          const progress = res.body.progress.PLAY_ACTIVITY.value;

          reportToApp({ type: 'progress', questId: quest.id, questName, taskName, secondsDone: progress, secondsNeeded, appName: applicationName });

          await new Promise(resolve => setTimeout(resolve, 20 * 1000));

          if (progress >= secondsNeeded) {
            await api.post({ url: `/quests/${quest.id}/heartbeat`, body: { stream_key: streamKey, terminal: true } });
            break;
          }
        }
        reportToApp({ type: 'quest_complete', questId: quest.id, questName, appName: applicationName });
        doJob();
      };
      fn();
    }
  };

  doJob();
}
