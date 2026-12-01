// 砍殺系統的 HUD：生命、等級經驗、鬼神值、天賦選擇卡、Boss 血條與警告
const hud = document.createElement('div');
hud.id = 'combat-hud';
hud.innerHTML = `
    <div class="ch-hearts" id="ch-hearts"></div>
    <div class="ch-row"><span class="ch-level" id="ch-level">Lv.1</span><span class="ch-bar ch-xp"><span id="ch-xp-fill"></span></span></div>
    <div class="ch-row"><span class="ch-label">鬼神</span><span class="ch-bar ch-frenzy"><span id="ch-frenzy-fill"></span></span></div>
    <div class="ch-row ch-iai-row" id="ch-iai-row"><span class="ch-label ch-iai-label">拔刀</span><span class="ch-bar ch-iai"><span id="ch-iai-fill"></span></span><span class="ch-iai-key">長按J・Q</span></div>
    <div class="ch-kills">☠ <span id="ch-kills">0</span></div>`;
document.body.appendChild(hud);

const bossBar = document.createElement('div');
bossBar.id = 'boss-bar';
bossBar.hidden = true;
bossBar.innerHTML = `<div class="bb-name" id="bb-name">死神騎士</div><div class="bb-track"><span id="bb-fill"></span><span id="bb-ghost"></span></div>`;
document.body.appendChild(bossBar);

const warning = document.createElement('div');
warning.id = 'boss-warning';
warning.hidden = true;
warning.innerHTML = `<div class="bw-stripe"></div><div class="bw-text">WARNING!<small id="bw-sub">死神騎士來襲</small></div><div class="bw-stripe"></div>`;
document.body.appendChild(warning);

const hurt = document.createElement('div');
hurt.id = 'hurt-flash';
document.body.appendChild(hurt);

const perkOverlay = document.createElement('section');
perkOverlay.id = 'perk-overlay';
perkOverlay.hidden = true;
perkOverlay.innerHTML = `<div class="po-title">LEVEL UP!<small>選擇一個天賦（按 1 / 2 / 3 或點擊）</small></div><div class="po-cards" id="po-cards"></div>`;
document.body.appendChild(perkOverlay);

const heartsEl = document.getElementById('ch-hearts');
const levelEl = document.getElementById('ch-level');
const xpFill = document.getElementById('ch-xp-fill');
const frenzyFill = document.getElementById('ch-frenzy-fill');
const killsEl = document.getElementById('ch-kills');
const iaiFill = document.getElementById('ch-iai-fill');
const iaiRow = document.getElementById('ch-iai-row');
const bossFill = document.getElementById('bb-fill');
const bossGhost = document.getElementById('bb-ghost');
const bossName = document.getElementById('bb-name');
const cache = {};
let perkHandler = null;
let currentChoices = [];

export function updateCombatHUD(snapshot, visible = true) {
    hud.hidden = !visible;
    if (!visible || !snapshot) return;
    const heartKey = `${snapshot.hp}/${snapshot.maxHp}/${snapshot.invulnerable}`;
    if (cache.hearts !== heartKey) {
        cache.hearts = heartKey;
        heartsEl.innerHTML = snapshot.maxHp > 8
            ? `<span class="heart full">♥</span><span class="heart-count">×${snapshot.hp}</span>`
            : Array.from({ length: snapshot.maxHp }, (_, i) =>
                `<span class="heart ${i < snapshot.hp ? 'full' : 'empty'}">♥</span>`).join('');
        heartsEl.classList.toggle('is-invuln', snapshot.invulnerable);
    }
    if (cache.level !== snapshot.level) {
        cache.level = snapshot.level;
        levelEl.textContent = `Lv.${snapshot.level}`;
    }
    xpFill.style.transform = `scaleX(${Math.min(1, snapshot.xp / snapshot.xpNext).toFixed(3)})`;
    frenzyFill.style.transform = `scaleX(${(snapshot.frenzy / 100).toFixed(3)})`;
    hud.classList.toggle('is-frenzy', snapshot.frenzyActive);
    hud.classList.toggle('frenzy-ready', !snapshot.frenzyActive && snapshot.frenzy > 85);
    iaiFill.style.transform = `scaleX(${Math.max(0, Math.min(1, snapshot.iaiCharge)).toFixed(3)})`;
    const iaiState = snapshot.iaiPhase !== 'idle' ? `lv${snapshot.iaiLevel}` : snapshot.iaiReady ? 'ready' : 'cd';
    if (cache.iai !== iaiState) {
        cache.iai = iaiState;
        iaiRow.dataset.state = iaiState;
    }
    if (cache.kills !== snapshot.kills) {
        cache.kills = snapshot.kills;
        killsEl.textContent = snapshot.kills;
    }
}

export function showPerkChoice(choices, onPick) {
    currentChoices = choices;
    perkHandler = onPick;
    const cards = document.getElementById('po-cards');
    cards.innerHTML = choices.map((perk, index) => `
        <button class="perk-card" data-perk="${perk.id}" type="button" style="--delay:${index * 0.08}s">
            <span class="pc-key">${index + 1}</span>
            <span class="pc-icon">${perk.icon}</span>
            <strong>${perk.name}</strong>
            <span class="pc-stars">${'★'.repeat(perk.level + 1)}${'☆'.repeat(perk.max - perk.level - 1)}</span>
            <em>${perk.desc[perk.level]}</em>
        </button>`).join('');
    perkOverlay.hidden = false;
}

export function pickPerkByIndex(index) {
    const perk = currentChoices[index];
    if (perk && perkHandler) choosePerk(perk.id);
}

export function isPerkOverlayOpen() {
    return !perkOverlay.hidden;
}

function choosePerk(id) {
    const handler = perkHandler;
    perkHandler = null;
    perkOverlay.hidden = true;
    handler?.(id);
}

perkOverlay.addEventListener('click', (event) => {
    const card = event.target.closest('.perk-card');
    if (card && perkHandler) choosePerk(card.dataset.perk);
});

export function hidePerkChoice() {
    perkHandler = null;
    perkOverlay.hidden = true;
}

export function showBossWarning(index, name = '死神騎士') {
    document.getElementById('bw-sub').textContent = `${name} 來襲`;
    warning.hidden = false;
    warning.classList.remove('go');
    void warning.offsetWidth;
    warning.classList.add('go');
    window.setTimeout(() => { warning.hidden = true; }, 2400);
}

export function setBossBar(visible, index = 1, name = null) {
    bossBar.hidden = !visible;
    document.body.classList.toggle('has-boss', visible);
    if (visible) {
        bossName.textContent = `☠ ${name || `死神騎士 Lv.${index}`}`;
        bossFill.style.transform = 'scaleX(1)';
        bossGhost.style.transform = 'scaleX(1)';
        cache.bossRatio = 1;
    }
}

export function updateBossBar(ratio) {
    const r = Math.max(0, ratio);
    if (cache.bossRatio === r) return;
    cache.bossRatio = r;
    bossFill.style.transform = `scaleX(${r.toFixed(3)})`;
    window.setTimeout(() => { bossGhost.style.transform = `scaleX(${r.toFixed(3)})`; }, 350);
    bossBar.classList.remove('hit');
    void bossBar.offsetWidth;
    bossBar.classList.add('hit');
}

export function flashHurt() {
    hurt.classList.remove('go');
    void hurt.offsetWidth;
    hurt.classList.add('go');
}

export function setFrenzyScreen(active) {
    document.body.classList.toggle('is-frenzy', active);
}

export function initAttackButton(onAttack, onRelease = () => {}) {
    const container = document.getElementById('touch-actions');
    const button = document.createElement('button');
    button.id = 'touch-attack';
    button.type = 'button';
    button.innerHTML = '斬<br><small>按住＝拔刀</small>';
    container.prepend(button);
    button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.setPointerCapture?.(event.pointerId);
        onAttack();
    });
    for (const type of ['pointerup', 'pointercancel']) {
        button.addEventListener(type, (event) => {
            event.stopPropagation();
            onRelease();
        });
    }
}
