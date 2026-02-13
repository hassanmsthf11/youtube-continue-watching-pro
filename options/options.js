// Options Page Script

document.addEventListener('DOMContentLoaded', init);

const DEFAULT_SETTINGS = {
    autoTrack: true,
    showPanel: true,
    minProgress: 5,
    maxProgress: 95,
    retentionDays: 30
};

async function init() {
    await loadSettings();
    await loadStats();
    setupEventListeners();
}

async function loadSettings() {
    const result = await chrome.storage.sync.get('settings');
    const settings = { ...DEFAULT_SETTINGS, ...result.settings };

    document.getElementById('autoTrack').checked = settings.autoTrack;
    document.getElementById('showPanel').checked = settings.showPanel;
    document.getElementById('minProgress').value = settings.minProgress;
    document.getElementById('maxProgress').value = settings.maxProgress;
    document.getElementById('retentionDays').value = settings.retentionDays;
}

async function loadStats() {
    const result = await chrome.storage.local.get('videos');
    const videos = result.videos || {};

    const count = Object.keys(videos).length;
    const size = new Blob([JSON.stringify(videos)]).size;

    document.getElementById('videoCount').textContent = count;
    document.getElementById('storageUsed').textContent = formatBytes(size);
}

function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

async function saveSettings() {
    const settings = {
        autoTrack: document.getElementById('autoTrack').checked,
        showPanel: document.getElementById('showPanel').checked,
        minProgress: parseInt(document.getElementById('minProgress').value) || 5,
        maxProgress: parseInt(document.getElementById('maxProgress').value) || 95,
        retentionDays: parseInt(document.getElementById('retentionDays').value) || 30
    };

    await chrome.storage.sync.set({ settings });
    showSavedMessage();
}

function showSavedMessage() {
    const msg = document.getElementById('savedMsg');
    msg.classList.add('show');
    setTimeout(() => msg.classList.remove('show'), 2000);
}

function setupEventListeners() {
    // Auto-save on change
    const inputs = document.querySelectorAll('input');
    inputs.forEach(input => {
        input.addEventListener('change', saveSettings);
    });

    // Export
    document.getElementById('exportBtn').addEventListener('click', async () => {
        const response = await chrome.runtime.sendMessage({ action: 'exportData' });
        const blob = new Blob([response.data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `youtube-continue-watching-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
    });

    // Import
    const importFile = document.getElementById('importFile');
    document.getElementById('importBtn').addEventListener('click', () => {
        importFile.click();
    });

    importFile.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const text = await file.text();
        const response = await chrome.runtime.sendMessage({ action: 'importData', data: text });

        if (response.success) {
            showSavedMessage();
            await loadStats();
        } else {
            alert('Failed to import: ' + response.error);
        }

        importFile.value = '';
    });

    // Clear all
    document.getElementById('clearBtn').addEventListener('click', async () => {
        if (confirm('Are you sure you want to delete all tracked videos? This cannot be undone.')) {
            await chrome.storage.local.set({ videos: {} });
            chrome.runtime.sendMessage({ action: 'updateBadge', count: 0 });
            await loadStats();
            showSavedMessage();
        }
    });

    // Reset to defaults
    document.getElementById('resetBtn').addEventListener('click', async (e) => {
        e.preventDefault();
        if (confirm('Reset all settings to defaults?')) {
            await chrome.storage.sync.set({ settings: DEFAULT_SETTINGS });
            await loadSettings();
            showSavedMessage();
        }
    });
}
