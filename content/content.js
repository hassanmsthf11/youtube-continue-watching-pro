// YouTube Continue Watching - Content Script
// Tracks video progress and provides floating UI panel

(function () {
    'use strict';

    const CONFIG = {
        SAVE_DEBOUNCE: 3000,
        MIN_WATCH_TIME: 10,
        MIN_PROGRESS: 5,
        MAX_PROGRESS: 95,
        PANEL_ID: 'yt-continue-watching-panel'
    };

    let currentVideoId = null;
    let saveInterval = null;
    let lastSaveTime = 0;
    let settings = { autoTrack: true, showPanel: true, minProgress: 5, maxProgress: 95 };
    let panelVisible = false;

    // ============ Utility Functions ============
    function getVideoId() {
        const urlParams = new URLSearchParams(window.location.search);
        return urlParams.get('v');
    }

    function getVideoTitle() {
        const selectors = [
            'h1.ytd-video-primary-info-renderer yt-formatted-string',
            'h1.ytd-watch-metadata yt-formatted-string',
            '#title h1 yt-formatted-string',
            'meta[name="title"]'
        ];
        for (const selector of selectors) {
            const el = document.querySelector(selector);
            if (el) return el.textContent || el.content || 'Untitled Video';
        }
        return document.title.replace(' - YouTube', '').trim() || 'Untitled Video';
    }

    function getChannelName() {
        const selectors = ['#owner #channel-name a', 'ytd-channel-name a', '#upload-info #channel-name a'];
        for (const selector of selectors) {
            const el = document.querySelector(selector);
            if (el) return el.textContent.trim();
        }
        return '';
    }

    function formatTime(seconds) {
        const hrs = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        if (hrs > 0) return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    // ============ Storage Functions ============
    async function getVideos() {
        try {
            const result = await chrome.storage.local.get('videos');
            return result.videos || {};
        } catch (e) {
            console.log('[YouTube CW] Storage error:', e.message);
            return {};
        }
    }

    async function saveVideoData(videoData) {
        try {
            const videos = await getVideos();
            videos[videoData.id] = videoData;
            await chrome.storage.local.set({ videos });
            updateBadge(Object.keys(videos).length);
            console.log('[YouTube CW] Saved:', videoData.title, Math.round(videoData.progress) + '%');
            return videos;
        } catch (e) {
            console.log('[YouTube CW] Save error:', e.message);
            return {};
        }
    }

    async function removeVideo(videoId) {
        try {
            const videos = await getVideos();
            delete videos[videoId];
            await chrome.storage.local.set({ videos });
            updateBadge(Object.keys(videos).length);
            return videos;
        } catch (e) {
            return {};
        }
    }

    function isMusicVideo() {
        const channelName = getChannelName();
        const title = getVideoTitle();
        const category = document.querySelector('meta[itemprop="genre"]')?.content;

        // Check 1: Official Artist Channels
        if (channelName.includes('VEVO') || channelName.endsWith('- Topic')) return true;

        // Check 2: Music Category
        if (category === 'Music') return true;

        // Check 3: Title Keywords
        const musicKeywords = ['Official Video', 'Official Audio', 'Lyrics', 'feat.', 'ft.'];
        if (musicKeywords.some(k => title.includes(k))) return true;

        return false;
    }

    // ============ Progress Tracking ============
    async function saveProgress(video) {
        const videoId = getVideoId();
        if (!videoId || !video) return;

        const currentTime = video.currentTime;
        const duration = video.duration;

        if (!duration || duration === 0 || isNaN(duration)) return;

        const progress = (currentTime / duration) * 100;

        // If video is complete (>95%), remove from tracking
        if (progress > CONFIG.MAX_PROGRESS) {
            await removeVideo(videoId);
            updatePanel();
            console.log('[YouTube CW] Video completed, removed from tracking');
            return;
        }

        // Don't save if barely started (<5% or <10 seconds)
        if (progress < CONFIG.MIN_PROGRESS || currentTime < CONFIG.MIN_WATCH_TIME) {
            return;
        }

        // Save video data
        await saveVideoData({
            id: videoId,
            title: getVideoTitle(),
            channel: getChannelName(),
            thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            progress: Math.round(progress * 10) / 10,
            currentTime: Math.floor(currentTime),
            duration: Math.floor(duration),
            lastWatched: Date.now(),
            url: `https://www.youtube.com/watch?v=${videoId}`,
            type: isMusicVideo() ? 'music' : 'video'
        });

        updatePanel();
    }

    function updateBadge(count) {
        try {
            chrome.runtime.sendMessage({ action: 'updateBadge', count }).catch(() => { });
        } catch (e) { }
    }

    // ============ Video Tracking ============
    function startTracking() {
        const videoId = getVideoId();
        if (!videoId) return;
        if (videoId === currentVideoId && saveInterval) return;

        stopTracking();
        currentVideoId = videoId;

        const video = document.querySelector('video');
        if (!video) return;

        // Save every 5 seconds
        saveInterval = setInterval(() => {
            const now = Date.now();
            if (now - lastSaveTime > CONFIG.SAVE_DEBOUNCE) {
                saveProgress(video);
                lastSaveTime = now;
            }
        }, 5000);

        // Save on pause
        video.addEventListener('pause', () => saveProgress(video));

        // Save on visibility change
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) saveProgress(video);
        });

        // Save before leaving
        window.addEventListener('beforeunload', () => saveProgress(video));

        console.log('[YouTube CW] Started tracking:', videoId);
    }

    function stopTracking() {
        if (saveInterval) {
            clearInterval(saveInterval);
            saveInterval = null;
        }
        currentVideoId = null;
    }

    // ============ Floating Panel ============
    function createPanel() {
        if (document.getElementById(CONFIG.PANEL_ID)) return;

        const panel = document.createElement('div');
        panel.id = CONFIG.PANEL_ID;
        panel.innerHTML = `
      <div class="yt-cw-header">
        <span class="yt-cw-title">📺 Continue Watching</span>
        <button class="yt-cw-close" title="Close">×</button>
      </div>
      <div class="yt-cw-list"></div>
      <div class="yt-cw-empty">No unfinished videos</div>
      <div class="yt-cw-footer">
        <button class="yt-cw-clear" title="Clear all">Clear All</button>
      </div>
    `;
        document.body.appendChild(panel);

        panel.querySelector('.yt-cw-close').addEventListener('click', togglePanel);
        panel.querySelector('.yt-cw-clear').addEventListener('click', async () => {
            if (confirm('Clear all videos?')) {
                await chrome.storage.local.set({ videos: {} });
                updateBadge(0);
                updatePanel();
            }
        });

        makeDraggable(panel);
    }

    function makeDraggable(panel) {
        const header = panel.querySelector('.yt-cw-header');
        let isDragging = false, startX, startY, startLeft, startTop;

        header.addEventListener('mousedown', (e) => {
            if (e.target.classList.contains('yt-cw-close')) return;
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            const rect = panel.getBoundingClientRect();
            startLeft = rect.left;
            startTop = rect.top;
        });

        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;
            panel.style.left = `${startLeft + (e.clientX - startX)}px`;
            panel.style.top = `${startTop + (e.clientY - startY)}px`;
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';
        });

        document.addEventListener('mouseup', () => isDragging = false);
    }

    async function updatePanel() {
        const panel = document.getElementById(CONFIG.PANEL_ID);
        if (!panel) return;

        const videos = await getVideos();
        const videoArray = Object.values(videos).sort((a, b) => b.lastWatched - a.lastWatched).slice(0, 5);

        const list = panel.querySelector('.yt-cw-list');
        const empty = panel.querySelector('.yt-cw-empty');

        if (videoArray.length === 0) {
            list.style.display = 'none';
            empty.style.display = 'block';
            return;
        }

        list.style.display = 'block';
        empty.style.display = 'none';

        list.innerHTML = videoArray.map(v => `
      <div class="yt-cw-item" data-id="${v.id}">
        <img class="yt-cw-thumb" src="${v.thumbnail}" alt="">
        <div class="yt-cw-info">
          <div class="yt-cw-item-title">${v.title}</div>
          <div class="yt-cw-progress-wrap">
            <div class="yt-cw-progress-bar" style="width: ${v.progress}%"></div>
          </div>
          <span class="yt-cw-time">${formatTime(v.duration - v.currentTime)} left</span>
        </div>
        <button class="yt-cw-delete">×</button>
      </div>
    `).join('');

        list.querySelectorAll('.yt-cw-item').forEach(item => {
            item.addEventListener('click', async (e) => {
                if (e.target.classList.contains('yt-cw-delete')) {
                    e.stopPropagation();
                    await removeVideo(item.dataset.id);
                    updatePanel();
                    return;
                }
                const videos = await getVideos();
                const video = videos[item.dataset.id];
                if (video) window.location.href = `${video.url}&t=${video.currentTime}`;
            });
        });
    }

    function togglePanel() {
        const panel = document.getElementById(CONFIG.PANEL_ID);
        if (!panel) {
            createPanel();
            panelVisible = true;
        } else {
            panelVisible = !panelVisible;
            panel.style.display = panelVisible ? 'flex' : 'none';
        }
        if (panelVisible) updatePanel();
    }

    // ============ Navigation Watcher ============
    function watchForNavigation() {
        let lastUrl = location.href;
        const observer = new MutationObserver(() => {
            if (location.href !== lastUrl) {
                lastUrl = location.href;
                setTimeout(() => {
                    if (location.pathname === '/watch') startTracking();
                    else stopTracking();
                }, 1500);
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    // ============ Message Listener ============
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'togglePanel') {
            togglePanel();
            sendResponse({ success: true });
        }
    });

    // ============ Init ============
    async function init() {
        try {
            const result = await chrome.storage.sync.get('settings');
            settings = result.settings || settings;
        } catch (e) { }

        createPanel();
        panelVisible = false;
        document.getElementById(CONFIG.PANEL_ID).style.display = 'none';

        const checkVideo = setInterval(() => {
            const video = document.querySelector('video');
            if (video && location.pathname === '/watch') {
                clearInterval(checkVideo);
                startTracking();
                watchForNavigation();
            }
        }, 500);

        setTimeout(() => clearInterval(checkVideo), 10000);
        console.log('[YouTube CW] Ready! Alt+C = panel. Watch 5%+ to save progress.');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
