// 戰鬥演出導演：衝擊幀（黑白反轉）、漫畫集中線、色散、放射模糊、去色、閃光、鏡頭推近與傾斜、電影黑邊、墨痕斬線
// 參考手繪作畫（sakuga）格鬥動畫的語彙：重擊瞬間插入 1–3 格高對比衝擊幀、集中線、停格後再爆開
import * as THREE from 'three';
import { setPostFX } from './comic.js';

const fx = {
    impactQueue: [],      // [{ mode, time }]，mode：1 反白、2 黑白、3 紅黑
    impactMode: 0,
    flash: 0, flashDecay: 6, flashColor: new THREE.Color(1, 1, 1),
    chroma: 0,
    zoomBlur: 0,
    focus: 0, focusTarget: 0,
    focusCenter: new THREE.Vector2(0.5, 0.55),
    desat: 0, desatTarget: 0,
    fovKick: 0,
    roll: 0, rollTarget: 0,
    time: 0,
    shockCenter: new THREE.Vector2(0.5, 0.5), shockRadius: 0, shockStrength: 0, shockAge: 9
};

const projectVec = new THREE.Vector3();
let camera = null;

// 電影黑邊與墨痕斬線（DOM）
const bars = document.createElement('div');
bars.id = 'cine-bars';
bars.innerHTML = '<i></i><i></i>';
document.body.appendChild(bars);

const inkSlash = document.createElement('div');
inkSlash.id = 'ink-slash';
inkSlash.innerHTML = `
    <svg viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
        <path class="ink-stroke" d="M-40 470 C 260 380, 620 250, 1040 120" />
        <path class="ink-core" d="M-40 470 C 260 380, 620 250, 1040 120" />
    </svg>
    <b class="ink-kanji">斬</b>`;
document.body.appendChild(inkSlash);

export function initCombatFX(cam) {
    camera = cam;
}

function toScreen(worldPos) {
    if (!camera || !worldPos) return null;
    projectVec.copy(worldPos).project(camera);
    if (projectVec.z > 1) return null;
    return new THREE.Vector2(projectVec.x * 0.5 + 0.5, projectVec.y * 0.5 + 0.5);
}

function setFocus(worldPos) {
    const p = toScreen(worldPos);
    if (p) fx.focusCenter.set(THREE.MathUtils.clamp(p.x, 0.15, 0.85), THREE.MathUtils.clamp(p.y, 0.2, 0.85));
}

/**
 * 打擊強調：原本的多格黑白衝擊幀改成「一格短暫的對比強調＋衝擊波扭曲」，避免畫面頻繁閃爍。
 * sequence 的第一格決定色調（1 中性、2 冷色、3 紅色），格數越多衝擊波越強。
 */
function impactFrames(sequence) {
    const [mode] = sequence[0] || [1];
    fx.impactQueue = [{ mode, time: 0.07 }];
    shockwave(null, Math.min(1, 0.35 + sequence.length * 0.15));
}

function shockwave(worldPos, strength = 0.6) {
    if (worldPos) {
        const p = toScreen(worldPos);
        if (p) fx.shockCenter.set(p.x, p.y);
    } else {
        fx.shockCenter.copy(fx.focusCenter);
    }
    fx.shockAge = 0;
    fx.shockStrength = Math.max(fx.shockStrength, strength);
}

/**
 * 觸發演出
 * kind: hit | crit | kill | heavy | parry | hurt | bossHit | bossKO | frenzy | iaiCharge | iaiLevel | iaiRelease | iaiCut
 */
export function combatFX(kind, worldPos = null, strength = 1) {
    switch (kind) {
        case 'hit':
            fx.chroma = Math.max(fx.chroma, 0.004);
            fx.fovKick = Math.min(fx.fovKick - 1.2, -1.2);
            break;
        case 'crit':
        case 'kill':
            setFocus(worldPos);
            fx.focus = Math.max(fx.focus, kind === 'crit' ? 0.75 : 0.45);
            fx.chroma = Math.max(fx.chroma, 0.009);
            fx.fovKick = -2.6;
            fx.roll += (Math.random() < 0.5 ? -1 : 1) * 0.025;
            if (kind === 'crit') impactFrames([[2, 0.035], [0, 0.02], [1, 0.03]]);
            break;
        case 'heavy':
            setFocus(worldPos);
            fx.focus = 1;
            fx.chroma = 0.014;
            fx.zoomBlur = Math.max(fx.zoomBlur, 0.05);
            fx.fovKick = -4;
            fx.roll += (Math.random() < 0.5 ? -1 : 1) * 0.05;
            impactFrames([[1, 0.04], [2, 0.035], [0, 0.02], [3, 0.03]]);
            break;
        case 'parry':
            setFocus(worldPos);
            fx.focus = 0.9;
            fx.flashColor.set(0xbff7ff);
            fx.flash = 0.55;
            fx.flashDecay = 7;
            impactFrames([[1, 0.05], [0, 0.02], [1, 0.03]]);
            break;
        case 'hurt':
            fx.chroma = 0.02;
            fx.flashColor.set(0xff1030);
            fx.flash = 0.35;
            fx.flashDecay = 5;
            fx.roll += (Math.random() < 0.5 ? -1 : 1) * 0.06;
            impactFrames([[3, 0.05]]);
            break;
        case 'bossHit':
            setFocus(worldPos);
            fx.focus = Math.max(fx.focus, 0.8);
            fx.chroma = 0.012;
            fx.fovKick = -3;
            impactFrames(strength > 1 ? [[3, 0.04], [2, 0.03], [0, 0.02], [1, 0.03]] : [[2, 0.03]]);
            break;
        case 'bossKO':
            setFocus(worldPos);
            fx.focus = 1;
            fx.zoomBlur = 0.12;
            fx.chroma = 0.025;
            fx.fovKick = -8;
            impactFrames([[1, 0.06], [2, 0.06], [3, 0.06], [1, 0.05], [0, 0.03], [2, 0.08]]);
            break;
        case 'frenzy':
            fx.focus = 1;
            fx.focusCenter.set(0.5, 0.42);
            fx.zoomBlur = 0.1;
            fx.flashColor.set(0xff1a3a);
            fx.flash = 0.6;
            fx.flashDecay = 3;
            impactFrames([[3, 0.07], [1, 0.05], [3, 0.05]]);
            break;
        case 'iaiCharge':
            fx.desatTarget = 0.75;
            fx.focusTarget = 0.35;
            fx.focusCenter.set(0.5, 0.5);
            fx.rollTarget = -0.04;
            break;
        case 'iaiLevel':
            fx.flashColor.set(0xffffff);
            fx.flash = 0.35;
            fx.flashDecay = 9;
            fx.focusTarget = Math.min(0.85, 0.35 + strength * 0.22);
            fx.chroma = 0.01;
            break;
        case 'iaiRelease':
            fx.desatTarget = 1;
            fx.focusTarget = 0;
            fx.focus = 1;
            fx.focusCenter.set(0.5, 0.5);
            fx.zoomBlur = 0.18;
            fx.chroma = 0.03;
            fx.fovKick = 12;
            fx.rollTarget = 0;
            fx.roll = 0.08;
            impactFrames([[1, 0.05], [2, 0.05], [1, 0.04]]);
            showInkSlash(strength);
            break;
        case 'iaiCut':
            fx.desatTarget = 0;
            fx.desat = 0.4;
            fx.flashColor.set(0xffffff);
            fx.flash = 0.9;
            fx.flashDecay = 4;
            fx.chroma = 0.03;
            fx.zoomBlur = 0.08;
            fx.fovKick = -6;
            fx.roll = -0.06;
            impactFrames([[3, 0.05], [2, 0.04], [0, 0.03], [1, 0.04]]);
            break;
        case 'death':
            fx.chroma = 0.03;
            fx.flashColor.set(0xff1030);
            fx.flash = 0.5;
            fx.flashDecay = 3;
            fx.fovKick = -6;
            fx.roll = 0.1;
            fx.rollTarget = 0.06;
            impactFrames([[3, 0.07], [1, 0.05], [3, 0.06], [2, 0.05]]);
            break;
        case 'deathKnee':
            fx.chroma = 0.02;
            impactFrames([[2, 0.04], [0, 0.02], [2, 0.03]]);
            break;
        case 'deathMono':
            fx.desatTarget = 0.92;
            fx.focusTarget = 0.18;
            fx.focusCenter.set(0.5, 0.45);
            fx.rollTarget = 0;
            break;
        case 'clashStart':
            setFocus(worldPos);
            fx.focusTarget = 0.6;
            fx.desatTarget = 0.5;
            fx.chroma = 0.015;
            fx.fovKick = -5;
            impactFrames([[1, 0.05], [3, 0.05]]);
            break;
        case 'clashEnd':
            fx.focusTarget = 0;
            fx.desatTarget = 0;
            break;
        case 'qteStart':
            // 特技桿圓環判定：子彈時間（輕微去色、畫面邊緣泛藍）
            fx.desatTarget = 0.35;
            fx.chroma = 0.006;
            document.body.classList.add('is-bullet');
            break;
        case 'qteEnd':
            fx.desatTarget = 0;
            document.body.classList.remove('is-bullet');
            break;
        case 'qtePerfect':
            fx.flashColor.set(0xffffff);
            fx.flash = 0.3;
            fx.flashDecay = 6;
            break;
        case 'iaiCancel':
            fx.desatTarget = 0;
            fx.focusTarget = 0;
            fx.rollTarget = 0;
            break;
        default:
            break;
    }
}

function showInkSlash(level) {
    inkSlash.classList.remove('go', 'lv2', 'lv3');
    void inkSlash.offsetWidth;
    inkSlash.classList.add('go');
    if (level >= 2) inkSlash.classList.add('lv2');
    if (level >= 3) inkSlash.classList.add('lv3');
}

// 死亡落款：毛筆「敗北」＋死因
const deathStamp = document.createElement('div');
deathStamp.id = 'death-stamp';
deathStamp.innerHTML = '<b class="ds-kanji">敗北</b><span class="ds-reason"></span>';
document.body.appendChild(deathStamp);

export function showDeathStamp(reason) {
    deathStamp.querySelector('.ds-reason').textContent = reason;
    deathStamp.classList.remove('go');
    document.body.classList.remove('is-bullet');
    void deathStamp.offsetWidth;
    deathStamp.classList.add('go');
}

export function setCinemaBars(on) {
    bars.classList.toggle('on', Boolean(on));
}

/** 每幀（真實時間）更新並送進後製 shader */
export function updateCombatFX(rawDelta) {
    const dt = Math.min(rawDelta, 0.1);
    fx.time += dt;
    // 衝擊幀依序播放
    fx.impactMode = 0;
    if (fx.impactQueue.length) {
        const head = fx.impactQueue[0];
        fx.impactMode = head.mode;
        head.time -= dt;
        if (head.time <= 0) fx.impactQueue.shift();
    }
    fx.flash = Math.max(0, fx.flash - dt * fx.flashDecay);
    fx.shockAge += dt;
    fx.shockRadius = fx.shockAge * 1.6;
    fx.shockStrength = fx.shockAge > 0.55 ? 0 : fx.shockStrength * Math.exp(-dt * 3.5);
    fx.chroma *= Math.exp(-dt * 7);
    fx.zoomBlur *= Math.exp(-dt * 6);
    fx.focus += (fx.focusTarget - fx.focus) * (1 - Math.exp(-dt * (fx.focus > fx.focusTarget ? 4 : 10)));
    fx.desat += (fx.desatTarget - fx.desat) * (1 - Math.exp(-dt * 9));
    fx.fovKick *= Math.exp(-dt * 7);
    fx.roll += (fx.rollTarget - fx.roll) * (1 - Math.exp(-dt * 6));

    setPostFX({
        impact: fx.impactMode,
        flash: fx.flash,
        flashColor: fx.flashColor,
        chroma: fx.chroma,
        zoomBlur: fx.zoomBlur,
        focus: fx.focus,
        focusCenter: fx.focusCenter,
        desat: fx.desat,
        time: fx.time,
        shockCenter: fx.shockCenter,
        shockRadius: fx.shockRadius,
        shockStrength: fx.shockStrength
    });
}

/** 給鏡頭用：FOV 衝擊（負值 = 推近）與傾斜 */
export function getCameraFX() {
    return { fov: fx.fovKick, roll: fx.roll };
}

export function resetCombatFX() {
    fx.impactQueue = [];
    fx.flash = fx.chroma = fx.zoomBlur = fx.focus = fx.focusTarget = fx.desat = fx.desatTarget = 0;
    fx.fovKick = fx.roll = fx.rollTarget = 0;
    fx.shockStrength = 0;
    setCinemaBars(false);
    deathStamp.classList.remove('go');
}
