// 成就、排行榜、神秘盲盒等「局外成長」邏輯（不含 DOM）
import { ACHIEVEMENTS, LEADERBOARD_RIVALS, MYSTERY_REWARDS, ITEM_LABELS } from './config.js';
import { savedData, saveProgress, scheduleSave, sanitizeName, getLocalDate } from './storage.js';

const RUN_TO_BEST_KEY = {
    distance: 'bestDistance',
    coins: 'bestRunCoins',
    maxCombo: 'bestCombo',
    nearMiss: 'bestNearMiss',
    stunts: 'bestStunts',
    roofLandings: 'bestRoof',
    grindTricks: 'bestGrindTricks',
    grinds: 'bestGrinds',
    maxChainMult: 'bestChainMult',
    kills: 'bestKills',
    bosses: 'bestBosses'
};

export function createRunStats() {
    return {
        nearMiss: 0,
        stunts: 0,
        maxCombo: 0,
        mysteryOpened: 0,
        shieldBlocks: 0,
        roofLandings: 0,
        jackpots: 0,
        mysteryCoins: 0,
        mysteryScore: 0,
        grindTricks: 0,
        grinds: 0,
        maxChainMult: 1,
        bestBank: 0,
        kills: 0,
        bosses: 0,
        parries: 0,
        frenzies: 0
    };
}

export function bumpLifetimeStat(key, amount = 1) {
    savedData.stats[key] = (savedData.stats[key] || 0) + amount;
    scheduleSave();
}

function bestValueFor(def) {
    if (def.scope === 'life') return savedData.stats[def.stat] || 0;
    if (def.stat === 'score') return savedData.bestScore || 0;
    return savedData.stats[RUN_TO_BEST_KEY[def.stat]] || 0;
}

export function getAchievementView() {
    return ACHIEVEMENTS.map(def => {
        const unlockedAt = savedData.achievements[def.id] || 0;
        const value = Math.min(def.target, bestValueFor(def));
        return {
            ...def,
            unlocked: Boolean(unlockedAt),
            unlockedAt,
            value: unlockedAt ? def.target : value,
            ratio: unlockedAt ? 1 : Math.min(1, value / def.target)
        };
    });
}

/**
 * 檢查成就。run = { distance, score, coins, maxCombo, nearMiss, stunts, roofLandings }
 * 回傳本次新解鎖的成就清單（已自動發放金幣獎勵）。
 */
export function checkAchievements(run = null) {
    const unlocked = [];
    for (const def of ACHIEVEMENTS) {
        if (savedData.achievements[def.id]) continue;
        const value = def.scope === 'run' ? (run?.[def.stat] ?? 0) : (savedData.stats[def.stat] || 0);
        if (value >= def.target) {
            savedData.achievements[def.id] = Date.now();
            savedData.coins += def.reward;
            unlocked.push(def);
        }
    }
    if (unlocked.length) saveProgress();
    return unlocked;
}

export function recordRunBests(run) {
    for (const [runKey, bestKey] of Object.entries(RUN_TO_BEST_KEY)) {
        savedData.stats[bestKey] = Math.max(savedData.stats[bestKey] || 0, Math.floor(run[runKey] || 0));
    }
}

// ───────────── 排行榜（本機） ─────────────
export function getLeaderboard() {
    const rivals = LEADERBOARD_RIVALS.map((rival, index) => ({ ...rival, id: `rival-${index}`, rival: true, date: '' }));
    return [...savedData.leaderboard.map(entry => ({ ...entry })), ...rivals]
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
}

export function submitScore({ score, distance, coins }) {
    if (score <= 0) return { entry: null, rank: 0, board: getLeaderboard() };
    const entry = {
        id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name: sanitizeName(savedData.playerName),
        score: Math.floor(score),
        distance: Math.floor(distance),
        coins: Math.floor(coins),
        date: getLocalDate()
    };
    savedData.leaderboard.push(entry);
    savedData.leaderboard.sort((a, b) => b.score - a.score);
    savedData.leaderboard = savedData.leaderboard.slice(0, 10);
    const board = getLeaderboard();
    const rank = board.findIndex(item => item.id === entry.id) + 1;
    saveProgress();
    return { entry, rank, board };
}

export function renamePlayer(name, entryId = null) {
    savedData.playerName = sanitizeName(name);
    if (entryId) {
        const entry = savedData.leaderboard.find(item => item.id === entryId);
        if (entry) entry.name = savedData.playerName;
    }
    saveProgress();
    return savedData.playerName;
}

// ───────────── 神秘盲盒 ─────────────
const ITEM_TYPES = Object.keys(ITEM_LABELS);
const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export function rollMysteryReward() {
    const total = MYSTERY_REWARDS.reduce((sum, item) => sum + item.weight, 0);
    let roll = Math.random() * total;
    let def = MYSTERY_REWARDS[0];
    for (const item of MYSTERY_REWARDS) {
        roll -= item.weight;
        if (roll <= 0) { def = item; break; }
    }

    const result = { id: def.id, kind: def.kind, rarity: def.rarity, icon: def.icon, label: def.label, title: '', detail: '' };
    if (def.kind === 'coins') {
        result.coins = randInt(def.min, def.max);
        result.title = `+${result.coins} 金幣`;
        result.detail = def.label;
    } else if (def.kind === 'item') {
        const type = ITEM_TYPES[randInt(0, ITEM_TYPES.length - 1)];
        result.item = type;
        result.icon = ITEM_LABELS[type].icon;
        result.title = `${ITEM_LABELS[type].name} ×1`;
        result.detail = '已加入道具欄';
    } else if (def.kind === 'instant') {
        const type = ITEM_TYPES[randInt(0, ITEM_TYPES.length - 1)];
        result.instant = type;
        result.icon = ITEM_LABELS[type].icon;
        result.title = `${ITEM_LABELS[type].name}發動！`;
        result.detail = '效果立即生效';
    } else if (def.kind === 'score') {
        result.score = Math.round(randInt(def.min, def.max) / 50) * 50;
        result.title = `+${result.score} 分`;
        result.detail = def.label;
    } else if (def.kind === 'jackpot') {
        result.coins = def.coins;
        result.allItems = true;
        result.title = `頭獎！+${def.coins} 金幣`;
        result.detail = '全部道具各 +1';
    }
    return result;
}

export const MYSTERY_SPIN_ICONS = ['🪙', '💰', '🚀', '👟', '🛡️', '🧲', '🏄', '⭐', '👑'];
