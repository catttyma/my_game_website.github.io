// 日式街景用的程序化貼圖（Canvas 繪製）：町家立面、瓦片、土塀、竹垣、直式招牌、暖簾、燈籠、自動販賣機、雜居大樓、天空雲朵
// 參考：京都町家（格子窗、蟲籠窗、暖簾）、東京下町商店街、新宿歌舞伎町的直式霓虹招牌。

function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return [canvas, canvas.getContext('2d')];
}

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

const JP_FONT = '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif TC", "Noto Serif JP", "PMingLiU", serif';
const JP_GOTHIC = '"Yu Gothic", "Hiragino Sans", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

// ───────── 町家立面（512×512，下層格子＋暖簾入口、上層蟲籠窗） ─────────
export function createMachiyaFacade(seed = 1) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(512, 512);
    const [emissive, ectx] = makeCanvas(512, 512);
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, 512, 512);
    const woods = ['#4a2f22', '#3b261c', '#5a3a27'];
    const wood = woods[seed % woods.length];
    // 上層：白色灰泥牆＋蟲籠窗
    ctx.fillStyle = '#e9e1d0';
    ctx.fillRect(0, 0, 512, 230);
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, 512, 14);
    ctx.fillRect(0, 216, 512, 14);
    for (let i = 0; i < 2; i++) {
        const x = 70 + i * 230 + rand() * 30;
        ctx.fillStyle = '#d8ceb8';
        ctx.fillRect(x - 6, 60, 152, 110);
        ctx.fillStyle = '#2a1d16';
        ctx.fillRect(x, 66, 140, 98);
        ctx.fillStyle = '#e9e1d0';
        for (let k = 0; k < 9; k++) ctx.fillRect(x + 6 + k * 15, 66, 8, 98);
        ectx.fillStyle = '#ffb35a';
        ectx.fillRect(x, 66, 140, 98);
        ectx.fillStyle = '#000';
        for (let k = 0; k < 9; k++) ectx.fillRect(x + 6 + k * 15, 66, 8, 98);
    }
    // 下層：木格子
    ctx.fillStyle = wood;
    ctx.fillRect(0, 230, 512, 282);
    ctx.fillStyle = '#1d140f';
    ctx.fillRect(14, 260, 300, 220);
    ctx.fillStyle = '#7a5236';
    for (let x = 18; x < 312; x += 12) ctx.fillRect(x, 260, 6, 220);
    ctx.fillRect(14, 360, 300, 6);
    ectx.fillStyle = '#5a3412';
    ectx.fillRect(14, 260, 300, 220);
    ectx.fillStyle = '#000';
    for (let x = 18; x < 312; x += 12) ectx.fillRect(x, 260, 6, 220);
    // 入口與暖簾
    ctx.fillStyle = '#120c09';
    ctx.fillRect(340, 250, 150, 262);
    const norenColors = ['#1f3a66', '#7a1f24', '#2f4f3a', '#4a2a5a'];
    const noren = norenColors[seed % norenColors.length];
    ctx.fillStyle = noren;
    for (let k = 0; k < 3; k++) ctx.fillRect(344 + k * 49, 250, 46, 120);
    ctx.fillStyle = '#f4efe6';
    ctx.font = `900 44px ${JP_FONT}`;
    ctx.textAlign = 'center';
    const words = ['そば', '茶', '酒', '湯', '宿', '甘味', 'うどん', '鮨'];
    const word = words[Math.floor(rand() * words.length)];
    ctx.fillText(word, 415, 330);
    ectx.fillStyle = '#ffcf8a';
    ectx.fillRect(344, 372, 142, 140);
    // 木紋
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#000';
    for (let i = 0; i < 160; i++) ctx.fillRect(rand() * 512, 230 + rand() * 282, rand() * 40, 1);
    ctx.globalAlpha = 1;
    return { map: canvas, emissive };
}

// ───────── 瓦片屋頂 ─────────
export function createKawaraTexture() {
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#3d4652';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
        for (let x = 0; x < 256; x += 32) {
            const g = ctx.createLinearGradient(x, y, x + 32, y);
            g.addColorStop(0, '#2c333c');
            g.addColorStop(0.5, '#5c6774');
            g.addColorStop(1, '#2c333c');
            ctx.fillStyle = g;
            ctx.fillRect(x + 1, y, 30, 28);
        }
        ctx.fillStyle = '#20262d';
        ctx.fillRect(0, y + 28, 256, 4);
    }
    return canvas;
}

// ───────── 土塀（白灰泥＋木腰板＋瓦頂） ─────────
export function createPlasterWallTexture(seed = 1) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(512, 128);
    ctx.fillStyle = '#ece5d6';
    ctx.fillRect(0, 0, 512, 128);
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 300; i++) {
        ctx.fillStyle = rand() < 0.5 ? '#8a7f6a' : '#ffffff';
        ctx.fillRect(rand() * 512, rand() * 80, 2 + rand() * 6, 2 + rand() * 6);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#4a3223';
    ctx.fillRect(0, 78, 512, 50);
    ctx.fillStyle = '#3a271b';
    for (let x = 0; x < 512; x += 18) ctx.fillRect(x, 78, 2, 50);
    ctx.fillStyle = '#2e3440';
    ctx.fillRect(0, 0, 512, 8);
    // 偶爾貼一張祭典海報
    if (seed % 2 === 0) {
        const x = 120 + rand() * 260;
        ctx.fillStyle = '#c8102e';
        ctx.fillRect(x, 14, 46, 60);
        ctx.fillStyle = '#fff';
        ctx.font = `900 30px ${JP_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText('祭', x + 23, 56);
    }
    return canvas;
}

// ───────── 竹垣 ─────────
export function createBambooFenceTexture() {
    const [canvas, ctx] = makeCanvas(256, 128);
    ctx.fillStyle = '#6d6a3a';
    ctx.fillRect(0, 0, 256, 128);
    for (let x = 0; x < 256; x += 16) {
        const g = ctx.createLinearGradient(x, 0, x + 16, 0);
        g.addColorStop(0, '#5c5a2c');
        g.addColorStop(0.5, '#b8b26a');
        g.addColorStop(1, '#5c5a2c');
        ctx.fillStyle = g;
        ctx.fillRect(x + 1, 0, 14, 128);
        ctx.fillStyle = '#4a4722';
        ctx.fillRect(x + 1, 38 + (x % 32), 14, 3);
    }
    ctx.fillStyle = '#3b2a1a';
    ctx.fillRect(0, 30, 256, 6);
    ctx.fillRect(0, 92, 256, 6);
    return canvas;
}

// ───────── 直式招牌（看板） ─────────
export function createVerticalSign(text, { bg = '#c8102e', fg = '#ffffff', border = '#f4efe6', font = JP_GOTHIC } = {}) {
    const chars = [...text];
    const [canvas, ctx] = makeCanvas(96, 96 * chars.length + 32);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = fg;
    ctx.font = `900 70px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    chars.forEach((ch, i) => ctx.fillText(ch, 48, 16 + 48 + i * 96));
    return canvas;
}

// ───────── 紅燈籠（圓筒貼圖） ─────────
export function createLanternTexture(text = '祭') {
    const [canvas, ctx] = makeCanvas(256, 128);
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#7a0a12');
    g.addColorStop(0.5, '#e0262c');
    g.addColorStop(1, '#7a0a12');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    for (let y = 8; y < 128; y += 10) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
    }
    ctx.fillStyle = '#1a0a08';
    ctx.font = `900 64px ${JP_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, 66);
    ctx.fillText(text, 192, 66);
    return canvas;
}

// ───────── 自動販賣機正面 ─────────
export function createVendingTexture(seed = 1) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(128, 256);
    const bodies = ['#e8e8e8', '#d8262f', '#1f5fbf', '#f1f1f1'];
    ctx.fillStyle = bodies[seed % bodies.length];
    ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#eaf6ff';
    ctx.fillRect(10, 14, 108, 120);
    const cans = ['#d8262f', '#1f5fbf', '#2a9d4b', '#f2b134', '#7b3fb0', '#ffffff', '#4a2a1a'];
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 6; c++) {
            ctx.fillStyle = cans[Math.floor(rand() * cans.length)];
            ctx.fillRect(16 + c * 17, 20 + r * 29, 12, 20);
            ctx.fillStyle = '#ff3b30';
            ctx.fillRect(18 + c * 17, 42 + r * 29, 8, 3);
        }
    }
    ctx.fillStyle = '#222';
    ctx.fillRect(14, 150, 100, 26);
    ctx.fillStyle = '#111';
    ctx.fillRect(24, 200, 80, 34);
    return canvas;
}

// ───────── 雜居大樓立面（窗格＋燈光） ─────────
export function createZakkyoFacade(seed = 1) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(256, 512);
    const [emissive, ectx] = makeCanvas(256, 512);
    const walls = ['#d9d2c5', '#b9c2c8', '#cdb9a5', '#a9a9b4', '#e2d8c3'];
    ctx.fillStyle = walls[seed % walls.length];
    ctx.fillRect(0, 0, 256, 512);
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, 256, 512);
    // 磁磚線
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    for (let y = 0; y < 512; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); }
    for (let floor = 0; floor < 6; floor++) {
        const y = 20 + floor * 82;
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(0, y + 64, 256, 6);
        for (let w = 0; w < 3; w++) {
            const x = 16 + w * 80;
            const lit = rand() < 0.55;
            ctx.fillStyle = lit ? '#ffe9b8' : '#4d6274';
            ctx.fillRect(x, y, 66, 52);
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.fillRect(x + 4, y + 4, 20, 44);
            ctx.fillStyle = '#333';
            ctx.fillRect(x + 32, y, 3, 52);
            if (lit) {
                ectx.fillStyle = rand() < 0.3 ? '#ff9ed2' : '#ffd99a';
                ectx.fillRect(x, y, 66, 52);
            }
            // 窗上的店名貼字
            if (rand() < 0.25) {
                ctx.fillStyle = '#c8102e';
                ctx.font = `900 18px ${JP_GOTHIC}`;
                ctx.fillText(['麻雀', 'BAR', 'カラオケ', '整体', '居酒屋', '占い'][Math.floor(rand() * 6)], x + 4, y + 32);
            }
        }
    }
    // 一樓店面鐵捲門
    ctx.fillStyle = '#8c9399';
    ctx.fillRect(0, 470, 256, 42);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 472; y < 512; y += 4) ctx.fillRect(0, y, 256, 1);
    return { map: canvas, emissive };
}

// ───────── 動畫風天空（垂直漸層＋積雲） ─────────
export function createCloudTexture(seed = 1) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(512, 256);
    ctx.clearRect(0, 0, 512, 256);
    const puffs = 16;
    for (let i = 0; i < puffs; i++) {
        const x = 80 + rand() * 352;
        const y = 120 + rand() * 70 - (Math.abs(x - 256) < 120 ? 40 : 0);
        const r = 40 + rand() * 50;
        const g = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.75, 'rgba(255,255,255,0.95)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }
    // 雲底陰影
    ctx.globalCompositeOperation = 'source-atop';
    const shade = ctx.createLinearGradient(0, 120, 0, 230);
    shade.addColorStop(0, 'rgba(160,180,220,0)');
    shade.addColorStop(1, 'rgba(150,165,210,0.55)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 512, 256);
    ctx.globalCompositeOperation = 'source-over';
    return canvas;
}

// ───────── 橫幅（商店街掛旗） ─────────
export function createBannerTexture(text, bg = '#f4efe6', fg = '#c8102e') {
    const [canvas, ctx] = makeCanvas(64, 256);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 64, 256);
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, 64, 10);
    ctx.font = `900 44px ${JP_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    [...text].forEach((ch, i) => ctx.fillText(ch, 32, 50 + i * 54));
    return canvas;
}
