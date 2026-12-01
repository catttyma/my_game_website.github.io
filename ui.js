import * as THREE from 'three';
import {
    ITEM_COSTS,
    MISSION_TEMPLATES,
    CHARACTER_LOOKS,
    BOARD_LOOKS,
    SCENE_LOOKS,
    UPGRADE_DEFINITIONS,
    COMBO_WINDOW
} from './config.js';
import {
    savedData,
    getLocalDate,
    shiftDate,
    saveProgress,
    scheduleSave,
    flushPendingSave
} from './storage.js';
import { camera, getActiveSceneId, resetSceneRotation } from './scene.js';
import {
    characterMeshNode,
    characterMeshes,
    mixer,
    applyCharacterLook,
    createBoardModel
} from './player.js';
import {
    ensureAudioContext,
    suspendAudioContext,
    startMovementSound,
    stopMovementSound,
    startBGM,
    stopBGM
} from './audio.js';

const floatingLayer = document.getElementById('floating-layer');
const comboBadge = document.getElementById('combo-badge');
const comboMultiplierEl = document.getElementById('combo-multiplier');
const comboCountEl = document.getElementById('combo-count');
const comboBarFill = document.getElementById('combo-bar-fill');

const gameToast = document.getElementById('game-toast');
const storeStatus = document.getElementById('store-status');
const baseStatus = document.getElementById('base-status');
const powerupStatus = document.getElementById('powerup-status');
const pauseOverlay = document.getElementById('pause-overlay');
const pauseToggle = document.getElementById('pause-toggle');

const skinPanel = document.getElementById('skin-panel');
const skinToggle = document.getElementById('skin-toggle');
const storePanel = document.getElementById('store-panel');
const storeToggle = document.getElementById('store-toggle');
const basePanel = document.getElementById('base-panel');
const baseToggle = document.getElementById('base-toggle');

const hudRefs = {
    distance: document.getElementById('distance'),
    score: document.getElementById('score'),
    wallet: document.getElementById('wallet'),
    runCoins: document.getElementById('run-coins'),
    bestScore: document.getElementById('best-score'),
    selectedScene: document.getElementById('selected-scene'),
    storeBalance: document.getElementById('store-balance'),
    jetpackDuration: document.getElementById('jetpack-duration'),
    shoesDuration: document.getElementById('shoes-duration'),
    buyButtons: Array.from(document.querySelectorAll('.buy-button')).map(button => ({
        button,
        item: button.dataset.item
    })),
    quickButtons: Array.from(document.querySelectorAll('.quick-button')).map(button => ({
        button,
        item: button.dataset.useItem,
        countSpan: button.querySelector('span')
    })),
    stockCounts: Array.from(document.querySelectorAll('[data-inventory-count]')).map(element => ({
        element,
        item: element.dataset.inventoryCount
    }))
};

const hudCache = {
    distance: -1,
    score: -1,
    wallet: -1,
    runCoins: -1,
    bestScore: -1,
    sceneName: '',
    jetpackDuration: -1,
    shoesDuration: -1,
    powerupText: null,
    gameState: '',
    inventory: {},
    comboCount: -1,
    comboMultiplier: -1
};

let toastTimeout = 0;
const projectVec = new THREE.Vector3();

export function showToast(message) {
    gameToast.textContent = message;
    gameToast.classList.add('visible');
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => gameToast.classList.remove('visible'), 1800);
}

// ── 車道外的漫畫字卡（連招、特技、擊殺喊聲……）：不擋住遊玩畫面 ──
const ANCHORED_VARIANTS = new Set(['coin', 'combo', 'damage', 'crit']);
let calloutLayer = null;
function pushCallout(text, variant) {
    if (!calloutLayer) {
        calloutLayer = document.createElement('div');
        calloutLayer.id = 'callouts';
        calloutLayer.setAttribute('aria-live', 'polite');
        document.body.appendChild(calloutLayer);
    }
    // 相同字樣連續出現時只更新計數，不洗版
    const last = calloutLayer.lastElementChild;
    if (last && last.dataset.text === text && !last.classList.contains('out')) {
        const count = Number(last.dataset.count || 1) + 1;
        last.dataset.count = count;
        last.querySelector('.co-count').textContent = `×${count}`;
        last.classList.remove('bump');
        void last.offsetWidth;
        last.classList.add('bump');
        window.clearTimeout(last._timer);
        last._timer = window.setTimeout(() => dismissCallout(last), 1500);
        return;
    }
    while (calloutLayer.childElementCount >= 4) calloutLayer.firstElementChild.remove();
    const tag = document.createElement('div');
    tag.className = `callout is-${variant}`;
    tag.dataset.text = text;
    tag.style.setProperty('--tilt', `${(Math.random() * 6 - 3).toFixed(1)}deg`);
    tag.innerHTML = '<span class="co-text"></span><span class="co-count"></span>';
    tag.querySelector('.co-text').textContent = text;
    calloutLayer.appendChild(tag);
    const life = variant === 'ko' || variant === 'iai' || variant === 'frenzy' ? 2000 : 1400;
    tag._timer = window.setTimeout(() => dismissCallout(tag), life);
}
function dismissCallout(tag) {
    tag.classList.add('out');
    window.setTimeout(() => tag.remove(), 260);
}

export function spawnFloatingText(worldPos, text, variant = 'coin', options = {}) {
    if (!floatingLayer) return;
    if (!options.anchor && !ANCHORED_VARIANTS.has(variant)) {
        pushCallout(text, variant);
        return;
    }
    if (floatingLayer.childElementCount >= 18) {
        floatingLayer.firstElementChild?.remove();
    }
    projectVec.copy(worldPos);
    projectVec.y += 0.6;
    projectVec.project(camera);
    if (projectVec.z > 1) return;

    const screenX = (projectVec.x * 0.5 + 0.5) * window.innerWidth;
    const screenY = (-projectVec.y * 0.5 + 0.5) * window.innerHeight;
    const clampedX = THREE.MathUtils.clamp(screenX, 40, window.innerWidth - 90);
    const clampedY = THREE.MathUtils.clamp(screenY, 64, window.innerHeight - 90);

    const tag = document.createElement('div');
    tag.className = `floating-score${variant !== 'coin' ? ` is-${variant}` : ''}`;
    tag.textContent = text;
    tag.style.setProperty('--x', `${Math.round(clampedX)}px`);
    tag.style.setProperty('--y', `${Math.round(clampedY)}px`);
    tag.addEventListener('animationend', () => tag.remove(), { once: true });
    floatingLayer.appendChild(tag);
}

export function clearFloatingTexts() {
    if (floatingLayer) floatingLayer.innerHTML = '';
    if (calloutLayer) calloutLayer.innerHTML = '';
}

export function updateComboHUD(state, triggerPulse = false) {
    if (state.chainPot <= 0 || state.comboTimer <= 0 || state.gameState !== 'running') {
        if (!comboBadge.hidden) comboBadge.hidden = true;
        hudCache.comboCount = -1;
        hudCache.comboMultiplier = -1;
        return;
    }

    comboBadge.hidden = false;
    const pot = Math.floor(state.chainPot);
    if (hudCache.comboCount !== pot) {
        hudCache.comboCount = pot;
        comboCountEl.textContent = `${pot.toLocaleString('en-US')} PTS`;
    }
    if (hudCache.comboMultiplier !== state.comboMultiplier) {
        hudCache.comboMultiplier = state.comboMultiplier;
        comboMultiplierEl.textContent = `×${state.comboMultiplier}`;
    }
    comboBadge.classList.toggle('is-hot', state.comboMultiplier >= 5);
    if (triggerPulse) {
        comboBadge.classList.remove('pulse');
        void comboBadge.offsetWidth;
        comboBadge.classList.add('pulse');
    }
    const ratio = THREE.MathUtils.clamp(state.comboTimer / COMBO_WINDOW, 0, 1);
    comboBarFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
}

export function updateAudioUI() {
    // 靜音按鈕已改成音量面板（見 volume.js）；這裡只保留 M 鍵快速靜音的狀態顯示
    const button = document.getElementById('mute-toggle');
    if (button && savedData.muted) button.textContent = '🔇';
    else if (button && button.textContent === '🔇' && (savedData.musicVolume > 0 || savedData.sfxVolume > 0)) button.textContent = '🔊';
}

export function setMuted(state, muted) {
    savedData.muted = Boolean(muted);
    updateAudioUI();
    if (savedData.muted) {
        stopMovementSound();
        stopBGM();
        suspendAudioContext();
    } else {
        ensureAudioContext();
        if (state.gameState === 'running') {
            startMovementSound();
            startBGM();
        }
    }
    saveProgress();
}

export function updatePauseUI(state) {
    const canPause = state.gameState === 'running' || state.manualPaused;
    pauseToggle.disabled = !canPause;
    pauseToggle.textContent = state.manualPaused ? '繼續' : '暫停';
    pauseToggle.setAttribute('aria-pressed', String(state.manualPaused));
    pauseToggle.classList.toggle('is-active', state.manualPaused);
    pauseOverlay.hidden = !state.manualPaused;
}

export function setManualPause(state, paused) {
    if (paused) {
        if (state.gameState !== 'running') return;
        flushPendingSave();
        state.manualPaused = true;
        state.gameState = 'paused';
        if (mixer) mixer.timeScale = 0;
        stopMovementSound();
        stopBGM();
        closeAuxiliaryPanels(state);
    } else {
        if (!state.manualPaused) return;
        state.manualPaused = false;
        closeAuxiliaryPanels(state);
        state.gameState = 'running';
        if (mixer) mixer.timeScale = 1;
        startMovementSound();
        startBGM();
    }
    updatePauseUI(state);
    refreshHUD(state);
}

function hideHonorPanel(state) {
    const honorPanel = document.getElementById('honor-panel');
    if (!honorPanel || honorPanel.hidden) return false;
    honorPanel.hidden = true;
    document.getElementById('honor-toggle')?.setAttribute('aria-expanded', 'false');
    const owned = state.honorPausedGame;
    state.honorPausedGame = false;
    return owned;
}

export function closeAuxiliaryPanels(state) {
    hideHonorPanel(state);
    storePanel.hidden = true;
    storeToggle.setAttribute('aria-expanded', 'false');
    state.storePausedGame = false;
    basePanel.hidden = true;
    baseToggle.setAttribute('aria-expanded', 'false');
    state.basePausedGame = false;
    skinPanel.hidden = true;
    skinToggle.setAttribute('aria-expanded', 'false');
}

export function refreshHUD(state, renderBase = false) {
    const distFloor = Math.floor(state.distanceTravelled);
    const scoreFloor = Math.floor(state.score);
    const bestFloor = Math.max(savedData.bestScore, scoreFloor);
    const activeSceneId = getActiveSceneId();
    const sceneName = SCENE_LOOKS.find(item => item.id === activeSceneId)?.name || SCENE_LOOKS[0].name;
    const jetpackDur = 7 + savedData.upgrades.jetpack * 2;
    const shoesDur = 12 + savedData.upgrades.shoes * 3;

    if (hudCache.distance !== distFloor) {
        hudCache.distance = distFloor;
        hudRefs.distance.textContent = distFloor;
    }
    if (hudCache.score !== scoreFloor) {
        hudCache.score = scoreFloor;
        hudRefs.score.textContent = scoreFloor;
    }
    if (hudCache.wallet !== savedData.coins) {
        hudCache.wallet = savedData.coins;
        hudRefs.wallet.textContent = savedData.coins;
        hudRefs.storeBalance.textContent = savedData.coins;
        for (const entry of hudRefs.buyButtons) {
            entry.button.disabled = savedData.coins < ITEM_COSTS[entry.item];
        }
    }
    if (hudCache.runCoins !== state.runCoins) {
        hudCache.runCoins = state.runCoins;
        hudRefs.runCoins.textContent = state.runCoins;
    }
    if (hudCache.bestScore !== bestFloor) {
        hudCache.bestScore = bestFloor;
        hudRefs.bestScore.textContent = bestFloor;
    }
    if (hudCache.sceneName !== sceneName) {
        hudCache.sceneName = sceneName;
        hudRefs.selectedScene.textContent = `目前場景：${sceneName}`;
    }
    if (hudCache.jetpackDuration !== jetpackDur) {
        hudCache.jetpackDuration = jetpackDur;
        hudRefs.jetpackDuration.textContent = jetpackDur;
    }
    if (hudCache.shoesDuration !== shoesDur) {
        hudCache.shoesDuration = shoesDur;
        hudRefs.shoesDuration.textContent = shoesDur;
    }

    let inventoryOrStateChanged = hudCache.gameState !== state.gameState;
    if (!inventoryOrStateChanged) {
        for (const key of Object.keys(savedData.inventory)) {
            if (hudCache.inventory[key] !== savedData.inventory[key]) {
                inventoryOrStateChanged = true;
                break;
            }
        }
    }
    if (inventoryOrStateChanged) {
        hudCache.gameState = state.gameState;
        for (const key of Object.keys(savedData.inventory)) {
            hudCache.inventory[key] = savedData.inventory[key];
        }
        for (const entry of hudRefs.quickButtons) {
            const count = savedData.inventory[entry.item];
            entry.countSpan.textContent = count;
            entry.button.disabled = state.gameState !== 'running' || count === 0;
        }
        for (const entry of hudRefs.stockCounts) {
            entry.element.textContent = savedData.inventory[entry.item];
        }
    }

    const active = [];
    if (state.activePowerups.jetpack > 0) active.push(`噴射背包 ${Math.ceil(state.activePowerups.jetpack)} 秒`);
    else if (state.jetpackPhase === 'landing') active.push('噴射背包降落中');
    if (state.activePowerups.shoes > 0) active.push(`彈跳鞋 ${Math.ceil(state.activePowerups.shoes)} 秒 · 跳躍 3.2 格 · 可跳上車頂`);
    if (state.boardCharges > 0) active.push(`免死盾牌 ×${state.boardCharges}`);
    if (state.activePowerups.magnet > 0) active.push(`磁鐵 ${Math.ceil(state.activePowerups.magnet)} 秒 · 範圍吸金`);
    if (state.activePowerups.surfboard > 0) active.push(`衝浪滑板 ${Math.ceil(state.activePowerups.surfboard)} 秒 · 高速`);
    if (state.elapsedGameTime < state.wallHitWindowEndsAt) active.push(`撞牆警戒 ${Math.ceil(state.wallHitWindowEndsAt - state.elapsedGameTime)} 秒`);

    const powerupText = active.join(' · ');
    if (hudCache.powerupText !== powerupText) {
        hudCache.powerupText = powerupText;
        powerupStatus.textContent = powerupText;
    }
    if (renderBase) renderBasePanel();
}

function renderMissions(container) {
    container.innerHTML = '';
    for (const template of MISSION_TEMPLATES) {
        const progress = savedData.dailyMissions.find(item => item.id === template.id);
        const value = Math.min(progress?.progress || 0, template.target);
        const complete = value >= template.target;
        const card = document.createElement('article');
        card.className = 'mission-card';
        card.innerHTML = `
            <div class="mission-head">
                <strong>${template.title}</strong>
                <button class="base-action" data-claim-mission="${template.id}" type="button"
                    ${!complete || progress?.claimed ? 'disabled' : ''}>
                    ${progress?.claimed ? '已領取' : complete ? `領取 🪙 ${template.reward}` : '進行中'}
                </button>
            </div>
            <p>${template.description}：${value} / ${template.target} ${template.unit}</p>
            <div class="mission-progress"><span style="width:${Math.min(100, value / template.target * 100)}%"></span></div>`;
        container.appendChild(card);
    }
}

let wardrobeCategory = 'character';
const THUMBS = { character: (id) => `./assets/ui/wardrobe/outfit-${id}.png`, board: (id) => `./assets/ui/wardrobe/board-${id}.png` };

/** 解鎖／裝備收藏品（服裝、滑板、場景）。基地的收藏頁與換裝面板共用 */
function equipCollection(state, key, statusEl) {
    const baseStatus = statusEl || document.getElementById('base-status');
    const [category, id] = key.split(':');
    const isCharacter = category === 'character';
    const isScene = category === 'scene';
    const itemList = isCharacter ? CHARACTER_LOOKS : isScene ? SCENE_LOOKS : BOARD_LOOKS;
    const unlockedKey = isCharacter ? 'unlockedCharacters' : isScene ? 'unlockedScenes' : 'unlockedBoards';
    const selectionKey = isCharacter ? 'selectedCharacter' : isScene ? 'selectedScene' : 'selectedBoard';
    const item = itemList.find(entry => entry.id === id);
    if (!item) return;
    const wasUnlocked = savedData[unlockedKey].includes(id);
    const previousSelection = savedData[selectionKey];
    if (!wasUnlocked) {
        if (savedData.coins < item.cost) {
            baseStatus.textContent = '金幣不足，無法解鎖。';
            return;
        }
        savedData.coins -= item.cost;
        savedData[unlockedKey].push(id);
    }
    savedData[selectionKey] = id;
    if (!saveProgress()) {
        savedData[selectionKey] = previousSelection;
        if (!wasUnlocked) {
            savedData.coins += item.cost;
            savedData[unlockedKey] = savedData[unlockedKey].filter(unlockedId => unlockedId !== id);
        }
        baseStatus.textContent = '無法儲存收藏造型，請檢查瀏覽器儲存空間。';
        refreshHUD(state, true);
        return;
    }
    if (isCharacter) applyCharacterLook();
    else if (isScene) resetSceneRotation();
    else createBoardModel(state.activePowerups.surfboard > 0);
    baseStatus.textContent = `${item.name}已裝備。`;
    refreshHUD(state, true);
    renderWardrobe();
    if (!basePanel.hidden) renderCollection();
}

export function renderWardrobe() {
    const list = document.getElementById('wardrobe-list');
    if (!list) return;
    document.querySelectorAll('[data-wardrobe]').forEach((tab) => tab.classList.toggle('active', tab.dataset.wardrobe === wardrobeCategory));
    const coins = document.getElementById('wardrobe-coins');
    if (coins) coins.textContent = `🪙 ${savedData.coins}`;
    const isCharacter = wardrobeCategory === 'character';
    const items = isCharacter ? CHARACTER_LOOKS : BOARD_LOOKS;
    const unlockedList = savedData[isCharacter ? 'unlockedCharacters' : 'unlockedBoards'];
    const current = savedData[isCharacter ? 'selectedCharacter' : 'selectedBoard'];
    list.innerHTML = '';
    for (const item of items) {
        const unlocked = unlockedList.includes(item.id);
        const selected = current === item.id;
        const card = document.createElement('article');
        card.className = `wardrobe-card${selected ? ' is-selected' : ''}${unlocked ? '' : ' is-locked'}`;
        card.innerHTML = `
            <div class="wardrobe-thumb ${isCharacter ? 'is-outfit' : 'is-board'}"><img src="${THUMBS[wardrobeCategory](item.id)}" alt="${item.name}" loading="lazy"></div>
            <strong>${item.name}</strong>
            <p>${item.desc || ''}</p>
            <button class="base-action" type="button" data-collection="${wardrobeCategory}:${item.id}"
                ${selected || (!unlocked && savedData.coins < item.cost) ? 'disabled' : ''}>
                ${selected ? '已裝備' : unlocked ? '裝備' : `解鎖 🪙 ${item.cost}`}</button>`;
        list.appendChild(card);
    }
}

export function renderCollection() {
    const container = document.getElementById('collection-list');
    container.innerHTML = '';
    const allLooks = [
        ...CHARACTER_LOOKS.map(item => ({ ...item, category: 'character' })),
        ...BOARD_LOOKS.map(item => ({ ...item, category: 'board' })),
        ...SCENE_LOOKS.map(item => ({ ...item, category: 'scene' }))
    ];
    for (const item of allLooks) {
        const unlockedKey = item.category === 'character'
            ? 'unlockedCharacters'
            : item.category === 'scene' ? 'unlockedScenes' : 'unlockedBoards';
        const selectionKey = item.category === 'character'
            ? 'selectedCharacter'
            : item.category === 'scene' ? 'selectedScene' : 'selectedBoard';
        const unlockedList = savedData[unlockedKey];
        const selected = savedData[selectionKey] === item.id;
        const unlocked = unlockedList.includes(item.id);
        const categoryLabel = item.category === 'character' ? '角色' : item.category === 'scene' ? '場景' : '滑板';
        const itemDescription = item.category === 'scene' ? item.description : item.desc || '';
        const buttonText = selected ? '已裝備' : unlocked ? '裝備' : `解鎖 🪙 ${item.cost}`;
        const card = document.createElement('article');
        card.className = 'collection-card';
        const thumb = THUMBS[item.category] ? `<img class="collection-thumb ${item.category === 'board' ? 'is-board' : ''}" src="${THUMBS[item.category](item.id)}" alt="" loading="lazy">` : '';
        if (thumb) card.classList.add('has-thumb');
        card.innerHTML = `${thumb}
            <div class="collection-head">
                <strong>${categoryLabel} · ${item.name}</strong>
                <button class="base-action" data-collection="${item.category}:${item.id}" type="button"
                    ${selected || (!unlocked && savedData.coins < item.cost) ? 'disabled' : ''}>${buttonText}</button>
            </div>
            <p>${itemDescription}${unlocked ? ' · 已收藏' : ' · 尚未解鎖'}</p>`;
        container.appendChild(card);
    }
}

function renderUpgrades() {
    const container = document.getElementById('upgrade-list');
    container.innerHTML = '';
    for (const upgrade of UPGRADE_DEFINITIONS) {
        const level = savedData.upgrades[upgrade.id];
        const cost = upgrade.base * (level + 1);
        const card = document.createElement('article');
        card.className = 'upgrade-card';
        card.innerHTML = `
            <div class="upgrade-head">
                <strong>${upgrade.name} · ${level} / 3</strong>
                <button class="base-action" data-upgrade="${upgrade.id}" type="button"
                    ${level >= 3 || savedData.coins < cost ? 'disabled' : ''}>
                    ${level >= 3 ? '最高級' : `升級 🪙 ${cost}`}
                </button>
            </div>
            <p>${upgrade.description}</p>`;
        container.appendChild(card);
    }
}

export function renderBasePanel() {
    const today = getLocalDate();
    const claimedToday = savedData.dailyClaimDate === today;
    document.getElementById('streak-label').textContent = `連續登入 ${savedData.loginStreak} 天`;
    document.getElementById('daily-reward-label').textContent = claimedToday
        ? '今日獎勵已領取'
        : `今日登入可領取 🪙 ${Math.min(100, 25 + savedData.loginStreak * 5)}`;
    document.getElementById('daily-claim').disabled = claimedToday;
    document.getElementById('daily-claim').textContent = claimedToday ? '今日已領取' : '領取獎勵';
    renderMissions(document.getElementById('daily-missions'));
    renderMissions(document.getElementById('mission-list'));
    renderCollection();
    renderUpgrades();
}

export function progressMission(id, amount) {
    const entry = savedData.dailyMissions.find(item => item.id === id);
    const definition = MISSION_TEMPLATES.find(item => item.id === id);
    if (!entry || !definition || entry.claimed) return;
    entry.progress = Math.min(definition.target, entry.progress + amount);
    scheduleSave();
    if (!basePanel.hidden) renderBasePanel();
}

export function clearStoreStatus() {
    storeStatus.textContent = '';
}

export function initUI(state, handlers) {
    updateAudioUI();


    pauseToggle.addEventListener('click', () => setManualPause(state, !state.manualPaused));
    document.getElementById('resume-button').addEventListener('click', () => setManualPause(state, false));
    document.getElementById('pause-restart-button').addEventListener('click', handlers.onStartGame);
    document.getElementById('start-button').addEventListener('click', handlers.onStartGame);
    document.getElementById('restart-button').addEventListener('click', handlers.onStartGame);

    for (const button of document.querySelectorAll('.buy-button')) {
        button.addEventListener('click', () => {
            const item = button.dataset.item;
            const cost = ITEM_COSTS[item];
            if (!cost || savedData.coins < cost) {
                storeStatus.textContent = '金幣不足。';
                return;
            }
            savedData.coins -= cost;
            savedData.inventory[item]++;
            if (!saveProgress()) {
                savedData.coins += cost;
                savedData.inventory[item]--;
                refreshHUD(state);
                return;
            }
            storeStatus.textContent = '已購買並加入道具庫存。';
            refreshHUD(state, true);
        });
    }

    for (const button of document.querySelectorAll('.quick-button')) {
        button.addEventListener('click', () => handlers.onActivateItem(button.dataset.useItem));
    }

    document.getElementById('daily-claim').addEventListener('click', () => {
        const today = getLocalDate();
        if (savedData.dailyClaimDate === today) return;
        const previousStreak = savedData.loginStreak;
        const previousLoginDate = savedData.lastLoginDate;
        const previousClaimDate = savedData.dailyClaimDate;
        savedData.loginStreak = savedData.lastLoginDate === shiftDate(today, -1) ? savedData.loginStreak + 1 : 1;
        savedData.lastLoginDate = today;
        savedData.dailyClaimDate = today;
        const reward = Math.min(100, 25 + (savedData.loginStreak - 1) * 5);
        savedData.coins += reward;
        if (!saveProgress()) {
            savedData.loginStreak = previousStreak;
            savedData.lastLoginDate = previousLoginDate;
            savedData.dailyClaimDate = previousClaimDate;
            savedData.coins -= reward;
            baseStatus.textContent = '無法儲存登入獎勵，請檢查瀏覽器儲存空間。';
            refreshHUD(state, true);
            return;
        }
        baseStatus.textContent = `每日登入獎勵：獲得 ${reward} 枚金幣！`;
        refreshHUD(state, true);
    });

    document.querySelectorAll('.base-tab').forEach(button => {
        button.addEventListener('click', () => {
            document.querySelectorAll('.base-tab').forEach(tab => tab.classList.toggle('active', tab === button));
            document.querySelectorAll('.base-page').forEach(page => {
                page.hidden = page.dataset.basePage !== button.dataset.baseTab;
            });
        });
    });

    basePanel.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;

        if (button.dataset.claimMission) {
            const id = button.dataset.claimMission;
            const entry = savedData.dailyMissions.find(item => item.id === id);
            const definition = MISSION_TEMPLATES.find(item => item.id === id);
            if (!entry || !definition || entry.claimed || entry.progress < definition.target) return;
            entry.claimed = true;
            savedData.coins += definition.reward;
            if (!saveProgress()) {
                entry.claimed = false;
                savedData.coins -= definition.reward;
                baseStatus.textContent = '無法儲存任務獎勵，請檢查瀏覽器儲存空間。';
                refreshHUD(state, true);
                return;
            }
            baseStatus.textContent = `${definition.title}完成，獲得 ${definition.reward} 枚金幣！`;
            refreshHUD(state, true);
        }

        if (button.dataset.upgrade) {
            const id = button.dataset.upgrade;
            const upgrade = UPGRADE_DEFINITIONS.find(item => item.id === id);
            if (!upgrade) return;
            const level = savedData.upgrades[id];
            const cost = upgrade.base * (level + 1);
            if (level >= 3 || savedData.coins < cost) {
                baseStatus.textContent = level >= 3 ? '此項升級已達最高級。' : '金幣不足。';
                return;
            }
            savedData.coins -= cost;
            savedData.upgrades[id]++;
            if (!saveProgress()) {
                savedData.coins += cost;
                savedData.upgrades[id]--;
                return;
            }
            baseStatus.textContent = `${upgrade.name}已升至 ${level + 1} 級。`;
            refreshHUD(state, true);
        }

        if (button.dataset.collection) equipCollection(state, button.dataset.collection, baseStatus);
    });

    skinPanel.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.dataset.wardrobe) {
            wardrobeCategory = button.dataset.wardrobe;
            renderWardrobe();
            return;
        }
        if (button.dataset.collection) equipCollection(state, button.dataset.collection, document.getElementById('wardrobe-status'));
    });

    skinToggle.addEventListener('click', () => {
        skinPanel.hidden = !skinPanel.hidden;
        skinToggle.setAttribute('aria-expanded', String(!skinPanel.hidden));
        if (!skinPanel.hidden) {
            renderWardrobe();
            if (!storePanel.hidden) {
                storePanel.hidden = true;
                storeToggle.setAttribute('aria-expanded', 'false');
                state.storePausedGame = false;
            }
            if (!basePanel.hidden) {
                basePanel.hidden = true;
                baseToggle.setAttribute('aria-expanded', 'false');
                state.basePausedGame = false;
            }
            hideHonorPanel(state);
            if (state.gameState === 'paused' && !state.manualPaused) {
                state.gameState = 'running';
                startMovementSound();
                startBGM();
            }
            if (mixer) mixer.timeScale = (state.gameState === 'over' || state.manualPaused) ? 0 : 1;
        }
    });

    storeToggle.addEventListener('click', () => {
        storePanel.hidden = !storePanel.hidden;
        storeToggle.setAttribute('aria-expanded', String(!storePanel.hidden));
        if (!storePanel.hidden) {
            flushPendingSave();
            skinPanel.hidden = true;
            skinToggle.setAttribute('aria-expanded', 'false');
            const wasPausedByBase = state.basePausedGame || hideHonorPanel(state);
            if (!basePanel.hidden) {
                basePanel.hidden = true;
                baseToggle.setAttribute('aria-expanded', 'false');
                state.basePausedGame = false;
            }
            if (state.gameState === 'running') {
                state.storePausedGame = true;
                state.gameState = 'paused';
                if (mixer) mixer.timeScale = 0;
                stopMovementSound();
                stopBGM();
            } else if (state.gameState === 'paused' && wasPausedByBase) {
                state.storePausedGame = true;
            }
        } else if (storePanel.hidden && state.storePausedGame) {
            state.storePausedGame = false;
            if (!state.manualPaused) {
                state.gameState = 'running';
                if (mixer) mixer.timeScale = 1;
                startMovementSound();
                startBGM();
            }
        }
        refreshHUD(state, true);
    });

    baseToggle.addEventListener('click', () => {
        basePanel.hidden = !basePanel.hidden;
        baseToggle.setAttribute('aria-expanded', String(!basePanel.hidden));
        if (!basePanel.hidden) {
            flushPendingSave();
            skinPanel.hidden = true;
            skinToggle.setAttribute('aria-expanded', 'false');
            const wasPausedByStore = state.storePausedGame || hideHonorPanel(state);
            if (!storePanel.hidden) {
                storePanel.hidden = true;
                storeToggle.setAttribute('aria-expanded', 'false');
                state.storePausedGame = false;
            }
            if (state.gameState === 'running') {
                state.basePausedGame = true;
                state.gameState = 'paused';
                if (mixer) mixer.timeScale = 0;
                stopMovementSound();
                stopBGM();
            } else if (state.gameState === 'paused' && wasPausedByStore) {
                state.basePausedGame = true;
            }
        } else if (state.basePausedGame) {
            state.basePausedGame = false;
            if (!state.manualPaused) {
                state.gameState = 'running';
                if (mixer) mixer.timeScale = 1;
                startMovementSound();
                startBGM();
            }
        }
        refreshHUD(state, true);
    });

    const skinUploadInput = document.getElementById('skinUpload');
    const skinStatus = document.getElementById('skin-status');
    skinUploadInput.addEventListener('change', (event) => {
        const file = event.target.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            skinStatus.textContent = '檔案格式不支援，請選擇 PNG 或 JPG。';
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.src = e.target.result;
            img.onload = () => {
                const texture = new THREE.CanvasTexture(img);
                texture.flipY = false;
                if (characterMeshNode) {
                    for (const mesh of characterMeshes) {
                        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                        for (const material of materials) {
                            material.map = texture;
                            material.needsUpdate = true;
                        }
                    }
                    skinStatus.textContent = `已套用：${file.name}`;
                } else {
                    skinStatus.textContent = '角色尚未載入完成，請稍後再試。';
                }
            };
            img.onerror = () => { skinStatus.textContent = '圖片讀取失敗，請換一張圖片。'; };
        };
        reader.onerror = () => { skinStatus.textContent = '無法讀取此檔案，請重新選擇。'; };
        reader.readAsDataURL(file);
    });
}