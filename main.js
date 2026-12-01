import * as THREE from 'three';
import {
    BASE_FOV,
    LANE_SPACING,
    RUN_SPEED,
    MAX_RUN_SPEED,
    RUN_ACCELERATION,
    TRAIN_ROOF_HEIGHT,
    DEATH_DURATION,
    INTRO_PAN_DURATION,
    COMBO_WINDOW,
    CAMERA_FOLLOW,
    TRICKS,
    GRIND_TRICKS,
    GRIND_QTE
} from './config.js';

const MANUAL_WINDOW = 0.4;
const PURSUER_GAME_SCALE = 0.72;
import { savedData, saveProgress, scheduleSave, flushPendingSave } from './storage.js';
import {
    ensureAudioContext,
    playJumpSound,
    playStuntSound,
    playNearMissSound,
    playLandSound,
    playRoarSound,
    playSlideSound,
    playCollisionSound,
    playDeathSound,
    playCoinSound,
    startMovementSound,
    updateMovementSound,
    stopMovementSound,
    startBGM,
    updateBGMTempo,
    stopBGM,
    playPowerupPickupSound,
    playPowerupUseSound,
    playGrindTick,
    playGrindStartSound,
    playBoostSound,
    playBankSound,
    playBailSound,
    playTone
} from './audio.js';
import { initComicRenderer, resizeComicRenderer, renderFrame, setComicEnabled, isComicEnabled } from './comic.js';
import {
    showQTE,
    updateQTE,
    flashQTE,
    hideQTE,
    markRing,
    showClash,
    updateClash,
    finishClash,
    hideClash,
    updateDebuffs,
    showQteWarning,
    hideQteWarning,
    updateComboBalloon,
    bankComboBalloon,
    bailComboBalloon,
    hideComboBalloon,
    setIntroBubble,
    placeIntroBubble,
    hideIntroBubbles,
    flashIntroTransition,
    initTouchControls
} from './stunt-ui.js';
import {
    createRunStats,
    bumpLifetimeStat,
    checkAchievements,
    recordRunBests,
    submitScore,
    rollMysteryReward
} from './progression.js';
import {
    showMysteryReveal,
    hideMysteryReveal,
    showAchievementBanner,
    showResults,
    hideResults,
    initHonorPanel,
    setHonorPanelOpen,
    isHonorPanelOpen,
    renderHonorPanel
} from './results.js';
import { initParticles, spawnBurst, spawnParticle, updateParticles, clearParticles } from './particles.js';
import {
    scene,
    camera,
    renderer,
    dirLight,
    resetSceneRotation,
    updateSceneRotation,
    recycleTrackSegments,
    triggerCameraShake,
    clearCameraShakes,
    getCameraShakeOffset,
    curveUniforms,
    getActiveSceneId
} from './scene.js';
import {
    playerRoot,
    pursuerRoot,
    blobShadow,
    characterModel,
    mixer,
    pursuerMixer,
    actions,
    activeAction,
    setAction,
    setPursuerOpacity,
    initPlayerModels,
    updatePowerupVisuals,
    updateCharacterPose,
    animatePursuer,
    poseImpulse,
    getPursuerReach,
    CHARACTER_PIVOT,
    MONSTER_HEIGHT,
    isRidingBoard
} from './player.js';
import {
    worldEntities,
    clearWorldEntities,
    createJetpackCoinPath,
    updateWorldEntities,
    resetWorldGenerator,
    setEnemySpawner,
    smashEntity
} from './world.js';
import {
    initCombat,
    resetCombat,
    spawnGapEnemies,
    requestAttack,
    getAttackPose,
    updateCombat,
    isFrenzy,
    isBossActive,
    getBossAnim,
    abortBoss,
    rollPerkChoices,
    applyPerk,
    getCombatSnapshot,
    combatTimeScale,
    iaiPress,
    iaiRelease,
    isIaiActive,
    hurtPlayer,
    clashInput,
    isClashActive,
    bossQteResult
} from './combat.js';
import { initCombatFX, combatFX, updateCombatFX, getCameraFX, setCinemaBars, resetCombatFX, showDeathStamp } from './combat-fx.js';
import {
    updateCombatHUD,
    showPerkChoice,
    pickPerkByIndex,
    isPerkOverlayOpen,
    hidePerkChoice,
    showBossWarning,
    setBossBar,
    updateBossBar,
    flashHurt,
    setFrenzyScreen,
    initAttackButton
} from './combat-ui.js';
import { playLevelUpSound, playCombatSound, preloadSamples } from './audio.js';
import { initMusic } from './music.js';
import { initVolumeUI } from './volume.js';
import {
    initUI,
    refreshHUD,
    updateComboHUD,
    spawnFloatingText,
    clearFloatingTexts,
    showToast,
    setMuted,
    setManualPause,
    updatePauseUI,
    closeAuxiliaryPanels,
    progressMission,
    renderCollection,
    clearStoreStatus
} from './ui.js';

const gameOverlay = document.getElementById('game-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const deathVignette = document.getElementById('death-vignette');
const overlayTitle = document.getElementById('overlay-title');
const overlayDetail = document.getElementById('overlay-detail');
const startButton = document.getElementById('start-button');
const restartButton = document.getElementById('restart-button');
const speedLines = document.getElementById('speed-lines');

const state = {
    gameState: 'ready',
    movementState: 'running',
    movementStateEndsAt: 0,
    jumpInProgress: false,
    jumpStartedAt: 0,
    jumpDuration: 1,
    currentJumpPeak: 2.5,
    jumpHeight: 0,
    stuntInProgress: false,
    stuntStartedAt: 0,
    stuntDuration: 0.52,
    stuntAngle: 0,
    slowMoTimer: 0,
    playerElevation: 0,
    trainRoof: null,
    currentLane: 0,
    characterX: 0,
    cameraBank: 0,
    elapsedGameTime: 0,
    distanceTravelled: 0,
    score: 0,
    comboBonusScore: 0,
    comboCount: 0,
    comboMultiplier: 1,
    comboTimer: 0,
    runCoins: 0,
    missionDistanceRecorded: 0,
    wallHitWindowEndsAt: 0,
    chaseActive: false,
    chaseElapsed: 0,
    chaseGap: 9,
    pursuerOpacity: 1,
    deathElapsed: 0,
    deathReason: '',
    deathStartGap: 9,
    introPursuitElapsed: 0,
    introCamElapsed: INTRO_PAN_DURATION,
    activePowerups: { jetpack: 0, shoes: 0, magnet: 0, surfboard: 0 },
    boardCharges: 0,
    jetpackPhase: 'inactive',
    jetpackPhaseTime: 0,
    nextSectionIndex: 0,
    lastSectionPatternIndex: -1,
    storePausedGame: false,
    basePausedGame: false,
    honorPausedGame: false,
    manualPaused: false,
    spawnCursor: 0,
    rowHistory: [],
    lastOpenLane: 1,
    rowsSpawned: 0,
    runStats: createRunStats(),
    runAchievements: [],
    achievementCheckTimer: 0,
    // Denshattack 式系統
    chainPot: 0,
    trickAxis: 'x',
    trickEndsAt: 0,
    lastTrickId: '',
    jumpTricks: 0,
    manualWindowEndsAt: 0,
    grindRail: null,
    grindTickTimer: 0,
    boostTimer: 0,
    dragTimer: 0,
    chainTricks: [],
    qte: null,
    qteNextAt: 0,
    grindWobbles: 0,
    introTime: 0,
    introPhase: '',
    introYaw: 0,
    introFlip: 0
};

initParticles(scene);
initPlayerModels(state);

// ── 肉鴿砍殺：戰鬥系統接線 ──
function openPerkChoice() {
    const combat = state.combat;
    if (!combat || combat.pendingLevelUps <= 0 || isPerkOverlayOpen() || state.gameState !== 'running') return;
    state.perkPaused = true;
    state.gameState = 'paused';
    if (mixer) mixer.timeScale = 0;
    playLevelUpSound();
    showPerkChoice(rollPerkChoices(state), (perkId) => {
        applyPerk(state, perkId);
        hidePerkChoice();
        state.perkPaused = false;
        state.gameState = 'running';
        if (mixer) mixer.timeScale = 1;
        combat.invulnUntil = Math.max(combat.invulnUntil, state.elapsedGameTime + 1.0);
        if (combat.pendingLevelUps > 0) window.setTimeout(openPerkChoice, 260);
    });
}

initCombat({
    addChain: (points, { action = false, name = null, extraMultiplier = 0 } = {}) => {
        const earned = addChain(points, { action, name });
        if (extraMultiplier) state.comboMultiplier = Math.min(99, state.comboMultiplier + extraMultiplier);
        return earned;
    },
    popup: (text, variant, position) => spawnFloatingText(
        position || new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.2, playerRoot.position.z),
        text,
        variant
    ),
    addCoins: (amount) => {
        state.runCoins += amount;
        savedData.coins += amount;
        savedData.stats.totalCoins = (savedData.stats.totalCoins || 0) + amount;
        scheduleSave();
    },
    requestLevelUp: () => window.setTimeout(openPerkChoice, 380),
    frenzyChanged: (active) => setFrenzyScreen(active),
    hurtFlash: () => {
        flashHurt();
        triggerCameraShake(0.22, 0.25);
    },
    die: (reason) => endGame(reason),
    bossWarning: (index, name) => {
        showBossWarning(index, name);
        stopPursuitForBoss();
    },
    bossBar: (visible, boss, index) => {
        setBossBar(visible, index, boss?.name);
        setCinemaBars(visible);
    },
    sound: (kind) => playCombatSound(kind),
    qteWarning: (title, desc, seconds) => showQteWarning(title, desc, seconds),
    qteWarningHide: () => hideQteWarning(),
    startBossQte: (type, name) => {
        hideQteWarning();
        if (state.qte) { state.qte = null; hideQTE(); }
        startQTE({ context: 'boss', type, name });
    },
    fx: (kind, position, strength) => combatFX(kind, position, strength),
    bossBarUpdate: (ratio) => updateBossBar(ratio),
    toast: (message) => showToast(message)
});
setEnemySpawner(spawnGapEnemies);
initMusic();
initVolumeUI();
initCombatFX(camera);
window.__runner = { state }; // 除錯用
resetCombat(state);

function stopPursuitForBoss() {
    // Boss 戰期間由死神騎士親自出馬：原本的追逐者暫時退場
    state.chaseActive = false;
}

// ── Denshattack／滑板遊戲式「連鎖彩池」：分數先累積在彩池，連鎖結束時 × 倍率入帳；中途失誤則全部歸零 ──
function addChain(basePoints, { action = false, name = null } = {}) {
    state.comboCount++;
    if (name) state.chainTricks.push(name);
    if (action) state.comboMultiplier = Math.min(99, state.comboMultiplier + 1);
    state.chainPot += basePoints;
    state.comboTimer = COMBO_WINDOW;
    state.runStats.maxCombo = Math.max(state.runStats.maxCombo, state.comboCount);
    state.runStats.maxChainMult = Math.max(state.runStats.maxChainMult, state.comboMultiplier);
    updateComboHUD(state, true);
    updateComboBalloon(state.chainTricks, state.chainPot, state.comboMultiplier);
    return basePoints;
}

function resetChain() {
    state.chainPot = 0;
    state.comboCount = 0;
    state.comboMultiplier = 1;
    state.comboTimer = 0;
    state.lastTrickId = '';
    state.chainTricks = [];
    updateComboHUD(state);
    updateComboBalloon(state.chainTricks, 0, 1);
}

function comicPopup(text, variant = 'comic', height = 2.1) {
    spawnFloatingText(
        new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + height, playerRoot.position.z),
        text,
        variant
    );
}

function bankChain() {
    if (state.chainPot > 0) {
        const earned = Math.round(state.chainPot * state.comboMultiplier);
        state.comboBonusScore += earned;
        state.runStats.bestBank = Math.max(state.runStats.bestBank, earned);
        if (state.chainTricks.length) {
            bankComboBalloon(state.chainTricks, earned);
            playBankSound(earned >= 2000);
        }
    }
    resetChain();
}

function bailChain(label = 'BAIL!') {
    const lost = state.chainPot > 0 ? Math.round(state.chainPot * state.comboMultiplier) : 0;
    if (state.chainTricks.length || lost > 0 || label !== 'BAIL!') {
        bailComboBalloon(label, state.chainTricks, lost);
        playBailSound();
    }
    resetChain();
}

function stumble(message, damage = 1) {
    playCollisionSound();
    triggerCameraShake(0.28, 0.35);
    state.dragTimer = Math.max(state.dragTimer, 0.8);
    hurtPlayer(state, damage, message || '撞傷倒地');
}

// ── 空中特技 ──
function performTrick(id) {
    if (state.gameState !== 'running' || state.jetpackPhase !== 'inactive' || !state.jumpInProgress) return;
    if (state.stuntInProgress) return;
    const trick = TRICKS[id];
    if (!trick) return;
    const jumpProgress = (state.elapsedGameTime - state.jumpStartedAt) / state.jumpDuration;
    if (jumpProgress < 0.05 || jumpProgress > 0.93) return;
    state.stuntInProgress = true;
    state.stuntStartedAt = state.elapsedGameTime;
    state.stuntDuration = trick.duration;
    state.stuntAngle = 0;
    state.trickAxis = trick.axis;
    state.trickEndsAt = state.elapsedGameTime + trick.duration;
    state.jumpDuration = Math.min(state.jumpDuration + 0.14, 1.55);
    state.movementStateEndsAt = Math.max(state.movementStateEndsAt, state.jumpStartedAt + state.jumpDuration);
    const repeated = state.lastTrickId === id;
    state.lastTrickId = id;
    state.jumpTricks++;
    const points = repeated ? Math.round(trick.points / 2) : trick.points;
    addChain(points, { action: !repeated, name: trick.name });
    state.runStats.stunts++;
    bumpLifetimeStat('totalStunts');
    playStuntSound();
    spawnBurst(playerRoot.position.x, playerRoot.position.y + 1.0, playerRoot.position.z, [0x7ef9ff, 0xffe066, 0xff4fa3], 16, 4.2, 0.9, 0.42, 2);
    if (repeated) comicPopup('SAME TRICK… ½', 'landed', 1.9);
}

function checkTrickLanding() {
    // 特技還沒轉完就著地 → 摔車，連鎖彩池歸零
    if (state.trickEndsAt > state.elapsedGameTime + 0.06) {
        state.trickEndsAt = 0;
        state.stuntInProgress = false;
        state.stuntAngle = 0;
        state.jumpTricks = 0;
        bailChain('BAIL!');
        stumble('特技沒轉完就落地！摔車了！');
        return false;
    }
    if (state.jumpTricks > 0) {
        comicPopup(state.jumpTricks > 1 ? `CLEAN LANDING ×${state.jumpTricks}` : 'CLEAN!', 'landed', 1.6);
        state.manualWindowEndsAt = state.elapsedGameTime + MANUAL_WINDOW;
    }
    state.jumpTricks = 0;
    return true;
}

// ── 特技桿 QTE（滑板指法判定） ──
function pickGrindTrick() {
    const difficulty = THREE.MathUtils.clamp(state.distanceTravelled / 2400, 0, 1);
    const maxLevel = difficulty > 0.55 ? 2 : difficulty > 0.18 ? 1 : 0;
    const pool = GRIND_TRICKS.filter(trick => trick.level <= maxLevel);
    let trick = pool[Math.floor(Math.random() * pool.length)];
    if (state.qteLastName === trick.name && pool.length > 1) trick = pool[(pool.indexOf(trick) + 1) % pool.length];
    state.qteLastName = trick.name;
    return trick;
}

// ── 特技桿 QTE：圓環節奏／技能檢定（Dead by Daylight 式）／連打；判定中進入子彈時間（以真實時間計時） ──
const RING_WINDOWS = { perfect: 0.07, great: 0.15, good: 0.24 };
const RING_POINTS = { perfect: 1.5, great: 1.2, good: 1.0, miss: 0 };
const RING_KEYS = ['J', 'K', 'L'];
const QTE_TYPES = ['rings', 'skill', 'mash'];
const DEBUFFS = {
    seal: { name: '封刀', icon: '🔒', duration: 4, hint: '封刀！4 秒內無法揮刀' },
    confuse: { name: '混亂', icon: '🌀', duration: 4, hint: '混亂！4 秒內左右顛倒' },
    fragile: { name: '破綻', icon: '💔', duration: 6, hint: '破綻！6 秒內受到的傷害加倍' }
};

function pickQteType() {
    const options = QTE_TYPES.filter((type) => type !== state.qteLastType);
    const type = options[Math.floor(Math.random() * options.length)];
    state.qteLastType = type;
    return type;
}

function startQTE(opts = {}) {
    const context = opts.context || 'rail';
    const rail = state.grindRail;
    if (context === 'rail' && !rail) return;
    const trick = context === 'boss'
        ? { name: opts.name || '迎撃', seq: new Array(opts.type === 'rings' ? 4 : 3).fill('x'), points: 260 }
        : pickGrindTrick();
    const type = opts.type || pickQteType();
    const difficulty = THREE.MathUtils.clamp(state.distanceTravelled / 2400, 0, 1);
    const clock = state.qteClock;
    const qte = { type, trick, index: 0, startedAt: state.elapsedGameTime, difficulty, context };
    let totalReal;
    if (type === 'rings') {
        qte.lead = THREE.MathUtils.lerp(GRIND_QTE.leadEasy, GRIND_QTE.leadHard, difficulty);
        const spacing = THREE.MathUtils.lerp(GRIND_QTE.spacingEasy, GRIND_QTE.spacingHard, difficulty);
        qte.rings = trick.seq.map((_, i) => ({ key: RING_KEYS[Math.floor(Math.random() * RING_KEYS.length)], hitAt: clock + qte.lead + spacing * i, grade: null }));
        totalReal = qte.lead + spacing * (trick.seq.length - 1) + RING_WINDOWS.good + 0.1;
    } else if (type === 'skill') {
        // 技能檢定：指針順時針轉一圈，進入白色區域時按下；金色窄區＝極
        const count = THREE.MathUtils.clamp(trick.seq.length - 1, 1, 3);
        const speed = THREE.MathUtils.lerp(GRIND_QTE.skillSpeedEasy, GRIND_QTE.skillSpeedHard, difficulty);
        const width = THREE.MathUtils.lerp(0.95, 0.62, difficulty);
        qte.checks = Array.from({ length: count }, () => {
            const start = 1.4 + Math.random() * (Math.PI * 2 - 1.4 - width - 0.3);
            return { start, end: start + width, greatWidth: 0.2, speed, startAt: Infinity, angle: 0, grade: null };
        });
        qte.checks[0].startAt = clock + 0.55;
        totalReal = count * (Math.PI * 2 / speed + 0.4) + 0.6;
        playTone(1760, 0.12, { type: 'sine', volume: 0.06 });
    } else {
        // 連打：在時限內把平衡條推滿（放著不按會慢慢掉回去）
        qte.duration = THREE.MathUtils.lerp(1.9, 1.5, difficulty);
        qte.step = 1 / THREE.MathUtils.lerp(9, 13, difficulty);
        qte.power = 0.15;
        qte.bump = 0;
        qte.startAt = clock + 0.25;
        totalReal = qte.duration + 0.35;
    }
    // 剩餘的桿子長度不夠完成這一題就不出題（子彈時間中前進得比較慢）
    const railEnd = rail ? rail.worldDistance + rail.length / 2 : Infinity;
    const timeLeftOnRail = (railEnd - state.distanceTravelled) / Math.max(getRunSpeed(), 1);
    if (context === 'rail' && timeLeftOnRail < totalReal * GRIND_QTE.bulletTime * 1.1) {
        state.qteNextAt = Infinity;
        return;
    }
    state.qte = qte;
    showQTE(trick, qte, context === 'boss' ? 0 : state.grindWobbles, GRIND_QTE.maxWobbles);
    if (!state.qteFxOn) {
        state.qteFxOn = true;
        combatFX('qteStart');
    }
    if (type !== 'skill') playTone(660, 0.18, { endFrequency: 330, type: 'sine', volume: 0.06 });
}

function judgeStep(grade) {
    const qte = state.qte;
    const item = qte.type === 'rings' ? qte.rings[qte.index] : qte.checks[qte.index];
    item.grade = grade;
    markRing(qte.index, grade);
    if (grade === 'miss') {
        playTone(200, 0.16, { endFrequency: 110, type: 'sawtooth', volume: 0.06 });
    } else {
        const base = { perfect: 1320, great: 990, good: 784 }[grade];
        playTone(base + qte.index * 60, 0.09, { type: 'triangle', volume: 0.07 });
        if (grade === 'perfect') playTone(base * 1.5, 0.12, { type: 'sine', volume: 0.04 });
        spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.3, playerRoot.position.z, grade === 'perfect' ? [0xffffff, 0xff4d6d, 0xffd6e0] : [0xffffff, 0x9fe8ff], grade === 'perfect' ? 12 : 6, 3, 0.6, 0.3, 2);
    }
    qte.index++;
    const list = qte.type === 'rings' ? qte.rings : qte.checks;
    if (grade === 'miss') {
        failQTE('miss');
        return;
    }
    if (qte.index >= list.length) {
        finishQTE(list.map((x) => x.grade));
    } else if (qte.type === 'skill') {
        qte.checks[qte.index].startAt = state.qteClock + 0.45;
        playTone(1760, 0.1, { type: 'sine', volume: 0.05 });
    }
}

/** 特技桿 QTE 的按鍵；回傳 true 表示這個按鍵被 QTE 吃掉 */
function railQteKey(key) {
    const qte = state.qte;
    if (!qte) return false;
    const clock = state.qteClock;
    const action = key === 'tap' || key === ' ' || key === 'j' || key === 'k' || key === 'l';
    if (!action) return false;
    if (qte.type === 'rings') {
        const ring = qte.rings[qte.index];
        if (!ring) return true;
        const dt = clock - ring.hitAt;
        if (dt < -0.42) return true; // 太早按：當作沒按，避免誤觸
        if (key === ' ') return false; // 空白鍵＝跳躍（會離開橫桿）
        if (key !== 'tap' && key.toUpperCase() !== ring.key) {
            judgeStep('miss');
            return true;
        }
        const abs = Math.abs(dt);
        judgeStep(abs <= RING_WINDOWS.perfect ? 'perfect' : abs <= RING_WINDOWS.great ? 'great' : abs <= RING_WINDOWS.good ? 'good' : 'miss');
        return true;
    }
    if (qte.type === 'skill') {
        const check = qte.checks[qte.index];
        if (!check || clock < check.startAt) return true;
        const a = check.angle;
        judgeStep(a >= check.start && a <= check.start + check.greatWidth ? 'perfect' : a >= check.start && a <= check.end ? 'good' : 'miss');
        return true;
    }
    if (clock >= qte.startAt) {
        qte.power += qte.step;
        qte.bump = 0.08;
        playTone(520 + qte.power * 600, 0.04, { type: 'square', volume: 0.035 });
    }
    return true;
}

function finishQTE(grades) {
    const qte = state.qte;
    if (!qte) return;
    state.qte = null;
    state.qteNextAt = state.elapsedGameTime + GRIND_QTE.gapBetween;
    state.qteEndedAt = state.elapsedGameTime;
    if (qte.context === 'boss') bossQteResult(state, true);
    const perfect = grades.every((g) => g === 'perfect');
    const mult = grades.reduce((sum, g) => sum + RING_POINTS[g], 0) / grades.length;
    const points = Math.round(qte.trick.points * mult);
    state.grindTrickUntil = state.elapsedGameTime + 0.45;
    state.runStats.grindTricks++;
    addChain(points, { action: true, name: perfect ? `極 ${qte.trick.name}` : qte.trick.name });
    flashQTE(perfect ? 'perfect' : 'success');
    playStuntSound();
    if (perfect) {
        playTone(1046, 0.18, { endFrequency: 1568, type: 'triangle', volume: 0.07 });
        combatFX('qtePerfect');
    }
    spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.2, playerRoot.position.z, [0xffffff, 0xff8fab, 0xffd6e0], 18, 4, 0.8, 0.4, 2);
    triggerCameraShake(0.06, 0.12);
    window.setTimeout(() => { if (!state.qte) hideQTE(); }, 420);
}

/** QTE 失敗：失衡＋隨機減益；reason = 'miss'（失手／逾時）或 'leave'（中途離開橫桿） */
function failQTE(reason) {
    const qte = state.qte;
    if (!qte) return;
    state.qte = null;
    state.qteNextAt = state.elapsedGameTime + GRIND_QTE.gapBetween + 0.3;
    state.qteEndedAt = state.elapsedGameTime;
    const ids = Object.keys(DEBUFFS);
    const debuff = ids[Math.floor(Math.random() * ids.length)];
    applyDebuff(debuff);
    flashQTE('fail', reason === 'leave' ? `中途離開橫桿！${DEBUFFS[debuff].hint}` : DEBUFFS[debuff].hint);
    playTone(240, 0.22, { endFrequency: 120, type: 'sawtooth', volume: 0.07 });
    bailChain('BAIL!');
    window.setTimeout(() => { if (!state.qte) hideQTE(); }, 900);
    if (qte.context === 'boss') {
        bossQteResult(state, false);
        return;
    }
    if (reason === 'leave') return;
    state.grindWobbles++;
    if (state.grindWobbles >= GRIND_QTE.maxWobbles) {
        const rail = state.grindRail;
        if (rail) rail.noRemount = true;
        state.grindRail = null;
        state.qteNextAt = Infinity;
        stumble('失去平衡，從特技桿摔下來了！');
    } else {
        comicPopup('WOBBLE!', 'bail', 1.9);
        triggerCameraShake(0.1, 0.2);
    }
}

function applyDebuff(id) {
    const def = DEBUFFS[id];
    state.debuffs = state.debuffs || {};
    state.debuffs[id] = Math.max(state.debuffs[id] || 0, state.elapsedGameTime) + def.duration;
    comicPopup(`${def.icon} ${def.hint}`, 'bail', 2.4);
    playTone(150, 0.4, { endFrequency: 80, type: 'square', volume: 0.05 });
}

function hasDebuff(id) {
    return (state.debuffs?.[id] || 0) > state.elapsedGameTime;
}

function sealedAttack() {
    if (!hasDebuff('seal')) return false;
    if (state.elapsedGameTime - (state.sealHintAt || -9) > 0.8) {
        state.sealHintAt = state.elapsedGameTime;
        comicPopup('🔒 封刀中…', 'hint', 2.2);
    }
    return true;
}

function refreshDebuffUI() {
    const list = [];
    if (state.gameState === 'running' || state.gameState === 'paused') {
        for (const [id, until] of Object.entries(state.debuffs || {})) {
            const left = until - state.elapsedGameTime;
            if (left > 0) list.push({ id, left, ...DEBUFFS[id] });
        }
    }
    updateDebuffs(list);
}

function updateGrindQTE() {
    const qte = state.qte;
    if (qte?.context === 'boss' && !isBossActive(state)) {
        state.qte = null;
        hideQTE();
        return;
    }
    if (!state.grindRail && qte?.context !== 'boss') {
        if (qte) failQTE('leave');
        return;
    }
    if (qte) {
        const clock = state.qteClock;
        if (qte.type === 'rings') {
            // 錯過判定窗：自動算失手
            if (qte.index < qte.rings.length && clock > qte.rings[qte.index].hitAt + RING_WINDOWS.good) judgeStep('miss');
        } else if (qte.type === 'skill') {
            const check = qte.checks[qte.index];
            if (check && clock >= check.startAt) {
                check.angle = (clock - check.startAt) * check.speed;
                if (check.angle > check.end + 0.06) judgeStep('miss');
            }
        } else if (clock >= qte.startAt) {
            const dt = Math.min(0.1, clock - (qte.lastClock ?? clock));
            qte.lastClock = clock;
            qte.power = Math.max(0, qte.power - (0.16 + qte.difficulty * 0.18) * dt);
            qte.bump = Math.max(0, qte.bump - dt);
            if (qte.power >= 1) {
                finishQTE([clock - qte.startAt < qte.duration * 0.65 ? 'perfect' : 'great']);
            } else if (clock > qte.startAt + qte.duration) {
                failQTE('miss');
            }
        }
        if (state.qte) updateQTE(state.qte, clock);
    } else if (state.grindRail && state.elapsedGameTime >= state.qteNextAt) {
        startQTE();
    }
}

function endGrindSession() {
    if (state.qte?.context === 'boss') return;
    if (state.qte) failQTE('leave');
    state.qte = null;
    state.qteNextAt = Infinity;
    window.setTimeout(() => { if (!state.grindRail) hideQTE(); }, 380);
}

function getRunSpeed() {
    let speedBoost = state.activePowerups.surfboard > 0 ? 1.45 : 1;
    if (state.boostTimer > 0) speedBoost *= 1.3;
    if (state.dragTimer > 0) speedBoost *= 0.82;
    if (isFrenzy(state)) speedBoost *= 1.2;
    return Math.min(MAX_RUN_SPEED, RUN_SPEED + state.elapsedGameTime * RUN_ACCELERATION) * speedBoost;
}

function startPursuit(initialGap = 8) {
    if (isBossActive(state)) return;
    if (state.chaseActive) {
        state.chaseElapsed = 0;
        state.chaseGap = Math.min(state.chaseGap, initialGap);
        return;
    }
    state.chaseActive = true;
    state.chaseElapsed = 0;
    state.chaseGap = initialGap;
    state.pursuerOpacity = 1;
    pursuerRoot.visible = true;
    setPursuerOpacity(1);
}

function startJetpack() {
    state.activePowerups.jetpack = 7 + savedData.upgrades.jetpack * 2;
    createJetpackCoinPath(
        state.distanceTravelled + Math.max(8, getRunSpeed() * 0.6),
        Math.ceil(getRunSpeed() * state.activePowerups.jetpack / 2.8)
    );
    state.jetpackPhase = 'takeoff';
    state.jetpackPhaseTime = 0;
    state.movementState = 'running';
    state.movementStateEndsAt = 0;
    state.jumpInProgress = false;
    state.stuntInProgress = false;
    state.stuntAngle = 0;
    spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.9, playerRoot.position.z + 0.3, [0xff793e, 0x7ef9ff], 14, 4, 1, 0.45, 2);
    if (actions['jumping']) setAction('jumping');
}

function grantPowerupEffect(type, isPickup) {
    if (type === 'jetpack') startJetpack();
    if (type === 'shoes') {
        state.activePowerups.shoes = 12 + savedData.upgrades.shoes * 3;
        spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.3, playerRoot.position.z, [0x3be8b0, 0xffe066], 12, 3.6, 0.95, 0.45, 4);
    }
    if (type === 'board') {
        state.boardCharges++;
        spawnBurst(playerRoot.position.x, playerRoot.position.y + 1.0, playerRoot.position.z, [0x9b72ff, 0x73f7ff], 14, 3.8, 1, 0.45, 0);
    }
    if (type === 'magnet') {
        state.activePowerups.magnet = 10;
        spawnBurst(playerRoot.position.x, playerRoot.position.y + 2.2, playerRoot.position.z, [0xff4b6e, 0xffd6e0], 12, 3.4, 0.9, 0.45, 0);
    }
    if (type === 'surfboard') {
        state.activePowerups.surfboard = 8;
        spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.25, playerRoot.position.z, [0x35b9ff, 0xffffff], 14, 4.2, 1, 0.45, 2);
    }

    if (isPickup) playPowerupPickupSound();
    playPowerupUseSound(type);
    progressMission('powerups', 1);

    const labels = {
        jetpack: isPickup ? '撿到噴射背包！' : '噴射背包啟動！',
        shoes: isPickup ? '撿到彈跳鞋！' : '彈跳鞋啟動！',
        board: isPickup ? '撿到免死盾牌！' : '免死盾牌已裝備！',
        magnet: isPickup ? '撿到磁鐵！' : '磁鐵啟動！金幣正在被吸引。',
        surfboard: isPickup ? '撿到衝浪滑板！' : '衝浪滑板啟動！高速衝刺！'
    };
    spawnFloatingText(
        new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 1.8, playerRoot.position.z),
        labels[type].replace('！', ''),
        'powerup'
    );
    showToast(labels[type]);
}

function activateInventoryItem(item) {
    if (state.gameState !== 'running' || savedData.inventory[item] < 1) return;
    savedData.inventory[item]--;
    if (!saveProgress()) {
        savedData.inventory[item]++;
        refreshHUD(state);
        return;
    }
    grantPowerupEffect(item, false);
    clearStoreStatus();
    refreshHUD(state, true);
}

function startGame({ toTitle = false } = {}) {
    ensureAudioContext();
    hideQteWarning();
    stopMovementSound();
    stopBGM();
    clearParticles();
    clearFloatingTexts();
    clearCameraShakes();
    clearWorldEntities();
    resetSceneRotation();

    state.currentLane = 0;
    state.characterX = 0;
    state.cameraBank = 0;
    state.deathCamFrom = null;
    state.debuffs = {};
    state.qteLastType = '';
    hideClash();
    state.distanceTravelled = 0;
    state.score = 0;
    state.comboBonusScore = 0;
    state.comboCount = 0;
    state.comboMultiplier = 1;
    state.comboTimer = 0;
    state.runCoins = 0;
    state.missionDistanceRecorded = 0;
    state.elapsedGameTime = 0;
    state.nextSectionIndex = 0;
    state.lastSectionPatternIndex = -1;
    resetWorldGenerator(state);
    state.runStats = createRunStats();
    resetCombat(state);
    hidePerkChoice();
    setFrenzyScreen(false);
    setBossBar(false);
    resetCombatFX();
    state.perkPaused = false;
    state.chainPot = 0;
    state.trickAxis = 'x';
    state.trickEndsAt = 0;
    state.lastTrickId = '';
    state.jumpTricks = 0;
    state.manualWindowEndsAt = 0;
    state.grindRail = null;
    state.grindTickTimer = 0;
    state.boostTimer = 0;
    state.dragTimer = 0;
    state.chainTricks = [];
    state.qte = null;
    state.qteNextAt = Infinity;
    state.grindWobbles = 0;
    state.introYaw = 0;
    state.introFlip = 0;
    curveUniforms.bend.value = 0;
    hideQTE();
    hideComboBalloon();
    hideIntroBubbles();
    document.getElementById('title-screen').hidden = true;
    document.body.classList.remove('is-title');
    state.runAchievements = [];
    state.achievementCheckTimer = 0;
    state.jumpHeight = 0;
    state.jumpInProgress = false;
    state.stuntInProgress = false;
    state.stuntAngle = 0;
    state.slowMoTimer = 0;
    state.currentJumpPeak = 2.5;
    state.playerElevation = 0;
    state.trainRoof = null;
    state.chaseActive = false;
    state.chaseElapsed = 0;
    state.chaseGap = 5.2;
    state.pursuerOpacity = 1;
    state.deathElapsed = 0;
    state.deathReason = '';
    state.deathStartGap = 9;
    state.introPursuitElapsed = 0;
    state.introCamElapsed = 0;
    state.wallHitWindowEndsAt = 0;
    state.jumpStartedAt = 0;
    state.activePowerups = { jetpack: 0, shoes: 0, magnet: 0, surfboard: 0 };
    state.jetpackPhase = 'inactive';
    state.jetpackPhaseTime = 0;
    state.boardCharges = 0;
    state.storePausedGame = false;
    state.basePausedGame = false;
    state.honorPausedGame = false;
    state.manualPaused = false;
    hideResults();
    hideMysteryReveal();
    setHonorPanelOpen(false);

    pursuerRoot.visible = false;
    pursuerRoot.scale.setScalar(1);
    if (pursuerMixer) pursuerMixer.timeScale = 1;
    state.introPhase = '';
    deathVignette.style.opacity = '0';
    playerRoot.rotation.set(0, 0, 0);
    if (characterModel) {
        characterModel.rotation.set(0, Math.PI, 0);
        characterModel.position.y = CHARACTER_PIVOT;
    }

    closeAuxiliaryPanels(state);
    playerRoot.position.set(0, 0, 0);
    blobShadow.position.set(0, 0.03, 0);
    blobShadow.scale.set(1, 1, 1);

    camera.fov = BASE_FOV;
    camera.updateProjectionMatrix();
    camera.position.set(2.5, 2.35, -5.0);
    camera.lookAt(0, 1.35, 1.5);
    speedLines.classList.remove('active');

    if (toTitle) {
        // 回到主畫面：重設完畢後停在開場動畫（玩家挑釁死神騎士）
        if (mixer) mixer.timeScale = 1;
        state.gameState = 'ready';
        state.movementState = 'running';
        state.introTime = 0;
        state.introPhase = '';
        state.introCamElapsed = INTRO_PAN_DURATION;
        pursuerRoot.visible = true;
        setPursuerOpacity(1);
        gameOverlay.classList.remove('result-overlay');
        gameOverlay.hidden = true;
        pauseOverlay.hidden = true;
        document.getElementById('title-screen').hidden = false;
        document.body.classList.add('is-title');
        startButton.hidden = true;
        restartButton.hidden = true;
        document.getElementById('result-honor-button').hidden = true;
        document.getElementById('result-title-button').hidden = true;
        resetCombatFX();
        setBossBar(false);
        setCinemaBars(false);
        updatePauseUI(state);
        updateComboHUD(state);
        refreshHUD(state, true);
        return;
    }

    if (mixer) mixer.timeScale = 1;
    state.gameState = 'running';
    state.movementState = 'running';

    playRoarSound();
    preloadSamples();
    // 開場的死神騎士不再追趕：化成黑煙消失，之後以 Boss 身分在前方等你
    if (pursuerRoot.visible) {
        spawnBurst(pursuerRoot.position.x, 1.2, pursuerRoot.position.z, [0x2a1040, 0x8a3aff, 0x111111], 40, 6, 1.6, 0.8, 4);
        pursuerRoot.visible = false;
    }
    state.chaseActive = false;
    window.setTimeout(() => { if (state.gameState === 'running') comicPopup('死神騎士：我會在前方等你……', 'hint'); }, 900);
    triggerCameraShake(0.24, 0.55);
    startMovementSound();
    updateBGMTempo(RUN_SPEED, false);
    startBGM();

    overlayTitle.textContent = '地鐵疾行';
    overlayDetail.textContent = '';
    startButton.hidden = false;
    restartButton.hidden = true;
    document.getElementById('result-honor-button').hidden = true;
    document.getElementById('result-title-button').hidden = true;
    gameOverlay.classList.remove('result-overlay');
    gameOverlay.hidden = true;
    pauseOverlay.hidden = true;
    clearStoreStatus();
    updatePauseUI(state);
    updateComboHUD(state);
    setAction('running');
    refreshHUD(state, true);
}

function endGame(reason = '', hitInfo = null) {
    if (state.gameState !== 'running') return;
    hideQteWarning();
    abortBoss(state);
    setFrenzyScreen(false);
    resetCombatFX();
    if (state.combat) state.combat.attack = null;
    bailChain('WIPEOUT!');
    state.grindRail = null;
    state.qte = null;
    state.boostTimer = 0;
    hideQTE();
    // 撞擊時把角色貼回障礙物正前方，避免死亡畫面中身體嵌在列車或路障裡
    if (hitInfo && Number.isFinite(hitInfo.snapDistance) && hitInfo.snapDistance < state.distanceTravelled) {
        state.distanceTravelled = Math.max(0, hitInfo.snapDistance);
        playerRoot.position.z = -state.distanceTravelled;
    }
    playDeathSound();
    stopMovementSound();
    stopBGM();
    triggerCameraShake(0.4, 0.5);
    state.manualPaused = false;
    state.chaseActive = false;
    pursuerRoot.visible = false;
    state.gameState = 'dying';
    combatFX('death');
    setCinemaBars(true);
    state.deathFell = false;
    state.deathStamped = false;
    state.deathBaseZ = playerRoot.position.z;
    state.deathBaseX = state.characterX;
    state.deathCamFrom = camera.position.clone();
    updatePauseUI(state);
    updateComboHUD(state);

    state.activePowerups.magnet = 0;
    state.activePowerups.surfboard = 0;
    state.deathElapsed = 0;
    state.deathReason = reason;
    state.deathStartGap = state.chaseGap;
    if (mixer) mixer.timeScale = 0;
    state.movementState = 'running';
    state.jumpInProgress = false;
    state.stuntInProgress = false;
    state.stuntAngle = 0;
    state.slowMoTimer = 0;
    state.jetpackPhase = 'inactive';
    state.activePowerups.jetpack = 0;
    state.wallHitWindowEndsAt = 0;

    overlayTitle.textContent = '倒下了……';
    overlayDetail.textContent = '';
    startButton.hidden = true;
    restartButton.hidden = true;
    gameOverlay.hidden = true;
}

function finishDeathSequence() {
    state.gameState = 'over';
    resetCombatFX();
    state.manualPaused = false;
    updatePauseUI(state);
    stopMovementSound();
    stopBGM();
    if (mixer) mixer.timeScale = 0;

    state.score = Math.floor(state.distanceTravelled) + state.comboBonusScore;
    const finalScore = Math.floor(state.score);
    const isNewBest = finalScore > savedData.bestScore;
    savedData.bestScore = Math.max(savedData.bestScore, finalScore);

    bumpLifetimeStat('gamesPlayed');
    bumpLifetimeStat('totalDistance', Math.floor(state.distanceTravelled));
    const run = getRunSnapshot();
    recordRunBests(run);
    const finalUnlocks = checkAchievements(run);
    const allUnlocks = [...state.runAchievements, ...finalUnlocks];
    const { entry, rank } = submitScore({ score: finalScore, distance: state.distanceTravelled, coins: state.runCoins });
    saveProgress();

    overlayTitle.textContent = '敗北';
    overlayDetail.textContent = state.deathReason ? `${state.deathReason}。` : '本局結算';
    showResults({
        distance: Math.floor(state.distanceTravelled),
        coins: state.runCoins,
        maxCombo: state.runStats.maxCombo,
        nearMiss: state.runStats.nearMiss,
        stunts: state.runStats.stunts,
        mystery: state.runStats.mysteryOpened,
        grindTricks: state.runStats.grindTricks,
        grinds: state.runStats.grinds,
        maxChainMult: state.runStats.maxChainMult,
        kills: state.runStats.kills || 0,
        bosses: state.runStats.bosses || 0,
        bonus: state.comboBonusScore,
        score: finalScore,
        isNewBest,
        rank,
        entryId: entry?.id || null,
        achievements: allUnlocks
    });
    renderHonorPanel();
    startButton.hidden = true;
    restartButton.hidden = false;
    document.getElementById('result-honor-button').hidden = false;
    document.getElementById('result-title-button').hidden = false;

    pursuerRoot.visible = false;
    deathVignette.style.opacity = '0';
    setCinemaBars(false);
    gameOverlay.classList.add('result-overlay');
    gameOverlay.hidden = false;
    refreshHUD(state, true);
}

// ── 開場小動畫：玩家挑釁怪物 → 怪物怒吼撲來 → 玩家空翻閃過 → 嘲諷 → 開溜、怪物追上去 ──
const INTRO_LOOP = 9.4;
const INTRO_X = -LANE_SPACING; // 在左側軌道演出，背景是塗鴉牆
const introPlayerHead = new THREE.Vector3();
const introMonsterHead = new THREE.Vector3();

function enterIntroPhase(name, onEnter) {
    if (state.introPhase === name) return;
    state.introPhase = name;
    onEnter?.();
}

function updateIntro(delta) {
    if (!characterModel) return;
    state.introTime += delta;
    const t = state.introTime % INTRO_LOOP;
    const smooth = THREE.MathUtils.smoothstep;
    const horseHalf = getPursuerReach() - 0.35;
    let playerZ = 0;
    let playerY = 0;
    let monsterZ = 16;
    let monsterYaw = 0;
    let gallop = 1;
    let rear = 0;
    let yawTarget = Math.PI;      // 面向怪物
    let playerPose = 'taunt';
    let cadence = 1;
    let swing = -1;
    state.stuntInProgress = false;
    state.trickAxis = 'x';

    if (t < 2.3) {
        // 1. 挑釁：玩家轉身對怪物喊話，死神騎士奔馳而來
        enterIntroPhase('taunt', () => setIntroBubble('monster', null));
        monsterZ = 16 - 9.5 * smooth(t, 0, 2.2);
        gallop = 1.2 - smooth(t, 1.6, 2.2) * 0.9;
        setIntroBubble('player', t > 0.35 ? '嘿，大塊頭！追得到我嗎？' : null);
    } else if (t < 3.4) {
        // 2. 怒吼：戰馬人立、鏡頭震動
        enterIntroPhase('roar', () => {
            triggerCameraShake(0.22, 0.9);
            setIntroBubble('player', '……呃。', 'small');
        });
        monsterZ = 6.5;
        gallop = 0.25;
        playerPose = 'scared';
        rear = Math.sin(smooth(t, 2.3, 3.4) * Math.PI);
        playerY = Math.max(0, Math.sin((t - 2.3) * 9)) * 0.22;
        setIntroBubble('monster', 'GRRRAAAH!!', 'shout');
    } else if (t < 4.6) {
        // 3. 衝刺撲擊：玩家空翻閃開
        enterIntroPhase('lunge', () => {
            setIntroBubble('player', null);
            setIntroBubble('monster', null);
        });
        monsterZ = THREE.MathUtils.lerp(6.5, horseHalf + 0.2, smooth(t, 3.4, 3.95));
        gallop = 2;
        const jump = THREE.MathUtils.clamp((t - 3.55) / 0.95, 0, 1);
        playerY = 2.0 * Math.sin(Math.PI * jump);
        playerZ = -1.6 * smooth(jump, 0, 1);
        playerPose = jump > 0 && jump < 1 ? 'jump' : 'scared';
        if (jump > 0.12 && jump < 0.78) {
            state.stuntInProgress = true;
            state.stuntAngle = ((jump - 0.12) / 0.66) * Math.PI * 2;
            playerPose = 'tuck';
        }
        if (t > 3.75 && state.introPhase === 'lunge') {
            state.introPhase = 'lunge-pop';
            spawnFloatingText(new THREE.Vector3(INTRO_X, 3.0, -0.8), 'KICKFLIP!', 'comic', { anchor: true });
        }
        if (t > 4.1) setIntroBubble('monster', '?!', 'shout');
    } else if (t < 6.3) {
        // 4. 嘲諷：玩家原地蹦跳，騎士揮鐮
        enterIntroPhase('tease', () => triggerCameraShake(0.08, 0.2));
        playerZ = -1.6;
        monsterZ = horseHalf + 0.2;
        gallop = 0.35;
        rear = 0.25 * Math.max(0, Math.sin((t - 4.6) * 9)) * (1 - smooth(t, 4.6, 5.4));
        monsterYaw = Math.sin((t - 4.6) * 12) * 0.12 * (1 - smooth(t, 4.6, 5.3));
        swing = t < 5.4 ? (t - 4.6) / 0.8 : -1;
        playerPose = t < 5.2 ? 'taunt-hop' : 'taunt';
        cadence = 1.4;
        setIntroBubble('player', t > 4.75 ? '太慢啦～ 😜' : null);
        setIntroBubble('monster', t > 5.3 ? '你給我站住！！' : null, 'shout');
    } else {
        // 5. 開溜：玩家轉身狂奔，騎士緊追
        enterIntroPhase('chase', () => {});
        yawTarget = 0;
        const run = t - 6.3;
        playerZ = -1.6 - 7.8 * run;
        monsterZ = horseHalf + 0.2 - Math.max(0, run - 0.25) * 6.8;
        gallop = 1.7;
        playerPose = 'run';
        cadence = 1.35;
        setIntroBubble('player', run < 1.1 ? '掰啦～！' : null);
        setIntroBubble('monster', run > 0.5 ? '站住！！！' : null, 'shout');
        if (t > INTRO_LOOP - 0.45 && state.introPhase === 'chase') {
            state.introPhase = 'flash';
            flashIntroTransition();
        }
    }

    state.introPose = playerPose;
    state.introCadence = cadence;
    state.introGallop = gallop;
    state.introRear = rear;
    state.introSwing = swing;
    state.introYaw = THREE.MathUtils.lerp(state.introYaw, yawTarget, 1 - Math.exp(-delta * 9));
    playerRoot.position.set(INTRO_X, playerY, playerZ);
    playerRoot.rotation.set(0, 0, 0);
    state.characterX = INTRO_X;

    pursuerRoot.visible = true;
    setPursuerOpacity(1);
    pursuerRoot.position.set(INTRO_X, 0, monsterZ);
    pursuerRoot.rotation.set(0, monsterYaw, 0);
    pursuerRoot.scale.setScalar(1);

    // 開場畫面沒有說明面板了：鏡頭置中拍兩個角色
    const focusZ = THREE.MathUtils.clamp((playerZ + monsterZ) / 2, -8, 5);
    state.introFocus = THREE.MathUtils.lerp(state.introFocus ?? focusZ, focusZ, 1 - Math.exp(-delta * 3.5));
    introPlayerHead.set(INTRO_X, playerY + 2.15, playerZ);
    introMonsterHead.set(INTRO_X, MONSTER_HEIGHT + 0.35 + rear * 0.6, monsterZ - horseHalf * 0.55);
}

// 依遊戲狀態決定玩家的程序化姿勢
const TRICK_POSES = { x: 'tuck', y: 'spread', grab: 'superman', z: 'tuck' };

function getPlayerPose() {
    if (state.gameState === 'ready') {
        const name = state.introPose || 'idle';
        return [name, { cadence: state.introCadence ?? 1, snap: name === 'tuck' }];
    }
    if (state.gameState === 'over') return ['kneel', { t: 9 }];
    if (state.gameState === 'dying') return state.deathElapsed < 0.55 ? ['stagger', {}] : ['kneel', { t: state.deathElapsed }];
    if (state.jetpackPhase !== 'inactive') return ['fly', {}];
    if (state.stuntInProgress) return [TRICK_POSES[state.trickAxis] || 'tuck', { snap: true }];
    if (state.grindRail) return [state.elapsedGameTime < (state.grindTrickUntil || 0) ? 'grind-trick' : 'grind', { snap: true }];
    if (state.movementState === 'sliding') return ['slide', { snap: true }];
    if (state.jumpInProgress || state.jumpHeight > 0.05 || (state.playerElevation > 0 && !state.trainRoof)) {
        const progress = state.jumpInProgress ? (state.elapsedGameTime - state.jumpStartedAt) / state.jumpDuration : 1;
        return ['jump', { rising: progress < 0.45 ? 1 : 0 }];
    }
    if (isRidingBoard(state)) return ['skate', {}];
    return ['run', { cadence: getRunSpeed() / RUN_SPEED }];
}

function withAttack([name, opts]) {
    const attack = state.gameState === 'running' || state.gameState === 'paused' ? getAttackPose(state) : null;
    return attack ? [name, { ...opts, attack }] : [name, opts];
}

function getRunSnapshot() {
    return {
        distance: state.distanceTravelled,
        score: Math.floor(state.distanceTravelled) + state.comboBonusScore,
        coins: state.runCoins,
        maxCombo: state.runStats.maxCombo,
        nearMiss: state.runStats.nearMiss,
        stunts: state.runStats.stunts,
        roofLandings: state.runStats.roofLandings,
        grindTricks: state.runStats.grindTricks,
        grinds: state.runStats.grinds,
        maxChainMult: state.runStats.maxChainMult,
        kills: state.runStats.kills || 0,
        bosses: state.runStats.bosses || 0,
        frenzies: state.runStats.frenzies || 0,
        parries: state.runStats.parries || 0
    };
}

function announceAchievements(unlocked) {
    if (!unlocked.length) return;
    for (const def of unlocked) {
        state.runAchievements.push(def);
        showAchievementBanner(def);
    }
    refreshHUD(state, true);
}

function openMysteryBox(entity) {
    state.runStats.mysteryOpened++;
    bumpLifetimeStat('mysteryOpened');
    playPowerupPickupSound();
    triggerCameraShake(0.12, 0.2);
    spawnFloatingText(entity.mesh.position.clone(), '神秘盲盒！', 'mystery');
    const result = rollMysteryReward();
    showMysteryReveal(result, applyMysteryReward);
}

function applyMysteryReward(result) {
    const runActive = state.gameState === 'running' || state.gameState === 'paused' || state.gameState === 'dying';
    if (result.coins) {
        savedData.coins += result.coins;
        if (runActive) {
            state.runCoins += result.coins;
            state.runStats.mysteryCoins += result.coins;
        }
        savedData.stats.totalCoins = (savedData.stats.totalCoins || 0) + result.coins;
    }
    if (result.item) savedData.inventory[result.item]++;
    if (result.allItems) {
        for (const key of Object.keys(savedData.inventory)) savedData.inventory[key]++;
    }
    if (result.kind === 'jackpot') {
        state.runStats.jackpots++;
        bumpLifetimeStat('jackpots');
        triggerCameraShake(0.2, 0.4);
    }
    if (result.score && state.gameState !== 'over') {
        state.comboBonusScore += result.score;
        state.runStats.mysteryScore += result.score;
    }
    if (result.instant) {
        if (state.gameState === 'running') grantPowerupEffect(result.instant, true);
        else savedData.inventory[result.instant]++;
    }
    saveProgress();
    if (state.gameState === 'running') {
        spawnFloatingText(
            new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.1, playerRoot.position.z),
            result.title,
            'mystery'
        );
        announceAchievements(checkAchievements(getRunSnapshot()));
    } else {
        checkAchievements(null);
    }
    refreshHUD(state, true);
}

function setHonorOpen(open, tabName = null) {
    if (open) {
        flushPendingSave();
        const inheritedPause = state.storePausedGame || state.basePausedGame;
        document.getElementById('store-panel').hidden = true;
        document.getElementById('store-toggle').setAttribute('aria-expanded', 'false');
        document.getElementById('base-panel').hidden = true;
        document.getElementById('base-toggle').setAttribute('aria-expanded', 'false');
        document.getElementById('skin-panel').hidden = true;
        document.getElementById('skin-toggle').setAttribute('aria-expanded', 'false');
        state.storePausedGame = false;
        state.basePausedGame = false;
        if (state.gameState === 'running') {
            state.honorPausedGame = true;
            state.gameState = 'paused';
            if (mixer) mixer.timeScale = 0;
            stopMovementSound();
            stopBGM();
        } else if (inheritedPause) {
            state.honorPausedGame = true;
        }
        setHonorPanelOpen(true, tabName);
    } else {
        setHonorPanelOpen(false);
        if (state.honorPausedGame) {
            state.honorPausedGame = false;
            if (!state.manualPaused && state.gameState === 'paused') {
                state.gameState = 'running';
                if (mixer) mixer.timeScale = 1;
                startMovementSound();
                startBGM();
            }
        }
    }
    refreshHUD(state, true);
}

function moveLane(direction) {
    if (state.gameState !== 'running') return;
    if (hasDebuff('confuse')) direction = -direction; // 混亂：左右顛倒
    const nextLane = state.currentLane + direction;
    if (nextLane < -1 || nextLane > 1) {
        playCollisionSound();
        triggerCameraShake(0.28, 0.35);
        hurtPlayer(state, 1, '撞上側牆');
        return;
    }
    state.currentLane = nextLane;
}

function performAction(name) {
    if (state.gameState !== 'running' || state.jetpackPhase !== 'inactive') return;

    // 空中再按跳躍 → 前空翻特技
    if (name === 'jumping' && state.jumpInProgress) {
        performTrick('flip');
        return;
    }

    // 空中快速下墜
    if (name === 'sliding' && (state.movementState === 'jumping' || state.jumpInProgress)) {
        const dropAmount = state.jumpHeight;
        const landedCleanly = checkTrickLanding();
        state.jumpInProgress = false;
        state.stuntInProgress = false;
        state.stuntAngle = 0;
        state.jumpHeight = 0;
        let roofUnderneath = null;
        for (const entity of worldEntities) {
            if (entity.kind !== 'train' || entity.collected || entity.knocked) continue;
            const ahead = entity.worldDistance - state.distanceTravelled;
            const laneX = (entity.lane - 1) * LANE_SPACING;
            if (Math.abs(ahead) <= entity.length / 2 - 0.1 && Math.abs(state.characterX - laneX) < 1.2) {
                roofUnderneath = entity;
                break;
            }
        }
        if (roofUnderneath) {
            state.trainRoof = roofUnderneath;
            state.playerElevation = TRAIN_ROOF_HEIGHT;
        } else {
            state.trainRoof = null;
            state.playerElevation = 0;
        }
        playerRoot.position.y = state.playerElevation;
        if (!landedCleanly) return;
        if (dropAmount > 0.6) {
            playLandSound();
            triggerCameraShake(Math.min(0.18, dropAmount * 0.055), 0.22);
        }
    } else if (name === 'jumping' && state.movementState === 'sliding') {
        // 滑行中可直接起跳（取消滑行），讓「先滑後跳」的密集組合可以完成
        state.movementState = 'running';
    } else if (state.movementState !== 'running') {
        return;
    }

    if (name === 'jumping' && state.jumpInProgress) return;
    if (name === 'sliding' && state.elapsedGameTime < state.manualWindowEndsAt) {
        // 落地瞬間接滑行 = Manual，延續連鎖並 +1 倍率
        state.manualWindowEndsAt = 0;
        addChain(40, { action: true, name: 'MANUAL' });
    }
    if (name === 'jumping') {
        state.jumpTricks = 0;
        state.trickEndsAt = 0;
    }
    state.movementState = name;
    const action = actions[name];
    const duration = action ? action.getClip().duration : 0.9;
    state.movementStateEndsAt = state.elapsedGameTime + duration;

    if (name === 'jumping') {
        state.jumpStartedAt = state.elapsedGameTime;
        state.jumpDuration = 1;
        state.currentJumpPeak = state.activePowerups.shoes > 0 ? 3.2 : 2.5;
        state.jumpStartElevation = state.playerElevation;
        state.jumpInProgress = true;
        playJumpSound();
        if (state.activePowerups.shoes > 0) {
            triggerCameraShake(0.09, 0.16);
            spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.15, playerRoot.position.z, [0x3be8b0, 0xffe066], 12, 3.8, 0.9, 0.4, 5);
        }
    } else if (name === 'sliding') {
        playSlideSound();
    }
    setAction(name);
}

// 開始畫面：點擊畫面任意處（或按 Space / Enter）就開始遊戲
const TITLE_IGNORE = 'button, input, label, #top-actions, #store-panel, #base-panel, #skin-panel, #honor-panel, #item-panel, #pause-overlay';
document.body.classList.add('is-title');
window.addEventListener('pointerdown', (e) => {
    if (e.target.closest(TITLE_IGNORE) || e.target.closest('#perk-overlay, #touch-actions, .dialog')) return;
    if (state.gameState === 'ready') {
        e.preventDefault();
        startGame();
    } else if (state.gameState === 'running' && e.pointerType !== 'touch' && e.button === 0) {
        // 滑鼠左鍵 = 斬擊；按住 = 拔刀斬蓄力（觸控改用點擊，見 touchend）
        if (isClashActive(state)) return;
        if (state.qte) { railQteKey('tap'); return; }
        if (sealedAttack()) return;
        requestAttack(state);
        iaiPress(state, 'slash');
    }
});
window.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch') iaiRelease(state);
});

window.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    if (['j', 'f', 'k', 'enter', 'q', 'l'].includes(key)) iaiRelease(state);
});
window.addEventListener('blur', () => iaiRelease(state));

window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.repeat) return;
    const key = e.key.toLowerCase();
    if (state.gameState === 'ready' && (key === ' ' || key === 'enter')) {
        e.preventDefault();
        startGame();
        return;
    }
    if (isPerkOverlayOpen()) {
        if (['1', '2', '3'].includes(key)) {
            e.preventDefault();
            pickPerkByIndex(Number(key) - 1);
        }
        return;
    }

    if (key === 'escape' && isHonorPanelOpen()) {
        e.preventDefault();
        setHonorOpen(false);
        return;
    }
    if (key === 'escape' || key === 'p') {
        if (state.gameState === 'running' || state.manualPaused) {
            e.preventDefault();
            setManualPause(state, !state.manualPaused);
        }
        return;
    }
    if (key === 'm') {
        e.preventDefault();
        setMuted(state, !savedData.muted);
        return;
    }
    if (key === 'v') {
        toggleComicStyle();
        return;
    }

    if (state.gameState !== 'running') return;

    // Boss 鍔迫り合い：所有按鍵都交給按鍵 QTE
    if (isClashActive(state)) {
        e.preventDefault();
        clashInput(state, key);
        return;
    }
    // 特技桿 QTE（J／K／L／空白鍵）；方向鍵照常移動
    if (state.qte && railQteKey(key)) {
        e.preventDefault();
        return;
    }

    // 太刀斬擊：點按 = 連斬，按住 = 納刀蓄力、放開拔刀斬；Q / L = 直接拔刀
    if (state.gameState === 'running' && (key === 'j' || key === 'f' || key === 'k' || key === 'enter')) {
        e.preventDefault();
        if (sealedAttack()) return;
        requestAttack(state);
        iaiPress(state, 'slash');
        return;
    }
    if (state.gameState === 'running' && (key === 'q' || key === 'l')) {
        e.preventDefault();
        if (sealedAttack()) return;
        iaiPress(state, 'iai');
        return;
    }

    if (key === 'z') {
        performTrick('spin');
    } else if (key === 'x') {
        performTrick('grab');
    } else if (key === 'c') {
        performTrick('cork');
    } else if (key === 'arrowup' || key === 'w' || key === ' ') {
        e.preventDefault();
        performAction('jumping');
    } else if (key === '1') {
        activateInventoryItem('jetpack');
    } else if (key === '2') {
        activateInventoryItem('shoes');
    } else if (key === '3') {
        activateInventoryItem('board');
    } else if (key === '4') {
        activateInventoryItem('magnet');
    } else if (key === '5') {
        activateInventoryItem('surfboard');
    } else if (key === 'arrowdown' || key === 's') {
        e.preventDefault();
        performAction('sliding');
    } else if (key === 'arrowleft' || key === 'a') {
        e.preventDefault();
        moveLane(-1);
    } else if (key === 'arrowright' || key === 'd') {
        e.preventDefault();
        moveLane(1);
    }
});


function toggleComicStyle(force) {
    const next = typeof force === 'boolean' ? force : !isComicEnabled();
    setComicEnabled(next);
    savedData.comicStyle = next;
    saveProgress();
    const button = document.getElementById('comic-toggle-button');
    if (button) button.textContent = `日式動畫風格：${next ? '開啟' : '關閉'}`;
    showToast(next ? '日式動畫風格：開啟（V 切換）' : '日式動畫風格：關閉（V 切換）');
}

// 暫停選單可展開與開始畫面相同的說明
const pauseGuide = document.getElementById('pause-guide');
pauseGuide.appendChild(document.getElementById('start-guide').cloneNode(true)).removeAttribute('id');
document.getElementById('pause-guide-button').addEventListener('click', () => {
    pauseGuide.hidden = !pauseGuide.hidden;
});

initComicRenderer(renderer);
setComicEnabled(savedData.comicStyle !== false);
document.getElementById('comic-toggle-button').textContent = `日式動畫風格：${savedData.comicStyle !== false ? '開啟' : '關閉'}`;
document.getElementById('comic-toggle-button').addEventListener('click', () => toggleComicStyle());
initTouchControls({
    onTrick: (id) => {
        if (state.grindRail) performAction('jumping'); // 特技桿上按特技鍵 = 跳離
        else performTrick(id);
    }
});

let touchStartX = 0;
let touchStartY = 0;
const minSwipeDistance = 30;

let touchHolding = false;
window.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchHolding = false;
    // 在畫面上按住不動 = 拔刀斬蓄力
    if (state.gameState === 'running' && !state.qte && !isClashActive(state) && !hasDebuff('seal') && !e.target.closest('button, input, label, .dialog, #touch-actions, #perk-overlay, #clash-panel')) {
        touchHolding = true;
        iaiPress(state, 'slash');
    }
}, { passive: false });
window.addEventListener('touchmove', (e) => {
    if (!touchHolding) return;
    const dx = e.touches[0].clientX - touchStartX;
    const dy = e.touches[0].clientY - touchStartY;
    if (Math.hypot(dx, dy) > minSwipeDistance * 0.6 && state.combat?.iai.phase === 'idle') {
        touchHolding = false;
        state.combat.iai.held = false; // 變成滑動手勢，不蓄力
    }
}, { passive: true });

window.addEventListener('touchend', (e) => {
    if (e.target.closest('button, input, label, .dialog, #skin-panel, #honor-panel, #touch-actions, #perk-overlay')) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX;
    const deltaY = e.changedTouches[0].clientY - touchStartY;

    if (state.combat?.iai.phase === 'charge') {
        iaiRelease(state); // 放開 = 拔刀
        return;
    }
    iaiRelease(state);
    if (state.gameState === 'running' && Math.max(Math.abs(deltaX), Math.abs(deltaY)) < minSwipeDistance) {
        if (isClashActive(state)) return;
        if (state.qte) { railQteKey('tap'); return; } // 特技桿 QTE：點擊
        if (sealedAttack()) return;
        requestAttack(state); // 輕點 = 斬擊
        return;
    }
    if (Math.abs(deltaX) > Math.abs(deltaY)) {
        if (deltaX > minSwipeDistance) moveLane(1);
        else if (deltaX < -minSwipeDistance) moveLane(-1);
    } else {
        if (deltaY < -minSwipeDistance) performAction('jumping');
        else if (deltaY > minSwipeDistance) performAction('sliding');
    }
}, { passive: false });

function updatePursuer(delta) {
    if (!state.chaseActive || isBossActive(state)) return;
    state.chaseElapsed += delta;
    const approach = Math.min(1, state.chaseElapsed / 1.15);
    const eased = approach * approach * (3 - 2 * approach);
    // 追逐中怪物縮小到 72%，馬頭從玩家身後 6.2m 逼近到 4.3m：出現在畫面下緣，不會擋住角色
    const halfLength = (getPursuerReach() - 0.35) * PURSUER_GAME_SCALE;
    state.chaseGap = halfLength + 6.2 - eased * 1.9;
    pursuerRoot.scale.setScalar(PURSUER_GAME_SCALE);
    const fadeProgress = THREE.MathUtils.smoothstep(state.chaseElapsed, 2.8, 4.6);
    state.pursuerOpacity = 1 - fadeProgress;
    setPursuerOpacity(state.pursuerOpacity);
    pursuerRoot.position.set(
        playerRoot.position.x,
        0,
        playerRoot.position.z + state.chaseGap
    );
    pursuerRoot.rotation.set(0, Math.sin(state.chaseElapsed * 3) * 0.08, Math.sin(state.chaseElapsed * 6) * 0.035);
    if (fadeProgress >= 1) {
        pursuerRoot.visible = false;
        state.chaseActive = false;
    }
}

initAttackButton(() => {
    if (state.qte) { railQteKey('tap'); return; }
    if (sealedAttack()) return;
    requestAttack(state);
    iaiPress(state, 'slash');
}, () => iaiRelease(state));

const clock = new THREE.Clock();
const cameraLookTarget = new THREE.Vector3();
const cameraPositionTarget = new THREE.Vector3();

function animate() {
    requestAnimationFrame(animate);

    const rawDelta = Math.min(clock.getDelta(), 0.1);
    let simScale = 1;
    if (state.gameState === 'running' && state.slowMoTimer > 0) {
        state.slowMoTimer = Math.max(0, state.slowMoTimer - rawDelta);
        simScale = 0.55;
    }
    // 打擊停頓（hit-stop）、Boss 擊破慢動作、拔刀斬的子彈時間與停格（以真實時間計）
    if (state.gameState === 'running') simScale = Math.min(simScale, combatTimeScale(state, rawDelta));
    // 圓環 QTE：判定中進入子彈時間（QTE 本身以真實時間計時）
    if (state.gameState === 'running') {
        state.qteClock = (state.qteClock || 0) + rawDelta;
        if (state.qte) simScale = Math.min(simScale, GRIND_QTE.bulletTime);
    }
    if (state.qte && isClashActive(state)) {
        // Boss 鍔迫り合い優先：取消特技桿題目（不算失敗）
        state.qte = null;
        state.qteNextAt = state.elapsedGameTime + 1.5;
        hideQTE();
    }
    if (state.qteFxOn && !state.qte) {
        state.qteFxOn = false;
        combatFX('qteEnd');
    }
    updateCombatFX(state.gameState === 'paused' ? 0 : rawDelta);
    const delta = rawDelta * simScale;
    let targetFov = BASE_FOV;

    if (mixer) {
        mixer.timeScale = state.gameState === 'paused' || state.gameState === 'over' || state.gameState === 'dying' ? 0 : simScale;
        mixer.update(rawDelta);
    }
    if (pursuerRoot.visible && state.gameState !== 'paused') {
        if (state.gameState === 'ready') {
            animatePursuer(delta, { gallop: state.introGallop ?? 1, rear: state.introRear ?? 0, swing: state.introSwing ?? -1 });
        } else {
            animatePursuer(delta, getBossAnim(state) || { gallop: 1.35 });
        }
    }

    if (characterModel) {
        if (state.gameState === 'ready') {
            updateIntro(delta);
        } else if (state.gameState === 'running') {
            state.elapsedGameTime += delta;
            const currentSpeed = getRunSpeed();
            const isBoosted = state.activePowerups.surfboard > 0 || state.jetpackPhase !== 'inactive';
            updateMovementSound(currentSpeed);
            updateBGMTempo(currentSpeed, isBoosted);
            if (actions['running']) actions['running'].setEffectiveTimeScale(currentSpeed / RUN_SPEED);

            state.distanceTravelled += currentSpeed * delta;
            updateSceneRotation(state.distanceTravelled);
            // 飄落的櫻花瓣（晴天下町）／楓葉（夕暮古都）
            const sceneId = getActiveSceneId();
            if (sceneId !== 'neon' && Math.random() < delta * 14) {
                const leaf = sceneId === 'sunset';
                spawnParticle({
                    x: playerRoot.position.x + (Math.random() - 0.5) * 14,
                    y: 5 + Math.random() * 3,
                    z: playerRoot.position.z - 6 - Math.random() * 18,
                    vx: 0.8 + Math.random() * 0.6, vy: -1.1, vz: 0.6,
                    color: leaf ? (Math.random() < 0.5 ? 0xe2552d : 0xf08a2c) : (Math.random() < 0.6 ? 0xffc4d6 : 0xffe4ec),
                    size: 0.55, life: 3.2
                });
            }

            const completedMeters = Math.floor(state.distanceTravelled);
            if (completedMeters > state.missionDistanceRecorded) {
                progressMission('distance', completedMeters - state.missionDistanceRecorded);
                state.missionDistanceRecorded = completedMeters;
            }

            if (state.comboCount > 0) {
                // 滑軌、甩尾中彩池不會結算
                if (!state.grindRail) state.comboTimer = Math.max(0, state.comboTimer - delta);
                if (state.comboTimer === 0) bankChain();
                updateComboHUD(state);
            }
            state.boostTimer = Math.max(0, state.boostTimer - delta);
            state.dragTimer = Math.max(0, state.dragTimer - delta);
            updateGrindQTE();

            const laneDelta = state.currentLane * LANE_SPACING - state.characterX;
            state.characterX += laneDelta * (1 - Math.exp(-delta * 12));
            playerRoot.position.set(state.characterX, state.playerElevation + state.jumpHeight, -state.distanceTravelled);

            const targetBank = THREE.MathUtils.clamp(-laneDelta * 0.14, -0.26, 0.26);
            playerRoot.rotation.z = THREE.MathUtils.lerp(playerRoot.rotation.z, targetBank, 1 - Math.exp(-delta * 14));
            state.cameraBank = THREE.MathUtils.lerp(state.cameraBank, -laneDelta * 0.025, 1 - Math.exp(-delta * 8));

            const speedNorm = THREE.MathUtils.clamp((currentSpeed - RUN_SPEED) / (MAX_RUN_SPEED - RUN_SPEED), 0, 1);
            const boostFov = (state.activePowerups.surfboard > 0 ? 7.5 : 0) + (state.jetpackPhase !== 'inactive' ? 5.5 : 0) +
                (state.slowMoTimer > 0 ? 3.5 : 0) + (state.boostTimer > 0 ? 6 : 0);
            targetFov = THREE.MathUtils.clamp(baseFovWithBoost(speedNorm, boostFov), BASE_FOV, 75);

            if (state.movementState !== 'running' && state.elapsedGameTime >= state.movementStateEndsAt) {
                state.movementState = 'running';
                setAction('running');
            }

            updateWorldEntities(state, delta, {
                onCoinCollected: (entity) => {
                    state.runCoins++;
                    savedData.coins++;
                    savedData.stats.totalCoins = (savedData.stats.totalCoins || 0) + 1;
                    const earnedPoints = addChain(10);
                    scheduleSave();
                    playCoinSound(state.comboCount);
                    progressMission('coins', 1);

                    spawnFloatingText(entity.mesh.position, `+${earnedPoints}`, state.comboMultiplier > 1 ? 'combo' : 'coin');
                    if (!document.getElementById('base-panel').hidden) renderCollection();
                },
                onPowerupCollected: (entity) => {
                    grantPowerupEffect(entity.type, true);
                    refreshHUD(state);
                },
                onNearMiss: () => {
                    state.runStats.nearMiss++;
                    bumpLifetimeStat('totalNearMiss');
                    state.slowMoTimer = 0.22;
                    playNearMissSound();
                    triggerCameraShake(0.11, 0.18);
                    const bonus = addChain(30, { action: true });
                    comicPopup(`CLOSE CALL! +${bonus}`, 'nearmiss', 1.65);
                },
                onLanded: (dropHeight) => {
                    if (!checkTrickLanding()) return;
                    poseImpulse(Math.min(0.16, 0.05 + dropHeight * 0.03));
                    playLandSound();
                    triggerCameraShake(Math.min(0.16, dropHeight * 0.045), 0.2);
                },
                onShieldBlock: (message) => {
                    state.runStats.shieldBlocks++;
                    bumpLifetimeStat('shieldBlocks');
                    playCollisionSound();
                    triggerCameraShake(0.34, 0.42);
                    state.comboBonusScore += 100;
                    comicPopup('BLOCKED! +100', 'powerup', 1.6);
                    showToast(message);
                    refreshHUD(state);
                },
                onStumble: (message) => {
                    bailChain('BAIL!');
                    stumble(message);
                },
                onGrindStart: (entity, fromAir) => {
                    state.grindTickTimer = 0;
                    state.grindWobbles = 0;
                    state.qte = null;
                    state.qteNextAt = state.elapsedGameTime + GRIND_QTE.firstDelay;
                    state.runStats.grinds++;
                    playGrindStartSound();
                    addChain(fromAir ? 60 : 40, { action: true, name: fromAir ? 'RAIL SNAP' : 'RAIL' });
                },
                onGrindTick: (dt) => {
                    state.grindTickTimer += dt;
                    if (Math.random() < 0.6) {
                        spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.02, playerRoot.position.z + 0.2, [0xffe066, 0xffffff, 0xff9a1f], 2, 3, 0.5, 0.22, 2);
                    }
                    while (state.grindTickTimer >= 0.2) {
                        state.grindTickTimer -= 0.2;
                        state.chainPot += 10;
                        state.comboTimer = COMBO_WINDOW;
                        playGrindTick();
                    }
                    updateComboHUD(state);
                },
                onGrindEnd: (completed) => {
                    endGrindSession();
                    if (completed) {
                        addChain(50);
                        comicPopup('RAIL CLEAR! +50', 'landed', 1.8);
                    }
                },
                onBoostPad: () => {
                    state.boostTimer = Math.max(state.boostTimer, 2.2);
                    playBoostSound();
                    addChain(25);
                    comicPopup('BOOST!', 'drift', 1.8);
                    triggerCameraShake(0.08, 0.2);
                },
                onMysteryBox: (entity) => openMysteryBox(entity),
                onRoofLanding: () => {
                    state.runStats.roofLandings++;
                    bumpLifetimeStat('roofLandings');
                },
                onFatalHit: (hitInfo) => {
                    // 鬼神化中：直接把障礙物／列車撞飛
                    if ((isFrenzy(state) || isIaiActive(state)) && hitInfo.entity) {
                        smashEntity(hitInfo.entity, Math.random() < 0.5 ? -1 : 1);
                        addChain(hitInfo.source === 'train' ? 300 : 100, { action: true, name: hitInfo.source === 'train' ? 'TRAIN WRECKER' : 'SMASH' });
                        comicPopup(hitInfo.source === 'train' ? 'CRASH!!' : 'SMASH!', 'streak', 2.6);
                        triggerCameraShake(0.3, 0.3);
                        spawnBurst(playerRoot.position.x, playerRoot.position.y + 1.2, playerRoot.position.z - 1, [0xff2244, 0xffd23f, 0xffffff], 26, 8, 1.2, 0.5, 4);
                        return true;
                    }
                    // 正面撞上：扣血（列車 2 顆、路障 1 顆），障礙物被撞飛、繼續跑
                    const isTrain = hitInfo.source === 'train';
                    if (hitInfo.entity) smashEntity(hitInfo.entity, state.characterX >= 0 ? -1 : 1);
                    bailChain('CRASH!');
                    comicPopup(isTrain ? 'TRAIN CRASH!!' : 'CRASH!', 'bail', 2.2);
                    spawnBurst(playerRoot.position.x, playerRoot.position.y + 1.1, playerRoot.position.z - 0.8, [0xffffff, 0xff3b3b, 0x888888], 24, 6, 1.2, 0.5, 4);
                    state.lastCrashInfo = hitInfo;
                    stumble(isTrain ? '撞上列車' : '撞上路障', isTrain ? 2 : 1);
                    return true;
                }
            });

            if (state.gameState === 'running' && state.jetpackPhase === 'takeoff') {
                if (actions['jumping'] && activeAction !== actions['jumping']) setAction('jumping');
            } else if (state.gameState === 'running' && state.jetpackPhase === 'cruise') {
                if (actions['flying'] && activeAction !== actions['flying']) setAction('flying');
            } else if (state.gameState === 'running' && activeAction === actions['flying']) {
                setAction(state.movementState);
            }
            if (state.gameState === 'running') {
                updateCombat(state, delta, currentSpeed);
            }
            if (state.gameState === 'running') {
                updatePursuer(delta);
                state.achievementCheckTimer += delta;
                if (state.achievementCheckTimer > 0.5) {
                    state.achievementCheckTimer = 0;
                    announceAchievements(checkAchievements(getRunSnapshot()));
                }
            }
        } else if (state.gameState === 'dying') {
            // ── 死亡演出：受擊後仰 → 單膝跪地、以刀撐地 → 鏡頭繞到正面、畫面轉黑白、「敗北」落款 ──
            state.deathElapsed += rawDelta;
            const t = state.deathElapsed;
            const progress = Math.min(1, t / DEATH_DURATION);
            const knock = THREE.MathUtils.smoothstep(t, 0, 0.55);
            const hop = t < 0.55 ? Math.sin((t / 0.55) * Math.PI) * 0.45 : 0;
            state.characterX += (state.deathBaseX - state.characterX) * (1 - Math.exp(-rawDelta * 8));
            playerRoot.position.set(state.characterX, state.playerElevation + hop, state.deathBaseZ + knock * 1.6);
            playerRoot.rotation.z = 0;
            state.cameraBank = THREE.MathUtils.lerp(state.cameraBank, 0, 1 - Math.exp(-rawDelta * 8));
            if (!state.deathFell && t >= 0.95) {
                state.deathFell = true;
                playCombatSound('death-fall');
                triggerCameraShake(0.25, 0.3);
                combatFX('deathKnee');
                spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.1, playerRoot.position.z, [0xb8a890, 0x8a7a66, 0xffffff], 24, 3.5, 1.4, 0.7, 1);
            }
            if (!state.deathStamped && t >= 1.35) {
                state.deathStamped = true;
                combatFX('deathMono');
                playCombatSound('death-sting');
                showDeathStamp(state.deathReason || '倒下了');
            }
            // 飄落的灰燼與花瓣
            if (t > 1.2 && Math.random() < rawDelta * 26) {
                spawnParticle({
                    x: playerRoot.position.x + (Math.random() - 0.5) * 8, y: playerRoot.position.y + 4 + Math.random() * 2, z: playerRoot.position.z + (Math.random() - 0.5) * 6,
                    vx: 0.4, vy: -1.2, vz: 0, color: Math.random() < 0.7 ? 0x222222 : 0xc8102e, size: 0.7, life: 2.2
                });
            }
            deathVignette.style.opacity = String(Math.min(0.85, 0.2 + progress * 0.7));
            if (progress === 1) finishDeathSequence();
        }

        const poseArgs = withAttack(getPlayerPose());
        const iaiPose = poseArgs[1]?.attack?.type?.startsWith('iai');
        updateCharacterPose(...poseArgs, state.gameState === 'paused' ? 0 : iaiPose ? rawDelta : delta);
        updatePowerupVisuals(state, state.gameState === 'paused' ? 0 : delta);
        if (state.gameState !== 'paused') updateParticles(delta);

        blobShadow.visible = state.gameState !== 'over';
        blobShadow.position.set(playerRoot.position.x, state.playerElevation + 0.03, playerRoot.position.z);
        const shadowScale = THREE.MathUtils.clamp(1 - state.jumpHeight * 0.075, 0.35, 1);
        blobShadow.scale.set(shadowScale, shadowScale, 1);
        blobShadow.material.opacity = THREE.MathUtils.clamp(0.65 - state.jumpHeight * 0.045, 0.16, 0.65);

        dirLight.position.set(playerRoot.position.x + 10, 22, playerRoot.position.z + 12);
        dirLight.target.position.set(playerRoot.position.x, 0, playerRoot.position.z - 8);
        dirLight.target.updateMatrixWorld();

        if (state.gameState !== 'paused') {
            state.smoothFov = THREE.MathUtils.lerp(state.smoothFov || camera.fov, targetFov, 1 - Math.exp(-rawDelta * 6));
            const nextFov = state.smoothFov + getCameraFX().fov;
            if (Math.abs(nextFov - camera.fov) > 0.01) {
                camera.fov = nextFov;
                camera.updateProjectionMatrix();
            }
        }

        state.score = Math.floor(state.distanceTravelled) + state.comboBonusScore;
        refreshHUD(state);
        const attackPose = state.gameState === 'running' ? getAttackPose(state) : null;
        characterModel.rotation.y = Math.PI + state.introYaw +
            (state.stuntInProgress && state.trickAxis === 'y' ? state.stuntAngle : 0) +
            (attackPose?.type === 'airspin' ? attackPose.progress * Math.PI * 2 : 0);
        // 受傷無敵時間：角色閃爍
        const invulnerable = state.combat && state.gameState === 'running' && state.elapsedGameTime < state.combat.invulnUntil && !isFrenzy(state);
        characterModel.visible = !invulnerable || Math.floor(state.elapsedGameTime * 14) % 2 === 0;
        speedLines.classList.toggle(
            'active',
            state.gameState === 'running' && (state.activePowerups.surfboard > 0 || state.jetpackPhase !== 'inactive' || isFrenzy(state))
        );
        refreshDebuffUI();
        if (state.combat) updateCombatHUD(getCombatSnapshot(state), state.gameState !== 'ready' && state.gameState !== 'over' && state.gameState !== 'dying');

        recycleTrackSegments(playerRoot.position.z);

        // 第三人稱追尾鏡頭：Z 軸剛性跟隨（不再因速度落後而把角色越拉越遠），
        // 跳躍只跟隨部分高度，保留起跳與落地的臨場感
        const speedPull = state.gameState === 'running'
            ? THREE.MathUtils.clamp((getRunSpeed() - RUN_SPEED) / (MAX_RUN_SPEED - RUN_SPEED), 0, 1.5)
            : 0;
        const followHeight = state.playerElevation +
            (state.jetpackPhase !== 'inactive' ? state.jumpHeight : state.jumpHeight * CAMERA_FOLLOW.jumpFollow);
        const standardCamX = playerRoot.position.x * CAMERA_FOLLOW.lateralFollow;
        const standardCamY = CAMERA_FOLLOW.height + followHeight + speedPull * 0.22;
        const standardCamZ = playerRoot.position.z + CAMERA_FOLLOW.back + speedPull * 0.85;
        const standardLookX = playerRoot.position.x * 0.9;
        const standardLookY = CAMERA_FOLLOW.lookHeight + followHeight;
        const standardLookZ = playerRoot.position.z - CAMERA_FOLLOW.lookAhead;

        if (state.gameState === 'ready') {
            // 開場動畫：側面運鏡；寬螢幕時把角色放在畫面右半（左邊是說明面板）
            const focus = state.introFocus ?? 2;
            camera.position.set(3.5, 2.5, focus - 0.9);
            cameraLookTarget.set(INTRO_X, 1.7, focus);
        } else if (state.gameState === 'dying' || (state.gameState === 'over' && state.deathCamFrom)) {
            // 死亡運鏡：從背後緩緩繞到角色左前方的低角度
            const k = THREE.MathUtils.smoothstep(state.deathElapsed, 0.45, 2.6);
            const angle = THREE.MathUtils.lerp(0, 2.35, k);
            const radius = THREE.MathUtils.lerp(5.4, 3.3, k);
            const height = THREE.MathUtils.lerp(2.6, 1.05, k);
            const focus = playerRoot.position;
            cameraPositionTarget.set(focus.x + Math.sin(angle) * radius, focus.y + height, focus.z + Math.cos(angle) * radius);
            camera.position.lerp(cameraPositionTarget, 1 - Math.exp(-rawDelta * 5));
            cameraLookTarget.set(focus.x, focus.y + 0.75, focus.z);
        } else if (state.gameState === 'running' && state.introCamElapsed < INTRO_PAN_DURATION) {
            state.introCamElapsed = Math.min(INTRO_PAN_DURATION, state.introCamElapsed + rawDelta);
            const t = state.introCamElapsed / INTRO_PAN_DURATION;
            const eased = t * t * (3 - 2 * t);
            const arcOffset = Math.sin(eased * Math.PI) * 3.1;

            const startCamX = playerRoot.position.x + 2.4;
            const startCamY = 2.3 + playerRoot.position.y;
            const startCamZ = playerRoot.position.z - 4.8;

            camera.position.set(
                THREE.MathUtils.lerp(startCamX, standardCamX, eased) + arcOffset,
                THREE.MathUtils.lerp(startCamY, standardCamY, eased),
                THREE.MathUtils.lerp(startCamZ, standardCamZ, eased)
            );
            cameraLookTarget.set(
                THREE.MathUtils.lerp(playerRoot.position.x, standardLookX, eased),
                THREE.MathUtils.lerp(1.4 + playerRoot.position.y, standardLookY, eased),
                THREE.MathUtils.lerp(playerRoot.position.z + 2.2, standardLookZ, eased)
            );
        } else {
            cameraPositionTarget.set(standardCamX, standardCamY, standardCamZ);
            cameraLookTarget.set(standardLookX, standardLookY, standardLookZ);
            camera.position.x = THREE.MathUtils.lerp(camera.position.x, cameraPositionTarget.x, 1 - Math.exp(-rawDelta * 8));
            camera.position.y = THREE.MathUtils.lerp(camera.position.y, cameraPositionTarget.y, 1 - Math.exp(-rawDelta * 6));
            camera.position.z = THREE.MathUtils.lerp(camera.position.z, cameraPositionTarget.z, 1 - Math.exp(-rawDelta * 18));
        }

        const shake = state.gameState === 'paused' ? { x: 0, y: 0, roll: 0 } : getCameraShakeOffset(rawDelta);
        camera.position.x += shake.x;
        camera.position.y += shake.y;
        camera.lookAt(cameraLookTarget);
        camera.rotation.z += state.cameraBank + shake.roll + getCameraFX().roll;
        if (state.gameState === 'ready') {
            camera.updateMatrixWorld();
            placeIntroBubble('player', introPlayerHead);
            placeIntroBubble('monster', introMonsterHead);
        }
    }

    renderFrame(renderer, scene, camera);
}

function baseFovWithBoost(speedNorm, boostFov) {
    return BASE_FOV + speedNorm * 6 + boostFov;
}

initUI(state, {
    onStartGame: startGame,
    onActivateItem: activateInventoryItem
});
initHonorPanel((open, tabName) => setHonorOpen(open, tabName));
refreshHUD(state);
animate();

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    resizeComicRenderer(renderer);
});
// 遊戲結束／暫停選單：回主畫面
function returnToTitle() {
    flushPendingSave?.();
    startGame({ toTitle: true });
}
for (const id of ['result-title-button', 'pause-title-button']) {
    document.getElementById(id)?.addEventListener('click', (event) => {
        event.stopPropagation();
        returnToTitle();
    });
}
