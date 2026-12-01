// 神秘盲盒揭曉、成就通知、賽後結算（數字跳動）、成就徽章牆與排行榜 UI
import { savedData } from './storage.js';
import {
    getAchievementView,
    getLeaderboard,
    renamePlayer,
    MYSTERY_SPIN_ICONS
} from './progression.js';
import {
    playMysterySpinTick,
    playMysteryRevealSound,
    playAchievementSound,
    playCountTick,
    playCountFinish
} from './audio.js';

const fmt = value => Math.floor(value).toLocaleString('en-US');
const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// ───────────────────── 神秘盲盒揭曉卡 ─────────────────────
const mysteryReveal = document.getElementById('mystery-reveal');
const mysteryIcon = document.getElementById('mystery-icon');
const mysteryTitle = document.getElementById('mystery-title');
const mysteryDetail = document.getElementById('mystery-detail');
let mysteryTimers = [];

function clearMysteryTimers() {
    mysteryTimers.forEach(id => window.clearTimeout(id));
    mysteryTimers = [];
}

/** 先快速輪播圖示，再揭曉結果；onReveal 在揭曉瞬間呼叫（實際發獎） */
export function showMysteryReveal(result, onReveal) {
    clearMysteryTimers();
    mysteryReveal.hidden = false;
    mysteryReveal.className = 'is-spinning';
    mysteryTitle.textContent = '神秘盲盒';
    mysteryDetail.textContent = '開箱中…';

    const spinSteps = 11;
    for (let step = 0; step < spinSteps; step++) {
        // 越轉越慢的拉霸節奏
        const at = 40 * step + step * step * 4;
        mysteryTimers.push(window.setTimeout(() => {
            mysteryIcon.textContent = MYSTERY_SPIN_ICONS[(step * 4 + Math.floor(Math.random() * 3)) % MYSTERY_SPIN_ICONS.length];
            playMysterySpinTick(step);
        }, at));
    }
    const revealAt = 40 * spinSteps + spinSteps * spinSteps * 4 + 60;
    mysteryTimers.push(window.setTimeout(() => {
        mysteryReveal.className = `is-revealed rarity-${result.rarity}`;
        mysteryIcon.textContent = result.icon;
        mysteryTitle.textContent = result.title;
        mysteryDetail.textContent = result.detail;
        playMysteryRevealSound(result.rarity);
        onReveal?.(result);
    }, revealAt));
    mysteryTimers.push(window.setTimeout(() => {
        mysteryReveal.classList.add('is-leaving');
    }, revealAt + 1900));
    mysteryTimers.push(window.setTimeout(() => {
        mysteryReveal.hidden = true;
        mysteryReveal.className = '';
    }, revealAt + 2250));
    return revealAt;
}

export function hideMysteryReveal() {
    clearMysteryTimers();
    mysteryReveal.hidden = true;
    mysteryReveal.className = '';
}

// ───────────────────── 成就解鎖通知 ─────────────────────
const achievementStack = document.getElementById('achievement-stack');

export function showAchievementBanner(def) {
    const banner = document.createElement('div');
    banner.className = 'achievement-banner';
    banner.innerHTML = `
        <span class="achievement-banner-icon">${def.icon}</span>
        <span class="achievement-banner-text">
            <small>成就解鎖</small>
            <strong>${escapeHtml(def.name)}</strong>
            <em>${escapeHtml(def.desc)} · 🪙 +${def.reward}</em>
        </span>`;
    achievementStack.appendChild(banner);
    playAchievementSound();
    window.setTimeout(() => banner.classList.add('is-leaving'), 2800);
    window.setTimeout(() => banner.remove(), 3200);
}

// ───────────────────── 賽後結算：數字跳動 ─────────────────────
const resultPanel = document.getElementById('result-panel');
const resultScore = document.getElementById('result-score');
const resultBestBadge = document.getElementById('result-best-badge');
const resultRank = document.getElementById('result-rank');
const resultAchievements = document.getElementById('result-achievements');
const resultName = document.getElementById('result-name');
const resultNameInput = document.getElementById('result-name-input');
const resultNameSave = document.getElementById('result-name-save');
const resultSkipHint = document.getElementById('result-skip-hint');
let resultToken = 0;
let skipRequested = false;
let currentEntryId = null;

function wait(ms, token) {
    return new Promise(resolve => {
        if (skipRequested || token !== resultToken) { resolve(); return; }
        const start = performance.now();
        const loop = () => {
            if (skipRequested || token !== resultToken || performance.now() - start >= ms) resolve();
            else requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    });
}

function countUp(element, target, { duration = 750, suffix = '', token, big = false } = {}) {
    return new Promise(resolve => {
        const finish = () => {
            element.textContent = `${fmt(target)}${suffix}`;
            element.classList.remove('is-counting');
            element.classList.add('is-done');
            resolve();
        };
        if (target <= 0) { element.textContent = `0${suffix}`; element.classList.add('is-done'); resolve(); return; }
        if (skipRequested) { finish(); return; }
        element.classList.add('is-counting');
        const start = performance.now();
        let lastTick = 0;
        const step = now => {
            if (token !== resultToken) { resolve(); return; }
            if (skipRequested) { finish(); return; }
            const t = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - t, 3);
            // 數字跳動：前段加入隨機抖動，越接近結果越穩定
            const jitter = t < 0.85 ? (Math.random() - 0.5) * target * 0.06 * (1 - t) : 0;
            element.textContent = `${fmt(Math.max(0, target * eased + jitter))}${suffix}`;
            if (now - lastTick > 55) {
                lastTick = now;
                playCountTick(t);
            }
            if (t < 1) requestAnimationFrame(step);
            else {
                finish();
                playCountFinish(big);
            }
        };
        requestAnimationFrame(step);
    });
}

resultPanel?.addEventListener('pointerdown', event => {
    if (event.target.closest('input, button')) return;
    skipRequested = true;
});

resultNameSave?.addEventListener('click', () => {
    const name = renamePlayer(resultNameInput.value, currentEntryId);
    resultNameInput.value = name;
    resultNameSave.textContent = '已儲存 ✓';
    renderResultLeaderboard();
    renderHonorPanel();
});
resultNameInput?.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Enter') resultNameSave.click();
});

function renderResultLeaderboard(highlightId = currentEntryId) {
    const board = getLeaderboard().slice(0, 5);
    const list = resultRank.querySelector('.mini-board');
    if (!list) return;
    list.innerHTML = board.map((entry, index) => `
        <li class="${entry.id === highlightId ? 'is-you' : ''}${entry.rival ? ' is-rival' : ''}">
            <span class="rank-no">${index + 1}</span>
            <span class="rank-name">${escapeHtml(entry.name)}</span>
            <span class="rank-score">${fmt(entry.score)}</span>
        </li>`).join('');
}

/**
 * data = { distance, coins, maxCombo, nearMiss, stunts, mystery, bonus, score, isNewBest, rank, entryId, achievements: [] }
 */
export async function showResults(data) {
    const token = ++resultToken;
    skipRequested = false;
    currentEntryId = data.entryId;
    resultPanel.hidden = false;
    resultPanel.closest('.dialog')?.scrollTo?.(0, 0);
    resultSkipHint.hidden = false;
    resultBestBadge.hidden = true;
    resultBestBadge.classList.remove('stamp');
    resultRank.innerHTML = '';
    resultAchievements.innerHTML = '';
    resultName.hidden = true;
    resultScore.textContent = '0';
    resultScore.classList.remove('is-done');
    const fields = resultPanel.querySelectorAll('[data-result]');
    fields.forEach(field => {
        field.textContent = '0';
        field.classList.remove('is-done');
        field.closest('.result-row')?.classList.remove('is-shown');
    });

    await wait(350, token);
    const order = [
        ['distance', data.distance, ' m'],
        ['coins', data.coins, ''],
        ['maxCombo', data.maxCombo, ''],
        ['kills', data.kills || 0, ''],
        ['bosses', data.bosses || 0, ''],
        ['grinds', data.grinds, ''],
        ['maxChainMult', data.maxChainMult, ' 倍'],
        ['nearMiss', data.nearMiss, ''],
        ['stunts', data.stunts, ''],
        ['mystery', data.mystery, ''],
        ['bonus', data.bonus, '']
    ];
    for (const [key, value, suffix] of order) {
        if (token !== resultToken) return;
        const element = resultPanel.querySelector(`[data-result="${key}"]`);
        element.closest('.result-row')?.classList.add('is-shown');
        await countUp(element, value, { duration: key === 'distance' || key === 'bonus' ? 700 : 380, suffix, token });
        await wait(70, token);
    }
    if (token !== resultToken) return;
    await countUp(resultScore, data.score, { duration: 1200, token, big: true });
    if (token !== resultToken) return;

    if (data.isNewBest) {
        resultBestBadge.hidden = false;
        void resultBestBadge.offsetWidth;
        resultBestBadge.classList.add('stamp');
        playAchievementSound();
    }
    await wait(250, token);

    resultRank.innerHTML = data.rank
        ? `<p class="rank-line">本機排行榜 <strong>第 ${data.rank} 名</strong>${data.rank === 1 ? ' 👑' : ''}</p><ol class="mini-board"></ol>`
        : `<p class="rank-line">再加把勁就能擠進前 10 名！</p><ol class="mini-board"></ol>`;
    renderResultLeaderboard(data.entryId);
    if (data.rank) {
        resultName.hidden = false;
        resultNameInput.value = savedData.playerName;
        resultNameSave.textContent = '儲存名稱';
    }

    if (data.achievements.length) {
        resultAchievements.innerHTML = `<p>本局解鎖成就</p>` + data.achievements.map(def =>
            `<span class="result-badge" title="${escapeHtml(def.desc)}">${def.icon} ${escapeHtml(def.name)} <small>+${def.reward}</small></span>`
        ).join('');
    }
    resultSkipHint.hidden = true;
}

export function hideResults() {
    resultToken++;
    skipRequested = true;
    resultPanel.hidden = true;
}

// ───────────────────── 榮譽面板：成就徽章牆＋排行榜 ─────────────────────
const honorPanel = document.getElementById('honor-panel');
const badgeWall = document.getElementById('badge-wall');
const badgeSummary = document.getElementById('badge-summary');
const leaderboardList = document.getElementById('leaderboard-list');
const honorNameInput = document.getElementById('honor-name-input');

export function renderHonorPanel() {
    if (!honorPanel) return;
    const view = getAchievementView();
    const unlockedCount = view.filter(item => item.unlocked).length;
    badgeSummary.innerHTML = `
        <span>已解鎖 <strong>${unlockedCount}</strong> / ${view.length}</span>
        <span class="badge-summary-bar"><span style="width:${(unlockedCount / view.length * 100).toFixed(1)}%"></span></span>`;
    badgeWall.innerHTML = view.map(item => `
        <article class="badge ${item.unlocked ? 'is-unlocked' : 'is-locked'}" title="${escapeHtml(item.desc)}">
            <div class="badge-medal"><span>${item.icon}</span></div>
            <strong>${escapeHtml(item.name)}</strong>
            <small>${escapeHtml(item.desc)}</small>
            ${item.unlocked
                ? `<em class="badge-date">✓ ${new Date(item.unlockedAt).toLocaleDateString('zh-TW')}</em>`
                : `<span class="badge-progress"><span style="width:${(item.ratio * 100).toFixed(1)}%"></span></span>
                   <em>${fmt(item.value)} / ${fmt(item.target)} · 🪙${item.reward}</em>`}
        </article>`).join('');

    const board = getLeaderboard();
    leaderboardList.innerHTML = board.length ? board.map((entry, index) => `
        <li class="${entry.rival ? 'is-rival' : 'is-player'}${index < 3 ? ` top-${index + 1}` : ''}">
            <span class="rank-no">${index < 3 ? ['🥇', '🥈', '🥉'][index] : index + 1}</span>
            <span class="rank-name">${escapeHtml(entry.name)}<small>${fmt(entry.distance)} m · 🪙 ${fmt(entry.coins)}${entry.date ? ` · ${entry.date}` : ''}</small></span>
            <span class="rank-score">${fmt(entry.score)}</span>
        </li>`).join('') : '<li class="empty">還沒有紀錄，快去跑一局！</li>';
    if (honorNameInput && document.activeElement !== honorNameInput) honorNameInput.value = savedData.playerName;
}

export function initHonorPanel(onToggle) {
    const toggle = document.getElementById('honor-toggle');
    document.querySelectorAll('.honor-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.honor-tab').forEach(item => item.classList.toggle('active', item === tab));
            document.querySelectorAll('.honor-page').forEach(page => { page.hidden = page.dataset.honorPage !== tab.dataset.honorTab; });
        });
    });
    toggle.addEventListener('click', () => onToggle(honorPanel.hidden));
    document.getElementById('honor-name-save').addEventListener('click', () => {
        renamePlayer(honorNameInput.value);
        renderHonorPanel();
        document.getElementById('honor-status').textContent = `名稱已更新為「${savedData.playerName}」，之後的紀錄會使用此名稱。`;
    });
    honorNameInput.addEventListener('keydown', event => event.stopPropagation());
    document.getElementById('result-honor-button')?.addEventListener('click', () => onToggle(true, 'badges'));
}

export function setHonorPanelOpen(open, tabName = null) {
    honorPanel.hidden = !open;
    document.getElementById('honor-toggle').setAttribute('aria-expanded', String(open));
    if (open) {
        if (tabName) document.querySelector(`.honor-tab[data-honor-tab="${tabName}"]`)?.click();
        renderHonorPanel();
    }
}

export function isHonorPanelOpen() {
    return !honorPanel.hidden;
}
