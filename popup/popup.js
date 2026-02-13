// YouTube Continue Watching - Enhanced Popup Script v2.0
// With Watch Streaks, Notes, Reminders, Daily Goals & More

document.addEventListener('DOMContentLoaded', init);

let currentSort = 'recent';
let currentFilter = 'all';
let searchQuery = '';
let userStats = {};

async function init() {
    await loadUserStats();
    await loadVideos();
    setupEventListeners();
    loadStats();
    showStreakNotification();
}

// ============ User Stats & Gamification ============

async function loadUserStats() {
    const result = await chrome.storage.sync.get('userStats');
    userStats = result.userStats || {
        streak: 0,
        lastWatchDate: null,
        totalVideosCompleted: 0,
        totalWatchTime: 0,
        dailyGoal: 3, // videos per day
        todayCompleted: 0,
        achievements: [],
        level: 1,
        xp: 0
    };

    // Check if streak should reset
    const today = new Date().toDateString();
    const yesterday = new Date(Date.now() - 86400000).toDateString();

    if (userStats.lastWatchDate !== today && userStats.lastWatchDate !== yesterday) {
        userStats.streak = 0;
    }

    // Reset daily goal if new day
    if (userStats.lastWatchDate !== today) {
        userStats.todayCompleted = 0;
    }
}

async function saveUserStats() {
    await chrome.storage.sync.set({ userStats });
}

function showStreakNotification() {
    const streakBadge = document.getElementById('streakBadge');
    if (streakBadge && userStats.streak > 0) {
        streakBadge.innerHTML = `🔥 ${userStats.streak} day streak!`;
        streakBadge.style.display = 'flex';

        // Animate
        streakBadge.style.animation = 'none';
        setTimeout(() => streakBadge.style.animation = 'pulse 2s infinite', 10);
    }
}

function calculateLevel(xp) {
    return Math.floor(xp / 100) + 1;
}

function getXpForAction(action) {
    const xpValues = {
        'video_complete': 20,
        'daily_goal': 50,
        'streak_day': 10,
        'first_watch': 5
    };
    return xpValues[action] || 0;
}

async function awardXp(action) {
    const xp = getXpForAction(action);
    userStats.xp += xp;
    const newLevel = calculateLevel(userStats.xp);

    if (newLevel > userStats.level) {
        userStats.level = newLevel;
        showLevelUp(newLevel);
    }

    await saveUserStats();
}

function showLevelUp(level) {
    const toast = document.createElement('div');
    toast.className = 'level-toast';
    toast.innerHTML = `🎉 Level ${level}!`;
    document.body.appendChild(toast);

    setTimeout(() => toast.remove(), 3000);
}

// ============ Utility Functions ============

function formatTime(seconds) {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (hrs > 0) {
        return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getTimeLeft(video) {
    const remaining = video.duration - video.currentTime;
    return formatTime(remaining);
}

function getRelativeTime(timestamp) {
    const now = Date.now();
    const diff = now - timestamp;

    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return new Date(timestamp).toLocaleDateString();
}

function getDurationCategory(duration) {
    if (duration < 300) return 'short';
    if (duration < 1200) return 'medium';
    return 'long';
}

function getProgressColor(progress) {
    if (progress < 25) return '#ff4444';
    if (progress < 50) return '#ff8800';
    if (progress < 75) return '#ffcc00';
    return '#44ff44';
}

function getEstimatedFinishTime(video) {
    const remaining = video.duration - video.currentTime;
    const finishTime = new Date(Date.now() + remaining * 1000);
    return finishTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ============ Video Card ============

function createVideoCard(video, index) {
    const card = document.createElement('div');
    card.className = 'video-card';
    card.dataset.id = video.id;
    card.style.animationDelay = `${index * 0.05}s`;

    const progressColor = getProgressColor(video.progress);
    const category = getDurationCategory(video.duration);
    const categoryLabel = category === 'short' ? '⚡' : category === 'medium' ? '📺' : '🎬';
    const priority = video.priority || 'normal';
    const priorityClass = priority === 'high' ? 'priority-high' : '';
    const noteIndicator = video.note ? '📝' : '';
    const reminderIndicator = video.reminder ? '⏰' : '';

    card.innerHTML = `
    <div class="thumbnail-wrapper ${priorityClass}">
      <img class="thumbnail" src="${video.thumbnail}" alt="" loading="lazy" 
           onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 16 9%22><rect fill=%22%23333%22 width=%2216%22 height=%229%22/></svg>'">
      <span class="time-left">${getTimeLeft(video)} left</span>
      <span class="duration-badge" title="${category} video">${categoryLabel}</span>
      <span class="indicators">${noteIndicator}${reminderIndicator}</span>
      <div class="thumbnail-progress" style="width: ${video.progress}%; background: ${progressColor}"></div>
      <div class="quick-actions">
        <button class="quick-btn preview-btn" title="Quick preview">👁️</button>
        <button class="quick-btn note-btn" title="Add note">📝</button>
        <button class="quick-btn priority-btn" title="Set priority">⭐</button>
        <button class="quick-btn share-btn" title="Share">📤</button>
      </div>
    </div>
    <div class="video-info">
      <div class="video-title" title="${video.title}">${video.title}</div>
      <div class="video-meta">
        <span class="video-channel">${video.channel || 'Unknown'}</span>
        <span class="video-time">${getRelativeTime(video.lastWatched)}</span>
      </div>
      ${video.note ? `<div class="video-note">"${video.note.substring(0, 50)}${video.note.length > 50 ? '...' : ''}"</div>` : ''}
      <div class="progress-wrapper">
        <div class="progress-bar">
          <div class="progress-fill" style="width: ${video.progress}%; background: linear-gradient(90deg, ${progressColor}, ${progressColor}dd)"></div>
        </div>
        <span class="progress-text">${Math.round(video.progress)}%</span>
      </div>
      <div class="finish-time">Finish by ${getEstimatedFinishTime(video)}</div>
    </div>
    <div class="card-actions">
      <button class="action-btn bookmark-btn ${video.bookmarked ? 'active' : ''}" title="Bookmark">
        <svg viewBox="0 0 24 24" fill="${video.bookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
          <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/>
        </svg>
      </button>
      <button class="action-btn remind-btn ${video.reminder ? 'active' : ''}" title="Set reminder">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0"/>
        </svg>
      </button>
      <button class="action-btn delete-btn" title="Remove">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 6L6 18M6 6l12 12"/>
        </svg>
      </button>
    </div>
  `;

    return card;
}

// ============ Load & Filter Videos ============

async function loadVideos() {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};

    const videoList = document.getElementById('videoList');
    const emptyState = document.getElementById('emptyState');
    const countEl = document.getElementById('count');

    let videoArray = Object.values(videos);

    // Apply search
    if (searchQuery) {
        const query = searchQuery.toLowerCase();
        videoArray = videoArray.filter(v =>
            v.title.toLowerCase().includes(query) ||
            (v.channel && v.channel.toLowerCase().includes(query)) ||
            (v.note && v.note.toLowerCase().includes(query))
        );
    }

    // Apply filter
    if (currentFilter === 'bookmarked') {
        videoArray = videoArray.filter(v => v.bookmarked);
    } else if (currentFilter === 'priority') {
        videoArray = videoArray.filter(v => v.priority === 'high');
    } else if (currentFilter === 'notes') {
        videoArray = videoArray.filter(v => v.note);
    } else if (currentFilter !== 'all') {
        videoArray = videoArray.filter(v => getDurationCategory(v.duration) === currentFilter);
    }

    // Apply sorting
    switch (currentSort) {
        case 'progress':
            videoArray.sort((a, b) => b.progress - a.progress);
            break;
        case 'duration':
            videoArray.sort((a, b) => (b.duration - b.currentTime) - (a.duration - a.currentTime));
            break;
        case 'priority':
            videoArray.sort((a, b) => (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0));
            break;
        case 'recent':
        default:
            videoArray.sort((a, b) => b.lastWatched - a.lastWatched);
    }

    countEl.textContent = videoArray.length;
    videoList.innerHTML = '';

    if (videoArray.length === 0) {
        videoList.style.display = 'none';
        emptyState.style.display = 'flex';
        return;
    }

    videoList.style.display = 'flex';
    emptyState.style.display = 'none';

    videoArray.forEach((video, index) => {
        const card = createVideoCard(video, index);
        videoList.appendChild(card);
    });
}

// ============ Stats ============

async function loadStats() {
    const result = await chrome.storage.local.get('videos');
    const videos = Object.values(result.videos || {});

    const totalTimeLeft = videos.reduce((acc, v) => acc + (v.duration - v.currentTime), 0);
    const statsEl = document.getElementById('stats');
    const goalEl = document.getElementById('dailyGoal');

    if (statsEl && videos.length > 0) {
        statsEl.innerHTML = `
      <span>⏱️ ${formatTime(totalTimeLeft)} total</span>
      <span>📊 Level ${userStats.level} (${userStats.xp} XP)</span>
    `;
        statsEl.style.display = 'flex';
    }

    if (goalEl) {
        const progress = Math.min((userStats.todayCompleted / userStats.dailyGoal) * 100, 100);
        goalEl.innerHTML = `
      <div class="goal-progress" style="width: ${progress}%"></div>
      <span class="goal-text">🎯 ${userStats.todayCompleted}/${userStats.dailyGoal} today</span>
    `;
    }
}

// ============ Event Listeners ============

function setupEventListeners() {
    const videoList = document.getElementById('videoList');
    const clearAllBtn = document.getElementById('clearAll');
    const searchInput = document.getElementById('searchInput');
    const sortSelect = document.getElementById('sortSelect');
    const filterBtns = document.querySelectorAll('.filter-btn');

    // Video card interactions
    videoList.addEventListener('click', async (e) => {
        const card = e.target.closest('.video-card');
        if (!card) return;

        const videoId = card.dataset.id;
        const deleteBtn = e.target.closest('.delete-btn');
        const bookmarkBtn = e.target.closest('.bookmark-btn');
        const remindBtn = e.target.closest('.remind-btn');
        const noteBtn = e.target.closest('.note-btn');
        const priorityBtn = e.target.closest('.priority-btn');
        const shareBtn = e.target.closest('.share-btn');
        const previewBtn = e.target.closest('.preview-btn');

        if (deleteBtn) {
            e.stopPropagation();
            await deleteVideo(videoId, card);
            return;
        }

        if (bookmarkBtn) {
            e.stopPropagation();
            await toggleBookmark(videoId, bookmarkBtn);
            return;
        }

        if (remindBtn) {
            e.stopPropagation();
            await setReminder(videoId);
            return;
        }

        if (noteBtn) {
            e.stopPropagation();
            await addNote(videoId);
            return;
        }

        if (priorityBtn) {
            e.stopPropagation();
            await togglePriority(videoId);
            return;
        }

        if (shareBtn) {
            e.stopPropagation();
            await shareVideo(videoId);
            return;
        }

        if (previewBtn) {
            e.stopPropagation();
            showPreview(videoId);
            return;
        }

        // Open video
        const result = await chrome.storage.local.get('videos');
        const video = result.videos?.[videoId];

        if (video) {
            // Track streak
            userStats.lastWatchDate = new Date().toDateString();
            userStats.streak = (userStats.streak || 0) + 1;
            await saveUserStats();
            await awardXp('first_watch');

            const url = `${video.url}&t=${video.currentTime}`;
            chrome.tabs.create({ url });
            window.close();
        }
    });

    // Manual Add Button
    const addBtn = document.getElementById('addBtn');
    if (addBtn) {
        addBtn.addEventListener('click', async () => {
            const url = prompt('Enter YouTube video URL:\n(e.g., https://www.youtube.com/watch?v=...)');
            if (url) {
                let videoId = null;
                try {
                    const urlObj = new URL(url);
                    if (urlObj.hostname.includes('youtube.com')) {
                        videoId = urlObj.searchParams.get('v');
                    } else if (urlObj.hostname.includes('youtu.be')) {
                        videoId = urlObj.pathname.slice(1);
                    }
                } catch (e) {
                }

                if (videoId) {
                    try {
                        const response = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
                        const data = await response.json();

                        const result = await chrome.storage.local.get('videos');
                        const videos = result.videos || {};

                        videos[videoId] = {
                            id: videoId,
                            title: data.title || 'Manually Added Video',
                            channel: data.author_name || 'Unknown Channel',
                            thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
                            progress: 0,
                            currentTime: 0,
                            duration: 0,
                            lastWatched: Date.now(),
                            url: `https://www.youtube.com/watch?v=${videoId}`,
                            type: 'video',
                            note: 'Manually added'
                        };

                        await chrome.storage.local.set({ videos });
                        updateBadge(Object.keys(videos).length);
                        await loadVideos();
                        // alert('✅ Video added!'); 
                    } catch (e) {
                        alert('❌ Could not fetch video details. Check URL.');
                    }
                } else {
                    alert('❌ Invalid YouTube URL');
                }
            }
        });
    }

    // Clear all
    clearAllBtn.addEventListener('click', async () => {
        const result = await chrome.storage.local.get('videos');
        const count = Object.keys(result.videos || {}).length;

        if (count === 0) return;

        if (confirm(`Remove all ${count} videos?`)) {
            await chrome.storage.local.set({ videos: {} });
            updateBadge(0);
            await loadVideos();
            loadStats();
        }
    });

    // Search
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            searchQuery = e.target.value;
            loadVideos();
        });
    }

    // Sort
    if (sortSelect) {
        sortSelect.addEventListener('change', (e) => {
            currentSort = e.target.value;
            loadVideos();
        });
    }

    // Filter
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            loadVideos();
        });
    });

    // Keyboard
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') window.close();
        if (e.key === '/' && searchInput) {
            e.preventDefault();
            searchInput.focus();
        }
    });

    // Settings
    const settingsBtn = document.getElementById('settingsBtn');
    if (settingsBtn) {
        settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
    }
}

// ============ Actions ============

async function deleteVideo(videoId, cardElement) {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};

    delete videos[videoId];

    await chrome.storage.local.set({ videos });
    updateBadge(Object.keys(videos).length);

    if (cardElement) {
        cardElement.style.transform = 'translateX(100%) scale(0.8)';
        cardElement.style.opacity = '0';
        cardElement.style.transition = 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
        cardElement.style.marginBottom = `-${cardElement.offsetHeight}px`;

        await new Promise(resolve => setTimeout(resolve, 300));
    }

    await loadVideos();
    loadStats();
}

async function toggleBookmark(videoId, btnElement) {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};

    if (videos[videoId]) {
        videos[videoId].bookmarked = !videos[videoId].bookmarked;
        await chrome.storage.local.set({ videos });

        btnElement.classList.toggle('active');
        const svg = btnElement.querySelector('svg');
        svg.setAttribute('fill', videos[videoId].bookmarked ? 'currentColor' : 'none');

        btnElement.style.transform = 'scale(1.3)';
        setTimeout(() => btnElement.style.transform = 'scale(1)', 150);
    }
}

async function addNote(videoId) {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};

    if (videos[videoId]) {
        const currentNote = videos[videoId].note || '';
        const note = prompt('Add a note for this video:', currentNote);

        if (note !== null) {
            videos[videoId].note = note;
            await chrome.storage.local.set({ videos });
            await loadVideos();
        }
    }
}

async function togglePriority(videoId) {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};

    if (videos[videoId]) {
        videos[videoId].priority = videos[videoId].priority === 'high' ? 'normal' : 'high';
        await chrome.storage.local.set({ videos });
        await loadVideos();
    }
}

async function setReminder(videoId) {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};

    if (videos[videoId]) {
        const hours = prompt('Remind me in how many hours?', '1');
        if (hours && !isNaN(hours)) {
            const reminderTime = Date.now() + parseFloat(hours) * 3600000;
            videos[videoId].reminder = reminderTime;
            await chrome.storage.local.set({ videos });

            // Create alarm
            chrome.runtime.sendMessage({
                action: 'setReminder',
                videoId,
                reminderTime,
                title: videos[videoId].title
            });

            await loadVideos();
            alert(`⏰ Reminder set for ${hours} hour(s)!`);
        }
    }
}

async function shareVideo(videoId) {
    const result = await chrome.storage.local.get('videos');
    const video = result.videos?.[videoId];

    if (video) {
        const shareText = `Check out "${video.title}" - I'm ${Math.round(video.progress)}% through!\n${video.url}&t=${video.currentTime}`;

        if (navigator.share) {
            await navigator.share({
                title: video.title,
                text: shareText,
                url: `${video.url}&t=${video.currentTime}`
            });
        } else {
            await navigator.clipboard.writeText(shareText);
            showToast('📋 Link copied to clipboard!');
        }
    }
}

function showPreview(videoId) {
    // Open mini preview window
    const previewUrl = `https://www.youtube.com/embed/${videoId}?autoplay=0`;
    window.open(previewUrl, 'preview', 'width=560,height=315,menubar=no,toolbar=no');
}

function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => toast.remove(), 3000);
}

function updateBadge(count) {
    chrome.runtime.sendMessage({
        action: 'updateBadge',
        count: count
    }).catch(() => { });
}
