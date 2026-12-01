// 背景音樂：播放 assets/music/ 裡的本機音檔（玩家提供），隨機順序、循環播放
// - 不再依賴 YouTube 嵌入，離線也能播
// - 右上角小面板：顯示曲名、⏮ ⏭ 換歌、— 關閉（改用遊戲內建的合成 BGM）
// - 想加歌：把 mp3 放進 assets/music/，再到下面的 TRACKS 加一行
import { savedData, saveProgress } from './storage.js';
import { setMusicDriver, startSynthBGM, stopSynthBGM } from './audio.js';

export const TRACKS = [
    { file: './assets/music/plus-vibe.mp3', title: 'PLUS VIBE', artist: 'LXNGVX, DJ FKU, Skorde' },
    { file: './assets/music/dna.mp3', title: 'DNA', artist: 'LXNGVX, VISXGE' }
];
const VOLUME = 0.8;
let musicLevel = 0.7;
const targetVolume = () => VOLUME * musicLevel * musicLevel;
/** 由音量面板呼叫：0～1 */
export function setMusicVolume(level) {
    musicLevel = Math.max(0, Math.min(1, level));
    if (!audio.paused) {
        window.clearInterval(fadeTimer);
        audio.volume = targetVolume();
    }
}
const audioDebugHook = () => { window.__music = audio; };

const audio = new Audio();
audio.preload = 'auto';
audio.volume = 0;
let order = [];
let cursor = 0;
let wanted = false;
let failedCount = 0;
let fadeTimer = 0;

const dock = document.createElement('aside');
dock.id = 'music-dock';
dock.className = 'is-local';
dock.innerHTML = `
    <div class="md-head">
        <span class="md-title">♪ BGM</span>
        <button type="button" data-act="prev" title="上一首">⏮</button>
        <button type="button" data-act="next" title="下一首">⏭</button>
        <button type="button" data-act="toggle" title="關閉（改用內建 BGM）">—</button>
    </div>
    <p class="md-status" id="md-status"></p>`;
document.body.appendChild(dock);
const statusEl = dock.querySelector('#md-status');
const toggleBtn = dock.querySelector('[data-act="toggle"]');

function shuffle() {
    order = TRACKS.map((_, i) => i).sort(() => Math.random() - 0.5);
    cursor = 0;
}

function current() {
    return TRACKS[order[cursor]];
}

function setStatus(text, isError = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-error', isError);
}

function showTrack() {
    const t = current();
    if (t) setStatus(`${t.title} — ${t.artist}`);
}

function load(index) {
    cursor = (index + order.length) % order.length;
    const track = current();
    audio.src = track.file;
    showTrack();
}

function isActive() {
    return savedData.localMusic !== false && TRACKS.length > 0 && failedCount < TRACKS.length;
}

function fadeTo(target, duration = 400, then) {
    window.clearInterval(fadeTimer);
    const start = audio.volume;
    const t0 = performance.now();
    fadeTimer = window.setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / duration);
        audio.volume = start + (target - start) * k;
        if (k >= 1) {
            window.clearInterval(fadeTimer);
            then?.();
        }
    }, 30);
}

export function play() {
    if (!isActive() || savedData.muted) return;
    if (!audio.src) load(cursor);
    audio.volume = 0;
    const promise = audio.play();
    if (promise) {
        promise.then(() => {
            stopSynthBGM();
            fadeTo(targetVolume(), 600);
        }).catch(() => {
            // 瀏覽器擋自動播放：等下一次點擊／按鍵再試
            setStatus('點一下畫面即可開始播放音樂', true);
            const retry = () => { if (wanted) play(); };
            window.addEventListener('pointerdown', retry, { once: true });
            window.addEventListener('keydown', retry, { once: true });
        });
    }
}

export function pause() {
    if (audio.paused) return;
    fadeTo(0, 250, () => audio.pause());
}

audio.addEventListener('ended', () => {
    load(cursor + 1);
    if (wanted) play();
});
audio.addEventListener('playing', () => {
    failedCount = 0;
    showTrack();
});
audio.addEventListener('error', () => {
    failedCount++;
    if (!isActive()) {
        setStatus('找不到 assets/music 裡的音檔，改用內建 BGM。', true);
        if (wanted && !savedData.muted) startSynthBGM();
        return;
    }
    load(cursor + 1);
    if (wanted) play();
});

function applyDockState() {
    const on = savedData.localMusic !== false;
    dock.classList.toggle('is-collapsed', !on);
    toggleBtn.textContent = on ? '—' : '♪';
    toggleBtn.title = on ? '關閉（改用內建 BGM）' : '開啟歌單';
    if (!on) setStatus('');
    else showTrack();
}

dock.addEventListener('pointerdown', (event) => event.stopPropagation());
dock.addEventListener('click', (event) => {
    const act = event.target.closest('button')?.dataset.act;
    if (!act) return;
    if (act === 'toggle') {
        savedData.localMusic = savedData.localMusic === false;
        saveProgress();
        applyDockState();
        if (savedData.localMusic) {
            failedCount = 0;
            if (wanted) play();
        } else {
            audio.pause();
            if (wanted && !savedData.muted) startSynthBGM();
        }
    } else if (act === 'next' || act === 'prev') {
        load(cursor + (act === 'next' ? 1 : -1));
        if (wanted && isActive()) play();
    }
});

export function initMusic() {
    audioDebugHook();
    shuffle();
    load(0);
    applyDockState();
    setMusicDriver({
        isActive,
        play,
        pause,
        want(flag) { wanted = flag; }
    });
}
