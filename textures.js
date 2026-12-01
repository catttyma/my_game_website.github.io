// 程序化 Canvas 貼圖：地鐵調車場風格（碎石道床、枕木、塗鴉牆、磚造倉庫、彩繪列車、警示條紋）
// 全部在啟動時以固定亂數種子生成，不需要任何外部圖檔。
import * as THREE from 'three';

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return [canvas, canvas.getContext('2d')];
}

export function toTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = 8;
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function speckle(ctx, width, height, count, colors, rand, minSize = 1, maxSize = 3) {
    for (let i = 0; i < count; i++) {
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        const size = minSize + rand() * (maxSize - minSize);
        ctx.fillRect(rand() * width, rand() * height, size, size * (0.6 + rand() * 0.8));
    }
}

// ───────── 碎石道床 ─────────
export function createGravelTexture(seed = 3) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#a49a8f';
    ctx.fillRect(0, 0, 256, 256);
    speckle(ctx, 256, 256, 4200, ['#8a8076', '#bdb4a8', '#7a7067', '#cfc6ba', '#958b80', '#6e655d'], rand, 1.5, 4.5);
    speckle(ctx, 256, 256, 500, ['#5d554e', '#e1d9cd'], rand, 1, 2.2);
    return canvas;
}

// ───────── 單一軌道：碎石＋木枕木＋鐵墊板（貼圖代表 2.4m × 4m，含 5 根枕木） ─────────
export function createTrackBedTexture(seed = 7) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(256, 512);
    ctx.drawImage(createGravelTexture(seed + 1), 0, 0, 256, 256);
    ctx.drawImage(createGravelTexture(seed + 2), 0, 256, 256, 256);
    const sleeperSpacing = 512 / 5;
    for (let i = 0; i < 5; i++) {
        const y = i * sleeperSpacing + 30;
        const h = 34;
        // 陰影
        ctx.fillStyle = 'rgba(40,30,20,0.45)';
        ctx.fillRect(18, y + 4, 222, h + 4);
        // 木頭本體
        const wood = ctx.createLinearGradient(0, y, 0, y + h);
        wood.addColorStop(0, '#8d6f52');
        wood.addColorStop(0.5, '#735a43');
        wood.addColorStop(1, '#58442f');
        ctx.fillStyle = wood;
        ctx.fillRect(16, y, 224, h);
        // 木紋
        ctx.strokeStyle = 'rgba(50,35,22,0.45)';
        ctx.lineWidth = 1;
        for (let g = 0; g < 5; g++) {
            ctx.beginPath();
            const gy = y + 5 + g * 6 + rand() * 2;
            ctx.moveTo(18, gy);
            ctx.bezierCurveTo(80, gy + rand() * 3 - 1.5, 160, gy + rand() * 3 - 1.5, 238, gy);
            ctx.stroke();
        }
        // 鐵墊板（鐵軌所在位置 x = ±0.68m）
        for (const px of [128 - 72, 128 + 72]) {
            ctx.fillStyle = '#4a4f54';
            ctx.fillRect(px - 14, y + 3, 28, h - 6);
            ctx.fillStyle = '#2d3135';
            ctx.fillRect(px - 10, y + 7, 4, 4);
            ctx.fillRect(px + 6, y + h - 11, 4, 4);
        }
    }
    return canvas;
}

// ───────── 鐵軌外側地面：泥土＋雜草 ─────────
export function createGroundTexture(seed = 11) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#d9d2c2';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 26; i++) {
        ctx.fillStyle = rand() < 0.6 ? 'rgba(120,160,80,0.35)' : 'rgba(150,120,90,0.25)';
        ctx.beginPath();
        ctx.ellipse(rand() * 256, rand() * 256, 10 + rand() * 30, 6 + rand() * 20, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
    }
    speckle(ctx, 256, 256, 1800, ['#bfb6a4', '#a8a08f', '#ece6d8', '#9fb27a'], rand, 1, 3);
    return canvas;
}

// ───────── 塗鴉 ─────────
const TAG_WORDS = ['ZAP', 'RUSH', 'DASH', 'BOOM', 'YO!', 'KRZ', 'WOW', 'FLY', 'GO!', 'JMP', 'RUN', 'POW', 'ZOOM', 'HEY'];
const GRAFFITI_COLORS = [
    ['#ff4fa3', '#ffd23f'], ['#3ee0d0', '#2f6bff'], ['#ffb100', '#ff3d3d'],
    ['#9b5cff', '#ff6ad5'], ['#7cff5c', '#00a7ff'], ['#ff7a1a', '#ffe14d']
];

function drawGraffiti(ctx, x, y, size, rand) {
    const word = TAG_WORDS[Math.floor(rand() * TAG_WORDS.length)];
    const [c1, c2] = GRAFFITI_COLORS[Math.floor(rand() * GRAFFITI_COLORS.length)];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rand() - 0.5) * 0.25);
    ctx.font = `900 ${size}px "Arial Black", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // 背景雲狀泡泡
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const width = ctx.measureText(word).width;
    for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.arc((rand() - 0.5) * width, (rand() - 0.5) * size * 0.5, size * (0.3 + rand() * 0.25), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = size * 0.2;
    ctx.strokeText(word, 0, 0);
    const gradient = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
    gradient.addColorStop(0, c1);
    gradient.addColorStop(1, c2);
    ctx.fillStyle = gradient;
    ctx.fillText(word, 0, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = size * 0.035;
    ctx.strokeText(word, -size * 0.03, -size * 0.04);
    // 滴漆
    ctx.fillStyle = c2;
    for (let i = 0; i < 4; i++) {
        const dx = (rand() - 0.5) * width * 0.8;
        ctx.fillRect(dx, size * 0.3, size * 0.05, size * (0.15 + rand() * 0.35));
    }
    // 星星點綴
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) {
        const sx = (rand() - 0.5) * width * 1.3;
        const sy = (rand() - 0.5) * size * 1.1;
        ctx.beginPath();
        for (let p = 0; p < 8; p++) {
            const r = p % 2 ? size * 0.04 : size * 0.12;
            const a = (p / 8) * Math.PI * 2;
            ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
        }
        ctx.fill();
    }
    ctx.restore();
}

// ───────── 混凝土塗鴉牆（1024×192 代表 16m × 3m） ─────────
export function createGraffitiWallTexture(seed = 21) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(1024, 192);
    ctx.fillStyle = '#c9c6bf';
    ctx.fillRect(0, 0, 1024, 192);
    speckle(ctx, 1024, 192, 2500, ['#b5b1a9', '#d8d5ce', '#a9a59d'], rand, 1, 3);
    // 水漬
    for (let i = 0; i < 10; i++) {
        const gx = rand() * 1024;
        const grad = ctx.createLinearGradient(0, 20, 0, 192);
        grad.addColorStop(0, 'rgba(90,85,75,0.25)');
        grad.addColorStop(1, 'rgba(90,85,75,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(gx, 20, 8 + rand() * 30, 172);
    }
    // 牆板接縫
    ctx.fillStyle = 'rgba(70,66,60,0.55)';
    for (let x = 0; x < 1024; x += 128) ctx.fillRect(x, 0, 3, 192);
    // 頂部壓簷與底部污漬
    ctx.fillStyle = '#9d998f';
    ctx.fillRect(0, 0, 1024, 16);
    ctx.fillStyle = 'rgba(60,55,48,0.35)';
    ctx.fillRect(0, 168, 1024, 24);
    // 塗鴉
    const pieces = 3 + Math.floor(rand() * 2);
    for (let i = 0; i < pieces; i++) {
        drawGraffiti(ctx, 110 + i * (820 / pieces) + rand() * 60, 92 + (rand() - 0.5) * 30, 58 + rand() * 30, rand);
    }
    // 小簽名
    ctx.font = 'bold 18px "Comic Sans MS", cursive';
    for (let i = 0; i < 6; i++) {
        ctx.fillStyle = ['#222', '#e33', '#24f', '#0a7'][Math.floor(rand() * 4)];
        ctx.fillText(TAG_WORDS[Math.floor(rand() * TAG_WORDS.length)].toLowerCase(), rand() * 980, 30 + rand() * 140);
    }
    return canvas;
}

// ───────── 磚牆＋窗戶（512×512 代表 8m × 8m，兩層樓） ─────────
export function createBrickFacadeTextures(seed = 31) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(512, 512);
    const [emissiveCanvas, ectx] = makeCanvas(512, 512);
    ctx.fillStyle = '#e6d9cf';
    ctx.fillRect(0, 0, 512, 512);
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, 512, 512);
    // 磚塊
    const brickH = 16;
    const brickW = 42;
    for (let row = 0; row < 512 / brickH; row++) {
        const offset = row % 2 ? brickW / 2 : 0;
        for (let x = -brickW; x < 512 + brickW; x += brickW) {
            const tone = 200 + Math.floor(rand() * 45);
            ctx.fillStyle = `rgb(${tone},${tone - 8},${tone - 14})`;
            ctx.fillRect(x + offset + 1.5, row * brickH + 1.5, brickW - 3, brickH - 3);
        }
    }
    // 樓層腰帶
    for (const y of [248, 504]) {
        ctx.fillStyle = '#bfb7ae';
        ctx.fillRect(0, y, 512, 10);
    }
    // 窗戶：每層 3 扇
    for (let floor = 0; floor < 2; floor++) {
        for (let col = 0; col < 3; col++) {
            const x = 44 + col * 160;
            const y = 52 + floor * 256;
            const w = 104;
            const h = 150;
            ctx.fillStyle = '#7d756d';
            ctx.fillRect(x - 8, y - 8, w + 16, h + 20);
            ctx.fillStyle = '#d8d2ca';
            ctx.fillRect(x - 12, y + h + 4, w + 24, 10);
            const lit = rand() < 0.38;
            const glass = ctx.createLinearGradient(x, y, x + w, y + h);
            glass.addColorStop(0, lit ? '#ffe9a8' : '#3c5566');
            glass.addColorStop(1, lit ? '#f5b860' : '#1d2b36');
            ctx.fillStyle = glass;
            ctx.fillRect(x, y, w, h);
            ctx.fillStyle = 'rgba(255,255,255,0.18)';
            ctx.beginPath();
            ctx.moveTo(x, y + h * 0.6);
            ctx.lineTo(x + w * 0.55, y);
            ctx.lineTo(x + w * 0.75, y);
            ctx.lineTo(x, y + h * 0.85);
            ctx.fill();
            ctx.fillStyle = '#6a625a';
            ctx.fillRect(x + w / 2 - 3, y, 6, h);
            ctx.fillRect(x, y + h / 2 - 3, w, 6);
            if (lit) {
                ectx.fillStyle = '#ffffff';
                ectx.fillRect(x, y, w, h);
                ectx.fillStyle = '#000';
                ectx.fillRect(x + w / 2 - 3, y, 6, h);
                ectx.fillRect(x, y + h / 2 - 3, w, 6);
            }
            // 冷氣機
            if (rand() < 0.3) {
                ctx.fillStyle = '#b9bec2';
                ctx.fillRect(x + w - 40, y + h - 30, 44, 30);
                ctx.fillStyle = '#7b8186';
                for (let s = 0; s < 4; s++) ctx.fillRect(x + w - 36, y + h - 26 + s * 7, 36, 2);
            }
        }
    }
    // 底層塗鴉
    if (rand() < 0.7) drawGraffiti(ctx, 140 + rand() * 230, 470, 46, rand);
    return { map: canvas, emissive: emissiveCanvas };
}

export function createRoofTexture(seed = 41) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(128, 128);
    ctx.fillStyle = '#6d6a66';
    ctx.fillRect(0, 0, 128, 128);
    speckle(ctx, 128, 128, 700, ['#5a5753', '#807c77', '#4b4845'], rand, 1, 3);
    return canvas;
}

// ───────── 列車側面（1024×192 代表 14m × 2.6m） ─────────
// 日本通勤電車塗裝：銀色不鏽鋼車身＋路線色腰帶（山手線綠、中央線橘、京濱東北線藍、阪急栗色、新幹線白藍）
export const TRAIN_LIVERIES = [
    { base: '#d6dbe0', stripe: '#80c241', accent: '#2f6b1f', skirt: '#5a6068', line: '山手線', dest: '渋谷' },
    { base: '#d6dbe0', stripe: '#f15a22', accent: '#b33a10', skirt: '#5a6068', line: '中央線', dest: '新宿' },
    { base: '#d6dbe0', stripe: '#00b2e5', accent: '#00739a', skirt: '#5a6068', line: '京浜東北', dest: '大宮' },
    { base: '#6b1a1e', stripe: '#6b1a1e', accent: '#e8dcc0', skirt: '#3a1012', line: '阪急', dest: '梅田' },
    { base: '#f4f4f2', stripe: '#1a4ea2', accent: '#1a4ea2', skirt: '#9aa0a6', line: '新幹線', dest: '東京' }
];

export function createTrainSideTexture(livery, seed = 51) {
    const rand = mulberry32(seed);
    const [canvas, ctx] = makeCanvas(1024, 192);
    ctx.fillStyle = livery.base;
    ctx.fillRect(0, 0, 1024, 192);
    // 金屬面板接縫與光澤
    const sheen = ctx.createLinearGradient(0, 0, 0, 192);
    sheen.addColorStop(0, 'rgba(255,255,255,0.35)');
    sheen.addColorStop(0.25, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.85, 'rgba(0,0,0,0.12)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 1024, 192);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let x = 0; x < 1024; x += 73) ctx.fillRect(x, 10, 2, 150);
    // 下方裙板
    ctx.fillStyle = livery.skirt;
    ctx.fillRect(0, 162, 1024, 30);
    // 腰帶條紋
    ctx.fillStyle = livery.stripe;
    ctx.fillRect(0, 112, 1024, 18);
    ctx.fillStyle = livery.accent;
    ctx.fillRect(0, 132, 1024, 5);
    // 窗戶與車門
    const doorXs = [180, 512, 844];
    for (let x = 40; x < 1000; x += 92) {
        if (doorXs.some(d => Math.abs(d - x - 30) < 70)) continue;
        ctx.fillStyle = '#20303c';
        ctx.beginPath();
        ctx.roundRect(x, 30, 62, 62, 10);
        ctx.fill();
        ctx.fillStyle = 'rgba(180,230,255,0.35)';
        ctx.beginPath();
        ctx.moveTo(x + 6, 80);
        ctx.lineTo(x + 40, 34);
        ctx.lineTo(x + 52, 34);
        ctx.lineTo(x + 6, 90);
        ctx.fill();
    }
    for (const d of doorXs) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(d - 44, 22, 88, 142);
        ctx.fillStyle = livery.base;
        ctx.fillRect(d - 40, 24, 39, 138);
        ctx.fillRect(d + 1, 24, 39, 138);
        ctx.fillStyle = '#20303c';
        ctx.fillRect(d - 34, 34, 27, 58);
        ctx.fillRect(d + 7, 34, 27, 58);
        ctx.fillStyle = livery.stripe;
        ctx.fillRect(d - 40, 112, 80, 18);
    }
    // 路線名與車號（日本電車常見的車側標示）
    ctx.fillStyle = livery.accent;
    ctx.font = 'bold 20px "Yu Gothic", "Hiragino Sans", "Microsoft JhengHei", sans-serif';
    ctx.fillText(`${livery.line || ''}  クハ${Math.floor(200 + rand() * 799)}`, 20, 108);
    return canvas;
}

// ───────── 列車車頭（256×320 代表 2.1m × 2.6m） ─────────
export function createTrainFrontTexture(livery) {
    const [canvas, ctx] = makeCanvas(256, 320);
    const [emissiveCanvas, ectx] = makeCanvas(256, 320);
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = livery.base;
    ctx.fillRect(0, 0, 256, 320);
    const sheen = ctx.createLinearGradient(0, 0, 256, 0);
    sheen.addColorStop(0, 'rgba(0,0,0,0.2)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.15)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.2)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 256, 320);
    // 路線顯示器
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.roundRect(48, 18, 160, 30, 6);
    ctx.fill();
    ctx.fillStyle = '#ffa31a';
    ctx.font = 'bold 20px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    const sign = `快速 ${livery.dest || '東京'}`;
    ctx.font = 'bold 20px "Yu Gothic", "Hiragino Sans", "Microsoft JhengHei", sans-serif';
    ctx.fillText(sign, 128, 41);
    ectx.fillStyle = '#ffa31a';
    ectx.font = ctx.font;
    ectx.textAlign = 'center';
    ectx.fillText(sign, 128, 41);
    // 擋風玻璃
    const glass = ctx.createLinearGradient(0, 60, 0, 170);
    glass.addColorStop(0, '#2c4658');
    glass.addColorStop(1, '#0f1a22');
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.roundRect(20, 58, 216, 120, 18);
    ctx.fill();
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.roundRect(28, 64, 200, 108, 14);
    ctx.fill();
    ctx.fillStyle = 'rgba(200,240,255,0.3)';
    ctx.beginPath();
    ctx.moveTo(40, 160);
    ctx.lineTo(120, 68);
    ctx.lineTo(150, 68);
    ctx.lineTo(56, 170);
    ctx.fill();
    // 雨刷
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(90, 170);
    ctx.lineTo(60, 110);
    ctx.stroke();
    // 腰帶
    ctx.fillStyle = livery.stripe;
    ctx.fillRect(0, 196, 256, 20);
    // 前燈座
    for (const x of [52, 204]) {
        ctx.fillStyle = '#222';
        ctx.beginPath();
        ctx.arc(x, 236, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff4c8';
        ctx.beginPath();
        ctx.arc(x, 236, 13, 0, Math.PI * 2);
        ctx.fill();
        ectx.fillStyle = '#fff4c8';
        ectx.beginPath();
        ectx.arc(x, 236, 13, 0, Math.PI * 2);
        ectx.fill();
    }
    // 車頭下方的排障器（深灰）
    for (let x = -40; x < 300; x += 32) {
        ctx.fillStyle = '#3a3f45';
        ctx.beginPath();
        ctx.moveTo(x, 320);
        ctx.lineTo(x + 16, 320);
        ctx.lineTo(x + 46, 270);
        ctx.lineTo(x + 30, 270);
        ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, 266, 256, 4);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#1c1c1c';
    ctx.fillRect(0, 270, 256, 50);
    ctx.globalCompositeOperation = 'source-over';
    return { map: canvas, emissive: emissiveCanvas };
}

// ───────── 警示條紋（紅白／黃黑） ─────────
export function createStripeTexture(colorA, colorB, stripes = 6) {
    const [canvas, ctx] = makeCanvas(256, 64);
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = colorB;
    const step = 256 / stripes;
    for (let x = -64; x < 320; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 64);
        ctx.lineTo(x + step / 2, 64);
        ctx.lineTo(x + step / 2 + 40, 0);
        ctx.lineTo(x + 40, 0);
        ctx.fill();
    }
    const shade = ctx.createLinearGradient(0, 0, 0, 64);
    shade.addColorStop(0, 'rgba(255,255,255,0.25)');
    shade.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 256, 64);
    return canvas;
}

// 「請蹲下」提示牌（向下箭頭）
export function createDuckSignTexture() {
    const [canvas, ctx] = makeCanvas(256, 64);
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 58);
    ctx.fillStyle = '#1b1b1b';
    for (let i = 0; i < 4; i++) {
        const x = 32 + i * 64;
        ctx.beginPath();
        ctx.moveTo(x - 16, 18);
        ctx.lineTo(x + 16, 18);
        ctx.lineTo(x, 48);
        ctx.fill();
    }
    return canvas;
}

// 斜坡踏板：金屬防滑紋＋黃色邊條
export function createRampTexture() {
    const [canvas, ctx] = makeCanvas(128, 256);
    ctx.fillStyle = '#8c949a';
    ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#6d757b';
    for (let y = 6; y < 256; y += 14) {
        for (let x = 10 + (y % 28 ? 7 : 0); x < 118; x += 14) {
            ctx.fillRect(x, y, 8, 3);
        }
    }
    for (const x of [0, 112]) {
        for (let y = -16; y < 256; y += 32) {
            ctx.fillStyle = '#ffcc1a';
            ctx.fillRect(x, y, 16, 16);
            ctx.fillStyle = '#1b1b1b';
            ctx.fillRect(x, y + 16, 16, 16);
        }
    }
    return canvas;
}

// 廣告看板（虛構廣告）
export function createBillboardTexture(variant = 0) {
    const [canvas, ctx] = makeCanvas(512, 256);
    const themes = [
        { bg: ['#ff5f6d', '#ffc371'], title: 'SUPER SODA', sub: 'FIZZ · POP · WOW', icon: '🥤' },
        { bg: ['#36d1dc', '#5b86e5'], title: 'CITY DASH', sub: 'RUN THE RAILS!', icon: '🏃' },
        { bg: ['#8e2de2', '#ff4fa3'], title: 'NEON BEATS', sub: 'LIVE TONIGHT', icon: '🎧' },
        { bg: ['#56ab2f', '#a8e063'], title: 'FRESH BURGER', sub: '2 FOR 1', icon: '🍔' }
    ];
    const theme = themes[variant % themes.length];
    const gradient = ctx.createLinearGradient(0, 0, 512, 256);
    gradient.addColorStop(0, theme.bg[0]);
    gradient.addColorStop(1, theme.bg[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(60 + i * 90, 40 + (i % 2) * 170, 50, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.font = '120px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(theme.icon, 26, 130);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 8;
    ctx.font = '900 56px "Arial Black", Impact, sans-serif';
    ctx.strokeText(theme.title, 180, 110);
    ctx.fillText(theme.title, 180, 110);
    ctx.font = 'bold 28px "Segoe UI", sans-serif';
    ctx.fillText(theme.sub, 184, 172);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 246);
    return canvas;
}

// 鐵絲網圍籬（透明菱形網）
export function createChainLinkTexture() {
    const [canvas, ctx] = makeCanvas(128, 128);
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(190,200,205,1)';
    ctx.lineWidth = 2.2;
    for (let i = -128; i < 256; i += 16) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 128, 128);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i, 128);
        ctx.lineTo(i + 128, 0);
        ctx.stroke();
    }
    return canvas;
}
