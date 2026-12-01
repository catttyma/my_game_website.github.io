import { savedData } from './storage.js';

let audioContext = null;
let sfxBus = null;
let musicBus = null;
const busVolume = { music: 0.7, sfx: 0.8 };

function applyBusVolumes() {
    if (!audioContext) return;
    // 平方曲線：滑桿中段聽起來比較自然
    sfxBus.gain.setTargetAtTime(busVolume.sfx * busVolume.sfx * 1.2, audioContext.currentTime, 0.03);
    musicBus.gain.setTargetAtTime(busVolume.music * busVolume.music * 1.2, audioContext.currentTime, 0.03);
}

/** 設定音樂／音效音量（0～1） */
export function setBusVolumes({ music, sfx }) {
    if (Number.isFinite(music)) busVolume.music = Math.max(0, Math.min(1, music));
    if (Number.isFinite(sfx)) busVolume.sfx = Math.max(0, Math.min(1, sfx));
    applyBusVolumes();
}
let slideNoise = null;
let movementNoiseSource = null;
let movementNoiseGain = null;
let movementNoiseFilter = null;
let sharedNoiseBuffer = null;

// Web Audio 合成背景音樂（BGM）狀態
let bgmRunning = false;
let bgmSchedulerId = 0;
let bgmStepIndex = 0;
let bgmNextNoteTime = 0;
let bgmBpm = 124;

// A 小調五聲／多利安跑酷旋律音階（Hz）
const BASS_PATTERN = [110, 220, 110, 220, 130.81, 261.63, 146.83, 164.81, 110, 220, 110, 220, 164.81, 146.83, 130.81, 98];
const LEAD_PATTERN = [440, 0, 523.25, 659.25, 587.33, 0, 523.25, 440, 659.25, 0, 783.99, 659.25, 587.33, 523.25, 440, 0];

export function ensureAudioContext() {
    if (savedData.muted) return null;
    if (!audioContext) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        audioContext = new AudioContextClass();
        // 音量匯流排：音效與內建音樂分開調整
        sfxBus = audioContext.createGain();
        musicBus = audioContext.createGain();
        sfxBus.connect(audioContext.destination);
        musicBus.connect(audioContext.destination);
        applyBusVolumes();
    }
    if (audioContext.state === 'suspended') {
        audioContext.resume().catch(() => {});
    }
    return audioContext;
}

export function suspendAudioContext() {
    if (audioContext && audioContext.state === 'running') {
        audioContext.suspend().catch(() => {});
    }
}

function getNoiseBuffer(context) {
    if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === context.sampleRate) {
        return sharedNoiseBuffer;
    }
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    sharedNoiseBuffer = buffer;
    return buffer;
}

function scheduleBgmStep(context, step, time, stepDuration) {
    // 1. 電子大鼓 Kick（每拍正拍：0, 4, 8, 12）
    if (step % 4 === 0) {
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(135, time);
        osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);
        gain.gain.setValueAtTime(0.11, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
        osc.connect(gain);
        gain.connect(musicBus || context.destination);
        osc.start(time);
        osc.stop(time + 0.13);
    }

    // 2. 小鼓 Snare（第 2、4 拍：4, 12）
    if (step === 4 || step === 12) {
        const noise = context.createBufferSource();
        noise.buffer = getNoiseBuffer(context);
        const filter = context.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1400, time);
        const gain = context.createGain();
        gain.gain.setValueAtTime(0.055, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(musicBus || context.destination);
        noise.start(time);
        noise.stop(time + 0.12);
    }

    // 3. 踩鈸 Hi-Hat（奇數 16 分音符）
    if (step % 2 === 1) {
        const hat = context.createBufferSource();
        hat.buffer = getNoiseBuffer(context);
        const filter = context.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(6500, time);
        const gain = context.createGain();
        gain.gain.setValueAtTime(0.022, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
        hat.connect(filter);
        filter.connect(gain);
        gain.connect(musicBus || context.destination);
        hat.start(time);
        hat.stop(time + 0.05);
    }

    // 4. 貝斯律動 Bassline
    const bassFreq = BASS_PATTERN[step % BASS_PATTERN.length];
    if (bassFreq) {
        const bassOsc = context.createOscillator();
        const bassFilter = context.createBiquadFilter();
        const bassGain = context.createGain();
        bassOsc.type = 'sawtooth';
        bassOsc.frequency.setValueAtTime(bassFreq, time);
        bassFilter.type = 'lowpass';
        bassFilter.frequency.setValueAtTime(480, time);
        bassFilter.frequency.exponentialRampToValueAtTime(160, time + stepDuration * 0.9);
        bassGain.gain.setValueAtTime(0.042, time);
        bassGain.gain.exponentialRampToValueAtTime(0.001, time + stepDuration * 0.92);
        bassOsc.connect(bassFilter);
        bassFilter.connect(bassGain);
        bassGain.connect(musicBus || context.destination);
        bassOsc.start(time);
        bassOsc.stop(time + stepDuration * 0.95);
    }

    // 5. 合成器主旋律 Arpeggio
    const leadFreq = LEAD_PATTERN[step % LEAD_PATTERN.length];
    if (leadFreq) {
        const leadOsc = context.createOscillator();
        const leadGain = context.createGain();
        leadOsc.type = 'triangle';
        leadOsc.frequency.setValueAtTime(leadFreq, time);
        leadGain.gain.setValueAtTime(0.032, time);
        leadGain.gain.exponentialRampToValueAtTime(0.001, time + stepDuration * 0.85);
        leadOsc.connect(leadGain);
        leadGain.connect(musicBus || context.destination);
        leadOsc.start(time);
        leadOsc.stop(time + stepDuration * 0.9);
    }
}

function runBgmScheduler() {
    if (!bgmRunning || savedData.muted) return;
    const context = ensureAudioContext();
    if (!context || context.state !== 'running') return;

    const lookahead = 0.14;
    if (bgmNextNoteTime < context.currentTime) {
        bgmNextNoteTime = context.currentTime + 0.02;
    }
    while (bgmNextNoteTime < context.currentTime + lookahead) {
        const sixteenthDuration = 60 / bgmBpm / 4;
        scheduleBgmStep(context, bgmStepIndex, bgmNextNoteTime, sixteenthDuration);
        bgmNextNoteTime += sixteenthDuration;
        bgmStepIndex = (bgmStepIndex + 1) % 16;
    }
}

// 外部音樂（YouTube 播放器）掛勾：啟用時 startBGM／stopBGM 改為控制 YouTube，內建合成 BGM 不播放
let musicDriver = null;
export function setMusicDriver(driver) {
    musicDriver = driver;
}

export function startBGM() {
    if (savedData.muted) return;
    if (musicDriver) musicDriver.want(true);
    if (musicDriver?.isActive()) {
        stopSynthBGM();
        musicDriver.play();
        return;
    }
    startSynthBGM();
}

export function stopBGM() {
    if (musicDriver) {
        musicDriver.want(false);
        musicDriver.pause();
    }
    stopSynthBGM();
}

export function startSynthBGM() {
    if (savedData.muted) return;
    const context = ensureAudioContext();
    if (!context) return;
    if (bgmRunning) return;
    bgmRunning = true;
    bgmStepIndex = 0;
    bgmNextNoteTime = context.currentTime + 0.04;
    bgmSchedulerId = window.setInterval(runBgmScheduler, 25);
}

export function updateBGMTempo(speed, boosted = false) {
    const speedRatio = Math.max(0, Math.min(1, (speed - 12) / 10));
    bgmBpm = Math.round(124 + speedRatio * 26 + (boosted ? 14 : 0));
}

export function stopSynthBGM() {
    bgmRunning = false;
    if (bgmSchedulerId) {
        window.clearInterval(bgmSchedulerId);
        bgmSchedulerId = 0;
    }
}

export function playTone(frequency, duration, options = {}) {
    if (savedData.muted) return;
    const context = ensureAudioContext();
    if (!context) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startTime = context.currentTime;
    oscillator.type = options.type || 'sine';
    oscillator.frequency.setValueAtTime(frequency, startTime);
    if (options.endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(options.endFrequency, startTime + duration);
    }
    gain.gain.setValueAtTime(options.volume || 0.12, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    oscillator.connect(gain);
    gain.connect(sfxBus || context.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration);
}

export function playJumpSound() {
    playTone(260, 0.18, { endFrequency: 520, type: 'triangle', volume: 0.09 });
}

export function playStuntSound() {
    playTone(420, 0.16, { endFrequency: 840, type: 'triangle', volume: 0.11 });
    playTone(630, 0.22, { endFrequency: 1180, type: 'sine', volume: 0.085 });
}

export function playNearMissSound() {
    playTone(540, 0.11, { endFrequency: 980, type: 'sawtooth', volume: 0.075 });
    playTone(880, 0.16, { endFrequency: 1320, type: 'triangle', volume: 0.08 });
}

export function playLandSound() {
    playTone(135, 0.11, { endFrequency: 62, type: 'triangle', volume: 0.1 });
}

export function playRoarSound() {
    playTone(92, 0.48, { endFrequency: 46, type: 'sawtooth', volume: 0.16 });
    playTone(138, 0.36, { endFrequency: 58, type: 'square', volume: 0.08 });
}

export function playSlideSound() {
    if (savedData.muted) return;
    const context = ensureAudioContext();
    if (!context || slideNoise) return;
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * 0.35), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    gain.gain.value = 0.08;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(sfxBus || context.destination);
    slideNoise = source;
    source.onended = () => { slideNoise = null; };
    source.start();
}

export function playCollisionSound() {
    playTone(105, 0.22, { endFrequency: 48, type: 'square', volume: 0.16 });
}

export function playDeathSound() {
    playTone(180, 0.55, { endFrequency: 38, type: 'sawtooth', volume: 0.13 });
}

export function playCoinSound(comboCount = 1) {
    const pitchBoost = Math.min(480, Math.max(0, comboCount - 1) * 32);
    playTone(880 + pitchBoost, 0.08, { endFrequency: 1320 + pitchBoost, type: 'sine', volume: 0.075 });
}

export function startMovementSound() {
    if (savedData.muted) return;
    const context = ensureAudioContext();
    if (!context || movementNoiseSource) return;
    movementNoiseSource = context.createBufferSource();
    movementNoiseFilter = context.createBiquadFilter();
    movementNoiseGain = context.createGain();
    movementNoiseSource.buffer = getNoiseBuffer(context);
    movementNoiseSource.loop = true;
    movementNoiseFilter.type = 'lowpass';
    movementNoiseFilter.frequency.value = 320;
    movementNoiseGain.gain.value = 0.022;
    movementNoiseSource.connect(movementNoiseFilter);
    movementNoiseFilter.connect(movementNoiseGain);
    movementNoiseGain.connect(sfxBus || context.destination);
    movementNoiseSource.start();
}

export function updateMovementSound(speed) {
    if (savedData.muted || !movementNoiseGain || !movementNoiseFilter || !audioContext) return;
    const speedRatio = Math.max(0, Math.min(1, (speed - 12) / 10));
    movementNoiseGain.gain.setTargetAtTime(0.016 + speedRatio * 0.022, audioContext.currentTime, 0.08);
    movementNoiseFilter.frequency.setTargetAtTime(280 + speedRatio * 420, audioContext.currentTime, 0.08);
}

export function stopMovementSound() {
    if (!movementNoiseSource) return;
    try { movementNoiseSource.stop(); } catch (_) {}
    movementNoiseSource.disconnect();
    movementNoiseSource = null;
    movementNoiseGain = null;
    movementNoiseFilter = null;
}

export function playPowerupPickupSound() {
    playTone(440, 0.1, { endFrequency: 660, type: 'triangle', volume: 0.1 });
    playTone(660, 0.16, { endFrequency: 880, type: 'sine', volume: 0.08 });
}

export function playPowerupUseSound(type) {
    if (type === 'jetpack') {
        playTone(120, 0.45, { endFrequency: 520, type: 'sawtooth', volume: 0.09 });
    } else if (type === 'shoes') {
        playTone(220, 0.14, { endFrequency: 440, type: 'square', volume: 0.07 });
        playTone(330, 0.12, { endFrequency: 660, type: 'triangle', volume: 0.07 });
    } else if (type === 'board') {
        playTone(180, 0.28, { endFrequency: 180, type: 'triangle', volume: 0.12 });
        playTone(360, 0.28, { endFrequency: 360, type: 'sine', volume: 0.08 });
    } else if (type === 'magnet') {
        playTone(280, 0.32, { endFrequency: 560, type: 'sine', volume: 0.09 });
        playTone(560, 0.32, { endFrequency: 280, type: 'triangle', volume: 0.06 });
    } else if (type === 'surfboard') {
        playTone(90, 0.38, { endFrequency: 220, type: 'sawtooth', volume: 0.09 });
        playTone(220, 0.24, { endFrequency: 440, type: 'square', volume: 0.05 });
    }
}
// ── 盲盒、成就、結算音效 ──
export function playMysterySpinTick(step = 0) {
    playTone(520 + (step % 6) * 70, 0.045, { type: 'square', volume: 0.035 });
}

export function playMysteryRevealSound(rarity = 'common') {
    const base = rarity === 'legendary' ? 660 : rarity === 'rare' ? 587 : 523;
    playTone(base, 0.14, { endFrequency: base * 1.5, type: 'triangle', volume: 0.1 });
    window.setTimeout(() => playTone(base * 1.5, 0.22, { endFrequency: base * 2, type: 'sine', volume: 0.09 }), 90);
    if (rarity === 'legendary') {
        window.setTimeout(() => playTone(base * 2, 0.4, { endFrequency: base * 3, type: 'triangle', volume: 0.08 }), 210);
    }
}

export function playAchievementSound() {
    [784, 988, 1175, 1568].forEach((frequency, index) => {
        window.setTimeout(() => playTone(frequency, 0.16, { type: 'triangle', volume: 0.075 }), index * 80);
    });
}

export function playCountTick(progress = 0) {
    playTone(700 + progress * 700, 0.03, { type: 'square', volume: 0.025 });
}

export function playCountFinish(big = false) {
    playTone(big ? 880 : 660, big ? 0.3 : 0.12, { endFrequency: big ? 1760 : 990, type: 'triangle', volume: big ? 0.1 : 0.06 });
}

// ── Denshattack 式動作音效 ──
export function playDriftStartSound() {
    playTone(420, 0.35, { endFrequency: 260, type: 'sawtooth', volume: 0.05 });
}
export function playDriftResultSound(grade) {
    if (grade === 'perfect') {
        playTone(523, 0.12, { endFrequency: 1046, type: 'square', volume: 0.07 });
        window.setTimeout(() => playTone(784, 0.25, { endFrequency: 1568, type: 'triangle', volume: 0.08 }), 80);
    } else if (grade === 'good') {
        playTone(440, 0.18, { endFrequency: 880, type: 'triangle', volume: 0.07 });
    } else {
        playTone(300, 0.3, { endFrequency: 110, type: 'sawtooth', volume: 0.08 });
    }
}
export function playGrindTick() {
    playTone(1800 + Math.random() * 400, 0.03, { type: 'square', volume: 0.012 });
}
export function playGrindStartSound() {
    playTone(900, 0.12, { endFrequency: 1400, type: 'square', volume: 0.05 });
}
export function playBoostSound() {
    playTone(200, 0.4, { endFrequency: 900, type: 'sawtooth', volume: 0.07 });
}
export function playBankSound(big = false) {
    [660, 880, 1320].forEach((frequency, index) => {
        window.setTimeout(() => playTone(frequency, 0.12, { type: 'triangle', volume: big ? 0.09 : 0.06 }), index * 60);
    });
}
export function playBailSound() {
    playTone(220, 0.4, { endFrequency: 70, type: 'square', volume: 0.08 });
}

// ── 砍殺戰鬥音效 ──
function playNoise(duration, { from = 3000, to = 800, q = 1.2, volume = 0.12, type = 'bandpass' } = {}) {
    if (savedData.muted) return;
    const context = ensureAudioContext();
    if (!context) return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = getNoiseBuffer(context);
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), now + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(sfxBus || context.destination);
    source.start(now, Math.random() * 0.5);
    source.stop(now + duration + 0.02);
}

// 太刀音效：優先使用 assets/sounds/katana 的取樣（揮刀破風／入肉／清脆斬殺／金屬碰撞／收刀鍔鳴）
const pickVariant = (prefix, count) => `${prefix}${1 + Math.floor(Math.random() * count)}`;
const jitter = (amount = 0.06) => 1 + (Math.random() * 2 - 1) * amount;

export function playSlashSound(kind = 'normal') {
    const big = kind === 'finisher' || kind === 'spin';
    if (playSample(big ? 'swing3' : pickVariant('swing', 2), { volume: big ? 0.85 : 0.65, rate: jitter() * (big ? 0.92 : 1) })) {
        if (big) {
            playSample('spirit', { volume: 0.22, rate: jitter(0.03) });   // 氣刃的金屬共鳴
            playVoice('kiai', 0.55);
        }
        return;
    }
    playNoise(big ? 0.22 : 0.14, { from: big ? 5200 : 4200, to: big ? 500 : 900, q: 0.9, volume: big ? 0.16 : 0.11 });
    if (big) playTone(220, 0.16, { endFrequency: 90, type: 'sawtooth', volume: 0.04 });
}

export function playHitSound(crit = false) {
    if (playSample(pickVariant('hit', 3), { volume: crit ? 0.95 : 0.75, rate: jitter(0.08) * (crit ? 0.92 : 1) })) {
        if (crit) playSample('clang', { volume: 0.22, rate: 1.5 });
        return;
    }
    playTone(crit ? 180 : 140, 0.12, { endFrequency: 55, type: 'square', volume: crit ? 0.12 : 0.09 });
    playNoise(0.08, { from: 2400, to: 600, q: 0.7, volume: 0.1, type: 'lowpass' });
    if (crit) playTone(1568, 0.1, { endFrequency: 2093, type: 'triangle', volume: 0.06 });
}

export function playKillSound(big = false) {
    if (playSample(pickVariant('kill', 2), { volume: big ? 1 : 0.85, rate: jitter(0.05) * (big ? 0.85 : 1) })) return;
    playNoise(big ? 0.35 : 0.2, { from: 1800, to: 120, q: 0.6, volume: big ? 0.16 : 0.12, type: 'lowpass' });
    playTone(big ? 330 : 520, 0.12, { endFrequency: big ? 1320 : 1046, type: 'triangle', volume: 0.06 });
}

export function playHurtSound() {
    playTone(260, 0.28, { endFrequency: 90, type: 'sawtooth', volume: 0.12 });
    playNoise(0.2, { from: 900, to: 200, volume: 0.1, type: 'lowpass' });
}

export function playParrySound() {
    if (playSample('clang', { volume: 0.85, rate: jitter(0.04) * 1.15 })) {
        playSample('spirit', { volume: 0.35, rate: 1.1 });
        return;
    }
    playTone(1760, 0.18, { endFrequency: 2637, type: 'square', volume: 0.07 });
    playTone(880, 0.25, { endFrequency: 1760, type: 'triangle', volume: 0.06 });
}

export function playLevelUpSound() {
    [523, 659, 784, 1046, 1318].forEach((frequency, index) => {
        window.setTimeout(() => playTone(frequency, 0.16, { type: 'triangle', volume: 0.08 }), index * 70);
    });
}

export function playFrenzySound() {
    playTone(80, 0.8, { endFrequency: 320, type: 'sawtooth', volume: 0.14 });
    playNoise(0.6, { from: 300, to: 3000, volume: 0.1 });
}

export function playThunderSound() {
    playNoise(0.6, { from: 4000, to: 60, q: 0.4, volume: 0.2, type: 'lowpass' });
}

export function playBossWarningSound() {
    for (let i = 0; i < 3; i++) {
        window.setTimeout(() => playTone(440, 0.28, { endFrequency: 660, type: 'square', volume: 0.07 }), i * 420);
    }
}

export function playBossRoarSound() {
    playTone(110, 0.9, { endFrequency: 45, type: 'sawtooth', volume: 0.16 });
    playNoise(0.9, { from: 600, to: 80, q: 0.5, volume: 0.14, type: 'lowpass' });
}

// ── 拔刀斬（居合）音效 ──
export function playIaiChargeSound(level = 1) {
    if (level === 1) playVoice('iaiCharge', 1, true);
    // 刀鐔推出的金屬聲＋逐段升高的共鳴
    playTone(1200 + level * 400, 0.12, { endFrequency: 1800 + level * 500, type: 'triangle', volume: 0.06 });
    playTone(110 * level, 0.35, { endFrequency: 140 * level, type: 'sine', volume: 0.08 });
}

export function playIaiDrawSound() {
    playSample('swing3', { volume: 1, rate: 0.75 });
    playVoice('iaiDraw', 1, true);
    // 拔刀瞬間：尖銳破風聲＋低頻轟鳴
    playNoise(0.32, { from: 9000, to: 600, q: 0.6, volume: 0.22 });
    playTone(60, 0.5, { endFrequency: 30, type: 'sine', volume: 0.22 });
}

export function playSheathSound() {
    // 收刀「鏘」：刀鐔碰到鞘口
    if (playSample('sheathe', { volume: 0.8 })) return;
    playTone(3136, 0.35, { type: 'triangle', volume: 0.07 });
    window.setTimeout(() => playTone(4186, 0.5, { type: 'sine', volume: 0.05 }), 40);
}

export function playIaiCutSound(big = false, line = true) {
    // 收刀後的決勝台詞（等斬擊爆開一拍再說；沒砍到東西就不耍帥）
    if (line) setTimeout(() => playVoice('iaiFinish', 1, true), big ? 420 : 300);
    if (playSample('release', { volume: 1, rate: big ? 0.92 : 1 })) return;
    playSample('kill2', { volume: 1, rate: big ? 0.8 : 0.9 });
    // 延遲斬斷：大爆裂＋重低音
    playNoise(big ? 0.9 : 0.6, { from: 3000, to: 80, q: 0.5, volume: 0.24, type: 'lowpass' });
    playTone(big ? 48 : 64, big ? 0.9 : 0.6, { endFrequency: 25, type: 'sine', volume: 0.28 });
    playTone(220, 0.3, { endFrequency: 55, type: 'sawtooth', volume: 0.07 });
}

export function playImpactThud() {
    // 重擊的低頻悶響（衝擊幀時一起播）
    playTone(90, 0.22, { endFrequency: 35, type: 'sine', volume: 0.2 });
}

// ── 外部音效素材（Kenney Starter Kit FPS，CC0）：解碼失敗時退回合成音效 ──
const SAMPLE_URLS = {
    droneShot: './assets/sounds/enemy_attack.ogg',
    droneDie: './assets/sounds/enemy_destroy.ogg',
    metalHit: './assets/sounds/enemy_hurt.ogg',
    blaster: './assets/sounds/blaster.ogg',
    swing1: './assets/sounds/katana/swing1.mp3',
    swing2: './assets/sounds/katana/swing2.mp3',
    swing3: './assets/sounds/katana/swing3.mp3',
    hit1: './assets/sounds/katana/hit1.mp3',
    hit2: './assets/sounds/katana/hit2.mp3',
    hit3: './assets/sounds/katana/hit3.mp3',
    kill1: './assets/sounds/katana/kill1.mp3',
    kill2: './assets/sounds/katana/kill2.mp3',
    clang: './assets/sounds/katana/clang.mp3',
    mech: './assets/sounds/katana/mech.mp3',
    sheathe: './assets/sounds/katana/sheathe.mp3',
    spirit: './assets/sounds/katana/spirit.mp3',
    release: './assets/sounds/katana/release.mp3',
    // 角色配音另外載入（見 VOICE_LINES／setVoiceSet）
};
const samples = {};
let samplesRequested = false;

// ───────── 日文配音（Kokoro TTS 生成：assets/sounds/voice/f 女聲、m 男聲） ─────────
const VOICE_LINES = {
    iaiCharge: ['iai_charge'],                       // 「居合…」
    iaiDraw: ['iai_draw1', 'iai_draw2', 'iai_draw3'], // 「一閃！」「斬！」「見切った！」
    iaiFinish: ['iai_finish1', 'iai_finish2'],       // 「成敗。」「斬り捨て御免。」
    kiai: ['kiai1', 'kiai2', 'kiai3']                // 「はあっ！」「せいっ！」「たあっ！」
};
const voiceBuffers = { f: {}, m: {} };
let voiceSet = 'f';
let lastVoiceAt = -1e9;
let lastVoiceLine = '';

function loadVoiceSet(set) {
    const context = ensureAudioContext();
    if (!context || !voiceBuffers[set] || voiceBuffers[set].__requested) return;
    voiceBuffers[set].__requested = true;
    for (const file of Object.values(VOICE_LINES).flat()) {
        fetch(`./assets/sounds/voice/${set}/${file}.mp3`)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(file))))
            .then((data) => context.decodeAudioData(data))
            .then((buffer) => { voiceBuffers[set][file] = buffer; })
            .catch(() => {});
    }
}

/** 'f' 女聲、'm' 男聲、'off' 關閉配音 */
export function setVoiceSet(set) {
    voiceSet = set === 'm' || set === 'off' ? set : 'f';
    savedData.voiceSet = voiceSet;
    if (voiceSet !== 'off') loadVoiceSet(voiceSet);
}
export function getVoiceSet() { return samplesRequested ? voiceSet : (savedData.voiceSet || 'f'); }

/**
 * 播放一句配音。kind：iaiCharge／iaiDraw／iaiFinish／kiai（舊名 release = iaiDraw）。
 * force：居合台詞一定要播，會打斷冷卻；一般喊聲有 0.9 秒冷卻避免吵。
 */
export function playVoice(kind = 'kiai', chance = 1, force = false) {
    if (voiceSet === 'off' || savedData.muted) return false;
    if (kind === 'release') kind = 'iaiDraw';
    const now = performance.now();
    if (!force && (now - lastVoiceAt < 900 || Math.random() > chance)) return false;
    const bank = voiceBuffers[voiceSet];
    const files = (VOICE_LINES[kind] || []).filter((f) => bank[f]);
    if (!files.length) return false;
    let pick = files[Math.floor(Math.random() * files.length)];
    if (pick === lastVoiceLine && files.length > 1) pick = files[(files.indexOf(pick) + 1) % files.length];
    const context = ensureAudioContext();
    if (!context) return false;
    lastVoiceAt = now;
    lastVoiceLine = pick;
    const source = context.createBufferSource();
    source.buffer = bank[pick];
    const gain = context.createGain();
    gain.gain.value = kind === 'iaiCharge' || kind === 'iaiFinish' ? 1.15 : 0.95;
    source.connect(gain);
    gain.connect(sfxBus || context.destination);
    source.start();
    return true;
}

export function preloadSamples() {
    if (samplesRequested) return;
    const context = ensureAudioContext();
    if (!context) return;
    samplesRequested = true;
    setVoiceSet(savedData.voiceSet || 'f');
    for (const [name, url] of Object.entries(SAMPLE_URLS)) {
        fetch(url)
            .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(url))))
            .then((data) => context.decodeAudioData(data))
            .then((buffer) => { samples[name] = buffer; })
            .catch(() => { /* 例如舊版 Safari 不支援 ogg：改用合成音效 */ });
    }
}

function playSample(name, { volume = 0.5, rate = 1 } = {}) {
    if (savedData.muted) return false;
    const buffer = samples[name];
    const context = ensureAudioContext();
    if (!buffer || !context) return false;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(sfxBus || context.destination);
    source.start();
    return true;
}


/** 砍到重甲／機械的金屬撞擊聲 */
export function playArmorHitSound(mechanical = false) {
    playSample(mechanical ? 'mech' : 'clang', { volume: mechanical ? 0.7 : 0.55, rate: jitter(0.06) * (mechanical ? 1 : 0.9) });
}

/** 戰鬥事件音效（由 combat.js 透過 ctx.sound 呼叫） */
export function playCombatSound(kind) {
    switch (kind) {
        case 'drone-shot':
            if (!playSample('droneShot', { volume: 0.25, rate: 1.1 })) playTone(880, 0.12, { endFrequency: 440, type: 'square', volume: 0.04 });
            break;
        case 'drone-die':
            if (!playSample('droneDie', { volume: 0.45 })) playNoise(0.3, { from: 2000, to: 200, volume: 0.12, type: 'lowpass' });
            break;
        case 'crow':
            playTone(1400, 0.35, { endFrequency: 700, type: 'sawtooth', volume: 0.05 });
            playTone(1650, 0.3, { endFrequency: 900, type: 'square', volume: 0.025 });
            break;
        case 'rocket':
            if (!playSample('blaster', { volume: 0.4, rate: 0.6 })) playNoise(0.4, { from: 1500, to: 300, volume: 0.15 });
            playNoise(0.6, { from: 900, to: 120, q: 0.4, volume: 0.1, type: 'lowpass' });
            break;
        case 'laser':
            if (!playSample('blaster', { volume: 0.35, rate: 1.5 })) playTone(1800, 0.3, { endFrequency: 300, type: 'sawtooth', volume: 0.06 });
            playTone(110, 0.7, { endFrequency: 70, type: 'sawtooth', volume: 0.08 });
            break;
        case 'boss-land':
            playTone(55, 0.5, { endFrequency: 28, type: 'sine', volume: 0.3 });
            playNoise(0.45, { from: 1200, to: 80, q: 0.4, volume: 0.2, type: 'lowpass' });
            break;
        case 'boss-hit':
            playSample('metalHit', { volume: 0.35, rate: 0.7 + Math.random() * 0.2 });
            break;
        case 'boss-explode':
            playSample('release', { volume: 0.9, rate: 0.85 });
            if (!playSample('droneDie', { volume: 0.5, rate: 0.55 })) playNoise(1, { from: 1500, to: 60, volume: 0.25, type: 'lowpass' });
            break;
        case 'death-fall':
            playTone(70, 0.6, { endFrequency: 35, type: 'sine', volume: 0.25 });
            playNoise(0.35, { from: 700, to: 100, volume: 0.15, type: 'lowpass' });
            break;
        case 'death-sting':
            // 敗北的和弦：小調下行
            [392, 311, 261, 196].forEach((f, i) => window.setTimeout(() => playTone(f, 0.7, { type: 'triangle', volume: 0.07 }), i * 160));
            playTone(98, 1.6, { endFrequency: 65, type: 'sawtooth', volume: 0.05 });
            break;
        default:
            break;
    }
}

/** 滑板後腳踢地推進：鞋底擦地＋輪子滾動的短促聲 */
export function playSkatePush() {
    if (savedData.muted) return;
    playNoise(0.22, { from: 1800, to: 500, q: 0.8, volume: 0.07 });
    playNoise(0.35, { from: 420, to: 260, q: 0.6, volume: 0.05, type: 'lowpass' });
}
