// 日式街景：町家、雜居大樓＋直式霓虹招牌、土塀／竹垣、電線桿、自動販賣機、櫻花、石燈籠、鳥居（含千本鳥居隧道）、
// 五重塔、東京塔風格鐵塔、祭典燈籠串、商店街掛旗；以及動畫風天空（漸層＋積雲＋富士山）。
import * as THREE from 'three';
import { toTexture } from './textures.js';
import {
    createMachiyaFacade,
    createKawaraTexture,
    createPlasterWallTexture,
    createBambooFenceTexture,
    createVerticalSign,
    createLanternTexture,
    createVendingTexture,
    createZakkyoFacade,
    createCloudTexture,
    createBannerTexture
} from './japan-textures.js';

let curve = (m) => m;
let M = null; // 材質
const G = {}; // 幾何
const themed = { lanterns: [], signs: [], windows: [], vending: [] };

const SIGN_WORDS = [
    ['ラーメン', '#c8102e', '#fff'], ['居酒屋', '#1d2b4f', '#ffd23f'], ['カラオケ', '#ff2d95', '#fff'], ['寿司', '#f4efe6', '#c8102e'],
    ['焼肉', '#111', '#ff4d2d'], ['喫茶', '#2f4f3a', '#f4efe6'], ['銭湯', '#1f3a66', '#fff'], ['薬', '#ffd23f', '#c8102e'],
    ['書店', '#7a1f24', '#f4efe6'], ['麻雀', '#0d5c3a', '#fff'], ['質', '#111', '#ffd23f'], ['うどん', '#f4efe6', '#1f3a66']
];
const BANNER_WORDS = ['大売出', '商店街', '祭', '夏祭り', '桜まつり', '営業中'];

function std(params) {
    return curve(new THREE.MeshStandardMaterial({ roughness: 0.85, ...params }));
}

export function initJapanScene(applyHorizonCurve) {
    curve = applyHorizonCurve;
    const kawara = toTexture(createKawaraTexture(), { repeatX: 3, repeatY: 2 });
    M = {
        kawara: std({ map: kawara, roughness: 0.7, metalness: 0.15 }),
        roofDark: std({ color: 0x2c333c, roughness: 0.7 }),
        wood: std({ color: 0x4a2f22 }),
        plaster: std({ color: 0xece5d6 }),
        machiya: [1, 2, 3, 4].map((seed) => {
            const f = createMachiyaFacade(seed);
            const m = std({ map: toTexture(f.map), emissiveMap: toTexture(f.emissive), emissive: 0xffffff, emissiveIntensity: 0.15 });
            themed.windows.push(m);
            return m;
        }),
        zakkyo: [11, 12, 13, 14, 15].map((seed) => {
            const f = createZakkyoFacade(seed);
            const m = std({ map: toTexture(f.map), emissiveMap: toTexture(f.emissive), emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.7 });
            themed.windows.push(m);
            return m;
        }),
        concrete: std({ color: 0xc9c4b8 }),
        plasterWall: [1, 2, 3].map((seed) => std({ map: toTexture(createPlasterWallTexture(seed), { repeatX: 4 }) })),
        bamboo: std({ map: toTexture(createBambooFenceTexture(), { repeatX: 10 }) }),
        signs: SIGN_WORDS.map(([text, bg, fg]) => {
            const map = toTexture(createVerticalSign(text, { bg, fg }));
            const m = std({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.5 });
            themed.signs.push(m);
            return m;
        }),
        lantern: (() => {
            const map = toTexture(createLanternTexture('祭'));
            const m = std({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.35 });
            themed.lanterns.push(m);
            return m;
        })(),
        lanternPlain: (() => {
            const m = std({ color: 0xe0262c, emissive: 0xff3020, emissiveIntensity: 0.3 });
            themed.lanterns.push(m);
            return m;
        })(),
        lanternCap: std({ color: 0x1a1210 }),
        vermilion: std({ color: 0xe0442a, roughness: 0.6 }),
        black: std({ color: 0x15110f, roughness: 0.7 }),
        stone: std({ color: 0x9a968c, roughness: 1 }),
        pole: std({ color: 0xa8a49a }),
        wire: std({ color: 0x1b1b1b }),
        transformer: std({ color: 0x8d969c, metalness: 0.4 }),
        vending: [1, 2, 3, 4].map((seed) => {
            const map = toTexture(createVendingTexture(seed));
            const m = std({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.4 });
            themed.vending.push(m);
            return m;
        }),
        vendingBody: std({ color: 0xdedede, roughness: 0.5 }),
        trunk: std({ color: 0x4a3326 }),
        sakura: [0xffc4d6, 0xffb0c8, 0xffd8e4].map((color) => std({ color, roughness: 1, flatShading: true })),
        maple: [0xe2552d, 0xf08a2c, 0xc93a2a].map((color) => std({ color, roughness: 1, flatShading: true })),
        pine: std({ color: 0x2f5d3a, roughness: 1, flatShading: true }),
        banners: BANNER_WORDS.map((w, i) => std({ map: toTexture(createBannerTexture(w, i % 2 ? '#c8102e' : '#f4efe6', i % 2 ? '#fff' : '#c8102e')), side: THREE.DoubleSide })),
        towerRed: std({ color: 0xf04a24, roughness: 0.6 }),
        towerWhite: std({ color: 0xf4f1ea, roughness: 0.6 }),
        neonPink: curve(new THREE.MeshStandardMaterial({ color: 0xff4fb0, emissive: 0xff2d95, emissiveIntensity: 2.2 })),
        neonCyan: curve(new THREE.MeshStandardMaterial({ color: 0x5ff6ff, emissive: 0x1fd2e0, emissiveIntensity: 2.2 })),
        neonYellow: curve(new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffc21a, emissiveIntensity: 2.0 })),
        pagodaWall: std({ color: 0xb8452f, roughness: 0.8 }),
        acUnit: std({ color: 0xd9d9d4, roughness: 0.6 })
    };
    Object.assign(G, {
        box: new THREE.BoxGeometry(1, 1, 1),
        cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
        cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
        lantern: new THREE.CylinderGeometry(0.3, 0.3, 0.62, 14),
        lanternBall: new THREE.SphereGeometry(0.3, 12, 10),
        blob: new THREE.IcosahedronGeometry(1, 1),
        cone4: new THREE.CylinderGeometry(0, 1, 1, 4, 1),
        plane: new THREE.PlaneGeometry(1, 1)
    });
}

function add(parent, geometry, material, x, y, z, sx = 1, sy = 1, sz = 1, rot = null) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
}

// ───────── 建築 ─────────
/** 町家：兩層木造、格子窗、暖簾、瓦片人字屋頂、門口兩盞紅燈籠 */
export function addMachiya(parent, side, z, front, variant) {
    const length = 7 + (variant % 3);
    const depth = 6;
    const height = 6.2;
    const x = side * (front + depth / 2);
    const facade = M.machiya[variant % M.machiya.length];
    const mats = [M.wood, M.wood, M.roofDark, M.roofDark, M.wood, M.wood];
    mats[side < 0 ? 0 : 1] = facade;
    const body = new THREE.Mesh(G.box, mats);
    body.scale.set(depth, height, length);
    body.position.set(x, height / 2 - 0.05, z);
    body.castShadow = true;
    parent.add(body);
    // 人字屋頂（屋脊沿著 z 軸）
    for (const s of [-1, 1]) {
        add(parent, G.box, M.kawara, x + s * depth * 0.27, height + 0.75, z, depth * 0.62, 0.22, length + 1.2, [0, 0, -s * 0.42]);
    }
    add(parent, G.box, M.roofDark, x, height + 1.45, z, 0.35, 0.3, length + 1.3);
    // 一樓的小屋簷（庇）
    add(parent, G.box, M.kawara, side * (front - 0.55), 3.05, z, 1.3, 0.16, length, [0, 0, side * 0.32]);
    // 紅燈籠
    for (const dz of [-1.4, 1.4]) {
        if ((variant + (dz > 0 ? 1 : 0)) % 2) continue;
        add(parent, G.cyl, M.lanternCap, side * (front - 0.45), 2.72, z + length * 0.22 + dz, 0.2, 0.06, 0.2);
        add(parent, G.lantern, M.lantern, side * (front - 0.45), 2.35, z + length * 0.22 + dz);
    }
}

/** 雜居大樓：多層磁磚大樓，正面伸出好幾塊直式招牌，牆上掛冷氣室外機 */
export function addZakkyo(parent, side, z, front, variant) {
    const length = 8 + (variant % 3) * 1.5;
    const depth = 7;
    const height = 12 + (variant % 4) * 3;
    const x = side * (front + depth / 2);
    const facade = M.zakkyo[variant % M.zakkyo.length];
    const mats = [M.concrete, M.concrete, M.roofDark, M.roofDark, M.concrete, M.concrete];
    mats[side < 0 ? 0 : 1] = facade;
    const body = new THREE.Mesh(G.box, mats);
    body.scale.set(depth, height, length);
    body.position.set(x, height / 2 - 0.05, z);
    body.castShadow = true;
    parent.add(body);
    add(parent, G.box, M.roofDark, x, height + 0.15, z, depth + 0.2, 0.3, length + 0.2);
    // 直式招牌（垂直於牆面，從軌道往前看得到）
    const signCount = 2 + (variant % 2);
    for (let i = 0; i < signCount; i++) {
        const material = M.signs[(variant * 3 + i) % M.signs.length];
        const chars = SIGN_WORDS[(variant * 3 + i) % SIGN_WORDS.length][0].length;
        const h = 0.9 * chars + 0.3;
        const y = 4 + i * (height - 6) / signCount + h / 2;
        const sz = z + length / 2 - 1 - i * (length - 2) / Math.max(1, signCount - 1) * (signCount > 1 ? 1 : 0);
        add(parent, G.box, material, side * (front - 0.55), Math.min(height - h / 2 - 0.5, y), sz, 0.12 + 0.9, h, 0.14);
        add(parent, G.box, M.black, side * (front - 0.05), Math.min(height - h / 2 - 0.5, y), sz, 0.5, 0.08, 0.08);
    }
    // 冷氣室外機
    for (let f = 1; f < height / 3.4 - 1; f++) {
        if ((f + variant) % 2) continue;
        add(parent, G.box, M.acUnit, side * (front - 0.3), f * 3.4 + 0.4, z - length / 2 + 1.4, 0.55, 0.6, 0.8);
    }
    // 屋頂水塔
    if (variant % 3 === 0) {
        add(parent, G.cyl, M.concrete, x, height + 1.2, z - 1.5, 0.9, 1.8, 0.9);
    }
}

// ───────── 軌道旁 ─────────
/** 軌道兩側的牆：0 = 土塀（瓦頂）、1 = 竹垣、2 = 低矮混凝土牆＋綠籬 */
export function addTrackWall(parent, side, length, x, kind, variant) {
    if (kind === 0) {
        add(parent, G.box, M.plasterWall[variant % M.plasterWall.length], side * x, 1.05, 0, 0.35, 2.1, length);
        add(parent, G.box, M.kawara, side * x, 2.22, 0, 0.9, 0.18, length, [0, 0, 0]);
        add(parent, G.box, M.roofDark, side * x, 2.34, 0, 0.25, 0.12, length);
    } else if (kind === 1) {
        add(parent, G.box, M.bamboo, side * x, 1.0, 0, 0.18, 2.0, length);
        for (let z = -length / 2; z < length / 2; z += 4) add(parent, G.cyl6, M.wood, side * x, 1.05, z, 0.09, 2.2, 0.09);
    } else {
        add(parent, G.box, M.concrete, side * x, 0.5, 0, 0.35, 1.0, length);
        for (let z = -length / 2 + 2; z < length / 2; z += 3.2) {
            const bush = add(parent, G.blob, M.pine, side * (x + 0.4), 1.25, z + (variant % 2), 0.9, 0.6, 1.4);
            bush.castShadow = true;
        }
    }
}

/** 電線桿＋變壓器，電線沿軌道方向延伸（日本街景的招牌元素） */
export function addUtilityPole(parent, x, z, length, withWires) {
    add(parent, G.cyl, M.pole, x, 4.5, z, 0.15, 9, 0.15).castShadow = true;
    add(parent, G.box, M.pole, x, 8.4, z, 1.6, 0.1, 0.1);
    add(parent, G.box, M.pole, x, 7.7, z, 1.2, 0.1, 0.1);
    add(parent, G.cyl, M.transformer, x + Math.sign(x) * 0.35, 6.6, z, 0.28, 0.9, 0.28);
    if (withWires) {
        for (const [dx, y] of [[-0.7, 8.45], [0, 8.45], [0.7, 8.45], [-0.5, 7.75], [0.5, 7.75]]) {
            add(parent, G.box, M.wire, x + dx, y - 0.2, z - length / 2, 0.025, 0.025, length);
        }
    }
}

export function addVendingMachines(parent, side, x, z, count, variant) {
    for (let i = 0; i < count; i++) {
        const face = M.vending[(variant + i) % M.vending.length];
        const mats = [M.vendingBody, M.vendingBody, M.vendingBody, M.vendingBody, M.vendingBody, M.vendingBody];
        mats[side < 0 ? 0 : 1] = face;
        const mesh = new THREE.Mesh(G.box, mats);
        mesh.scale.set(0.75, 1.85, 1.0);
        mesh.position.set(side * x, 0.92, z + i * 1.05);
        mesh.castShadow = true;
        parent.add(mesh);
    }
}

export function addTree(parent, x, z, kind = 'sakura', scale = 1) {
    add(parent, G.cyl6, M.trunk, x, 1.4 * scale, z, 0.18 * scale, 2.8 * scale, 0.18 * scale, [0, 0, 0.08]).castShadow = true;
    const mats = kind === 'maple' ? M.maple : kind === 'pine' ? [M.pine] : M.sakura;
    const blobs = [[0, 3.4, 0, 1.5], [0.9, 3.0, 0.4, 1.1], [-0.9, 3.1, -0.3, 1.15], [0.3, 3.9, -0.6, 1.0], [-0.4, 2.7, 0.8, 0.95]];
    blobs.forEach(([bx, by, bz, r], i) => {
        const blob = add(parent, G.blob, mats[i % mats.length], x + bx * scale, by * scale, z + bz * scale, r * scale, r * 0.8 * scale, r * scale);
        blob.castShadow = true;
    });
}

export function addStoneLantern(parent, x, z) {
    add(parent, G.box, M.stone, x, 0.15, z, 0.7, 0.3, 0.7);
    add(parent, G.cyl6, M.stone, x, 0.9, z, 0.14, 1.2, 0.14);
    add(parent, G.box, M.stone, x, 1.62, z, 0.6, 0.45, 0.6);
    add(parent, G.cone4, M.stone, x, 2.08, z, 0.6, 0.45, 0.6, [0, Math.PI / 4, 0]);
}

/** 鳥居：跨越三條軌道（高度避開架空線） */
export function addTorii(parent, z, scale = 1) {
    const half = 6.4 * scale;
    for (const s of [-1, 1]) {
        add(parent, G.cyl, M.vermilion, s * half, 4.6 * scale, z, 0.38 * scale, 9.2 * scale, 0.38 * scale).castShadow = true;
        add(parent, G.cyl, M.black, s * half, 0.35, z, 0.48 * scale, 0.7, 0.48 * scale);
        add(parent, G.box, M.black, s * (half + 1.4 * scale), 9.85 * scale, z, 2.4 * scale, 0.42 * scale, 0.95 * scale, [0, 0, s * 0.12]);
    }
    add(parent, G.box, M.black, 0, 9.65 * scale, z, half * 2 + 1.2 * scale, 0.5 * scale, 0.95 * scale);
    add(parent, G.box, M.vermilion, 0, 9.2 * scale, z, half * 2 + 0.6 * scale, 0.42 * scale, 0.75 * scale);
    add(parent, G.box, M.vermilion, 0, 7.95 * scale, z, half * 2 + 0.8 * scale, 0.36 * scale, 0.42 * scale);
    add(parent, G.box, M.black, 0, 8.6 * scale, z, 0.9 * scale, 1.1 * scale, 0.3 * scale);
}

/** 千本鳥居：一整段連續的小鳥居隧道 */
export function addSenbonTorii(parent, length, avoidZ = []) {
    for (let z = -length / 2 + 2; z < length / 2 - 1; z += 3.2) {
        if (avoidZ.some((a) => Math.abs(a - z) < 1.2)) continue;
        addTorii(parent, z, 1.12);
    }
}

/** 商店街掛旗（豎旗），沿著牆排列 */
export function addNobori(parent, side, x, z, variant) {
    add(parent, G.cyl6, M.black, side * x, 1.7, z, 0.04, 3.4, 0.04);
    const flag = add(parent, G.plane, M.banners[variant % M.banners.length], side * (x - 0.3), 2.0, z, 0.55, 2.2, 1, [0, Math.PI / 2, 0]);
    flag.castShadow = false;
}

/** 祭典燈籠串：橫跨軌道上方 */
export function addLanternString(parent, z, sag = 0.6) {
    const span = 13;
    for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const x = -span / 2 + t * span;
        const y = 9.6 - Math.sin(t * Math.PI) * sag;
        add(parent, G.box, M.wire, x, y + 0.25, z, span / 12, 0.02, 0.02);
        if (i % 1 === 0 && i > 0 && i < 12) {
            add(parent, G.lanternBall, i % 3 ? M.lanternPlain : M.lantern, x, y - 0.1, z, 1, 1.25, 1);
        }
    }
}

// ───────── 地標 ─────────
export function addPagoda(parent, x, z, scale = 1) {
    add(parent, G.box, M.stone, x, 0.4 * scale, z, 7 * scale, 0.8 * scale, 7 * scale);
    let y = 0.8 * scale;
    for (let tier = 0; tier < 5; tier++) {
        const s = (5.2 - tier * 0.55) * scale;
        add(parent, G.box, M.pagodaWall, x, y + 1.1 * scale, z, s * 0.62, 2.2 * scale, s * 0.62);
        add(parent, G.box, M.kawara, x, y + 2.35 * scale, z, s * 1.25, 0.32 * scale, s * 1.25);
        add(parent, G.cone4, M.roofDark, x, y + 2.75 * scale, z, s * 0.85, 0.5 * scale, s * 0.85, [0, Math.PI / 4, 0]);
        y += 2.7 * scale;
    }
    add(parent, G.cyl, M.black, x, y + 2.4 * scale, z, 0.12 * scale, 4.8 * scale, 0.12 * scale);
    for (let r = 0; r < 6; r++) add(parent, G.cyl, M.neonYellow, x, y + 1 + r * 0.6 * scale, z, 0.32 * scale, 0.08, 0.32 * scale);
}

/** 紅白電波塔（東京鐵塔風格） */
export function addRadioTower(parent, x, z, scale = 1) {
    const sections = [[5.2, 3.2, 14], [3.2, 1.6, 14], [1.6, 0.6, 12], [0.6, 0.15, 10]];
    let y = 0;
    sections.forEach(([r0, r1, h], i) => {
        const geometry = new THREE.CylinderGeometry(r1 * scale, r0 * scale, h * scale, 4, 1, true);
        const mesh = new THREE.Mesh(geometry, i % 2 ? M.towerWhite : M.towerRed);
        mesh.position.set(x, y + (h * scale) / 2, z);
        mesh.rotation.y = Math.PI / 4;
        parent.add(mesh);
        y += h * scale;
        add(parent, G.box, i % 2 ? M.towerRed : M.towerWhite, x, y, z, r1 * 2.4 * scale, 0.8 * scale, r1 * 2.4 * scale);
    });
}

/** 夜晚的大型霓虹招牌（直式，貼在建築上方） */
export function addNeonTower(parent, x, z, variant) {
    const mats = [M.neonPink, M.neonCyan, M.neonYellow];
    add(parent, G.box, M.black, x, 9, z, 0.5, 9, 1.6);
    for (let i = 0; i < 6; i++) {
        add(parent, G.box, mats[(i + variant) % 3], x - Math.sign(x) * 0.3, 5.3 + i * 1.35, z, 0.12, 0.9, 1.25);
    }
    add(parent, G.box, mats[variant % 3], x - Math.sign(x) * 0.3, 9, z + 0.85, 0.12, 9, 0.08);
    add(parent, G.box, mats[variant % 3], x - Math.sign(x) * 0.3, 9, z - 0.85, 0.12, 9, 0.08);
}

/** 歌舞伎町風的入口拱門（高掛在軌道上方） */
export function addNeonGate(parent, z) {
    for (const s of [-1, 1]) add(parent, G.box, M.black, s * 6.6, 5, z, 0.5, 10, 0.5);
    add(parent, G.box, M.vermilion, 0, 10.2, z, 13.8, 1.4, 0.4);
    for (let i = -5; i <= 5; i++) add(parent, G.box, i % 2 ? M.neonYellow : M.neonPink, i * 1.2, 10.2, z + 0.22, 0.7, 0.9, 0.05);
}

// ───────── 天空：漸層天球＋動畫風積雲＋富士山 ─────────
let sky = null;
export function createSky(scene) {
    const group = new THREE.Group();
    const skyMaterial = new THREE.ShaderMaterial({
        uniforms: {
            top: { value: new THREE.Color(0x3d8be0) },
            horizon: { value: new THREE.Color(0xbfe3ff) },
            glow: { value: new THREE.Color(0xffffff) }
        },
        vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 glow; varying vec3 vDir;
            void main() {
                float h = clamp(vDir.y, 0.0, 1.0);
                vec3 c = mix(horizon, top, pow(h, 0.55));
                float sunGlow = pow(max(0.0, dot(vDir, normalize(vec3(0.35, 0.12, -1.0)))), 18.0);
                c += glow * sunGlow * 0.35;
                gl_FragColor = vec4(c, 1.0);
            }`,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 16), skyMaterial);
    dome.renderOrder = -10;
    group.add(dome);

    // 富士山
    const fujiMaterial = new THREE.MeshBasicMaterial({ color: 0x6f86b8, fog: false });
    const snowMaterial = new THREE.MeshBasicMaterial({ color: 0xf6f8ff, fog: false });
    const fuji = new THREE.Mesh(new THREE.CylinderGeometry(18, 210, 120, 48, 1, true), fujiMaterial);
    fuji.position.set(-60, 10, -430);
    fuji.renderOrder = -9;
    group.add(fuji);
    const snow = new THREE.Mesh(new THREE.CylinderGeometry(18, 62, 34, 48, 1, false), snowMaterial);
    snow.position.set(-60, 53, -430);
    snow.renderOrder = -9;
    group.add(snow);

    // 積雲
    const clouds = [];
    const cloudTextures = [1, 2, 3].map((seed) => toTexture(createCloudTexture(seed)));
    for (let i = 0; i < 9; i++) {
        const material = new THREE.MeshBasicMaterial({ map: cloudTextures[i % 3], transparent: true, depthWrite: false, fog: false, opacity: 0.95 });
        const cloud = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), material);
        const angle = -Math.PI / 2 + (i - 4) * 0.33 + (Math.random() - 0.5) * 0.15;
        const dist = 380;
        cloud.position.set(Math.cos(angle) * dist, 70 + (i % 3) * 30 + Math.random() * 20, Math.sin(angle) * dist);
        cloud.lookAt(0, cloud.position.y * 0.6, 0);
        const size = 150 + Math.random() * 90;
        cloud.scale.set(size, size, 1);
        cloud.renderOrder = -8;
        group.add(cloud);
        clouds.push(cloud);
    }
    // 太陽／月亮
    const orbMaterial = new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false, transparent: true });
    const orb = new THREE.Mesh(new THREE.CircleGeometry(16, 32), orbMaterial);
    orb.position.set(140, 150, -400);
    orb.lookAt(0, 0, 0);
    orb.renderOrder = -9;
    group.add(orb);

    scene.add(group);
    sky = { group, skyMaterial, fujiMaterial, snowMaterial, clouds, orbMaterial, orb };
    return sky;
}

export function updateSky(cameraX, cameraZ, time) {
    if (!sky) return;
    sky.group.position.set(cameraX * 0.5, 0, cameraZ);
    sky.clouds.forEach((cloud, i) => { cloud.position.x += Math.sin(time * 0.05 + i) * 0.01; });
}

/** 依場景主題調整天空與燈光材質 */
export function applyJapanPalette(palette) {
    if (sky) {
        sky.skyMaterial.uniforms.top.value.setHex(palette.skyTop ?? palette.sky);
        sky.skyMaterial.uniforms.horizon.value.setHex(palette.fog);
        sky.skyMaterial.uniforms.glow.value.setHex(palette.sunColor);
        sky.fujiMaterial.color.setHex(palette.fuji ?? 0x6f86b8);
        sky.snowMaterial.color.setHex(palette.fujiSnow ?? 0xf6f8ff);
        sky.orbMaterial.color.setHex(palette.orb ?? 0xfff3c4);
        for (const cloud of sky.clouds) cloud.material.color.setHex(palette.cloud ?? 0xffffff);
    }
    const night = palette.nightLevel ?? 0;
    for (const m of themed.lanterns) m.emissiveIntensity = 0.3 + night * 1.6;
    for (const m of themed.signs) m.emissiveIntensity = 0.25 + night * 1.25;
    for (const m of themed.windows) m.emissiveIntensity = 0.08 + night * 0.9;
    for (const m of themed.vending) m.emissiveIntensity = 0.35 + night * 0.9;
}
