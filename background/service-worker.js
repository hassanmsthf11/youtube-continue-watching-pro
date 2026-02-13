// YouTube Continue Watching - Background Service Worker v2.0
// With Reminders, Notifications & Gamification Support

// Update badge with video count
function updateBadge(count) {
    if (count > 0) {
        chrome.action.setBadgeText({ text: count.toString() });
        chrome.action.setBadgeBackgroundColor({ color: '#FF0000' });
    } else {
        chrome.action.setBadgeText({ text: '' });
    }
}

// Listen for messages from content script and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'updateBadge') {
        updateBadge(message.count);
        return true;
    }

    if (message.action === 'setReminder') {
        const alarmName = `reminder_${message.videoId}`;
        const delayMinutes = Math.max(1, (message.reminderTime - Date.now()) / 60000);
        chrome.alarms.create(alarmName, { delayInMinutes: delayMinutes });
        console.log(`[YouTube CW] Reminder set for ${message.title} in ${Math.round(delayMinutes)} minutes`);
        return true;
    }

    if (message.action === 'exportData') {
        chrome.storage.local.get(['videos'], (result) => {
            const exportData = {
                version: '1.1.0',
                exportDate: new Date().toISOString(),
                videos: result.videos || {}
            };
            sendResponse({ data: JSON.stringify(exportData, null, 2) });
        });
        return true;
    }

    if (message.action === 'importData') {
        try {
            const importData = JSON.parse(message.data);
            const videos = importData.videos || importData; // Support both formats
            chrome.storage.local.set({ videos }, () => {
                updateBadge(Object.keys(videos).length);
                sendResponse({ success: true, count: Object.keys(videos).length });
            });
        } catch (e) {
            sendResponse({ success: false, error: e.message });
        }
        return true;
    }

    if (message.action === 'videoCompleted') {
        // Update user stats when video is completed
        chrome.storage.sync.get('userStats', async (result) => {
            const stats = result.userStats || {
                totalVideosCompleted: 0,
                todayCompleted: 0,
                lastWatchDate: null
            };

            const today = new Date().toDateString();
            if (stats.lastWatchDate !== today) {
                stats.todayCompleted = 0;
            }

            stats.totalVideosCompleted++;
            stats.todayCompleted++;
            stats.lastWatchDate = today;

            await chrome.storage.sync.set({ userStats: stats });
            sendResponse({ success: true });
        });
        return true;
    }
});

// Handle keyboard commands
chrome.commands.onCommand.addListener(async (command) => {
    if (command === 'toggle-panel') {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && tab.url?.includes('youtube.com')) {
            chrome.tabs.sendMessage(tab.id, { action: 'togglePanel' });
        }
    }
});

// Initialize badge on startup
chrome.runtime.onStartup.addListener(async () => {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};
    updateBadge(Object.keys(videos).length);
});

// Initialize on install/update
chrome.runtime.onInstalled.addListener(async (details) => {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};
    updateBadge(Object.keys(videos).length);

    // Set default settings on first install
    if (details.reason === 'install') {
        await chrome.storage.sync.set({
            settings: {
                autoTrack: true,
                showPanel: true,
                minProgress: 5,
                maxProgress: 95,
                panelPosition: 'bottom-right',
                retentionDays: 30,
                enableNotifications: true,
                dailyGoal: 3
            },
            userStats: {
                streak: 0,
                lastWatchDate: null,
                totalVideosCompleted: 0,
                totalWatchTime: 0,
                dailyGoal: 3,
                todayCompleted: 0,
                level: 1,
                xp: 0
            }
        });

        // Show welcome notification
        chrome.notifications.create('welcome', {
            type: 'basic',
            iconUrl: 'icons/icon128.png',
            title: '🎬 YouTube Continue Watching',
            message: 'Extension installed! Start watching videos to track your progress.',
            priority: 2
        });

        console.log('[YouTube CW] Default settings initialized');
    }
});

// Clean up old videos
async function cleanupOldVideos() {
    const settingsResult = await chrome.storage.sync.get('settings');
    const settings = settingsResult.settings || { retentionDays: 30 };
    const retentionMs = settings.retentionDays * 24 * 60 * 60 * 1000;

    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};
    const cutoff = Date.now() - retentionMs;

    let hasChanges = false;
    for (const [id, video] of Object.entries(videos)) {
        if (video.lastWatched < cutoff) {
            delete videos[id];
            hasChanges = true;
        }
    }

    if (hasChanges) {
        await chrome.storage.local.set({ videos });
        updateBadge(Object.keys(videos).length);
        console.log('[YouTube CW] Cleaned up old videos');
    }
}

// Setup alarms
chrome.alarms.create('cleanup', { periodInMinutes: 1440 }); // Daily cleanup
chrome.alarms.create('streakCheck', { periodInMinutes: 60 }); // Hourly streak check

chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === 'cleanup') {
        cleanupOldVideos();
        return;
    }

    if (alarm.name === 'streakCheck') {
        // Check if user's streak is about to expire
        const result = await chrome.storage.sync.get('userStats');
        const stats = result.userStats || {};

        const today = new Date().toDateString();
        const yesterday = new Date(Date.now() - 86400000).toDateString();

        if (stats.lastWatchDate && stats.lastWatchDate !== today) {
            const hour = new Date().getHours();
            if (hour >= 20 && stats.lastWatchDate === yesterday && stats.streak > 0) {
                // Remind user to keep their streak
                chrome.notifications.create('streak-warning', {
                    type: 'basic',
                    iconUrl: 'icons/icon128.png',
                    title: '🔥 Don\'t lose your streak!',
                    message: `You have a ${stats.streak}-day streak! Watch a video to keep it going.`,
                    priority: 2
                });
            }
        }
        return;
    }

    // Handle video reminders
    if (alarm.name.startsWith('reminder_')) {
        const videoId = alarm.name.replace('reminder_', '');
        const result = await chrome.storage.local.get('videos');
        const video = result.videos?.[videoId];

        if (video) {
            chrome.notifications.create(`notify_${videoId}`, {
                type: 'basic',
                iconUrl: 'icons/icon128.png',
                title: '⏰ Continue Watching Reminder',
                message: `Time to finish "${video.title}" (${Math.round(video.progress)}% done)`,
                buttons: [{ title: '▶️ Watch Now' }],
                priority: 2
            });

            // Clear reminder flag
            video.reminder = null;
            await chrome.storage.local.set({ videos: result.videos });
        }
    }
});

// Handle notification button clicks
chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
    if (notificationId.startsWith('notify_') && buttonIndex === 0) {
        const videoId = notificationId.replace('notify_', '');
        const result = await chrome.storage.local.get('videos');
        const video = result.videos?.[videoId];

        if (video) {
            chrome.tabs.create({ url: `${video.url}&t=${video.currentTime}` });
        }
    }

    chrome.notifications.clear(notificationId);
});

// Handle notification clicks
chrome.notifications.onClicked.addListener((notificationId) => {
    if (notificationId.startsWith('notify_')) {
        const videoId = notificationId.replace('notify_', '');
        chrome.storage.local.get('videos', (result) => {
            const video = result.videos?.[videoId];
            if (video) {
                chrome.tabs.create({ url: `${video.url}&t=${video.currentTime}` });
            }
        });
    }
    chrome.notifications.clear(notificationId);
});
