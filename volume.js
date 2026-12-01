// 音量調整：右上角 🔊 按鈕打開音量面板；暫停選單裡也有同一組滑桿（音樂／音效分開調整）
import { savedData, scheduleSave } from './storage.js';
import { setBusVolumes, setVoiceSet, getVoiceSet, playVoice } from './audio.js';
import { setMusicVolume } from './music.js';

const sliders = [];
let iconButton = null;

function iconFor(level) {
    if (level <= 0.001) return '🔇';
    if (level < 0.35) return '🔈';
    if (level < 0.7) return '🔉';
    return '🔊';
}

function apply() {
    setBusVolumes({ music: savedData.musicVolume, sfx: savedData.sfxVolume });
    setMusicVolume(savedData.musicVolume);
    for (const { input, value, key } of sliders) {
        const v = savedData[key];
        if (document.activeElement !== input) input.value = String(Math.round(v * 100));
        value.textContent = `${Math.round(v * 100)}`;
    }
    refreshVoiceButtons();
    if (iconButton) iconButton.textContent = iconFor(Math.max(savedData.musicVolume, savedData.sfxVolume));
}

function refreshVoiceButtons() {
    const current = getVoiceSet();
    for (const b of document.querySelectorAll('[data-voice]')) b.classList.toggle('is-on', b.dataset.voice === current);
}

function buildControls(container) {
    container.classList.add('volume-controls');
    container.innerHTML = `
        <label class="vc-row"><span>🎵 音樂</span><input type="range" min="0" max="100" step="1" data-key="musicVolume"><b></b></label>
        <label class="vc-row"><span>💥 音效</span><input type="range" min="0" max="100" step="1" data-key="sfxVolume"><b></b></label>
        <div class="vc-voice"><span>🗣 配音</span>
            <button type="button" data-voice="f">女聲</button><button type="button" data-voice="m">男聲</button><button type="button" data-voice="off">關閉</button>
        </div>`;
    for (const button of container.querySelectorAll('[data-voice]')) {
        button.addEventListener('pointerdown', (event) => event.stopPropagation());
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            setVoiceSet(button.dataset.voice);
            scheduleSave();
            refreshVoiceButtons();
            // 試聽（等載入完成）
            setTimeout(() => playVoice('iaiDraw', 1, true), 350);
            button.blur();
        });
    }
    for (const row of container.querySelectorAll('.vc-row')) {
        const input = row.querySelector('input');
        const key = input.dataset.key;
        const entry = { input, value: row.querySelector('b'), key };
        sliders.push(entry);
        input.addEventListener('input', () => {
            savedData[key] = Number(input.value) / 100;
            apply();
            scheduleSave();
        });
        // 不要讓滑桿上的按鍵／點擊觸發遊戲操作
        for (const type of ['pointerdown', 'touchstart', 'touchend']) {
            input.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
        }
        // 調完就放開焦點，方向鍵／Esc 才會回到遊戲操作
        for (const type of ['change', 'pointerup', 'touchend']) input.addEventListener(type, () => input.blur());
    }
}

export function initVolumeUI() {
    // 舊存檔的「靜音」改成音量 0
    if (savedData.muted) {
        savedData.muted = false;
        savedData.musicVolume = 0;
        savedData.sfxVolume = 0;
    }
    iconButton = document.getElementById('mute-toggle');
    iconButton.title = '音量調整';
    const panel = document.createElement('div');
    panel.id = 'volume-panel';
    panel.hidden = true;
    document.getElementById('top-actions').appendChild(panel);
    buildControls(panel);
    // 取代原本的靜音按鈕行為
    const freshIcon = iconButton.cloneNode(true);
    iconButton.replaceWith(freshIcon);
    iconButton = freshIcon;
    iconButton.addEventListener('click', (event) => {
        event.stopPropagation();
        panel.hidden = !panel.hidden;
    });
    panel.addEventListener('pointerdown', (event) => event.stopPropagation());
    document.addEventListener('pointerdown', (event) => {
        if (!panel.hidden && !panel.contains(event.target) && event.target !== iconButton) panel.hidden = true;
    });

    // 暫停選單：把「音效：開啟」按鈕換成滑桿
    const pauseButton = document.getElementById('pause-mute-button');
    if (pauseButton) {
        const box = document.createElement('div');
        pauseButton.replaceWith(box);
        buildControls(box);
    }
    apply();
}
