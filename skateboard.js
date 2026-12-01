// 真實滑板模型：assets/models/skateboard/board.glb
// 來源：Vibin LLC「Trick Lab」(MIT 授權) —— 依真實尺寸建模的 8" 板：7 層楓木、砂紙、鋁合金橋、軸承輪。
// 板底圖案改成遊戲自己畫的日式圖樣（不使用原作的品牌圖）。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { renderer } from './scene.js';

const BOARD_URL = './assets/models/skateboard/board.glb';
const TAU = Math.PI * 2;

let templatePromise = null;
function loadTemplate() {
    if (templatePromise) return templatePromise;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.setKTX2Loader(new KTX2Loader().setTranscoderPath('./assets/libs/basis/').detectSupport(renderer));
    templatePromise = new Promise((resolve, reject) => loader.load(BOARD_URL, (gltf) => resolve(gltf.scene), undefined, reject));
    return templatePromise;
}

// ───────── 板底圖案（canvas，u = 板長方向、v = 板寬方向；glTF 貼圖不翻轉） ─────────
const deckCache = new Map();
function deckTexture(id) {
    if (deckCache.has(id)) return deckCache.get(id);
    const w = 1024; const h = 256;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    // glTF 貼圖不翻轉：從板底看時圖案會旋轉 180°，先把畫布轉 180°，文字才是正的
    g.translate(w, h); g.scale(-1, -1);
    (DECK_ART[id] || DECK_ART.metro)(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    deckCache.set(id, t);
    return t;
}

function kanji(g, text, x, y, size, fill, stroke) {
    g.save();
    g.font = `900 ${size}px "Yu Mincho", "Noto Serif JP", "Noto Serif TC", serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (stroke) { g.lineWidth = size * 0.08; g.strokeStyle = stroke; g.strokeText(text, x, y); }
    g.fillStyle = fill; g.fillText(text, x, y);
    g.restore();
}

const DECK_ART = {
    // 經典：青海波＋日之丸
    metro(g, w, h) {
        g.fillStyle = '#f3ecdc'; g.fillRect(0, 0, w, h);
        const r = 30;
        for (let row = -1, y = 0; y < h + r; row++, y += r / 2) {
            for (let x = (row % 2) * r - r; x < w + r; x += r * 2) {
                for (let k = 4; k >= 1; k--) {
                    g.fillStyle = k % 2 ? '#1f4e8c' : '#f3ecdc';
                    g.beginPath(); g.arc(x, y, r * k / 4, Math.PI, 0); g.fill();
                }
            }
        }
        g.fillStyle = '#f3ecdc'; g.beginPath(); g.arc(w / 2, h / 2, 92, 0, TAU); g.fill();
        g.fillStyle = '#c8222e'; g.beginPath(); g.arc(w / 2, h / 2, 78, 0, TAU); g.fill();
        kanji(g, '疾', w / 2, h / 2 + 4, 96, '#f3ecdc');
    },
    // 夕陽：漸層晚霞＋富士山
    sunset(g, w, h) {
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#3b2a7a'); sky.addColorStop(0.45, '#e2557a'); sky.addColorStop(1, '#ffb35c');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(w * 0.62, h * 0.55, 70, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,224,138,0.3)';
        for (let i = 0; i < 6; i++) g.fillRect(w * 0.62 - 90, h * 0.55 + 20 + i * 12, 180, 5);
        g.fillStyle = '#2a1f4a';
        g.beginPath(); g.moveTo(w * 0.2, h); g.lineTo(w * 0.42, h * 0.3); g.lineTo(w * 0.5, h * 0.3); g.lineTo(w * 0.74, h); g.fill();
        g.fillStyle = '#f7f3ff';
        g.beginPath(); g.moveTo(w * 0.385, h * 0.42); g.lineTo(w * 0.42, h * 0.3); g.lineTo(w * 0.5, h * 0.3); g.lineTo(w * 0.535, h * 0.42);
        g.lineTo(w * 0.5, h * 0.38); g.lineTo(w * 0.47, h * 0.44); g.lineTo(w * 0.44, h * 0.37); g.fill();
        kanji(g, '夕暮', w * 0.22, h / 2, 80, '#fff4dc', 'rgba(60,20,60,0.6)');
    },
    // 霓虹：深色底＋螢光漢字與掃描線
    neon(g, w, h) {
        g.fillStyle = '#0d0b1e'; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 6) { g.fillStyle = 'rgba(120,80,255,0.08)'; g.fillRect(0, y, w, 2); }
        g.strokeStyle = '#38f6ff'; g.lineWidth = 4; g.shadowColor = '#38f6ff'; g.shadowBlur = 16;
        g.beginPath(); g.moveTo(40, h - 40); g.lineTo(w - 40, 40); g.stroke();
        g.strokeStyle = '#ff3fb4'; g.shadowColor = '#ff3fb4';
        g.beginPath(); g.moveTo(40, 40); g.lineTo(w - 40, h - 40); g.stroke();
        g.shadowBlur = 24;
        kanji(g, '疾風', w / 2, h / 2, 140, '#ffffff', '#ff3fb4');
        g.shadowBlur = 0;
    },
    // 鬼面：紅底般若
    oni(g, w, h) {
        g.fillStyle = '#1b0d0d'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 18; i++) {
            g.strokeStyle = `rgba(200,40,40,${0.15 + (i % 3) * 0.08})`; g.lineWidth = 6;
            g.beginPath(); g.arc(w / 2, h / 2, 120 + i * 26, 0, TAU); g.stroke();
        }
        const cx = w / 2; const cy = h / 2 + 6;
        g.fillStyle = '#c3202c'; g.beginPath(); g.ellipse(cx, cy, 120, 105, 0, 0, TAU); g.fill();
        g.fillStyle = '#f2e6c8';
        for (const s of [-1, 1]) {
            g.beginPath(); g.moveTo(cx + s * 70, cy - 70); g.quadraticCurveTo(cx + s * 120, cy - 150, cx + s * 150, cy - 120); g.quadraticCurveTo(cx + s * 110, cy - 110, cx + s * 95, cy - 55); g.fill();
            g.fillStyle = '#ffd64a'; g.beginPath(); g.ellipse(cx + s * 45, cy - 18, 26, 13, s * 0.35, 0, TAU); g.fill();
            g.fillStyle = '#1b0d0d'; g.beginPath(); g.arc(cx + s * 45, cy - 18, 6, 0, TAU); g.fill();
            g.fillStyle = '#f2e6c8';
        }
        g.fillStyle = '#1b0d0d'; g.beginPath(); g.ellipse(cx, cy + 50, 60, 26, 0, 0, Math.PI); g.fill();
        g.fillStyle = '#f2e6c8';
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 42, cy + 48); g.lineTo(cx + s * 32, cy + 82); g.lineTo(cx + s * 22, cy + 50); g.fill(); }
        kanji(g, '鬼', w * 0.12, h / 2, 110, '#c3202c');
        kanji(g, '鬼', w * 0.88, h / 2, 110, '#c3202c');
    },
    // 櫻吹雪：黑底粉色花瓣
    sakura(g, w, h) {
        const bg = g.createLinearGradient(0, 0, w, 0);
        bg.addColorStop(0, '#1d1420'); bg.addColorStop(1, '#3a1d33');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
            const x = (i * 137) % w; const y = (i * 71) % h; const s = 8 + (i % 5) * 5;
            g.fillStyle = ['#ffb7d0', '#ff8fb5', '#ffe2ec'][i % 3];
            for (let k = 0; k < 5; k++) {
                const a = k * TAU / 5 + i;
                g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.42, s * 0.28, a, 0, TAU); g.fill();
            }
        }
        kanji(g, '櫻吹雪', w / 2, h / 2, 110, '#fff0f5', 'rgba(120,20,60,0.8)');
    }
};

const WHEEL_TINT = { metro: 0xf2ead8, sunset: 0xffa64d, neon: 0x9b7bff, oni: 0xe8473f, sakura: 0xffb7d0 };

/**
 * 建立滑板（非同步載入模型）。回傳 Group：長軸沿 Z（前進方向 -Z）、輪子底部在 y = 0。
 * scale：真實滑板約 0.81 m 長；遊戲裡角色 1.9 m，放大一點比較看得清楚。
 */
export function createSkateboard(lookId, scale = 1.3) {
    const holder = new THREE.Group();
    loadTemplate().then((template) => {
        const board = template.clone(true);
        board.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.material = o.material.clone();
            if (o.name === 'Deck_Graphic') {
                o.material.map = deckTexture(lookId);
                o.material.needsUpdate = true;
            } else if (o.name === 'Wheels') {
                o.material.color.setHex(WHEEL_TINT[lookId] ?? 0xffffff);
            }
        });
        board.rotation.y = Math.PI / 2;
        board.scale.setScalar(scale);
        // 模型原點在板中心；輪子底部約在 y = -0.085
        board.position.y = 0.085 * scale;
        holder.add(board);
        holder.userData.ready = true;
    }).catch((error) => console.warn('滑板模型載入失敗，改用簡易板子', error));
    return holder;
}
