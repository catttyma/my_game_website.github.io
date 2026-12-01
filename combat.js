// 肉鴿砍殺系統：小怪、太刀斬擊、彈反、升級天賦、鬼神化、死神騎士 Boss 戰
import * as THREE from 'three';
import { LANE_SPACING } from './config.js';
import { scene, applyHorizonCurve, triggerCameraShake } from './scene.js';
import { playerRoot, pursuerRoot, setPursuerOpacity } from './player.js';
import { spawnBurst, spawnParticle } from './particles.js';
import { worldEntities, smashEntity, clearAhead } from './world.js';
import { createDroneModel, getBossActor, hasBossModel } from './bosses.js';
import { showClash, updateClash, finishClash, hideClash, goClash } from './stunt-ui.js';
import {
    playSlashSound,
    playHitSound,
    playKillSound,
    playHurtSound,
    playParrySound,
    playThunderSound,
    playBossWarningSound,
    playBossRoarSound,
    playFrenzySound,
    playIaiChargeSound,
    playIaiDrawSound,
    playSheathSound,
    playIaiCutSound,
    playImpactThud,
    playArmorHitSound
} from './audio.js';

const laneX = (lane) => (lane - 1) * LANE_SPACING;
/** 某個位置是否在特技桿（橫桿）上方：怪物不得出現在橫桿上 */
function railAt(worldDistance, x) {
    for (const e of worldEntities) {
        if (e.kind !== 'grind') continue;
        const start = e.worldDistance - e.startOffset - 2;
        const end = start + e.length + 4;
        if (worldDistance >= start && worldDistance <= end && Math.abs(laneX(e.lane) - x) < 1.4) return e;
    }
    return null;
}
/** 找一條這個距離上沒有橫桿的車道（優先 preferred，其次相鄰） */
function freeLane(worldDistance, preferred) {
    const order = [preferred, preferred - 1, preferred + 1, preferred - 2, preferred + 2].filter((l) => l >= 0 && l <= 2);
    for (const lane of order) if (!railAt(worldDistance, laneX(lane))) return lane;
    return -1;
}

/** 敵人的垂直範圍（飛行怪依目前高度計算） */
function enemyBounds(enemy) {
    if (enemy.def.flying) {
        const y = enemy.mesh.position.y;
        return [y - enemy.def.half, y + enemy.def.half];
    }
    return [enemy.def.yMin, enemy.def.yMax];
}
const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// ═════════════════════ 數值設定 ═════════════════════
export const ENEMY_TYPES = {
    imp: { name: '小鬼', hp: 1, xp: 1, points: 40, coins: 1, yMin: 0, yMax: 1.1, trick: 'IMP SLICE' },
    runner: { name: '衝鋒屍', hp: 1, xp: 1, points: 50, coins: 1, yMin: 0, yMax: 1.8, speed: 7, trick: 'GHOUL CUT' },
    bat: { name: '蝙蝠', hp: 1, xp: 2, points: 60, coins: 1, flying: true, half: 0.6, trick: 'BAT DOWN' },
    drone: { name: '砲擊無人機', hp: 2, xp: 3, points: 90, coins: 2, flying: true, half: 0.55, trick: 'DRONE SCRAP' },
    crow: { name: '鴉天狗', hp: 1, xp: 2, points: 80, coins: 1, flying: true, half: 0.5, trick: 'CROW DOWN' },
    spitter: { name: '咒術師', hp: 2, xp: 2, points: 70, coins: 2, yMin: 0, yMax: 1.9, trick: 'HEX BREAK' },
    brute: { name: '重甲兵', hp: 3, xp: 4, points: 150, coins: 3, yMin: 0, yMax: 2.3, speed: 1.5, trick: 'ARMOR BREAK' }
};

export const PERKS = [
    { id: 'wave', icon: '🌊', name: '刀氣斬', max: 3, desc: ['每次斬擊射出一道刀氣（前方 18m）', '刀氣變寬，可擊中相鄰車道', '刀氣貫穿並造成雙倍傷害'] },
    { id: 'wide', icon: '🌀', name: '迴旋斬', max: 3, desc: ['斬擊範圍覆蓋三條車道', '斬擊距離 +30%', '斬擊距離再 +30%'] },
    { id: 'swift', icon: '⚡', name: '疾風連斬', max: 3, desc: ['斬擊冷卻 -25%', '冷卻再 -25%', '冷卻再 -25%'] },
    { id: 'crit', icon: '💥', name: '會心一擊', max: 3, desc: ['20% 機率暴擊（3 倍傷害）', '暴擊率提升到 40%', '暴擊率提升到 60%'] },
    { id: 'blood', icon: '❤️', name: '嗜血', max: 3, desc: ['每擊殺 15 隻恢復 1 顆心', '改為每 11 隻', '改為每 7 隻'] },
    { id: 'thunder', icon: '🌩️', name: '雷霆', max: 3, desc: ['每擊殺 8 隻，落雷劈中前方所有敵人', '改為每 6 隻', '改為每 4 隻'] },
    { id: 'gold', icon: '💰', name: '黃金收割', max: 3, desc: ['擊殺額外掉落 2 枚金幣', '額外掉落 4 枚', '額外掉落 6 枚'] },
    { id: 'iron', icon: '🛡️', name: '鐵壁', max: 3, desc: ['最大生命 +1 並回滿', '最大生命再 +1', '最大生命再 +1'] },
    { id: 'cutter', icon: '🗡️', name: '斬鐵', max: 2, desc: ['斬擊可以直接劈開路障', '連列車都能劈飛！'] },
    { id: 'frenzy', icon: '👹', name: '鬼神覺醒', max: 2, desc: ['鬼神值累積 +40%，鬼神化 +2 秒', '再 +40%，再 +2 秒'] },
    { id: 'chain', icon: '🔗', name: '殺意連鎖', max: 2, desc: ['每次擊殺倍率額外 +1', '每次擊殺倍率額外 +2'] },
    { id: 'iai', icon: '⚔️', name: '居合極意', max: 3, desc: ['拔刀斬冷卻 -30%', '蓄力速度 ×1.6，拔刀斬傷害 +50%', '滿蓄力拔刀會連斬畫面上所有敵人'] }
];

// 拔刀斬（居合）
const IAI = {
    holdToCharge: 0.32,       // 按住斬擊超過這個秒數（真實時間）就進入納刀蓄力
    levelTimes: [0, 0.45, 1.05], // 到達壱／弐／参段所需蓄力時間
    maxHold: 2.6,
    chargeTimeScale: 0.32,    // 蓄力時的子彈時間
    dashTime: 0.12,
    dash: [0, 9, 14, 19],
    reachExtra: 5,
    damage: [0, 4, 7, 12],
    cutDelay: 0.6,            // 一閃之後停格多久才斬斷（真實時間）
    cooldown: 5.5
};
const IAI_NAMES = ['', '居合・一閃', '居合・朧月', '奧義・天地一閃'];

const STREAK_CALLS = { 2: 'DOUBLE KILL!', 3: 'TRIPLE KILL!', 5: 'RAMPAGE!', 8: 'UNSTOPPABLE!', 12: 'GODLIKE!!', 20: 'LEGENDARY!!!' };
const BOSS_FIRST_AT = 750;
const BOSS_INTERVAL = 1150;
const BOSS_GAP = 16;

let ctx = null;
const enemies = [];
const projectiles = [];
const slashEffects = [];
const iaiMarks = [];
let assets = null;
let laneWarnings = [];

// ═════════════════════ 初始化／重設 ═════════════════════
export function initCombat(context) {
    ctx = context;
    assets = buildAssets();
    laneWarnings = [0, 1, 2].map((lane) => {
        const mesh = new THREE.Mesh(assets.warningGeometry, assets.warningMaterial.clone());
        mesh.rotation.x = -Math.PI / 2;
        mesh.visible = false;
        mesh.renderOrder = 2;
        scene.add(mesh);
        return mesh;
    });
}

export function resetCombat(state) {
    for (const enemy of enemies) scene.remove(enemy.mesh);
    enemies.length = 0;
    for (const p of projectiles) scene.remove(p.mesh);
    projectiles.length = 0;
    for (const fx of slashEffects) fx.mesh.parent?.remove(fx.mesh);
    slashEffects.length = 0;
    laneWarnings.forEach((mesh) => { mesh.visible = false; });
    state.combat = {
        hp: 3,
        maxHp: 3,
        invulnUntil: 0,
        xp: 0,
        level: 1,
        xpNext: 6,
        perks: {},
        kills: 0,
        bloodCounter: 0,
        thunderCounter: 0,
        streak: 0,
        streakTimer: 0,
        attack: null,
        comboStep: 0,
        lastAttackEnd: -9,
        cooldownUntil: 0,
        buffered: false,
        frenzy: 0,
        frenzyUntil: 0,
        frenzyCount: 0,
        autoSlashAt: 0,
        hitStop: 0,
        timeScale: 1,
        timeScaleUntil: 0,
        pendingLevelUps: 0,
        boss: null,
        bossIndex: 0,
        bossesDefeated: 0,
        nextBossAt: BOSS_FIRST_AT,
        slowReal: 0,
        clash: null,
        iai: { phase: 'idle', held: false, holdReal: 0, fromKey: false, chargeReal: 0, level: 0, readyAt: 0, phaseReal: 0, dashLeft: 0, targets: [], bossHit: 0 }
    };
    for (const d of bloodDecals) { scene.remove(d.mesh); d.mesh.material.dispose(); }
    bloodDecals.length = 0;
    for (const mark of iaiMarks) mark.mesh.parent?.remove(mark.mesh);
    iaiMarks.length = 0;
    state.spawnPaused = false;
}

const perkLevel = (state, id) => state.combat.perks[id] || 0;
export const isFrenzy = (state) => state.combat && state.elapsedGameTime < state.combat.frenzyUntil;
export const isBossActive = (state) => Boolean(state.combat?.boss);

// ═════════════════════ 模型素材（程序化低多邊形怪物） ═════════════════════
function buildAssets() {
    const curved = (material) => applyHorizonCurve(material);
    const mat = (color, extra = {}) => curved(new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...extra }));
    const glow = (color, intensity = 2) => curved(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity }));
    const additive = (color, opacity = 0.8) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

    // 斬擊刀光貼圖：外緣最亮、往內漸淡
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const g = canvas.getContext('2d');
    const gradient = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, 'rgba(255,255,255,0)');
    gradient.addColorStop(0.55, 'rgba(255,255,255,0)');
    gradient.addColorStop(0.86, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(0.95, 'rgba(255,255,255,1)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 256, 256);
    const slashTexture = new THREE.CanvasTexture(canvas);

    return {
        box: new THREE.BoxGeometry(1, 1, 1),
        sphere: new THREE.SphereGeometry(1, 14, 10),
        cone: new THREE.ConeGeometry(1, 1, 10),
        cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
        wing: (() => {
            const shape = new THREE.Shape();
            shape.moveTo(0, 0);
            shape.lineTo(0.75, 0.25);
            shape.lineTo(0.62, -0.05);
            shape.lineTo(0.45, 0.05);
            shape.lineTo(0.3, -0.12);
            shape.lineTo(0.15, 0.0);
            shape.lineTo(0, -0.15);
            return new THREE.ShapeGeometry(shape);
        })(),
        impBody: mat(0x4a2a6b), impBelly: mat(0x8a5ab0), horn: mat(0xd8d0c0), redEye: glow(0xff2a2a, 3), yellowEye: glow(0xffe14d, 3),
        ghoul: mat(0x5f7a5a), ghoulDark: mat(0x3a4a38), rag: mat(0x4a3a30),
        batBody: mat(0x231a2e),
        crowBody: mat(0x15121c, { roughness: 0.5 }), beak: mat(0xffb000), thruster: glow(0x55ccff, 3),
        crowWing: curved(new THREE.MeshStandardMaterial({ color: 0x1d1826, side: THREE.DoubleSide, roughness: 0.6 })), batWing: curved(new THREE.MeshStandardMaterial({ color: 0x3a2850, side: THREE.DoubleSide, roughness: 0.8 })),
        robe: mat(0x3b1f5c), robeTrim: mat(0xc9a23a, { metalness: 0.6 }), greenOrb: glow(0x5dff8a, 2.5),
        armor: mat(0x6d7580, { metalness: 0.7, roughness: 0.35 }), armorDark: mat(0x3a3f47, { metalness: 0.6 }), shield: mat(0xa8281f, { metalness: 0.3 }), spike: mat(0xe6e6e6, { metalness: 0.8 }), orangeEye: glow(0xff8a00, 3),
        slashTexture,
        slashMaterial: (color) => new THREE.MeshBasicMaterial({ map: slashTexture, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        rocketCore: glow(0xff6a00, 2.5), laserCore: glow(0xff2a2a, 4), hotGlow: additive(0xff5a1a, 0.5),
        beamMaterial: additive(0xff2a55, 0.75), shockMaterial: additive(0xffb02a, 0.9),
        orbCore: glow(0x7dffb0, 3), orbGlow: additive(0x3dff8a, 0.45), parriedCore: glow(0x7ef9ff, 3), parriedGlow: additive(0x7ef9ff, 0.5),
        sweepMaterial: additive(0xff2a6a, 0.85),
        waveMaterial: additive(0x8ff7ff, 0.85),
        decalGeometry: new THREE.PlaneGeometry(1, 1),
        warningGeometry: new THREE.PlaneGeometry(2.1, 1),
        warningMaterial: new THREE.MeshBasicMaterial({ color: 0xff2030, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
        bolt: additive(0xbfe8ff, 0.95)
    };
}

function addMesh(group, geometry, material, pos, scale, rot = [0, 0, 0]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...pos);
    mesh.scale.set(...scale);
    mesh.rotation.set(...rot);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
}

// 所有怪物都面向 +Z（朝玩家衝來的方向）
function buildEnemyMesh(type) {
    const a = assets;
    const group = new THREE.Group();
    const rig = new THREE.Group();
    group.add(rig);
    const parts = {};
    if (type === 'imp') {
        addMesh(rig, a.sphere, a.impBody, [0, 0.55, 0], [0.42, 0.48, 0.38]);
        addMesh(rig, a.sphere, a.impBelly, [0, 0.48, 0.22], [0.26, 0.3, 0.18]);
        for (const s of [-1, 1]) {
            addMesh(rig, a.cone, a.horn, [s * 0.2, 1.0, 0], [0.07, 0.28, 0.07], [0, 0, -s * 0.5]);
            addMesh(rig, a.sphere, a.yellowEye, [s * 0.13, 0.75, 0.33], [0.06, 0.07, 0.04]);
            parts[s < 0 ? 'armL' : 'armR'] = addMesh(rig, a.cyl, a.impBody, [s * 0.42, 0.5, 0.05], [0.07, 0.35, 0.07], [0, 0, s * 0.6]);
            addMesh(rig, a.cyl, a.impBody, [s * 0.16, 0.12, 0], [0.08, 0.25, 0.08]);
        }
        addMesh(rig, a.cone, a.impBody, [0, 0.35, -0.42], [0.06, 0.45, 0.06], [-1.2, 0, 0]);
    } else if (type === 'runner') {
        addMesh(rig, a.box, a.ghoul, [0, 1.15, 0.05], [0.48, 0.62, 0.3], [0.35, 0, 0]);
        addMesh(rig, a.box, a.rag, [0, 0.85, 0.0], [0.5, 0.25, 0.32]);
        addMesh(rig, a.sphere, a.ghoul, [0, 1.6, 0.25], [0.2, 0.22, 0.2]);
        for (const s of [-1, 1]) {
            addMesh(rig, a.sphere, a.redEye, [s * 0.08, 1.63, 0.43], [0.04, 0.04, 0.03]);
            parts[s < 0 ? 'legL' : 'legR'] = addMesh(rig, a.cyl, a.ghoulDark, [s * 0.14, 0.38, 0], [0.08, 0.72, 0.08]);
            parts[s < 0 ? 'armL' : 'armR'] = addMesh(rig, a.cyl, a.ghoul, [s * 0.32, 1.12, 0.32], [0.06, 0.7, 0.06], [-1.1, 0, 0]);
        }
    } else if (type === 'bat') {
        addMesh(rig, a.sphere, a.batBody, [0, 0, 0], [0.22, 0.25, 0.22]);
        for (const s of [-1, 1]) {
            addMesh(rig, a.sphere, a.redEye, [s * 0.08, 0.06, 0.2], [0.04, 0.04, 0.03]);
            addMesh(rig, a.cone, a.batBody, [s * 0.1, 0.27, 0], [0.05, 0.14, 0.05]);
            const wing = new THREE.Group();
            wing.position.set(s * 0.15, 0.02, 0);
            addMesh(wing, a.wing, a.batWing, [0, 0, 0], [s * 1.1, 1.1, 1]);
            rig.add(wing);
            parts[s < 0 ? 'wingL' : 'wingR'] = wing;
        }
    } else if (type === 'drone') {
        const model = createDroneModel();
        if (model) {
            rig.add(model);
        } else {
            addMesh(rig, a.box, a.armorDark, [0, 0, 0], [0.7, 0.45, 0.6]);
            addMesh(rig, a.sphere, a.redEye, [0, 0.05, 0.32], [0.12, 0.12, 0.05]);
            for (const s of [-1, 1]) addMesh(rig, a.cyl, a.armor, [s * 0.5, 0, 0.1], [0.08, 0.5, 0.08], [Math.PI / 2, 0, 0]);
        }
        // 底部的推進光
        parts.thruster = addMesh(rig, a.sphere, a.thruster, [0, -0.35, 0], [0.18, 0.08, 0.18]);
    } else if (type === 'crow') {
        addMesh(rig, a.sphere, a.crowBody, [0, 0, 0], [0.28, 0.24, 0.5]);
        addMesh(rig, a.sphere, a.crowBody, [0, 0.12, 0.42], [0.17, 0.17, 0.18]);
        addMesh(rig, a.cone, a.beak, [0, 0.08, 0.66], [0.07, 0.22, 0.07], [Math.PI / 2, 0, 0]);
        addMesh(rig, a.cone, a.crowBody, [0, 0, -0.62], [0.2, 0.4, 0.06], [-Math.PI / 2, 0, 0]);
        for (const s of [-1, 1]) {
            addMesh(rig, a.sphere, a.redEye, [s * 0.09, 0.18, 0.55], [0.04, 0.04, 0.03]);
            const wing = new THREE.Group();
            wing.position.set(s * 0.2, 0.05, 0.05);
            addMesh(wing, a.wing, a.crowWing, [0, 0, 0], [s * 1.9, 1.5, 1], [Math.PI / 2, 0, 0]);
            rig.add(wing);
            parts[s < 0 ? 'wingL' : 'wingR'] = wing;
        }
        // 背上的天狗面具（紅色）
        addMesh(rig, a.sphere, a.shield, [0, 0.2, 0.3], [0.1, 0.06, 0.1]);
    } else if (type === 'spitter') {
        addMesh(rig, a.cone, a.robe, [0, 0.8, 0], [0.48, 1.6, 0.48]);
        addMesh(rig, a.cyl, a.robeTrim, [0, 0.08, 0], [0.5, 0.06, 0.5]);
        addMesh(rig, a.sphere, a.robe, [0, 1.62, 0.02], [0.24, 0.26, 0.24]);
        for (const s of [-1, 1]) addMesh(rig, a.sphere, a.greenOrb, [s * 0.08, 1.62, 0.2], [0.035, 0.035, 0.03]);
        parts.orb = addMesh(rig, a.sphere, a.greenOrb, [0, 1.15, 0.5], [0.14, 0.14, 0.14]);
    } else if (type === 'brute') {
        addMesh(rig, a.box, a.armor, [0, 1.35, 0], [1.0, 1.0, 0.7]);
        addMesh(rig, a.box, a.armorDark, [0, 0.7, 0], [0.8, 0.4, 0.55]);
        addMesh(rig, a.box, a.armor, [0, 2.0, 0.05], [0.42, 0.38, 0.4]);
        for (const s of [-1, 1]) {
            addMesh(rig, a.sphere, a.orangeEye, [s * 0.1, 2.02, 0.26], [0.05, 0.035, 0.03]);
            addMesh(rig, a.cone, a.spike, [s * 0.2, 2.28, 0], [0.06, 0.25, 0.06], [0, 0, -s * 0.4]);
            addMesh(rig, a.cone, a.spike, [s * 0.55, 1.85, 0], [0.09, 0.3, 0.09], [0, 0, -s * 0.9]);
            parts[s < 0 ? 'legL' : 'legR'] = addMesh(rig, a.box, a.armorDark, [s * 0.25, 0.28, 0], [0.28, 0.56, 0.32]);
        }
        parts.shield = addMesh(rig, a.cyl, a.shield, [0.05, 1.25, 0.5], [0.5, 0.08, 0.62], [Math.PI / 2, 0, 0]);
        addMesh(rig, a.cone, a.spike, [0.05, 1.25, 0.62], [0.08, 0.22, 0.08], [Math.PI / 2, 0, 0]);
    }
    return { group, rig, parts };
}

// ═════════════════════ 生成 ═════════════════════
export function spawnEnemy(type, lane, worldDistance, extra = {}) {
    // 橫桿上方不放怪：換到沒有橫桿的車道，三條都被佔就不生成
    lane = freeLane(worldDistance, lane);
    if (lane < 0) return null;
    const def = ENEMY_TYPES[type];
    const { group, rig, parts } = buildEnemyMesh(type);
    const enemy = {
        type,
        def,
        lane,
        x: laneX(lane),
        targetLane: lane,
        worldDistance,
        hp: def.hp + (extra.bonusHp || 0),
        mesh: group,
        rig,
        parts,
        phase: Math.random() * 6,
        nextShot: 0,
        retargetAt: 0,
        dead: false,
        dying: null,
        flash: 0,
        summoned: Boolean(extra.summoned)
    };
    group.position.set(enemy.x, 0, -worldDistance);
    scene.add(group);
    enemies.push(enemy);
    return enemy;
}

/** 世界生成器呼叫：在障礙物之間的空檔放小怪 */
export function spawnGapEnemies(state, from, to, safeLanes, difficulty, blockedLanes) {
    if (!state.combat || state.combat.boss || from < 45) return;
    const length = to - from;
    if (length < 8) return;
    if (Math.random() > 0.82 + difficulty * 0.18) return;
    const lanes = [0, 1, 2].filter((lane) => !blockedLanes.has(lane));
    if (!lanes.length) return;
    const pickType = () => {
        const options = [
            ['imp', 1.0],
            ['runner', 0.3 + difficulty * 0.6],
            ['bat', 0.2 + difficulty * 0.5],
            ['drone', 0.12 + difficulty * 0.5],
            ['crow', 0.15 + difficulty * 0.45],
            ['spitter', length > 20 ? 0.15 + difficulty * 0.45 : 0],
            ['brute', 0.08 + difficulty * 0.45]
        ];
        let roll = Math.random() * options.reduce((sum, [, w]) => sum + w, 0);
        for (const [type, weight] of options) {
            roll -= weight;
            if (roll <= 0) return type;
        }
        return 'imp';
    };
    // 空中編隊：一排無人機橫跨三條車道，或一群鴉天狗輪流俯衝
    if (difficulty > 0.08 && length > 16 && Math.random() < 0.14 + difficulty * 0.12) {
        const distance = from + length * 0.5;
        if (Math.random() < 0.5) {
            for (const lane of [0, 1, 2]) spawnEnemy('drone', lane, distance + lane * 0.5);
        } else {
            for (let i = 0; i < 3 + Math.floor(difficulty * 3); i++) spawnEnemy('crow', Math.floor(Math.random() * 3), distance + i * 3.2);
        }
        return;
    }
    // 伏擊：三條車道同時站滿，逼你砍出一條路
    if (difficulty > 0.12 && length > 16 && Math.random() < 0.16 + difficulty * 0.12) {
        const distance = from + length * 0.5;
        for (const lane of lanes) spawnEnemy(Math.random() < 0.7 ? 'imp' : pickType(), lane, distance);
        return;
    }
    const count = 3 + Math.floor(Math.random() * (2.5 + difficulty * 4));
    for (let i = 0; i < count; i++) {
        spawnEnemy(pickType(), pick(lanes), from + 4 + Math.random() * Math.max(1, length - 8));
    }
}

// ═════════════════════ 斬擊 ═════════════════════
const ATTACKS = {
    slash1: { duration: 0.3, strike: 0.25, damage: 1, wide: false, color: 0xbff7ff, arc: 'horizontal' },
    slash2: { duration: 0.3, strike: 0.25, damage: 1, wide: false, color: 0xbff7ff, arc: 'backhand' },
    slash3: { duration: 0.42, strike: 0.3, damage: 2, wide: true, color: 0xffa24d, arc: 'overhead' },
    airspin: { duration: 0.38, strike: 0.3, damage: 1, wide: true, color: 0xd9b3ff, arc: 'spin' }
};

export function requestAttack(state) {
    const c = state.combat;
    if (!c || state.gameState !== 'running') return;
    if (c.iai.phase !== 'idle') return;
    const t = state.elapsedGameTime;
    if (c.attack || t < c.cooldownUntil) {
        c.buffered = true;
        return;
    }
    startAttack(state);
}

function startAttack(state) {
    const c = state.combat;
    const t = state.elapsedGameTime;
    const airborne = state.jumpInProgress || state.jumpHeight > 0.4 || state.jetpackPhase !== 'inactive';
    let type;
    if (airborne) {
        type = 'airspin';
        c.comboStep = 0;
    } else {
        c.comboStep = t - c.lastAttackEnd < 0.55 ? (c.comboStep % 3) + 1 : 1;
        type = `slash${c.comboStep}`;
    }
    const def = ATTACKS[type];
    const swift = Math.pow(0.75, perkLevel(state, 'swift'));
    const speed = isFrenzy(state) ? 0.7 : 1;
    const duration = def.duration * speed * (0.6 + 0.4 * swift);
    c.attack = { type, start: t, duration, strikeAt: t + duration * def.strike, struck: false };
    c.cooldownUntil = t + duration * 0.75 * swift;
    c.buffered = false;
    playSlashSound(type === 'slash3' ? 'finisher' : type === 'airspin' ? 'spin' : 'normal');
}

export function getAttackPose(state) {
    const iai = state.combat?.iai;
    if (iai && iai.phase === 'charge') return { type: 'iaiReady', progress: 0, charge: Math.min(1, iai.chargeReal / IAI.levelTimes[2]) };
    if (iai && (iai.phase === 'dash' || iai.phase === 'cut')) {
        const p = iai.phase === 'dash' ? 0.25 * iai.phaseReal / IAI.dashTime : 0.25 + 0.5 * Math.min(1, iai.phaseReal / IAI.cutDelay);
        return { type: 'iaiDraw', progress: p };
    }
    const attack = state.combat?.attack;
    if (!attack) return null;
    return { type: attack.type, progress: THREE.MathUtils.clamp((state.elapsedGameTime - attack.start) / attack.duration, 0, 1) };
}

function playerFeet(state) {
    return state.playerElevation + state.jumpHeight;
}

function playerHeight(state) {
    return state.movementState === 'sliding' ? 0.9 : 1.8;
}

function strike(state) {
    const c = state.combat;
    const type = c.attack.type;
    const def = ATTACKS[type];
    const frenzy = isFrenzy(state);
    const wideLv = perkLevel(state, 'wide');
    // 判定距離隨跑速放大：高速時刀光也要追得上怪
    const reach = (3.3 + (def.wide ? 0.6 : 0) + Math.min(3, (c.runSpeed || 12) * 0.16)) * (1 + (wideLv >= 2 ? 0.3 : 0) + (wideLv >= 3 ? 0.3 : 0));
    const lateral = (def.wide || wideLv >= 1 || frenzy) ? 3.3 : 1.4;
    const feet = playerFeet(state);
    const px = state.characterX;
    let hits = 0;
    let killed = 0;
    let crit = false;
    spawnSlashEffect(state, type, frenzy ? 0xff3355 : def.color);

    for (const enemy of enemies) {
        if (enemy.dead) continue;
        const ahead = enemy.worldDistance - state.distanceTravelled;
        if (ahead < -0.8 || ahead > reach) continue;
        if (Math.abs(enemy.x - px) > lateral) continue;
        const [y0, y1] = enemyBounds(enemy);
        if (y0 > feet + 3.0 || y1 < feet - 0.6) continue;
        const result = damageEnemy(state, enemy, def.damage, 'slash');
        hits++;
        if (result.crit) crit = true;
        if (result.killed) killed++;
    }
    // 彈反：砍到飛來的咒彈會原路打回去
    for (const p of projectiles) {
        if (p.owner !== 'enemy' || !p.parryable || p.dead) continue;
        const ahead = p.worldDistance - state.distanceTravelled;
        if (ahead < -0.6 || ahead > reach + 0.8 || Math.abs(p.x - px) > Math.max(1.6, lateral)) continue;
        parryProjectile(state, p);
        hits++;
    }
    // Boss 只有在暈眩、貼近時才砍得到
    const boss = c.boss;
    if (boss && boss.vulnerable && Math.abs(boss.x - px) < lateral + boss.info.hitWidth * 0.5 && boss.gap < reach + 1.6) {
        const dmg = rollDamage(state, def.damage);
        damageBoss(state, dmg.amount, dmg.crit, 'slash');
        if (dmg.crit) crit = true;
        hits++;
    }
    // 斬鐵：路障／列車一刀兩斷
    const cutter = perkLevel(state, 'cutter');
    if (cutter || frenzy) {
        for (const entity of worldEntities) {
            if (entity.knocked || entity.cleared) continue;
            const isObstacle = entity.kind === 'obstacle';
            const isTrain = entity.kind === 'train' && (cutter >= 2 || frenzy);
            if (!isObstacle && !isTrain) continue;
            const ahead = entity.worldDistance - state.distanceTravelled - (isTrain ? entity.length / 2 : 0);
            if (ahead < -0.5 || ahead > reach + 0.5 || Math.abs(laneX(entity.lane) - px) > Math.min(lateral, 1.4)) continue;
            smashEntity(entity, Math.sign(laneX(entity.lane) - px) || 1);
            ctx.addChain(isTrain ? 250 : 80, { action: true, name: isTrain ? 'TRAIN SPLITTER' : 'STEEL CUT' });
            spawnBurst(laneX(entity.lane), 1.2, -(state.distanceTravelled + Math.max(0.5, ahead)), [0xffffff, 0xffd23f, 0x9fe8ff], 22, 7, 1.1, 0.5, 4);
            hits++;
        }
    }
    // 刀氣斬：射出一道往前飛的刀氣
    const waveLv = perkLevel(state, 'wave');
    if (waveLv) spawnWave(state, waveLv);

    if (hits) {
        c.hitStop = Math.max(c.hitStop, killed && (type === 'slash3' || crit) ? 0.11 : killed ? 0.07 : 0.05);
        triggerCameraShake(crit ? 0.26 : type === 'slash3' ? 0.2 : 0.11, 0.16);
        playHitSound(crit);
        const focusPos = c.lastHitPos || null;
        if (type === 'slash3' && killed) { ctx.fx('heavy', focusPos); playImpactThud(); }
        else if (crit) ctx.fx('crit', focusPos);
        else if (killed) ctx.fx('kill', focusPos);
        else ctx.fx('hit', focusPos);
    }
}

function rollDamage(state, base) {
    const critChance = [0, 0.2, 0.4, 0.6][perkLevel(state, 'crit')];
    const crit = Math.random() < critChance || isFrenzy(state) && Math.random() < 0.3;
    return { amount: base * (crit ? 3 : 1), crit };
}

function damageEnemy(state, enemy, base, source) {
    const { amount, crit } = rollDamage(state, base);
    enemy.hp -= amount;
    enemy.flash = 0.12;
    const pos = enemy.mesh.position;
    state.combat.lastHitPos = pos.clone().setY(pos.y + 1);
    enemy.lastSlash = state.combat.attack?.type || null;
    if (enemy.type === 'drone') {
        spawnSparks(pos.clone().setY(pos.y), 0.7);
        playArmorHitSound(true);
    } else {
        spawnBlood(enemy.def.flying ? pos.clone().setY(pos.y - 0.6) : pos, slashDir(enemy), crit ? 0.55 : 0.35, enemy.def.flying ? 0.6 : 1);
        if (enemy.type === 'brute') playArmorHitSound(false);
    }
    ctx.popup(crit ? `CRIT −${amount}` : `−${amount}`, crit ? 'crit' : 'damage', new THREE.Vector3(pos.x, pos.y + 2.2, pos.z));
    if (enemy.hp <= 0) {
        killEnemy(state, enemy, source, crit);
        return { killed: true, crit };
    }
    // 沒死：被擊退一小段
    enemy.worldDistance += 0.9;
    return { killed: false, crit };
}

// ═════════════════════ 噴血特效 ═════════════════════
const BLOOD_COLORS = [0x6a000c, 0x8e0014, 0xb3001b, 0x4a0008];
const bloodDecals = [];
let bloodDecalAssets = null;

function bloodDecalMaterial() {
    if (!bloodDecalAssets) {
        bloodDecalAssets = [0, 1, 2].map((seed) => {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 128;
            const g = canvas.getContext('2d');
            let r = seed * 9301 + 49297;
            const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
            g.fillStyle = 'rgba(110, 0, 14, 0.95)';
            for (let i = 0; i < 9; i++) {
                g.beginPath();
                g.arc(64 + (rnd() - 0.5) * 50, 64 + (rnd() - 0.5) * 50, 10 + rnd() * 22, 0, Math.PI * 2);
                g.fill();
            }
            for (let i = 0; i < 18; i++) {
                const a = rnd() * Math.PI * 2;
                const d = 30 + rnd() * 30;
                g.beginPath();
                g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + rnd() * 5, 0, Math.PI * 2);
                g.fill();
            }
            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            return texture;
        });
    }
    return applyHorizonCurve(new THREE.MeshBasicMaterial({
        map: bloodDecalAssets[Math.floor(Math.random() * 3)], transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2
    }));
}

function addBloodDecal(x, z, size) {
    if (bloodDecals.length >= 28) {
        const old = bloodDecals.shift();
        scene.remove(old.mesh);
        old.mesh.material.dispose();
    }
    const mesh = new THREE.Mesh(assets.decalGeometry, bloodDecalMaterial());
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.position.set(x, 0.035, z);
    mesh.scale.setScalar(0.01);
    mesh.renderOrder = 1;
    scene.add(mesh);
    bloodDecals.push({ mesh, age: 0, size });
}

function updateBloodDecals(delta) {
    for (let i = bloodDecals.length - 1; i >= 0; i--) {
        const d = bloodDecals[i];
        d.age += delta;
        d.mesh.scale.setScalar(d.size * Math.min(1, d.age * 8));
        if (d.age > 3.5) d.mesh.material.opacity = Math.max(0, 1 - (d.age - 3.5));
        if (d.age > 4.5) {
            scene.remove(d.mesh);
            d.mesh.material.dispose();
            bloodDecals.splice(i, 1);
        }
    }
}

/** 噴血：沿揮刀方向噴出的血滴（有重力、落地）＋血霧＋地上的血跡 */
function spawnBlood(pos, dir = 0, amount = 1, height = 1) {
    const count = Math.round(22 * amount);
    for (let i = 0; i < count; i++) {
        spawnParticle({
            x: pos.x + rand(-0.15, 0.15), y: pos.y + height * rand(0.6, 1.1), z: pos.z + rand(-0.15, 0.15),
            vx: dir * rand(2, 6.5) + rand(-1.6, 1.6), vy: rand(1.5, 6.5), vz: rand(-2.5, 2.5),
            color: BLOOD_COLORS[i % BLOOD_COLORS.length], size: rand(0.55, 1.25) * (0.8 + amount * 0.2), life: rand(0.55, 0.95),
            gravity: 17, floor: true
        });
    }
    // 血霧
    for (let i = 0; i < Math.round(6 * amount); i++) {
        spawnParticle({
            x: pos.x, y: pos.y + height, z: pos.z,
            vx: dir * rand(0.5, 2) + rand(-0.8, 0.8), vy: rand(0, 1.2), vz: rand(-0.8, 0.8),
            color: 0x5a0008, size: rand(1.8, 2.8), life: rand(0.25, 0.4)
        });
    }
    if (amount >= 0.6 && pos.y < 3) addBloodDecal(pos.x + dir * rand(0.3, 1.1), pos.z + rand(-0.4, 0.4), 0.8 + amount * 0.7);
}

/** 機械怪：火花＋黑油（不流血） */
function spawnSparks(pos, amount = 1) {
    spawnBurst(pos.x, pos.y, pos.z, [0xffd23f, 0xffffff, 0xff8a1f], Math.round(18 * amount), 7, 0.7, 0.35, 9);
    spawnBurst(pos.x, pos.y, pos.z, [0x1a1a1a, 0x333333], Math.round(8 * amount), 2.5, 1.6, 0.6, 2);
}

function slashDir(enemy) {
    const attack = enemy.lastSlash;
    if (attack === 'slash1') return -1;
    if (attack === 'slash2') return 1;
    return Math.sign(enemy.x - playerRoot.position.x) || (Math.random() < 0.5 ? -1 : 1);
}

function killEnemy(state, enemy, source, crit = false) {
    const c = state.combat;
    enemy.dead = true;
    enemy.dying = { t: 0, vx: rand(-4, 4), vy: rand(5, 8), vz: rand(-9, -5), spin: rand(-12, 12) };
    const pos = enemy.mesh.position;
    if (enemy.type === 'drone') {
        spawnSparks(pos.clone().setY(pos.y), 1.6);
    } else {
        const big = enemy.type === 'brute' ? 1.6 : source === 'iai' ? 1.5 : crit ? 1.25 : 1;
        spawnBlood(enemy.def.flying ? pos.clone().setY(pos.y - 0.6) : pos, slashDir(enemy), big, enemy.def.flying ? 0.6 : (enemy.def.yMax || 1.4) * 0.6);
    }
    playKillSound(enemy.type === 'brute');
    if (enemy.type === 'drone') ctx.sound?.('drone-die');
    c.kills++;
    c.streak++;
    c.streakTimer = 2.4;
    state.runStats.kills = (state.runStats.kills || 0) + 1;
    const goldLv = perkLevel(state, 'gold');
    ctx.addCoins(enemy.def.coins + goldLv * 2, pos);
    const chainLv = perkLevel(state, 'chain');
    ctx.addChain(enemy.def.points * (crit ? 2 : 1), { action: true, name: source === 'parry' ? 'PARRY KILL' : source === 'thunder' ? 'THUNDERBOLT' : enemy.def.trick, extraMultiplier: chainLv });
    if (STREAK_CALLS[c.streak]) ctx.popup(STREAK_CALLS[c.streak], 'streak', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 3.2, playerRoot.position.z));
    gainXp(state, enemy.def.xp);
    if (!isFrenzy(state)) {
        c.frenzy = Math.min(100, c.frenzy + 7 * (1 + 0.4 * perkLevel(state, 'frenzy')));
        if (c.frenzy >= 100) startFrenzy(state);
    }
    // 嗜血
    const bloodLv = perkLevel(state, 'blood');
    if (bloodLv) {
        c.bloodCounter++;
        if (c.bloodCounter >= [0, 15, 11, 7][bloodLv]) {
            c.bloodCounter = 0;
            if (c.hp < c.maxHp) {
                c.hp++;
                ctx.popup('+1 ❤', 'heal', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.4, playerRoot.position.z));
            }
        }
    }
    // 雷霆
    const thunderLv = perkLevel(state, 'thunder');
    if (thunderLv && source !== 'thunder') {
        c.thunderCounter++;
        if (c.thunderCounter >= [0, 8, 6, 4][thunderLv]) {
            c.thunderCounter = 0;
            window.setTimeout(() => thunderStrike(state), 60);
        }
    }
}

function thunderStrike(state) {
    if (state.gameState !== 'running') return;
    playThunderSound();
    triggerCameraShake(0.3, 0.4);
    ctx.popup('KA-BOOM!', 'streak', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 3.4, playerRoot.position.z - 4));
    for (const enemy of enemies) {
        if (enemy.dead) continue;
        const ahead = enemy.worldDistance - state.distanceTravelled;
        if (ahead < 0 || ahead > 32) continue;
        spawnBolt(enemy.mesh.position);
        enemy.hp = 0;
        killEnemy(state, enemy, 'thunder');
    }
    if (state.combat.boss && state.combat.boss.phase === 'fight') {
        spawnBolt(bossRoot(state.combat.boss).position);
        damageBoss(state, 3, false, 'thunder');
    }
}

function spawnBolt(position) {
    const bolt = new THREE.Mesh(assets.box, assets.bolt);
    bolt.scale.set(0.18, 14, 0.18);
    bolt.position.set(position.x, 7, position.z);
    scene.add(bolt);
    slashEffects.push({ mesh: bolt, t: 0, life: 0.25, kind: 'bolt' });
    spawnBurst(position.x, 0.6, position.z, [0xbfe8ff, 0xffffff, 0x6aa8ff], 24, 8, 1, 0.5, 2);
}

function gainXp(state, amount) {
    const c = state.combat;
    c.xp += amount;
    while (c.xp >= c.xpNext) {
        c.xp -= c.xpNext;
        c.level++;
        c.xpNext = Math.ceil(c.xpNext * 1.4 + 3);
        c.pendingLevelUps++;
    }
    if (c.pendingLevelUps > 0) ctx.requestLevelUp();
}

function startFrenzy(state) {
    const c = state.combat;
    c.frenzyUntil = state.elapsedGameTime + 6 + 2 * perkLevel(state, 'frenzy');
    c.frenzy = 100;
    c.frenzyCount++;
    state.runStats.frenzies = (state.runStats.frenzies || 0) + 1;
    playFrenzySound();
    triggerCameraShake(0.35, 0.5);
    ctx.popup('鬼神化!!', 'frenzy', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 3.4, playerRoot.position.z));
    ctx.frenzyChanged(true);
    ctx.fx('frenzy');
}

// ═════════════════════ 玩家受傷 ═════════════════════
export function hurtPlayer(state, amount = 1, reason = '') {
    const c = state.combat;
    const t = state.elapsedGameTime;
    if (t < c.invulnUntil || isFrenzy(state) || state.gameState !== 'running') return false;
    if (state.boardCharges > 0) {
        state.boardCharges--;
        c.invulnUntil = t + 0.8;
        ctx.popup('BLOCKED!', 'powerup', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.2, playerRoot.position.z));
        return false;
    }
    if ((state.debuffs?.fragile || 0) > t) amount *= 2; // 破綻：受到的傷害加倍
    c.hp = Math.max(0, c.hp - amount);
    c.invulnUntil = t + 1.3;
    c.streak = 0;
    playHurtSound();
    triggerCameraShake(0.32, 0.35);
    ctx.hurtFlash();
    ctx.fx('hurt');
    cancelIai(state);
    ctx.popup(`OUCH! −${amount}❤`, 'bail', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.4, playerRoot.position.z));
    spawnBurst(playerRoot.position.x, playerRoot.position.y + 1.1, playerRoot.position.z, [0xff3b3b, 0xffffff], 16, 5, 0.9, 0.4, 4);
    if (c.hp <= 0) ctx.die(reason || '被怪物打倒了');
    return true;
}

// ═════════════════════ 投射物 ═════════════════════
function spawnOrb(state, x, worldDistance, opts = {}) {
    const group = new THREE.Group();
    const style = opts.style || 'orb';
    const core = new THREE.Mesh(style === 'rocket' ? assets.box : assets.sphere, style === 'orb' ? assets.orbCore : style === 'rocket' ? assets.rocketCore : assets.laserCore);
    if (style === 'rocket') core.scale.set(0.32, 0.32, 0.9);
    else if (style === 'laser') core.scale.set(0.12, 0.12, 0.6);
    else core.scale.setScalar(style === 'bomb' ? 0.34 : 0.24);
    group.add(core);
    const halo = new THREE.Mesh(assets.sphere, style === 'orb' ? assets.orbGlow : assets.hotGlow);
    halo.scale.setScalar(style === 'rocket' || style === 'bomb' ? 0.65 : 0.5);
    group.add(halo);
    if (opts.fromY !== undefined) group.userData.fromY = opts.fromY;
    group.position.set(x, opts.y ?? 1.2, -worldDistance);
    scene.add(group);
    projectiles.push({
        kind: 'orb', owner: 'enemy', parryable: true, x, y: opts.y ?? 1.2, worldDistance, worldSpeed: opts.worldSpeed ?? -9,
        relSpeed: opts.relSpeed, mesh: group, core, halo, life: 6, dead: false, damage: 1, style, fromY: opts.fromY, age: 0
    });
}

function spawnSweep(state, lane, worldDistance) {
    const geometry = new THREE.RingGeometry(0.7, 1.15, 28, 1, 0, Math.PI);
    const mesh = new THREE.Mesh(geometry, assets.sweepMaterial);
    mesh.position.set(laneX(lane), 0.05, -worldDistance);
    scene.add(mesh);
    projectiles.push({ kind: 'sweep', owner: 'enemy', parryable: false, x: laneX(lane), y: 0, worldDistance, relSpeed: 21, mesh, life: 4, dead: false, damage: 1, yMax: 1.1 });
}

function spawnShockwave(state, worldDistance) {
    // 貼地衝擊波：橫跨三條車道，只能跳過
    const geometry = new THREE.RingGeometry(3.6, 4.4, 48, 1, Math.PI * 0.1, Math.PI * 0.8);
    const mesh = new THREE.Mesh(geometry, assets.shockMaterial);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.08, -worldDistance);
    scene.add(mesh);
    projectiles.push({ kind: 'shock', owner: 'enemy', parryable: false, x: 0, y: 0, worldDistance, relSpeed: 15, mesh, life: 4, dead: false, damage: 1, yMax: 0.65, width: 4.2, depth: 0.6 });
}

let beamGeometry = null;
function spawnBeam(state, lane, life = 0.7) {
    // 天降光束：固定在玩家所在位置的某條車道（相對玩家不動），跳躍也躲不掉
    beamGeometry ??= new THREE.CylinderGeometry(0.75, 0.75, 14, 16, 1, true);
    const mesh = new THREE.Mesh(beamGeometry, assets.beamMaterial.clone());
    mesh.position.set(laneX(lane), 7, -(state.distanceTravelled));
    scene.add(mesh);
    projectiles.push({ kind: 'beam', owner: 'enemy', parryable: false, x: laneX(lane), y: 0, worldDistance: state.distanceTravelled, relSpeed: 0, mesh, life, dead: false, damage: 1, width: 1.0, depth: 1.2 });
    spawnBurst(laneX(lane), 0.3, -state.distanceTravelled, [0xff2a55, 0xffffff], 14, 6, 1, 0.4, 2);
}

function spawnWave(state, level) {
    const geometry = new THREE.RingGeometry(0.9, 1.25, 28, 1, 0, Math.PI);
    const mesh = new THREE.Mesh(geometry, assets.waveMaterial);
    const x = state.characterX;
    const worldDistance = state.distanceTravelled + 1.5;
    mesh.position.set(x, 0.3, -worldDistance);
    mesh.scale.set(level >= 2 ? 2.4 : 1, 1, 1);
    scene.add(mesh);
    projectiles.push({ kind: 'wave', owner: 'player', x, y: 0.3, worldDistance, relSpeed: -32, mesh, life: 0.6, dead: false, damage: level >= 3 ? 2 : 1, pierce: level >= 3, width: level >= 2 ? 3.3 : 1.3, hitSet: new Set() });
}

function parryProjectile(state, p) {
    p.owner = 'player';
    p.relSpeed = -30;
    p.worldSpeed = undefined;
    p.life = 2;
    p.core.material = assets.parriedCore;
    p.halo.material = assets.parriedGlow;
    p.damage = 3;
    playParrySound();
    ctx.fx('parry', p.mesh.position.clone());
    state.combat.hitStop = Math.max(state.combat.hitStop, 0.09);
    state.runStats.parries = (state.runStats.parries || 0) + 1;
    ctx.popup('PARRY!', 'parry', null);
    ctx.addChain(60, { action: true, name: 'PARRY' });
    spawnBurst(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, [0x7ef9ff, 0xffffff], 16, 6, 0.8, 0.4, 2);
}

function updateProjectiles(state, delta, runSpeed) {
    const px = state.characterX;
    const feet = playerFeet(state);
    const height = playerHeight(state);
    for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        p.life -= delta;
        const worldSpeed = p.relSpeed !== undefined ? runSpeed - p.relSpeed : p.worldSpeed;
        p.worldDistance += worldSpeed * delta;
        const ahead = p.worldDistance - state.distanceTravelled;
        p.age = (p.age || 0) + delta;
        const curY = p.fromY !== undefined && p.owner === 'enemy' ? THREE.MathUtils.lerp(p.fromY, p.y, Math.min(1, p.age / 0.9)) : p.y;
        p.mesh.position.set(p.x, p.kind === 'orb' ? curY + (p.style === 'orb' ? Math.sin(p.life * 10) * 0.08 : 0) : p.mesh.position.y, -p.worldDistance);
        if (p.kind === 'orb') p.halo.scale.setScalar((p.style === 'rocket' || p.style === 'bomb' ? 0.6 : 0.45) + Math.sin(p.life * 20) * 0.08);
        if (p.kind === 'orb' && p.style === 'rocket' && Math.random() < delta * 30) {
            spawnParticle({ x: p.x + rand(-0.1, 0.1), y: curY, z: -p.worldDistance - 0.6, vx: 0, vy: 0.5, vz: -2, color: Math.random() < 0.5 ? 0xffb000 : 0x555555, size: 0.7, life: 0.35 });
        }
        if (p.kind === 'sweep' || p.kind === 'shock') p.mesh.scale.set(p.kind === 'shock' ? 1 + p.age * 0.15 : 1 + Math.sin(p.life * 18) * 0.06, 1 + Math.sin(p.life * 18) * 0.06, 1);
        if (p.kind === 'beam') {
            p.mesh.material.opacity = Math.min(0.85, p.life * 3) * (0.75 + Math.random() * 0.25);
            p.mesh.scale.x = p.mesh.scale.z = 1 + Math.sin(p.age * 40) * 0.15;
        }
        if (p.kind === 'wave') p.mesh.material.opacity = Math.min(0.85, p.life * 2);

        if (p.owner === 'enemy' && !p.dead) {
            if (Math.abs(ahead) < (p.depth ?? 0.7) && Math.abs(p.x - px) < (p.width ?? 0.95)) {
                let top = curY + 0.3;
                let bottom = curY - 0.3;
                if (p.kind === 'sweep' || p.kind === 'shock') { bottom = 0; top = p.yMax; }
                else if (p.kind === 'beam') { bottom = -5; top = 50; }
                if (feet < top && feet + height > bottom) {
                    const reasons = { sweep: '被死神的鐮刀斬中', shock: '被衝擊波掀翻', beam: '被魔眼光束貫穿', rocket: '被火箭拳轟飛', laser: '被雷射擊中', bomb: '被魔眼炸彈炸飛' };
                    hurtPlayer(state, p.damage, reasons[p.kind] || reasons[p.style] || '被咒彈擊中');
                    if (p.kind !== 'beam') p.dead = true;
                }
            }
        } else if (p.owner === 'player' && !p.dead) {
            for (const enemy of enemies) {
                if (enemy.dead || (p.hitSet && p.hitSet.has(enemy))) continue;
                if (Math.abs(enemy.worldDistance - p.worldDistance) < 1.0 && Math.abs(enemy.x - p.x) < (p.width ?? 1.3)) {
                    p.hitSet?.add(enemy);
                    damageEnemy(state, enemy, p.damage, p.kind === 'orb' ? 'parry' : 'wave');
                    if (!p.pierce && p.kind !== 'wave') { p.dead = true; break; }
                }
            }
            const boss = state.combat.boss;
            if (boss && boss.phase === 'fight' && p.kind === 'orb' && ahead >= boss.gap - 0.8 && Math.abs(boss.x - p.x) < boss.info.hitWidth) {
                damageBoss(state, p.damage, false, 'parry');
                spawnBurst(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, [0x7ef9ff, 0xffffff, 0xff4fa3], 26, 8, 1, 0.5, 3);
                p.dead = true;
            }
            if (boss && boss.phase === 'fight' && p.kind === 'wave' && !p.hitBoss && ahead >= boss.gap - 1 && Math.abs(boss.x - p.x) < (p.width ?? 1.3) + 0.5) {
                p.hitBoss = true;
                damageBoss(state, 1, false, 'wave');
            }
        }
        if (p.dead || p.life <= 0 || ahead < -6 || ahead > 60) {
            scene.remove(p.mesh);
            if (p.kind !== 'orb' && p.kind !== 'beam') p.mesh.geometry.dispose();
            if (p.kind === 'beam') p.mesh.material.dispose();
            projectiles.splice(i, 1);
        }
    }
}

// ═════════════════════ 刀光特效 ═════════════════════
function spawnSlashEffect(state, type, color) {
    const material = assets.slashMaterial(color);
    let geometry;
    if (type === 'airspin') geometry = new THREE.RingGeometry(1.0, 2.3, 48, 1, 0, Math.PI * 2);
    else geometry = new THREE.RingGeometry(0.9, type === 'slash3' ? 2.6 : 2.2, 36, 1, 0, Math.PI);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 5;
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.set(0, 1.15, -0.4);
    if (type === 'slash3') {
        // 由上往下劈：直立的半月
        mesh.rotation.set(0, Math.PI / 2, -Math.PI / 2);
        holder.position.set(0, 0.9, -0.6);
    } else {
        mesh.rotation.x = -Math.PI / 2;
        if (type === 'slash2') mesh.scale.x = -1;
        holder.rotation.z = type === 'slash1' ? 0.25 : type === 'slash2' ? -0.25 : 0;
    }
    playerRoot.add(holder);
    slashEffects.push({ mesh: holder, inner: mesh, material, geometry, t: 0, life: type === 'slash3' ? 0.24 : 0.2, kind: type });
}

function updateSlashEffects(delta) {
    for (let i = slashEffects.length - 1; i >= 0; i--) {
        const fx = slashEffects[i];
        fx.t += delta;
        const k = fx.t / fx.life;
        if (fx.kind === 'bolt') {
            fx.mesh.material.opacity = 1 - k;
            fx.mesh.scale.x = fx.mesh.scale.z = 0.18 * (1 - k) + 0.05;
        } else {
            fx.material.opacity = Math.max(0, 1 - k * k);
            const grow = 0.85 + k * 0.35;
            fx.inner.scale.set(Math.sign(fx.inner.scale.x || 1) * grow, grow, grow);
            if (fx.kind === 'slash1') fx.mesh.rotation.y = -0.5 + k * 0.9;
            else if (fx.kind === 'slash2') fx.mesh.rotation.y = 0.5 - k * 0.9;
            else if (fx.kind === 'airspin') fx.mesh.rotation.y = k * 4;
        }
        if (fx.t >= fx.life) {
            fx.mesh.parent?.remove(fx.mesh);
            fx.geometry?.dispose();
            fx.material?.dispose();
            slashEffects.splice(i, 1);
        }
    }
}

// ═════════════════════ Boss：死神騎士 ═════════════════════
// 三種 Boss 輪流登場（每輪等級提升）
const BOSS_KINDS = ['knight', 'colossus', 'hive'];
const BOSS_INFO = {
    knight: { name: '死神騎士', en: 'DEATH KNIGHT', attacks: ['sweep', 'orbs', 'summon'], finisher: 'charge', hp: 20, gap: BOSS_GAP, hitWidth: 1.8 },
    colossus: { name: '鐵骸機兵', en: 'IRON COLOSSUS', attacks: ['slam', 'rocket', 'drones'], finisher: 'overheat', hp: 26, gap: 15, hitWidth: 2.2 },
    hive: { name: '天眼母艦', en: 'SKY HIVE', attacks: ['laser', 'bombs', 'swarm'], finisher: 'dive', hp: 22, gap: 17, hitWidth: 2.8 }
};
const CLASH_FROM_BOSS = 3;
const CLASH_POOL = ['↑', '↓', '←', '→'];
const CLASH_READY = 1.3; // 開始前的提示時間（真實秒）
const BOSS_TRIAL = {
    knight: { type: 'rings', name: '鎌返し', hint: '死神揮鎌！準備圓環 QTE', desc: '外圈縮到和內圈重疊時，按下圈內的 <kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd>（手機：點擊畫面）' },
    colossus: { type: 'mash', name: '鉄拳受け止め', hint: '機兵重拳！準備連打 QTE', desc: '時限內連按 <kbd>Space</kbd> 或 <kbd>J</kbd><kbd>K</kbd><kbd>L</kbd> 把平衡條推滿（手機：連續點擊）' },
    hive: { type: 'skill', name: '照準撹乱', hint: '母艦鎖定！準備技能檢定', desc: '指針轉進白色區域時按 <kbd>Space</kbd>，金色窄區＝極（手機：點擊畫面）' }
};
const TRIAL_WARN_TIME = 2.2; // QTE 預告文字框顯示的秒數
const CLASH_TITLES = { knight: '鍔迫り合い！', colossus: '力比べ！', hive: 'ハッキング！' };
const CLASH_KEYMAP = { arrowup: '↑', w: '↑', arrowdown: '↓', s: '↓', arrowleft: '←', a: '←', arrowright: '→', d: '→' };
const hintAt = () => new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.8, playerRoot.position.z);

function bossRoot(boss) {
    return boss.actor ? boss.actor.root : pursuerRoot;
}
function bossOpacity(boss, value) {
    if (boss.actor) boss.actor.setOpacity(value);
    else setPursuerOpacity(value);
}

function startBoss(state) {
    const c = state.combat;
    c.bossIndex++;
    let kind = BOSS_KINDS[(c.bossIndex - 1) % BOSS_KINDS.length];
    if (!hasBossModel(kind)) kind = 'knight';
    const info = BOSS_INFO[kind];
    const tier = Math.ceil(c.bossIndex / BOSS_KINDS.length);
    const maxHp = info.hp + (c.bossIndex - 1) * 8;
    c.boss = {
        kind,
        info,
        name: `${info.name} Lv.${tier}`,
        actor: kind === 'knight' ? null : getBossActor(kind),
        phase: 'warning',
        phaseStart: state.elapsedGameTime,
        hp: maxHp,
        maxHp,
        gap: 70,
        x: 0,
        y: kind === 'hive' ? 12 : 0,
        hoverY: kind === 'hive' ? 4.4 : 0,
        lane: 1,
        attack: null,
        queue: [],
        nextAttackAt: 0,
        vulnerable: false,
        rear: 0,
        swing: -1,
        flash: 0
    };
    state.spawnPaused = true;
    clearAhead(state, 30);
    for (const enemy of enemies) if (enemy.worldDistance - state.distanceTravelled > 30) enemy.dead = true, enemy.dying = { t: 1, vx: 0, vy: 0, vz: 0, spin: 0 };
    playBossWarningSound();
    ctx.bossWarning(c.bossIndex, c.boss.name);
}

function bossLaneWarning(lanes, gap, intensity) {
    laneWarnings.forEach((mesh, lane) => {
        mesh.visible = lanes.includes(lane);
        if (!mesh.visible) return;
        mesh.material.opacity = 0.18 + intensity * 0.35;
        mesh.scale.y = Math.max(1, gap);
    });
}

function placeLaneWarnings(state, gap) {
    laneWarnings.forEach((mesh, lane) => {
        if (!mesh.visible) return;
        mesh.position.set(laneX(lane), 0.06, -(state.distanceTravelled + gap / 2));
    });
}

function nextBossAttack(state) {
    const boss = state.combat.boss;
    if (!boss.queue.length) {
        // 每輪三招隨機順序，最後一定接「大招 → 破綻」（玩家輸出時間）
        boss.queue = [...boss.info.attacks].sort(() => Math.random() - 0.5);
        // 高等級 Boss（第 3 隻起）加入「鍔迫り合い」按鍵 QTE
        if (state.combat.bossIndex >= CLASH_FROM_BOSS) boss.queue.splice(1 + Math.floor(Math.random() * 2), 0, 'clash');
        // 所有 Boss：加入「迎擊 QTE」（借用特技桿的題型）
        boss.queue.splice(Math.floor(Math.random() * boss.queue.length), 0, 'trial');
        boss.queue.push(boss.info.finisher);
    }
    const type = boss.queue.shift();
    boss.attack = { type, t: 0, step: 0, data: {} };
}

function updateBoss(state, delta, runSpeed) {
    const c = state.combat;
    const boss = c.boss;
    const t = state.elapsedGameTime;
    const sinceStart = t - boss.phaseStart;
    const pace = 1 + (c.bossIndex - 1) * 0.15;
    boss.flash = Math.max(0, boss.flash - delta);
    boss.rear = Math.max(0, boss.rear - delta * 2);
    let targetGap = boss.info.gap;
    let targetY = boss.hoverY;

    if (boss.phase === 'warning') {
        targetGap = 70;
        if (sinceStart > 2.4) {
            boss.phase = 'enter';
            boss.phaseStart = t;
            bossRoot(boss).visible = true;
            bossOpacity(boss, 1);
            playBossRoarSound();
            ctx.bossBar(true, boss, c.bossIndex);
            boss.actor?.play(boss.kind === 'colossus' ? 'Jump' : 'Idle', { restart: true });
        }
    } else if (boss.phase === 'enter') {
        targetGap = boss.info.gap;
        boss.rear = Math.max(boss.rear, sinceStart > 0.8 && sinceStart < 1.8 ? 1 : 0);
        if (boss.kind === 'colossus' && sinceStart > 1.0 && !boss.landed) {
            boss.landed = true;
            triggerCameraShake(0.4, 0.5);
            ctx.sound?.('boss-land');
            ctx.fx('heavy', bossRoot(boss).position.clone().setY(2));
            boss.actor.play('Walking', { fade: 0.4 });
        }
        if (sinceStart > 2.0) {
            boss.phase = 'fight';
            boss.phaseStart = t;
            boss.nextAttackAt = t + 0.4;
        }
    } else if (boss.phase === 'fight') {
        if (!boss.attack && t >= boss.nextAttackAt) nextBossAttack(state);
        const attack = boss.attack;
        if (attack) {
            attack.t += delta * pace;
            const at = attack.t;
            if (attack.type === 'sweep') {
                // 鐮刀橫掃：預告兩條車道，之後刀氣沿著車道橫掃過來（可跳過或閃到安全車道）
                if (attack.step === 0) {
                    const safe = Math.floor(Math.random() * 3);
                    attack.data.lanes = [0, 1, 2].filter((lane) => lane !== safe);
                    attack.step = 1;
                    ctx.popup('閃到安全車道或跳過！', 'hint', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.8, playerRoot.position.z));
                }
                bossLaneWarning(attack.data.lanes, boss.gap, 0.5 + Math.sin(at * 18) * 0.5);
                boss.swing = Math.min(1, at / 1.1);
                if (at >= 1.05 && attack.step === 1) {
                    attack.step = 2;
                    for (const lane of attack.data.lanes) spawnSweep(state, lane, state.distanceTravelled + boss.gap - 1);
                    playSlashSound('finisher');
                    bossLaneWarning([], 0, 0);
                }
                if (at >= 1.7) finishBossAttack(state, 0.6);
            } else if (attack.type === 'orbs') {
                // 鬼火彈：三顆咒彈飛來，用斬擊彈回去可以重創 Boss
                if (attack.step === 0) {
                    attack.step = 1;
                    ctx.popup('砍飛咒彈反擊！', 'hint', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.8, playerRoot.position.z));
                }
                const shots = [0.6, 1.25, 1.9];
                while (attack.step - 1 < shots.length && at >= shots[attack.step - 1]) {
                    const lane = attack.step === 2 ? state.currentLane + 1 : Math.floor(Math.random() * 3);
                    spawnOrb(state, laneX(THREE.MathUtils.clamp(lane, 0, 2)), state.distanceTravelled + boss.gap - 1, { relSpeed: 12, y: 1.2 });
                    attack.step++;
                }
                boss.rear = Math.max(boss.rear, 0.3);
                if (at >= 2.8) finishBossAttack(state, 0.5);
            } else if (attack.type === 'summon') {
                // 召喚：人立怒吼，叫出一群小怪
                boss.rear = Math.max(boss.rear, at < 0.9 ? 1 : 0);
                if (at >= 0.8 && attack.step === 0) {
                    attack.step = 1;
                    playBossRoarSound();
                    const count = 3 + Math.min(3, c.bossIndex);
                    for (let i = 0; i < count; i++) {
                        const type = Math.random() < 0.35 ? 'bat' : Math.random() < 0.2 ? 'brute' : 'imp';
                        const enemy = spawnEnemy(type, i % 3, state.distanceTravelled + 10 + Math.floor(i / 3) * 3.5 + Math.random() * 1.5, { summoned: true });
                        if (enemy) spawnBurst(enemy.mesh.position.x, 0.8, enemy.mesh.position.z, [0x8a3aff, 0x111111], 14, 4, 1, 0.5, 2);
                    }
                }
                if (at >= 2.2) finishBossAttack(state, 0.4);
            } else if (attack.type === 'trial') {
                // 迎擊 QTE：先提示 → Boss 逼近 → 子彈時間中進行特技桿題型（圓環／連打／技能檢定）
                const trial = BOSS_TRIAL[boss.kind];
                if (attack.step === 0) {
                    attack.step = 1;
                    attack.data.lane = state.currentLane + 1;
                    ctx.qteWarning?.(`${trial.hint}`, trial.desc, TRIAL_WARN_TIME);
                }
                boss.lane = attack.data.lane;
                if (attack.step === 1) {
                    targetGap = 4.5;
                    boss.gap = Math.max(4.5, boss.gap - delta * 14);
                    bossLaneWarning([attack.data.lane], boss.gap, 0.35 + Math.sin(at * 10) * 0.15);
                    if (at >= TRIAL_WARN_TIME && boss.gap <= 4.6) {
                        attack.step = 2;
                        bossLaneWarning([], 0, 0);
                        attack.data.result = null;
                        c.bossTrial = attack;
                        attack.data.startedAt = at;
                        ctx.startBossQte?.(trial.type, `${trial.name}`);
                    }
                } else if (attack.step === 2) {
                    targetGap = 4.5;
                    if (attack.data.result === true) {
                        attack.step = 3;
                        attack.data.stunAt = at;
                        boss.vulnerable = true;
                        damageBoss(state, 3 + Math.floor(c.bossIndex / 2), true, 'trial');
                        ctx.popup('迎擊成功！ 破綻！', 'streak', null);
                        ctx.fx('heavy', bossRoot(boss).position.clone().setY(2));
                    } else if (attack.data.result === false) {
                        hurtPlayer(state, 1, `沒能擋下${boss.info.name}的攻擊`);
                        finishBossAttack(state, 0.6);
                    } else if (!state.qte && at - attack.data.startedAt > 0.4) {
                        // 題目沒有成功開始（例如被其他事件取消）：直接結束這招
                        c.bossTrial = null;
                        finishBossAttack(state, 0.4);
                    }
                } else if (attack.step === 3) {
                    targetGap = 4.5;
                    if (at - attack.data.stunAt > 2.2) {
                        boss.vulnerable = false;
                        finishBossAttack(state, 0.6);
                    }
                }
            } else if (attack.type === 'clash') {
                // 鍔迫り合い：Boss 逼近玩家 → 子彈時間中依序按下指定按鍵
                if (attack.step === 0) {
                    attack.data.lane = state.currentLane + 1;
                    attack.step = 1;
                    ctx.qteWarning?.(`${CLASH_TITLES[boss.kind]} 準備按鍵 QTE`, '畫面會出現最多 4 個方向鍵，<b>依序按下</b> <kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd>（或 WASD；手機點按鈕）', 1.6);
                }
                boss.lane = attack.data.lane;
                if (attack.step === 1) {
                    targetGap = 3.6;
                    boss.gap = Math.max(3.6, boss.gap - delta * 18);
                    if (boss.gap <= 3.7) {
                        attack.step = 2;
                        startClash(state);
                    }
                } else if (attack.step === 2) {
                    targetGap = 3.6;
                    if (!c.clash) {
                        if (attack.data.won) {
                            attack.step = 3;
                            attack.data.stunAt = at;
                            boss.vulnerable = true;
                        } else {
                            finishBossAttack(state, 0.6);
                        }
                    }
                } else if (attack.step === 3) {
                    targetGap = 3.6;
                    if (at - attack.data.stunAt > 2.4) {
                        boss.vulnerable = false;
                        finishBossAttack(state, 0.6);
                    }
                }
            } else if (attack.type === 'slam') {
                // 鐵骸機兵：跳起重踩，貼地衝擊波橫掃三條車道 → 只能跳過
                if (attack.step === 0) {
                    attack.step = 1;
                    attack.data.slams = c.bossIndex >= 4 ? 2 : 1;
                    attack.data.done = 0;
                    boss.actor.play('Jump', { restart: true, speed: 1.1 });
                    ctx.popup('衝擊波！跳起來！', 'hint', hintAt());
                }
                const slamAt = 0.85 + attack.data.done * 1.1;
                if (attack.data.done < attack.data.slams && at >= slamAt) {
                    attack.data.done++;
                    spawnShockwave(state, state.distanceTravelled + boss.gap - 1.5);
                    triggerCameraShake(0.35, 0.35);
                    ctx.sound?.('boss-land');
                    spawnBurst(boss.x, 0.3, bossRoot(boss).position.z + 1, [0xb0a080, 0x777777, 0xffb02a], 26, 7, 1.4, 0.6, 3);
                    if (attack.data.done < attack.data.slams) boss.actor.play('Jump', { restart: true, speed: 1.1 });
                }
                if (at >= slamAt + 0.9 && attack.data.done >= attack.data.slams) {
                    boss.actor.play('Walking');
                    finishBossAttack(state, 0.5);
                }
            } else if (attack.type === 'rocket') {
                // 火箭拳：鎖定兩條車道齊射（可以砍回去反傷）
                if (attack.step === 0) {
                    const playerLane = state.currentLane + 1;
                    const other = [0, 1, 2].filter((lane) => lane !== playerLane)[Math.floor(Math.random() * 2)];
                    attack.data.lanes = [playerLane, other];
                    attack.step = 1;
                    boss.actor.play('Punch', { restart: true, speed: 0.8 });
                    ctx.popup('火箭拳！閃開或砍回去！', 'hint', hintAt());
                }
                if (attack.step === 1) bossLaneWarning(attack.data.lanes, boss.gap, 0.5 + Math.sin(at * 18) * 0.5);
                if (attack.step === 1 && at >= 0.95) {
                    attack.step = 2;
                    bossLaneWarning([], 0, 0);
                    for (const lane of attack.data.lanes) spawnOrb(state, laneX(lane), state.distanceTravelled + boss.gap - 1, { relSpeed: 17, y: 1.15, style: 'rocket' });
                    ctx.sound?.('rocket');
                    triggerCameraShake(0.15, 0.2);
                }
                if (attack.step === 2 && c.bossIndex >= 2 && at >= 1.7) {
                    attack.step = 3;
                    boss.actor.play('Punch', { restart: true });
                    spawnOrb(state, laneX(state.currentLane + 1), state.distanceTravelled + boss.gap - 1, { relSpeed: 19, y: 1.15, style: 'rocket' });
                    ctx.sound?.('rocket');
                }
                if (at >= 2.5) {
                    boss.actor.play('Walking');
                    finishBossAttack(state, 0.5);
                }
            } else if (attack.type === 'drones' || attack.type === 'swarm') {
                // 召喚空中部隊
                if (attack.step === 0) {
                    attack.step = 1;
                    boss.actor?.play('Wave', { restart: true });
                    ctx.popup(attack.type === 'drones' ? '無人機部隊出擊！' : '魔眼放出眷屬！', 'hint', hintAt());
                }
                if (at >= 0.7 && attack.step === 1) {
                    attack.step = 2;
                    const count = 3 + Math.min(3, Math.floor(c.bossIndex / 2));
                    for (let i = 0; i < count; i++) {
                        const type = attack.type === 'drones' ? (i % 3 === 2 ? 'crow' : 'drone') : (i % 2 ? 'crow' : 'bat');
                        const enemy = spawnEnemy(type, i % 3, state.distanceTravelled + 11 + Math.floor(i / 3) * 4 + Math.random() * 1.5, { summoned: true });
                        if (enemy) spawnBurst(enemy.mesh.position.x, 2, enemy.mesh.position.z, [0xff5a1a, 0x222222], 12, 4, 1, 0.5, 2);
                    }
                }
                if (at >= 2.0) {
                    boss.actor?.play('Walking');
                    finishBossAttack(state, 0.4);
                }
            } else if (attack.type === 'overheat') {
                // 大招：逼近玩家車道連續重拳 → 過熱當機（破綻）
                if (attack.step === 0) {
                    attack.data.lane = state.currentLane + 1;
                    attack.step = 1;
                    boss.actor.play('Running', { speed: 1.3 });
                    ctx.popup('機兵暴走！離開紅色車道！', 'hint', hintAt());
                }
                boss.lane = attack.data.lane;
                if (attack.step === 1) {
                    bossLaneWarning([attack.data.lane], boss.gap, 0.5 + Math.sin(at * 22) * 0.5);
                    targetGap = 3.2;
                    boss.gap = Math.max(3.2, boss.gap - delta * 12);
                    if (boss.gap <= 3.3) {
                        attack.step = 2;
                        attack.data.punchAt = at;
                        boss.actor.play('Punch', { restart: true, speed: 1.4 });
                    }
                } else if (attack.step === 2) {
                    targetGap = 3.2;
                    if (!attack.data.hit && at - attack.data.punchAt > 0.35) {
                        attack.data.hit = true;
                        bossLaneWarning([], 0, 0);
                        triggerCameraShake(0.3, 0.3);
                        ctx.sound?.('boss-land');
                        if (Math.abs(state.characterX - boss.x) < 1.3) hurtPlayer(state, 1, '被鐵骸機兵一拳打飛');
                    }
                    if (at - attack.data.punchAt > 0.9) {
                        attack.step = 3;
                        attack.data.stunAt = at;
                        boss.vulnerable = true;
                        boss.actor.play('Sitting', { restart: true });
                        ctx.popup('OVERHEAT! 狂砍！', 'streak', hintAt());
                    }
                } else if (attack.step === 3) {
                    targetGap = 3.2;
                    if (Math.random() < delta * 25) {
                        spawnParticle({ x: boss.x + rand(-0.8, 0.8), y: rand(2, 3.6), z: bossRoot(boss).position.z + rand(-0.6, 0.6), vx: rand(-0.3, 0.3), vy: 2.2, vz: 0, color: Math.random() < 0.7 ? 0xdddddd : 0xff5a1a, size: 0.9, life: 0.6 });
                    }
                    if (at - attack.data.stunAt > 3.0 / pace + 0.4) {
                        boss.vulnerable = false;
                        boss.actor.play('Standing', { restart: true });
                        attack.step = 4;
                        attack.data.standAt = at;
                    }
                } else if (attack.step === 4 && at - attack.data.standAt > 0.8) {
                    boss.actor.play('Walking');
                    finishBossAttack(state, 0.6);
                }
            } else if (attack.type === 'laser') {
                // 天眼母艦：預告車道 → 天降光束（跳躍也躲不掉，只能換車道）
                if (attack.step === 0) {
                    const safe = Math.floor(Math.random() * 3);
                    attack.data.lanes = [0, 1, 2].filter((lane) => lane !== safe);
                    attack.data.second = c.bossIndex >= 3;
                    attack.step = 1;
                    ctx.popup('光束預告！移到安全車道！', 'hint', hintAt());
                }
                if (attack.step === 1) {
                    bossLaneWarning(attack.data.lanes, 60, 0.5 + Math.sin(at * 20) * 0.5);
                    placeLaneWarnings(state, 2);
                    if (at >= 1.25) {
                        attack.step = 2;
                        bossLaneWarning([], 0, 0);
                        for (const lane of attack.data.lanes) spawnBeam(state, lane, 0.75);
                        ctx.sound?.('laser');
                        triggerCameraShake(0.2, 0.3);
                    }
                } else if (attack.step === 2 && attack.data.second && at >= 2.1) {
                    attack.step = 3;
                    attack.data.lanes = [THREE.MathUtils.clamp(state.currentLane + 1, 0, 2)];
                    bossLaneWarning(attack.data.lanes, 60, 1);
                } else if (attack.step === 3) {
                    bossLaneWarning(attack.data.lanes, 60, 0.5 + Math.sin(at * 26) * 0.5);
                    placeLaneWarnings(state, 2);
                    if (at >= 2.9) {
                        attack.step = 4;
                        bossLaneWarning([], 0, 0);
                        spawnBeam(state, attack.data.lanes[0], 0.7);
                        ctx.sound?.('laser');
                    }
                }
                if (at >= (attack.data.second ? 3.8 : 2.6)) finishBossAttack(state, 0.5);
            } else if (attack.type === 'bombs') {
                // 魔眼炸彈：從空中落下後滾向玩家（可以砍回去）
                if (attack.step === 0) {
                    attack.step = 1;
                    ctx.popup('炸彈雨！砍回去！', 'hint', hintAt());
                }
                const drops = [0.4, 0.8, 1.2, 1.6, 2.0].slice(0, 3 + Math.min(2, c.bossIndex - 1));
                while (attack.step - 1 < drops.length && at >= drops[attack.step - 1]) {
                    const lane = attack.step % 2 === 0 ? state.currentLane + 1 : Math.floor(Math.random() * 3);
                    spawnOrb(state, laneX(THREE.MathUtils.clamp(lane, 0, 2)), state.distanceTravelled + boss.gap - 2, { relSpeed: 11, y: 1.1, fromY: boss.y - 0.5, style: 'bomb' });
                    attack.step++;
                }
                if (at >= 3.0) finishBossAttack(state, 0.4);
            } else if (attack.type === 'dive') {
                // 大招：鎖定車道俯衝撞擊 → 墜地當機（破綻）
                if (attack.step === 0) {
                    attack.data.lane = state.currentLane + 1;
                    attack.step = 1;
                    ctx.popup('母艦俯衝！快換車道！', 'hint', hintAt());
                }
                boss.lane = attack.data.lane;
                if (attack.step === 1) {
                    bossLaneWarning([attack.data.lane], boss.gap, 0.5 + Math.sin(at * 22) * 0.5);
                    targetY = boss.hoverY + 1.2;
                    if (at >= 1.1) {
                        attack.step = 2;
                        bossLaneWarning([], 0, 0);
                        ctx.sound?.('laser');
                    }
                } else if (attack.step === 2) {
                    targetGap = 2.6;
                    targetY = 1.0;
                    boss.y += (1.0 - boss.y) * (1 - Math.exp(-delta * 9));
                    boss.gap = Math.max(2.6, boss.gap - delta * 38);
                    if (boss.gap < 4.2 && !attack.data.hitChecked) {
                        attack.data.hitChecked = true;
                        if (Math.abs(state.characterX - boss.x) < 1.5) hurtPlayer(state, 1, '被天眼母艦撞飛');
                    }
                    if (boss.gap <= 2.65) {
                        attack.step = 3;
                        attack.data.stunAt = at;
                        boss.vulnerable = true;
                        triggerCameraShake(0.45, 0.5);
                        ctx.sound?.('boss-land');
                        spawnBurst(boss.x, 0.5, bossRoot(boss).position.z, [0xffb02a, 0x555555, 0xffffff], 30, 8, 1.4, 0.6, 3);
                        ctx.popup('墜機！狂砍！', 'streak', hintAt());
                    }
                } else if (attack.step === 3) {
                    targetGap = 2.6;
                    targetY = 1.0;
                    if (Math.random() < delta * 18) {
                        spawnParticle({ x: boss.x + rand(-1.5, 1.5), y: rand(0.8, 2.4), z: bossRoot(boss).position.z + rand(-1, 1), vx: rand(-1, 1), vy: rand(1, 3), vz: 0, color: Math.random() < 0.5 ? 0xffe066 : 0x7ef9ff, size: 0.6, life: 0.35 });
                    }
                    if (at - attack.data.stunAt > 3.0 / pace + 0.4) {
                        boss.vulnerable = false;
                        finishBossAttack(state, 0.8);
                    }
                }
            } else if (attack.type === 'charge') {
                // 衝鋒：鎖定玩家車道 → 預告 → 高速衝刺 → 撲空後暈眩，進入輸出時間
                if (attack.step === 0) {
                    attack.data.lane = state.currentLane + 1;
                    attack.step = 1;
                    ctx.popup('衝鋒！快換車道！', 'hint', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 2.8, playerRoot.position.z));
                }
                boss.lane = attack.data.lane;
                if (attack.step === 1) {
                    bossLaneWarning([attack.data.lane], boss.gap, 0.5 + Math.sin(at * 22) * 0.5);
                    boss.rear = Math.max(boss.rear, 0.5);
                    if (at >= 1.0) {
                        attack.step = 2;
                        bossLaneWarning([], 0, 0);
                        playBossRoarSound();
                    }
                } else if (attack.step === 2) {
                    targetGap = 2.4;
                    boss.gap = Math.max(2.4, boss.gap - delta * 42);
                    if (boss.gap < 4 && !attack.data.hitChecked) {
                        attack.data.hitChecked = true;
                        if (Math.abs(state.characterX - boss.x) < 1.3) {
                            hurtPlayer(state, 1, '被死神騎士撞飛');
                            const dodge = state.currentLane === 0 ? 1 : state.currentLane === 1 ? (Math.random() < 0.5 ? -1 : 1) : -1;
                            state.currentLane = THREE.MathUtils.clamp(state.currentLane + dodge, -1, 1);
                        }
                    }
                    if (boss.gap <= 2.45) {
                        attack.step = 3;
                        attack.data.stunAt = at;
                        boss.vulnerable = true;
                        triggerCameraShake(0.3, 0.4);
                        ctx.popup('STUNNED! 狂砍！', 'streak', new THREE.Vector3(boss.x, 3.6, pursuerRoot.position.z));
                    }
                } else if (attack.step === 3) {
                    targetGap = 2.4;
                    if (Math.random() < delta * 12) {
                        spawnParticle({ x: boss.x + rand(-0.6, 0.6), y: 3.1, z: pursuerRoot.position.z + rand(-0.6, 0.6), vx: 0, vy: 0.6, vz: 0, color: 0xffe066, size: 0.6, life: 0.4 });
                    }
                    if (at - attack.data.stunAt > 2.8 / pace + 0.4) {
                        boss.vulnerable = false;
                        finishBossAttack(state, 0.6);
                    }
                }
            }
        }
    } else if (boss.phase === 'dying') {
        // 被擊敗：慢動作中連環爆炸（死神騎士飛上天、機兵倒地、母艦墜毀）
        const k = sinceStart / 1.8;
        const root = bossRoot(boss);
        if (boss.kind === 'knight') {
            root.position.y = 0.3 + k * k * 9;
            root.rotation.x = k * 3;
            root.rotation.z = k * 5;
        } else if (boss.kind === 'colossus') {
            root.position.y = -Math.max(0, k - 0.6) * 3;
        } else {
            root.position.y = Math.max(-1.5, boss.y - k * k * 7);
            root.rotation.z = k * 2.5;
            root.rotation.x = k * 0.8;
        }
        boss.actor?.update(delta, t);
        bossOpacity(boss, Math.max(0, 1 - Math.max(0, k - 0.4) / 0.6));
        if (Math.random() < delta * 14) {
            spawnBurst(root.position.x + rand(-1.5, 1.5), root.position.y + rand(0.5, 3), root.position.z + rand(-1.5, 1.5), [0xffd23f, 0xff5a1a, 0xffffff, 0x8a3aff], 18, 8, 1.2, 0.6, 2);
        }
        if (sinceStart > 1.8) endBossFight(state, true);
        return;
    }

    // 位置：在玩家前方、面向玩家倒退騎行，懸浮起伏
    if (!(boss.attack?.type === 'charge' && boss.attack.step >= 2)) {
        boss.gap += (targetGap - boss.gap) * (1 - Math.exp(-delta * (boss.phase === 'enter' ? 2.2 : 3.5)));
    }
    if (!boss.attack || boss.attack.type !== 'charge') {
        boss.lane = boss.attack ? boss.lane : Math.round(1 + Math.sin(t * 0.7) * 0.9);
    }
    boss.x += (laneX(boss.lane) - boss.x) * (1 - Math.exp(-delta * 4));
    if (!(boss.attack?.type === 'dive' && boss.attack.step === 2)) {
        boss.y += (targetY - boss.y) * (1 - Math.exp(-delta * (boss.phase === 'enter' ? 1.6 : 3)));
    }
    if (boss.phase === 'warning') return;
    const root = bossRoot(boss);
    root.visible = true;
    if (boss.kind === 'knight') {
        root.scale.setScalar(0.85);
        root.position.set(boss.x, 0.25 + Math.sin(t * 3) * 0.15, -(state.distanceTravelled + boss.gap));
        root.rotation.set(0, Math.PI + Math.sin(t * 1.3) * 0.08, boss.vulnerable ? Math.sin(t * 9) * 0.08 : 0);
        if (boss.flash > 0) setPursuerOpacity(0.35 + (Math.sin(t * 60) > 0 ? 0.65 : 0));
        else setPursuerOpacity(1);
    } else {
        const hive = boss.kind === 'hive';
        root.scale.setScalar(hive ? 1.25 : 1.65);
        const bob = hive && !boss.vulnerable ? Math.sin(t * 2) * 0.3 : 0;
        root.position.set(boss.x, boss.y + bob, -(state.distanceTravelled + boss.gap));
        root.rotation.set(hive && boss.vulnerable ? 0.25 : 0, hive ? 0 : Math.sin(t * 1.1) * 0.12, boss.vulnerable ? Math.sin(t * 9) * (hive ? 0.12 : 0.05) : 0);
        boss.actor.update(delta, t);
        boss.actor.lookAt?.(state.characterX - boss.x);
        boss.actor.setFlash(boss.flash > 0 ? 1 : 0);
    }
    placeLaneWarnings(state, boss.gap);
    ctx.bossBarUpdate(boss.hp / boss.maxHp);
}

function finishBossAttack(state, rest) {
    const boss = state.combat.boss;
    boss.attack = null;
    boss.swing = -1;
    boss.vulnerable = false;
    bossLaneWarning([], 0, 0);
    boss.nextAttackAt = state.elapsedGameTime + rest / (1 + (state.combat.bossIndex - 1) * 0.15);
}

function damageBoss(state, amount, crit, source) {
    const c = state.combat;
    const boss = c.boss;
    if (!boss || boss.phase !== 'fight') return;
    boss.hp -= amount;
    boss.flash = 0.15;
    const pos = bossRoot(boss).position;
    ctx.sound?.('boss-hit');
    spawnBurst(pos.x, pos.y + 1.6, pos.z + 1, crit ? [0xffd23f, 0xffffff] : [0xffffff, 0x9fe8ff, 0xff4fa3], crit ? 22 : 12, 6, 1, 0.45, 3);
    ctx.popup(crit ? `CRIT −${amount}` : `−${amount}`, crit ? 'crit' : 'damage', new THREE.Vector3(pos.x, pos.y + 3.2, pos.z + 1));
    ctx.addChain(30 * amount, { action: source !== 'slash' || crit, name: source === 'parry' ? 'BOSS PARRY' : source === 'iai' ? 'BOSS ISSEN' : null });
    if (source !== 'iai') ctx.fx('bossHit', pos.clone().setY(pos.y + 1.6), crit || amount >= 3 ? 2 : 1);
    if (boss.hp <= 0) defeatBoss(state);
}

function defeatBoss(state) {
    const c = state.combat;
    const boss = c.boss;
    boss.phase = 'dying';
    boss.phaseStart = state.elapsedGameTime;
    boss.vulnerable = false;
    boss.attack = null;
    bossLaneWarning([], 0, 0);
    c.timeScale = 0.3;
    c.timeScaleUntil = state.elapsedGameTime + 0.9;
    c.bossesDefeated++;
    state.runStats.bosses = (state.runStats.bosses || 0) + 1;
    triggerCameraShake(0.5, 0.9);
    ctx.fx('bossKO', bossRoot(boss).position.clone().setY(bossRoot(boss).position.y + 1.8));
    boss.actor?.play('Death', { restart: true });
    ctx.sound?.('boss-explode');
    playBossRoarSound();
    playKillSound(true);
    ctx.popup('K.O.!!', 'ko', new THREE.Vector3(playerRoot.position.x, playerRoot.position.y + 3.2, playerRoot.position.z - 3));
    ctx.addChain(3000 * c.bossIndex, { action: true, name: `${boss.info.en} SLAIN` });
    ctx.addCoins(50 + 25 * c.bossIndex, bossRoot(boss).position);
    for (const enemy of enemies) if (!enemy.dead && enemy.summoned) killEnemy(state, enemy, 'thunder');
    c.hp = c.maxHp;
    gainXp(state, Math.max(4, c.xpNext - c.xp));
}

function endBossFight(state, defeated) {
    const c = state.combat;
    if (!c.boss) return;
    const boss = c.boss;
    c.boss = null;
    state.spawnPaused = false;
    state.spawnCursor = state.distanceTravelled + 40;
    c.nextBossAt = state.distanceTravelled + BOSS_INTERVAL;
    hideBoss(boss);
    bossLaneWarning([], 0, 0);
    ctx.bossBar(false);
    if (defeated) ctx.toast(`擊敗${boss.info.name}！金幣大放送、生命回滿！`);
}

function hideBoss(boss) {
    const root = bossRoot(boss);
    root.visible = false;
    root.rotation.set(0, 0, 0);
    root.scale.setScalar(1);
    root.position.y = 0;
    bossOpacity(boss, 1);
}

export function abortBoss(state) {
    if (state.combat) state.combat.bossTrial = null;
    if (state.combat?.clash) {
        state.combat.clash = null;
        hideClash();
    }
    if (state.combat?.boss) {
        hideBoss(state.combat.boss);
        state.combat.boss = null;
        bossLaneWarning([], 0, 0);
        ctx.bossBar(false);
        state.spawnPaused = false;
    }
}

export function getBossAnim(state) {
    const boss = state.combat?.boss;
    if (!boss || boss.kind !== 'knight') return null;
    if (boss.phase === 'dying') return { gallop: 2.5, rear: 1, swing: -1 };
    return { gallop: boss.attack?.type === 'charge' && boss.attack.step === 2 ? 2 : 1.1, rear: boss.rear, swing: boss.swing };
}

// ═════════════════════ 每幀更新 ═════════════════════
export function updateCombat(state, delta, runSpeed) {
    const c = state.combat;
    if (!c) return;
    const t = state.elapsedGameTime;
    c.runSpeed = runSpeed;

    // 斬擊時間軸
    if (c.attack) {
        if (!c.attack.struck && t >= c.attack.strikeAt) {
            c.attack.struck = true;
            strike(state);
        }
        if (t >= c.attack.start + c.attack.duration) {
            c.attack = null;
            c.lastAttackEnd = t;
        }
    }
    if (!c.attack && c.buffered && t >= c.cooldownUntil) startAttack(state);

    // 連殺計時
    if (c.streakTimer > 0) {
        c.streakTimer -= delta;
        if (c.streakTimer <= 0) c.streak = 0;
    }

    // 鬼神化：無敵、自動斬擊、紅黑氣焰
    if (isFrenzy(state)) {
        c.frenzy = Math.max(0, 100 * (c.frenzyUntil - t) / (6 + 2 * perkLevel(state, 'frenzy')));
        if (!c.attack && t >= c.autoSlashAt) {
            const target = enemies.some((enemy) => !enemy.dead && enemy.worldDistance - state.distanceTravelled < 4 && enemy.worldDistance - state.distanceTravelled > -0.5 && Math.abs(enemy.x - state.characterX) < 3.3);
            if (target) { startAttack(state); c.autoSlashAt = t + 0.12; }
        }
        if (Math.random() < delta * 30) {
            spawnParticle({
                x: playerRoot.position.x + rand(-0.5, 0.5), y: playerRoot.position.y + rand(0.2, 1.9), z: playerRoot.position.z + rand(-0.3, 0.5),
                vx: rand(-0.4, 0.4), vy: rand(1.5, 3), vz: 1.5, color: Math.random() < 0.6 ? 0xff2244 : 0x220011, size: 0.8, life: 0.4
            });
        }
    } else if (c.frenzyUntil && t >= c.frenzyUntil) {
        c.frenzyUntil = 0;
        c.frenzy = 0;
        c.invulnUntil = t + 1;
        ctx.frenzyChanged(false);
    }

    // Boss 觸發
    if (!c.boss && state.distanceTravelled >= c.nextBossAt) startBoss(state);
    if (c.boss) updateBoss(state, delta, runSpeed);

    updateEnemies(state, delta);
    updateBloodDecals(delta);
    updateProjectiles(state, delta, runSpeed);
    updateSlashEffects(delta);
}

function updateEnemies(state, delta) {
    const c = state.combat;
    const t = state.elapsedGameTime;
    const px = state.characterX;
    const feet = playerFeet(state);
    const height = playerHeight(state);
    for (let i = enemies.length - 1; i >= 0; i--) {
        const enemy = enemies[i];
        const mesh = enemy.mesh;
        if (enemy.dying) {
            const d = enemy.dying;
            d.t += delta;
            d.vy -= 20 * delta;
            mesh.position.x += d.vx * delta;
            mesh.position.y = Math.max(-2, mesh.position.y + d.vy * delta);
            mesh.position.z += d.vz * delta;
            mesh.rotation.x += d.spin * delta;
            mesh.rotation.z += d.spin * 0.7 * delta;
            mesh.scale.setScalar(Math.max(0.01, 1 - Math.max(0, d.t - 0.35) / 0.35));
            if (d.t > 0.7) {
                scene.remove(mesh);
                enemies.splice(i, 1);
            }
            continue;
        }
        const ahead = enemy.worldDistance - state.distanceTravelled;
        if (enemy.iaiMarked) {
            // 已被一閃劃過：定格等待斬斷
            enemy.mesh.position.x = enemy.x;
            continue;
        }
        if (ahead < -12) {
            scene.remove(mesh);
            enemies.splice(i, 1);
            continue;
        }
        enemy.phase += delta;
        const p = enemy.phase;
        const near = ahead < 42;
        let y = 0;
        // 走到橫桿上方的怪：往旁邊沒有橫桿的車道閃開
        if (!enemy.def.flying || enemy.type === 'bat' || enemy.type === 'drone') {
            const laneNow = Math.round(enemy.x / LANE_SPACING) + 1;
            if (railAt(enemy.worldDistance, laneX(THREE.MathUtils.clamp(enemy.def.flying ? enemy.targetLane : laneNow, 0, 2)))) {
                const free = freeLane(enemy.worldDistance, laneNow);
                if (free >= 0) {
                    enemy.targetLane = free;
                    enemy.lane = free;
                }
            }
            if (!enemy.def.flying) enemy.x += (laneX(enemy.lane) - enemy.x) * (1 - Math.exp(-delta * 6));
        }

        if (enemy.type === 'imp') {
            y = Math.abs(Math.sin(p * 6)) * 0.35;
            enemy.parts.armL.rotation.z = -0.6 - Math.sin(p * 12) * 0.5;
            enemy.parts.armR.rotation.z = 0.6 + Math.sin(p * 12) * 0.5;
        } else if (enemy.type === 'runner') {
            if (near && ahead > -1) enemy.worldDistance -= enemy.def.speed * delta;
            const s = Math.sin(p * 14);
            enemy.parts.legL.rotation.x = s * 0.7;
            enemy.parts.legR.rotation.x = -s * 0.7;
            enemy.parts.armL.rotation.x = -1.1 + s * 0.4;
            enemy.parts.armR.rotation.x = -1.1 - s * 0.4;
            y = Math.abs(s) * 0.08;
        } else if (enemy.type === 'bat') {
            // 蝙蝠會在車道間游移，逼你看準時機
            if (near && t > enemy.retargetAt) {
                enemy.retargetAt = t + rand(0.9, 1.6);
                enemy.targetLane = Math.max(0, freeLane(enemy.worldDistance, THREE.MathUtils.clamp(state.currentLane + 1 + Math.round(rand(-1, 1)), 0, 2)));
            }
            enemy.x += (laneX(enemy.targetLane) - enemy.x) * (1 - Math.exp(-delta * 2.5));
            y = 1.9 + Math.sin(p * 4) * 0.25;
            const flap = Math.sin(p * 22) * 0.9;
            enemy.parts.wingL.rotation.y = flap;
            enemy.parts.wingR.rotation.y = -flap;
        } else if (enemy.type === 'drone') {
            // 砲擊無人機：在車道間平移、定時射出紅色雷射彈（可彈反）
            if (near && t > enemy.retargetAt) {
                enemy.retargetAt = t + rand(1.4, 2.4);
                enemy.targetLane = Math.max(0, freeLane(enemy.worldDistance, Math.floor(Math.random() * 3)));
            }
            enemy.x += (laneX(enemy.targetLane) - enemy.x) * (1 - Math.exp(-delta * 1.6));
            y = 2.0 + Math.sin(p * 3) * 0.18;
            enemy.rig.rotation.z = (laneX(enemy.targetLane) - enemy.x) * -0.15;
            enemy.parts.thruster.scale.y = 0.08 + Math.random() * 0.06;
            if (ahead > 8 && ahead < 30 && t >= enemy.nextShot) {
                if (enemy.nextShot > 0) {
                    spawnOrb(state, enemy.x, enemy.worldDistance - 0.6, { worldSpeed: -11, y: 1.25, style: 'laser' });
                    ctx.sound?.('drone-shot');
                }
                enemy.nextShot = t + rand(1.8, 2.6);
            }
        } else if (enemy.type === 'crow') {
            // 鴉天狗：高空盤旋 → 鎖定玩家車道俯衝 → 貼地掠過
            if (ahead > 24) {
                y = 5.5 + Math.sin(p * 2) * 0.4;
                enemy.x = laneX(enemy.lane) + Math.sin(p * 1.5) * 1.2;
                enemy.targetLane = enemy.lane;
                const flap = Math.sin(p * 10) * 0.8;
                enemy.parts.wingL.rotation.z = flap;
                enemy.parts.wingR.rotation.z = -flap;
            } else {
                if (!enemy.diving) {
                    enemy.diving = true;
                    enemy.targetLane = Math.max(0, freeLane(enemy.worldDistance - 16, THREE.MathUtils.clamp(state.currentLane + 1, 0, 2)));
                    ctx.sound?.('crow');
                }
                const k = THREE.MathUtils.clamp((24 - ahead) / 16, 0, 1);
                y = THREE.MathUtils.lerp(5.5, 1.15, k * k * (3 - 2 * k));
                enemy.x += (laneX(enemy.targetLane) - enemy.x) * (1 - Math.exp(-delta * 4));
                enemy.worldDistance -= delta * 6 * (1 - k * 0.5);
                enemy.parts.wingL.rotation.z = 0.9 - k * 0.6;
                enemy.parts.wingR.rotation.z = -0.9 + k * 0.6;
                enemy.rig.rotation.x = (1 - k) * 0.5;
            }
        } else if (enemy.type === 'spitter') {
            y = 0.15 + Math.sin(p * 2) * 0.1;
            const charging = t > enemy.nextShot - 0.5;
            enemy.parts.orb.scale.setScalar(charging ? 0.14 + Math.sin(p * 30) * 0.05 + 0.06 : 0.14);
            if (ahead > 7 && ahead < 34 && t >= enemy.nextShot) {
                if (enemy.nextShot > 0) spawnOrb(state, enemy.x, enemy.worldDistance - 0.6, { worldSpeed: -9, y: 1.15 });
                enemy.nextShot = t + 2.1;
            }
        } else if (enemy.type === 'brute') {
            if (near && ahead > 0.5) enemy.worldDistance -= enemy.def.speed * delta;
            const s = Math.sin(p * 5);
            enemy.parts.legL.rotation.x = s * 0.4;
            enemy.parts.legR.rotation.x = -s * 0.4;
            y = Math.abs(s) * 0.05;
            enemy.parts.shield.rotation.z = Math.sin(p * 2.5) * 0.1;
        }
        if (enemy.flash > 0) {
            enemy.flash -= delta;
            enemy.rig.scale.setScalar(1 + enemy.flash * 2);
        } else {
            enemy.rig.scale.setScalar(1);
        }
        mesh.position.set(enemy.x, y, -enemy.worldDistance);
        mesh.rotation.y = Math.atan2(px - enemy.x, 6) * 0.6;

        // 被行駛中的列車輾過
        for (const entity of worldEntities) {
            if (entity.kind !== 'train' || entity.knocked || !entity.active) continue;
            if (Math.abs(entity.worldDistance - enemy.worldDistance) < entity.length / 2 && Math.abs(laneX(entity.lane) - enemy.x) < 1.2 && enemy.type !== 'bat') {
                killEnemy(state, enemy, 'roadkill');
                ctx.popup('ROADKILL!', 'streak', mesh.position.clone().add(new THREE.Vector3(0, 2, 0)));
                break;
            }
        }
        if (enemy.dead) continue;

        // 撞到玩家
        if (Math.abs(ahead) < 0.85 && Math.abs(enemy.x - px) < 0.95) {
            const [enemyBottom, enemyTop] = enemy.def.flying ? [y - enemy.def.half * 0.7, y + enemy.def.half * 0.7] : [enemy.def.yMin, enemy.def.yMax];
            if (feet < enemyTop && feet + height > enemyBottom) {
                if (isFrenzy(state)) {
                    killEnemy(state, enemy, 'frenzy');
                } else if (hurtPlayer(state, 1, `被${enemy.def.name}擊倒了`)) {
                    killEnemy(state, enemy, 'contact');
                    state.combat.streak = 0;
                }
            }
        }
    }
}

// ═════════════════════ 天賦 ═════════════════════
export function rollPerkChoices(state) {
    const available = PERKS.filter((perk) => perkLevel(state, perk.id) < perk.max);
    const shuffled = available.sort(() => Math.random() - 0.5);
    return shuffled.slice(0, 3).map((perk) => ({ ...perk, level: perkLevel(state, perk.id) }));
}

export function applyPerk(state, id) {
    const c = state.combat;
    c.perks[id] = (c.perks[id] || 0) + 1;
    if (id === 'iron') {
        c.maxHp++;
        c.hp = c.maxHp;
    }
    c.pendingLevelUps = Math.max(0, c.pendingLevelUps - 1);
}

export function getCombatSnapshot(state) {
    const c = state.combat;
    return {
        hp: c.hp, maxHp: c.maxHp, level: c.level, xp: c.xp, xpNext: c.xpNext,
        frenzy: c.frenzy, frenzyActive: isFrenzy(state), kills: c.kills,
        invulnerable: state.elapsedGameTime < c.invulnUntil,
        iaiReady: c.iai.phase === 'idle' && state.elapsedGameTime >= c.iai.readyAt,
        iaiCharge: c.iai.phase === 'idle'
            ? 1 - Math.max(0, c.iai.readyAt - state.elapsedGameTime) / iaiCooldown(state)
            : 1,
        iaiPhase: c.iai.phase,
        iaiLevel: c.iai.level
    };
}

export function debugEnemies() { return enemies; }

// ═════════════════════ 拔刀斬（居合） ═════════════════════
const iaiCooldown = (state) => IAI.cooldown * (perkLevel(state, 'iai') >= 1 ? 0.7 : 1);

export function isIaiReady(state) {
    const c = state.combat;
    return Boolean(c) && c.iai.phase === 'idle' && state.elapsedGameTime >= c.iai.readyAt;
}

/** 斬擊鍵按下（keyKind = 'slash'：先揮一刀、按住才蓄力；'iai'：Q 鍵直接蓄力） */
export function iaiPress(state, keyKind = 'slash') {
    const c = state.combat;
    if (!c || state.gameState !== 'running') return;
    c.iai.held = true;
    c.iai.holdReal = 0;
    c.iai.fromKey = keyKind === 'iai';
    if (keyKind === 'iai') {
        if (!isIaiReady(state)) ctx.popup('拔刀冷卻中…', 'hint', null);
        else beginIaiCharge(state);
    }
}

/** 斬擊鍵放開 */
export function iaiRelease(state) {
    const c = state.combat;
    if (!c) return;
    c.iai.held = false;
    if (c.iai.phase === 'charge') releaseIai(state);
}

function beginIaiCharge(state) {
    const c = state.combat;
    const iai = c.iai;
    if (!isIaiReady(state) || state.jetpackPhase !== 'inactive') return;
    iai.phase = 'charge';
    iai.chargeReal = 0;
    iai.level = 1;
    c.attack = null;
    c.buffered = false;
    ctx.fx('iaiCharge');
    playIaiChargeSound(1);
    ctx.popup('納刀…', 'hint', null);
}

function cancelIai(state) {
    const iai = state.combat?.iai;
    if (!iai || iai.phase !== 'charge') return;
    iai.phase = 'idle';
    iai.readyAt = state.elapsedGameTime + 1.2;
    ctx.fx('iaiCancel');
}

function releaseIai(state) {
    const c = state.combat;
    const iai = c.iai;
    const level = iai.level;
    iai.phase = 'dash';
    iai.phaseReal = 0;
    const dashDistance = IAI.dash[level];
    iai.dashLeft = dashDistance;
    c.invulnUntil = Math.max(c.invulnUntil, state.elapsedGameTime + 2);

    // 一閃路徑上的目標：壱段只砍本車道與相鄰，弐段以上整排
    const px = state.characterX;
    const lateral = level >= 2 ? 3.6 : 1.6;
    const reach = dashDistance + IAI.reachExtra;
    const fullScreen = level >= 3 && perkLevel(state, 'iai') >= 3;
    iai.targets = [];
    for (const enemy of enemies) {
        if (enemy.dead) continue;
        const ahead = enemy.worldDistance - state.distanceTravelled;
        const inPath = ahead > -1 && ahead < reach && Math.abs(enemy.x - px) < lateral;
        const onScreen = fullScreen && ahead > -1 && ahead < 45;
        if (!inPath && !onScreen) continue;
        enemy.iaiMarked = true;
        iai.targets.push(enemy);
        addIaiMark(enemy.mesh.position.clone().setY(enemy.mesh.position.y + (enemy.def.flying ? 0 : 1.0)), 1.6, Math.random() * 0.8 - 0.4);
    }
    // 魂球一起斬掉
    for (const p of projectiles) {
        const ahead = p.worldDistance - state.distanceTravelled;
        if (p.owner === 'enemy' && !p.dead && ahead > -1 && ahead < reach && Math.abs(p.x - px) < lateral) parryProjectile(state, p);
    }
    // 路障、列車：一刀兩斷（停格結束後才飛出去）
    for (const entity of worldEntities) {
        if (entity.knocked || entity.cleared) continue;
        if (entity.kind !== 'obstacle' && entity.kind !== 'train') continue;
        const ahead = entity.worldDistance - state.distanceTravelled - (entity.kind === 'train' ? entity.length / 2 : 0);
        if (ahead < -2 || ahead > reach || Math.abs(laneX(entity.lane) - px) > lateral) continue;
        smashEntity(entity, Math.sign(laneX(entity.lane) - px) || (Math.random() < 0.5 ? -1 : 1));
        addIaiMark(new THREE.Vector3(laneX(entity.lane), 1.6, -(state.distanceTravelled + Math.max(1, ahead))), 3, Math.random() * 0.5 - 0.25);
        iai.targets.push(null);
    }
    // Boss：弐段以上的一閃可以無視防禦
    iai.bossHit = 0;
    const boss = c.boss;
    if (boss && boss.phase === 'fight' && level >= 2 && boss.gap < reach + 6) {
        const mult = perkLevel(state, 'iai') >= 2 ? 1.5 : 1;
        iai.bossHit = Math.round(IAI.damage[level] * mult * (boss.vulnerable ? 1.5 : 1));
        addIaiMark(bossRoot(boss).position.clone().setY(bossRoot(boss).position.y + 2.2), 4, -0.3);
    }
    // 跨越整個衝刺距離的一道長光
    addIaiLine(state, px, dashDistance + 4, level >= 2 ? 7.5 : 2.6);

    playIaiDrawSound();
    ctx.fx('iaiRelease', null, level);
    triggerCameraShake(0.25, 0.2);
    ctx.popup(IAI_NAMES[level], 'iai', null);
}

function addIaiMark(position, length, tilt) {
    const geometry = new THREE.PlaneGeometry(length, 0.08);
    const material = applyHorizonCurve(assets.slashMaterial(0xffffff));
    material.opacity = 1;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(position);
    mesh.rotation.z = tilt;
    mesh.renderOrder = 6;
    scene.add(mesh);
    iaiMarks.push({ mesh, geometry, material, kind: 'mark', t: 0 });
}

function addIaiLine(state, x, length, width) {
    const geometry = new THREE.PlaneGeometry(width, length);
    const material = applyHorizonCurve(assets.slashMaterial(0xe6fbff));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 1.15, -(state.distanceTravelled + length / 2 - 1));
    mesh.scale.y = 0.02;
    mesh.renderOrder = 6;
    scene.add(mesh);
    iaiMarks.push({ mesh, geometry, material, kind: 'line', t: 0 });
}

function updateIaiMarks(rawDelta, phase) {
    for (let i = iaiMarks.length - 1; i >= 0; i--) {
        const m = iaiMarks[i];
        m.t += rawDelta;
        if (m.kind === 'line') {
            if (phase === 'dash' || phase === 'cut') {
                m.mesh.scale.y = Math.min(1, m.mesh.scale.y + rawDelta * 12);
                m.mesh.scale.x = 0.06 + Math.max(0, 0.12 - m.t) * 3;
                m.material.opacity = 1;
            } else {
                m.mesh.scale.x += rawDelta * 6;
                m.material.opacity -= rawDelta * 3.5;
            }
        } else if (phase === 'dash' || phase === 'cut') {
            m.mesh.scale.x = Math.min(1, m.t * 9);
            m.mesh.scale.y = 1 + Math.sin(m.t * 60) * 0.3;
        } else {
            m.mesh.scale.y += rawDelta * 40;
            m.material.opacity -= rawDelta * 4;
        }
        if (m.material.opacity <= 0) {
            scene.remove(m.mesh);
            m.geometry.dispose();
            m.material.dispose();
            iaiMarks.splice(i, 1);
        }
    }
}

function finishIaiCut(state) {
    const c = state.combat;
    const iai = c.iai;
    const level = iai.level;
    iai.phase = 'idle';
    iai.readyAt = state.elapsedGameTime + iaiCooldown(state);
    const mult = perkLevel(state, 'iai') >= 2 ? 1.5 : 1;
    let killed = 0;
    for (const enemy of iai.targets) {
        if (!enemy || enemy.dead) continue;
        enemy.iaiMarked = false;
        enemy.hp -= IAI.damage[level] * mult;
        if (enemy.hp <= 0) {
            killEnemy(state, enemy, 'iai', true);
            enemy.dying.vy *= 1.4;
            enemy.dying.vx *= 1.8;
            killed++;
        } else {
            enemy.flash = 0.2;
            enemy.worldDistance += 3;
        }
        const p = enemy.mesh.position;
        if (enemy.type !== 'drone') spawnBlood(p, Math.random() < 0.5 ? -1 : 1, 0.8, 1);
    }
    for (const enemy of enemies) enemy.iaiMarked = false;
    if (iai.bossHit && c.boss) damageBoss(state, iai.bossHit, true, 'iai');
    const cuts = iai.targets.length + (iai.bossHit ? 1 : 0);
    if (cuts) {
        ctx.addChain(150 * level * Math.max(1, cuts), { action: true, name: cuts >= 3 ? `${IAI_NAMES[level]} ×${cuts}` : IAI_NAMES[level], extraMultiplier: level - 1 });
    }
    iai.targets = [];
    c.attack = { type: 'iaiSheath', start: state.elapsedGameTime, duration: 0.45, strikeAt: Infinity, struck: true };
    c.invulnUntil = Math.max(c.invulnUntil, state.elapsedGameTime + 0.6);
    playSheathSound();
    playIaiCutSound(level >= 3 || killed >= 4, cuts > 0);
    triggerCameraShake(0.45 + level * 0.1, 0.5);
    ctx.fx('iaiCut', null, level);
    if (killed >= 2) ctx.popup(`${killed} 斬！`, 'streak', null);
}

/**
 * 每幀以「真實時間」呼叫，回傳這一幀模擬的時間倍率。
 * 處理打擊停頓、Boss 擊破慢動作、拔刀斬的子彈時間／衝刺／停格。
 */
export function combatTimeScale(state, rawDelta) {
    const c = state.combat;
    if (!c || state.gameState !== 'running') return 1;
    const iai = c.iai;
    let scale = 1;

    // 按住斬擊鍵 → 進入納刀蓄力
    if (iai.held && iai.phase === 'idle' && !iai.fromKey) {
        iai.holdReal += rawDelta;
        if (iai.holdReal >= IAI.holdToCharge && isIaiReady(state)) beginIaiCharge(state);
    }
    if (iai.phase === 'charge') {
        const speed = perkLevel(state, 'iai') >= 2 ? 1.6 : 1;
        iai.chargeReal += rawDelta * speed;
        const level = iai.chargeReal >= IAI.levelTimes[2] ? 3 : iai.chargeReal >= IAI.levelTimes[1] ? 2 : 1;
        if (level > iai.level) {
            iai.level = level;
            playIaiChargeSound(level);
            ctx.fx('iaiLevel', null, level);
            ctx.popup(level === 2 ? '弐' : '参 MAX', 'iai-level', null);
        }
        if (iai.chargeReal > IAI.maxHold * speed) releaseIai(state);
        else scale = IAI.chargeTimeScale;
        // 蓄力時刀身周圍的氣
        if (Math.random() < rawDelta * 40) {
            spawnParticle({
                x: playerRoot.position.x + rand(-0.8, 0.8), y: playerRoot.position.y + rand(0.2, 1.6), z: playerRoot.position.z + rand(-0.6, 0.6),
                vx: rand(-0.3, 0.3), vy: rand(0.5, 1.5), vz: 0, color: iai.level >= 3 ? 0xff2244 : 0xffffff, size: 0.6, life: 0.5
            });
        }
    }
    if (iai.phase === 'dash') {
        iai.phaseReal += rawDelta;
        const step = Math.min(iai.dashLeft, IAI.dash[iai.level] * rawDelta / IAI.dashTime);
        state.distanceTravelled += step;
        iai.dashLeft -= step;
        scale = 0.02;
        if (iai.dashLeft <= 0.001) {
            iai.phase = 'cut';
            iai.phaseReal = 0;
        }
    } else if (iai.phase === 'cut') {
        iai.phaseReal += rawDelta;
        scale = 0.04;
        if (iai.phaseReal >= IAI.cutDelay) {
            finishIaiCut(state);
            c.hitStop = 0.08;
        }
    }
    updateIaiMarks(rawDelta, iai.phase);
    scale = Math.min(scale, updateClashTimer(state, rawDelta));

    if (c.hitStop > 0) {
        c.hitStop -= rawDelta;
        scale = Math.min(scale, 0.04);
    } else if (c.timeScale < 1) {
        c.slowReal += rawDelta;
        scale = Math.min(scale, c.timeScale);
        if (c.slowReal > 1.3) {
            c.timeScale = 1;
            c.slowReal = 0;
        }
    }
    return scale;
}

/** 拔刀斬進行中（衝刺或停格），世界碰撞一律視為「斬開」 */
export function isIaiActive(state) {
    const phase = state.combat?.iai?.phase;
    return phase === 'dash' || phase === 'cut';
}

// ═════════════════════ Boss 鍔迫り合い（按鍵 QTE） ═════════════════════
function startClash(state) {
    const c = state.combat;
    const boss = c.boss;
    // 按鍵數量上限 4 個：第 3 隻 Boss 3 鍵，之後 4 鍵；越後面時限越緊
    const length = Math.min(4, 3 + Math.floor((c.bossIndex - CLASH_FROM_BOSS + 1) / 2));
    const sequence = Array.from({ length }, () => CLASH_POOL[Math.floor(Math.random() * CLASH_POOL.length)]);
    const perKey = Math.max(0.34, 0.5 - (c.bossIndex - CLASH_FROM_BOSS) * 0.03);
    c.clash = { sequence, index: 0, elapsed: 0, limit: 0.8 + perKey * length, ready: CLASH_READY };
    ctx.qteWarningHide?.();
    showClash(`準備！ ${CLASH_TITLES[boss.kind]}`, sequence, CLASH_POOL, (key) => clashInput(state, key));
    playBossRoarSound();
    triggerCameraShake(0.25, 0.3);
    ctx.fx('clashStart', bossRoot(boss).position.clone().setY(2));
}

export function isClashActive(state) {
    return Boolean(state.combat?.clash);
}

/** 鍔迫り合い的輸入：key 可以是鍵盤按鍵（小寫）或觸控按鈕的符號 */
export function clashInput(state, key) {
    const c = state.combat;
    const clash = c?.clash;
    if (!clash || clash.ready > 0) return; // 提示階段不接受輸入
    const symbol = CLASH_POOL.includes(key) ? key : CLASH_KEYMAP[key];
    if (!symbol) return;
    if (symbol === clash.sequence[clash.index]) {
        clash.index++;
        playHitSound(false);
        triggerCameraShake(0.06, 0.08);
        if (clash.index >= clash.sequence.length) resolveClash(state, true);
        else updateClash(clash.index, 1 - clash.elapsed / clash.limit);
    } else {
        resolveClash(state, false, clash.index);
    }
}

function resolveClash(state, won, wrongIndex = -1) {
    const c = state.combat;
    const boss = c.boss;
    c.clash = null;
    finishClash(won, wrongIndex);
    ctx.fx('clashEnd');
    if (boss?.attack?.type === 'clash') boss.attack.data.won = won;
    if (won) {
        playIaiCutSound(true);
        ctx.fx('heavy', bossRoot(boss).position.clone().setY(2));
        ctx.popup('押し勝った！ 破綻！', 'streak', null);
        ctx.addChain(400, { action: true, name: 'BLADE LOCK WIN' });
        damageBoss(state, 3 + Math.floor(c.bossIndex / 2), true, 'clash');
        c.hitStop = 0.12;
    } else {
        ctx.popup('押し負けた…', 'bail', null);
        hurtPlayer(state, 1, `在${boss?.info.name || 'Boss'}的鍔迫り合い中落敗`);
        triggerCameraShake(0.4, 0.4);
    }
}

/** 鍔迫り合い進行中（真實時間）：回傳時間倍率 */
function updateClashTimer(state, rawDelta) {
    const clash = state.combat.clash;
    if (!clash) return 1;
    if (!state.combat.boss) {
        state.combat.clash = null;
        hideClash();
        return 1;
    }
    if (clash.ready > 0) {
        clash.ready -= rawDelta;
        updateClash(-1, 1);
        if (clash.ready <= 0) {
            goClash(CLASH_TITLES[state.combat.boss.kind]);
            playHitSound(true);
        }
        return 0.08;
    }
    clash.elapsed += rawDelta;
    updateClash(clash.index, 1 - clash.elapsed / clash.limit);
    if (clash.elapsed >= clash.limit) resolveClash(state, false, clash.index);
    return 0.08;
}

/** 主程式回報 Boss 迎擊 QTE 的結果 */
export function bossQteResult(state, success) {
    const attack = state.combat?.bossTrial;
    if (!attack) return;
    state.combat.bossTrial = null;
    attack.data.result = Boolean(success);
}
