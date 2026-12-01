// 滑板特技 UI：特技桿圓環 QTE、和風連招卷軸、開場動畫對話泡泡、觸控特技鍵
import * as THREE from 'three';
import { camera } from './scene.js';

const ARROWS = { up: '↑', down: '↓', left: '←', right: '→' };
const fmt = value => Math.round(value).toLocaleString('en-US');
const escapeHtml = text => String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// ───────── 特技桿 QTE：三種題型（圓環節奏／技能檢定（Dead by Daylight 式）／連打） ─────────
const qtePanel = document.getElementById('qte-panel');
qtePanel.innerHTML = `
    <div class="qte-head"><span id="qte-name"></span><span id="qte-type"></span><span id="qte-balance" title="平衡"></span></div>
    <div id="qte-body"></div>
    <div class="qte-hint" id="qte-hint"></div>`;
const qteName = document.getElementById('qte-name');
const qteType = document.getElementById('qte-type');
const qteBody = document.getElementById('qte-body');
const qteHint = document.getElementById('qte-hint');
const qteBalance = document.getElementById('qte-balance');
const GRADE_TEXT = { perfect: '極', great: '良', good: '可', miss: '失' };
const TYPE_TEXT = { rings: '圓環', skill: '技能檢定', mash: '連打' };
const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
let ringEls = [];
let skillEls = null;
let mashEls = null;

function arcPath(cx, cy, r, a0, a1) {
    const p0 = [cx + r * Math.sin(a0), cy - r * Math.cos(a0)];
    const p1 = [cx + r * Math.sin(a1), cy - r * Math.cos(a1)];
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M ${p0[0].toFixed(2)} ${p0[1].toFixed(2)} A ${r} ${r} 0 ${large} 1 ${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`;
}

export function showQTE(trick, qte, wobbles, maxWobbles) {
    qtePanel.hidden = false;
    qtePanel.className = `is-active type-${qte.type}`;
    qteName.textContent = trick.name;
    qteType.textContent = TYPE_TEXT[qte.type];
    qteBalance.textContent = '●'.repeat(maxWobbles - wobbles) + '○'.repeat(wobbles);
    ringEls = [];
    skillEls = null;
    mashEls = null;
    if (qte.type === 'rings') {
        qteBody.innerHTML = `<div id="qte-rings">${qte.rings.map((ring, index) => `
            <div class="qring" data-index="${index}">
                <span class="qring-approach"></span>
                <span class="qring-target"></span>
                <span class="qring-arrow">${isTouch ? '●' : ring.key}</span>
                <b class="qring-grade"></b>
            </div>`).join('')}</div>`;
        ringEls = [...qteBody.querySelectorAll('.qring')];
        qteHint.innerHTML = isTouch ? '外圈與內圈重疊時點擊畫面' : '外圈與內圈重疊時按下圈內的按鍵 <kbd>J</kbd><kbd>K</kbd><kbd>L</kbd>';
    } else if (qte.type === 'skill') {
        qteBody.innerHTML = `<div class="qskill-row">${qte.checks.map((check, index) => `
            <div class="qskill" data-index="${index}">
                <svg viewBox="0 0 120 120">
                    <circle class="qs-track" cx="60" cy="60" r="46"></circle>
                    <path class="qs-good" d="${arcPath(60, 60, 46, check.start, check.end)}"></path>
                    <path class="qs-great" d="${arcPath(60, 60, 46, check.start, check.start + check.greatWidth)}"></path>
                    <line class="qs-needle" x1="60" y1="60" x2="60" y2="8"></line>
                    <circle class="qs-hub" cx="60" cy="60" r="5"></circle>
                </svg>
                <b class="qring-grade"></b>
            </div>`).join('')}</div>`;
        skillEls = [...qteBody.querySelectorAll('.qskill')].map((el) => ({ el, needle: el.querySelector('.qs-needle') }));
        qteHint.innerHTML = isTouch ? '指針進入白色區域時點擊（金色區＝極）' : '指針進入白色區域時按 <kbd>Space</kbd>（金色區＝極）';
    } else {
        qteBody.innerHTML = `<div class="qmash"><div class="qmash-label">連打！</div><div class="qmash-track"><span class="qmash-fill"></span><i class="qmash-goal"></i></div><div class="qmash-timer"><span></span></div></div>`;
        mashEls = { fill: qteBody.querySelector('.qmash-fill'), timer: qteBody.querySelector('.qmash-timer span'), label: qteBody.querySelector('.qmash-label') };
        qteHint.innerHTML = isTouch ? '連續點擊畫面，把平衡條推滿' : '連按 <kbd>Space</kbd> 或 <kbd>J</kbd><kbd>K</kbd><kbd>L</kbd>，把平衡條推滿';
    }
}

/** 每幀更新：clock 為 QTE 的真實時間 */
export function updateQTE(qte, clock) {
    if (qte.type === 'rings') {
        qte.rings.forEach((ring, index) => {
            const el = ringEls[index];
            if (!el) return;
            const until = ring.hitAt - clock;
            const active = !ring.grade && until < qte.lead + 0.05;
            el.classList.toggle('is-live', active);
            if (active) {
                const k = Math.max(0, until) / qte.lead;
                el.style.setProperty('--approach', (1 + k * 1.8).toFixed(3));
                el.style.setProperty('--fade', (1 - k * 0.7).toFixed(3));
                el.classList.toggle('is-hot', Math.abs(until) < 0.15);
            }
        });
    } else if (qte.type === 'skill') {
        qte.checks.forEach((check, index) => {
            const item = skillEls?.[index];
            if (!item) return;
            const live = index === qte.index && !check.grade && clock >= check.startAt;
            item.el.classList.toggle('is-live', live);
            item.el.classList.toggle('is-wait', index === qte.index && clock < check.startAt);
            const angle = live || check.grade ? (check.angle ?? 0) : 0;
            item.needle.setAttribute('transform', `rotate(${(angle * 180 / Math.PI).toFixed(1)} 60 60)`);
        });
    } else if (mashEls) {
        mashEls.fill.style.transform = `scaleX(${Math.min(1, qte.power).toFixed(3)})`;
        mashEls.timer.style.transform = `scaleX(${Math.max(0, 1 - (clock - qte.startAt) / qte.duration).toFixed(3)})`;
        mashEls.label.classList.toggle('bump', qte.bump > 0);
    }
}

export function markRing(index, grade) {
    const el = ringEls[index] || skillEls?.[index]?.el;
    if (!el) return;
    el.classList.remove('is-live', 'is-hot');
    el.classList.add(`is-${grade}`);
    el.querySelector('.qring-grade').textContent = GRADE_TEXT[grade];
}

export function flashQTE(result, note = '') {
    qtePanel.classList.remove('is-active', 'is-success', 'is-perfect', 'is-fail');
    qtePanel.classList.add(`is-${result}`);
    if (note) qteHint.textContent = note;
}

export function hideQTE() {
    qtePanel.hidden = true;
    qtePanel.className = '';
}

// ───────── Boss 鍔迫り合い：按鍵 QTE ─────────
const clashPanel = document.createElement('section');
clashPanel.id = 'clash-panel';
clashPanel.hidden = true;
clashPanel.innerHTML = `
    <div class="clash-title" id="clash-title">鍔迫り合い</div>
    <div class="clash-keys" id="clash-keys"></div>
    <div class="clash-timer"><span id="clash-timer-fill"></span></div>
    <div class="clash-pads" id="clash-pads"></div>`;
document.body.appendChild(clashPanel);
const clashKeys = document.getElementById('clash-keys');
const clashTimer = document.getElementById('clash-timer-fill');
const clashTitle = document.getElementById('clash-title');
const clashPads = document.getElementById('clash-pads');
let clashPadHandler = null;

export function showClash(title, sequence, pool, onPad) {
    clashPanel.hidden = false;
    clashPanel.className = 'is-active is-ready';
    clashTitle.textContent = title;
    clashKeys.innerHTML = sequence.map((key, i) => `<span class="clash-key" data-index="${i}">${key}</span>`).join('');
    clashPadHandler = onPad;
    clashPads.innerHTML = isTouch ? pool.map((key) => `<button type="button" class="clash-pad" data-key="${key}">${key}</button>`).join('') : '';
}

clashPads.addEventListener('pointerdown', (event) => {
    const pad = event.target.closest('.clash-pad');
    if (!pad) return;
    event.preventDefault();
    event.stopPropagation();
    clashPadHandler?.(pad.dataset.key);
});

/** 準備階段結束：正式開始計時 */
export function goClash(title) {
    clashPanel.classList.remove('is-ready');
    clashTitle.textContent = title;
}

export function updateClash(index, ratio) {
    clashKeys.querySelectorAll('.clash-key').forEach((el, i) => {
        el.classList.toggle('is-done', i < index);
        el.classList.toggle('is-next', i === index);
    });
    clashTimer.style.transform = `scaleX(${Math.max(0, ratio).toFixed(3)})`;
}

export function finishClash(success, wrongIndex = -1) {
    clashPanel.className = success ? 'is-success' : 'is-fail';
    if (wrongIndex >= 0) clashKeys.querySelector(`[data-index="${wrongIndex}"]`)?.classList.add('is-wrong');
    clashTitle.textContent = success ? '押し勝った！' : '押し負けた…';
    window.setTimeout(() => { clashPanel.hidden = true; }, 650);
}

export function hideClash() {
    clashPanel.hidden = true;
}

// ───────── 減益狀態列 ─────────
const debuffBar = document.createElement('div');
debuffBar.id = 'debuff-bar';
document.body.appendChild(debuffBar);
let debuffKey = '';
export function updateDebuffs(list) {
    const key = list.map((d) => `${d.id}:${Math.ceil(d.left)}`).join('|');
    if (key === debuffKey) return;
    debuffKey = key;
    debuffBar.innerHTML = list.map((d) => `<span class="debuff is-${d.id}"><b>${d.icon}</b>${d.name}<small>${Math.ceil(d.left)}s</small></span>`).join('');
}

// ───────── 美式漫畫連招對話框 ─────────
const balloon = document.getElementById('combo-balloon');
const balloonTitle = document.getElementById('combo-balloon-title');
const balloonTricks = document.getElementById('combo-balloon-tricks');
const balloonScore = document.getElementById('combo-balloon-score');
let balloonHideTimer = 0;

function formatTrickList(tricks) {
    // 相同招式連續出現時合併成「×N」
    const merged = [];
    for (const name of tricks) {
        const last = merged[merged.length - 1];
        if (last && last.name === name) last.count++;
        else merged.push({ name, count: 1 });
    }
    const parts = merged.map(item => escapeHtml(item.count > 1 ? `${item.name} ×${item.count}` : item.name));
    const visible = parts.slice(-6);
    return (parts.length > visible.length ? '… + ' : '') + visible.join(' <b>+</b> ');
}

export function updateComboBalloon(tricks, pot, multiplier) {
    if (!tricks.length) {
        if (balloon.classList.contains('is-live')) {
            balloon.classList.remove('is-live');
            balloon.hidden = true;
        }
        return;
    }
    window.clearTimeout(balloonHideTimer);
    balloon.hidden = false;
    balloon.className = 'is-live';
    balloonTitle.textContent = multiplier >= 8 ? '絶好調' : multiplier >= 4 ? '連撃' : '技';
    balloonTricks.innerHTML = formatTrickList(tricks);
    balloonScore.textContent = `${fmt(pot)} × ${multiplier}`;
}

function finishBalloon(kind, title, tricks, scoreText) {
    window.clearTimeout(balloonHideTimer);
    balloon.hidden = false;
    balloon.className = '';
    void balloon.offsetWidth;
    balloon.className = `is-${kind}`;
    balloonTitle.textContent = title;
    balloonTricks.innerHTML = tricks.length ? formatTrickList(tricks) : '';
    balloonScore.textContent = scoreText;
    balloonHideTimer = window.setTimeout(() => {
        balloon.classList.add('is-leaving');
        balloonHideTimer = window.setTimeout(() => { balloon.hidden = true; balloon.className = ''; }, 320);
    }, kind === 'bank' ? 1900 : 1500);
}

export function bankComboBalloon(tricks, earned) {
    const title = earned >= 8000 ? '天下無双' : earned >= 3000 ? '神業' : earned >= 1000 ? '天晴' : '見事';
    finishBalloon('bank', title, tricks, `+${fmt(earned)}`);
}

export function bailComboBalloon(label, tricks, lost) {
    const jp = { 'BAIL!': '失敗', 'WIPEOUT!': '転倒', 'CRASH!': '激突' }[label] || label;
    finishBalloon('bail', jp, tricks, lost > 0 ? `−${fmt(lost)}` : '痛っ');
}

export function hideComboBalloon() {
    window.clearTimeout(balloonHideTimer);
    balloon.hidden = true;
    balloon.className = '';
}

// ───────── 開場動畫對話泡泡（跟隨 3D 角色頭頂） ─────────
const projectVec = new THREE.Vector3();
const introBubbles = {
    player: document.getElementById('intro-bubble-player'),
    monster: document.getElementById('intro-bubble-monster')
};

export function setIntroBubble(who, text, variant = 'speech') {
    const el = introBubbles[who];
    if (!text) {
        el.hidden = true;
        el.dataset.text = '';
        return;
    }
    if (el.dataset.text !== text) {
        el.dataset.text = text;
        el.textContent = text;
        el.className = `intro-bubble is-${variant} is-${who}`;
        void el.offsetWidth;
        el.classList.add('pop');
    }
    el.hidden = false;
}

export function placeIntroBubble(who, worldPosition) {
    const el = introBubbles[who];
    if (el.hidden) return;
    projectVec.copy(worldPosition).project(camera);
    const x = (projectVec.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projectVec.y * 0.5 + 0.5) * window.innerHeight;
    el.style.left = `${Math.round(THREE.MathUtils.clamp(x, 90, window.innerWidth - 90))}px`;
    el.style.top = `${Math.round(THREE.MathUtils.clamp(y, 70, window.innerHeight - 40))}px`;
}

export function hideIntroBubbles() {
    setIntroBubble('player', null);
    setIntroBubble('monster', null);
}

export function flashIntroTransition() {
    const flash = document.getElementById('intro-flash');
    flash.classList.remove('go');
    void flash.offsetWidth;
    flash.classList.add('go');
}

// ───────── 觸控特技鍵 ─────────
export function initTouchControls({ onTrick }) {
    const trickButton = document.getElementById('touch-trick');
    let trickIndex = 0;
    trickButton.addEventListener('pointerdown', event => {
        event.preventDefault();
        event.stopPropagation();
        onTrick(['spin', 'grab', 'cork'][trickIndex++ % 3]);
    });
}

// ───────── Boss QTE 預告文字框 ─────────
const qteWarn = document.createElement('section');
qteWarn.id = 'qte-warning';
qteWarn.hidden = true;
qteWarn.innerHTML = `<div class="qw-tag">⚠ QTE 預告</div><div class="qw-title"></div><div class="qw-desc"></div><div class="qw-bar"><span></span></div>`;
document.body.appendChild(qteWarn);
let qteWarnTimer = 0;

/** 顯示 QTE 預告：title 標題、desc 操作說明（可含 <kbd>）、seconds 倒數秒數 */
export function showQteWarning(title, desc, seconds = 2) {
    window.clearTimeout(qteWarnTimer);
    qteWarn.querySelector('.qw-title').textContent = title;
    qteWarn.querySelector('.qw-desc').innerHTML = desc;
    const bar = qteWarn.querySelector('.qw-bar span');
    bar.style.transition = 'none';
    bar.style.transform = 'scaleX(1)';
    qteWarn.hidden = false;
    qteWarn.classList.remove('go');
    void qteWarn.offsetWidth;
    qteWarn.classList.add('go');
    requestAnimationFrame(() => {
        bar.style.transition = `transform ${seconds}s linear`;
        bar.style.transform = 'scaleX(0)';
    });
    qteWarnTimer = window.setTimeout(hideQteWarning, seconds * 1000 + 1500);
}

export function hideQteWarning() {
    window.clearTimeout(qteWarnTimer);
    qteWarn.hidden = true;
}
