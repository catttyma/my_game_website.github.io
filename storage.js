import { SAVE_KEY, MISSION_TEMPLATES } from './config.js';
// 舊版「換顏色」造型（sunset/neon/mint/rose）已改成真正的服裝：買過舊造型的玩家，直接送一套浪人羽織
const OLD_COLOR_LOOKS = ['sunset', 'neon', 'mint', 'rose'];
function migrateCharacters(list) {
    if (!Array.isArray(list)) return ['runner'];
    const clean = list.filter((v) => typeof v === 'string');
    const hadOld = clean.some((v) => OLD_COLOR_LOOKS.includes(v));
    const result = clean.filter((v) => !OLD_COLOR_LOOKS.includes(v));
    if (!result.includes('runner')) result.unshift('runner');
    if (hadOld && !result.includes('ronin')) result.push('ronin');
    return result;
}


export const getLocalDate = (date = new Date()) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export const shiftDate = (dateKey, days) => {
    const date = new Date(`${dateKey}T12:00:00`);
    date.setDate(date.getDate() + days);
    return getLocalDate(date);
};

const defaultSave = {
    coins: 0,
    bestScore: 0,
    muted: false,
    inventory: { jetpack: 0, shoes: 0, board: 0, magnet: 0, surfboard: 0 },
    upgrades: { jetpack: 0, shoes: 0, magnet: 0 },
    selectedCharacter: 'runner',
    selectedBoard: 'metro',
    selectedScene: 'city',
    unlockedCharacters: ['runner'],
    unlockedBoards: ['metro'],
    unlockedScenes: ['city'],
    dailyDate: '',
    dailyMissions: [],
    dailyClaimDate: '',
    lastLoginDate: '',
    loginStreak: 0,
    playerName: '跑者',
    comicStyle: true,
    musicSource: '',
    youtubeMusic: true,
    localMusic: true,
    musicVolume: 0.7,
    sfxVolume: 0.8,
    voiceSet: 'f',
    stats: {},
    achievements: {},
    leaderboard: []
};

export const STAT_KEYS = [
    'gamesPlayed', 'totalDistance', 'totalCoins', 'mysteryOpened', 'jackpots',
    'totalNearMiss', 'totalStunts', 'bestCombo', 'bestDistance', 'shieldBlocks', 'roofLandings',
    'bestRunCoins', 'bestNearMiss', 'bestStunts', 'bestRoof',
    'bestGrindTricks', 'bestGrinds', 'bestChainMult', 'bestKills', 'bestBosses'
];

function sanitizeStats(raw) {
    const stats = {};
    for (const key of STAT_KEYS) {
        const value = raw?.[key];
        stats[key] = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
    }
    return stats;
}

function sanitizeAchievements(raw) {
    const result = {};
    if (raw && typeof raw === 'object') {
        for (const [id, time] of Object.entries(raw)) {
            if (typeof id === 'string' && Number.isFinite(time)) result[id] = time;
        }
    }
    return result;
}

export function sanitizeName(name) {
    const cleaned = String(name ?? '').replace(/[<>&"'`]/g, '').trim().slice(0, 12);
    return cleaned || '跑者';
}

function sanitizeLeaderboard(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter(entry => entry && Number.isFinite(entry.score))
        .map(entry => ({
            id: typeof entry.id === 'string' ? entry.id : `r${Math.random().toString(36).slice(2, 9)}`,
            name: sanitizeName(entry.name),
            score: Math.max(0, Math.floor(entry.score)),
            distance: Number.isFinite(entry.distance) ? Math.max(0, Math.floor(entry.distance)) : 0,
            coins: Number.isFinite(entry.coins) ? Math.max(0, Math.floor(entry.coins)) : 0,
            date: typeof entry.date === 'string' ? entry.date : ''
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
}

export let savedData = {
    ...defaultSave,
    inventory: { ...defaultSave.inventory },
    upgrades: { ...defaultSave.upgrades },
    unlockedCharacters: [...defaultSave.unlockedCharacters],
    unlockedBoards: [...defaultSave.unlockedBoards],
    unlockedScenes: [...defaultSave.unlockedScenes],
    dailyMissions: [],
    stats: sanitizeStats({}),
    achievements: {},
    leaderboard: []
};

try {
    const rawSave = localStorage.getItem(SAVE_KEY);
    if (rawSave) {
        const parsed = JSON.parse(rawSave);
        savedData = {
            coins: Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 0,
            bestScore: Number.isFinite(parsed.bestScore) ? Math.max(0, Math.floor(parsed.bestScore)) : 0,
            muted: parsed.muted === true,
            inventory: {
                jetpack: Number.isFinite(parsed.inventory?.jetpack) ? Math.max(0, Math.floor(parsed.inventory.jetpack)) : 0,
                shoes: Number.isFinite(parsed.inventory?.shoes) ? Math.max(0, Math.floor(parsed.inventory.shoes)) : 0,
                board: Number.isFinite(parsed.inventory?.board) ? Math.max(0, Math.floor(parsed.inventory.board)) : 0,
                magnet: Number.isFinite(parsed.inventory?.magnet) ? Math.max(0, Math.floor(parsed.inventory.magnet)) : 0,
                surfboard: Number.isFinite(parsed.inventory?.surfboard) ? Math.max(0, Math.floor(parsed.inventory.surfboard)) : 0
            },
            upgrades: {
                jetpack: Number.isFinite(parsed.upgrades?.jetpack) ? Math.min(3, Math.max(0, Math.floor(parsed.upgrades.jetpack))) : 0,
                shoes: Number.isFinite(parsed.upgrades?.shoes) ? Math.min(3, Math.max(0, Math.floor(parsed.upgrades.shoes))) : 0,
                magnet: Number.isFinite(parsed.upgrades?.magnet) ? Math.min(3, Math.max(0, Math.floor(parsed.upgrades.magnet))) : 0
            },
            selectedCharacter: typeof parsed.selectedCharacter === 'string' && !OLD_COLOR_LOOKS.includes(parsed.selectedCharacter) ? parsed.selectedCharacter : 'runner',
            selectedBoard: typeof parsed.selectedBoard === 'string' ? parsed.selectedBoard : 'metro',
            selectedScene: typeof parsed.selectedScene === 'string' ? parsed.selectedScene : 'city',
            unlockedCharacters: migrateCharacters(parsed.unlockedCharacters),
            unlockedBoards: Array.isArray(parsed.unlockedBoards) ? parsed.unlockedBoards.filter(v => typeof v === 'string') : ['metro'],
            unlockedScenes: Array.isArray(parsed.unlockedScenes) ? parsed.unlockedScenes.filter(v => typeof v === 'string') : ['city'],
            dailyDate: typeof parsed.dailyDate === 'string' ? parsed.dailyDate : '',
            dailyMissions: Array.isArray(parsed.dailyMissions) ? parsed.dailyMissions : [],
            dailyClaimDate: typeof parsed.dailyClaimDate === 'string' ? parsed.dailyClaimDate : '',
            lastLoginDate: typeof parsed.lastLoginDate === 'string' ? parsed.lastLoginDate : '',
            loginStreak: Number.isFinite(parsed.loginStreak) ? Math.max(0, Math.floor(parsed.loginStreak)) : 0,
            playerName: sanitizeName(parsed.playerName),
            comicStyle: parsed.comicStyle !== false,
            musicSource: typeof parsed.musicSource === 'string' ? parsed.musicSource.slice(0, 300) : '',
            youtubeMusic: parsed.youtubeMusic !== false,
            localMusic: parsed.localMusic !== false,
            musicVolume: Number.isFinite(parsed.musicVolume) ? Math.max(0, Math.min(1, parsed.musicVolume)) : 0.7,
            sfxVolume: Number.isFinite(parsed.sfxVolume) ? Math.max(0, Math.min(1, parsed.sfxVolume)) : 0.8,
            voiceSet: ['f', 'm', 'off'].includes(parsed.voiceSet) ? parsed.voiceSet : 'f',
            stats: sanitizeStats(parsed.stats),
            achievements: sanitizeAchievements(parsed.achievements),
            leaderboard: sanitizeLeaderboard(parsed.leaderboard)
        };
    }
} catch (error) {
    console.error('無法讀取遊戲存檔。', error);
}

let saveTimer = 0;
let hasDirtySave = false;

export function saveProgress() {
    if (saveTimer) {
        window.clearTimeout(saveTimer);
        saveTimer = 0;
    }
    hasDirtySave = false;
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(savedData));
        return true;
    } catch (error) {
        console.error('無法儲存遊戲進度。', error);
        const status = document.getElementById('store-status');
        if (status) status.textContent = '瀏覽器無法儲存進度，請檢查儲存空間或隱私設定。';
        return false;
    }
}

export function scheduleSave(delay = 1000) {
    hasDirtySave = true;
    if (saveTimer) return;
    saveTimer = window.setTimeout(() => {
        saveTimer = 0;
        saveProgress();
    }, delay);
}

export function flushPendingSave() {
    if (hasDirtySave) saveProgress();
}

export function ensureDailyProgress() {
    const today = getLocalDate();
    if (savedData.dailyDate !== today) {
        savedData.dailyDate = today;
        savedData.dailyMissions = MISSION_TEMPLATES.map(mission => ({
            id: mission.id,
            progress: 0,
            claimed: false
        }));
        saveProgress();
    } else {
        savedData.dailyMissions = MISSION_TEMPLATES.map(mission => {
            const existing = savedData.dailyMissions.find(entry => entry.id === mission.id);
            return {
                id: mission.id,
                progress: Number.isFinite(existing?.progress) ? Math.max(0, Math.min(mission.target, Math.floor(existing.progress))) : 0,
                claimed: existing?.claimed === true
            };
        });
    }
}

ensureDailyProgress();

window.addEventListener('pagehide', flushPendingSave);
document.addEventListener('visibilitychange', () => {
    if (document.hidden) flushPendingSave();
});
