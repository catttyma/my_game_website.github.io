// 換裝系統：替 ZYRETHIA 穿上「真的衣服」——不是改顏色，而是生成新的服裝網格並綁到同一副骨架上。
// 作法：
//   1. 貼身衣物（和服上衣、袴、鎧甲胴、護手…）＝ 從身體網格挑出某些部位的三角面，沿法線往外推，
//      再換上新的布料貼圖。權重用「原本身體」的位置計算，所以會跟身體完全一起動、不會穿模。
//   2. 立體配件（斗笠、大袖、面具、圍巾、頭盔、草摺…）＝ 程序化建模，綁在對應骨頭上。
import * as THREE from 'three';
import { PLAYER_RIG } from './character-rigs.js';

const TAU = Math.PI * 2;
const smooth = THREE.MathUtils.smoothstep;

// ───────── 骨段（與 PLAYER_RIG 相同的量測值） ─────────
const BONES = Object.fromEntries(PLAYER_RIG.bones.map((b) => [b.name, {
    head: new THREE.Vector3(...b.head),
    tail: new THREE.Vector3(...(b.tail || b.head)),
    radius: b.radius || 0.1
}]));
const SKIN_BONES = PLAYER_RIG.bones.filter((b) => b.skin !== false).map((b) => b.name);

const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();
const _q = new THREE.Vector3();
function segDist(p, a, b) {
    _ab.subVectors(b, a);
    const t = THREE.MathUtils.clamp(_ap.subVectors(p, a).dot(_ab) / _ab.lengthSq(), 0, 1);
    return _q.copy(a).addScaledVector(_ab, t).distanceTo(p);
}
function segT(p, a, b) {
    _ab.subVectors(b, a);
    return _ap.subVectors(p, a).dot(_ab) / _ab.lengthSq();
}

// ───────── 身體分析（每個頂點屬於哪根骨頭、是不是頭髮／劍） ─────────
let analysisCache = null;
export function analyse(base) {
    if (analysisCache?.base === base) return analysisCache;
    const geo = base.geometry;
    const pos = geo.attributes.position;
    const count = pos.count;
    const info = base.info || {};
    const p = new THREE.Vector3();
    const dominant = new Uint8Array(count);
    const excluded = new Uint8Array(count); // 1 = 頭髮、2 = 劍
    const boneIndex = new Map(SKIN_BONES.map((n, i) => [n, i]));
    for (let i = 0; i < count; i++) {
        p.fromBufferAttribute(pos, i);
        const rule = PLAYER_RIG.weigh(base, i, p, info);
        if (info.sword?.[i]) excluded[i] = 2;
        let bestName = 'chest';
        if (rule && !rule.allow) {
            let best = -1;
            for (const [name, w] of Object.entries(rule)) if (w > best) { best = w; bestName = name; }
            if (!info.sword?.[i]) excluded[i] = 1; // 白髮（固定權重的非劍頂點）
        } else {
            let best = -Infinity;
            for (const name of SKIN_BONES) {
                if (rule?.allow && !rule.allow.has(name)) continue;
                const b = BONES[name];
                const d = segDist(p, b.head, b.tail) / b.radius;
                const s = -d * d + (rule?.bias?.[name] ?? 0);
                if (s > best) { best = s; bestName = name; }
            }
        }
        // 肩頂、頸根常被判成頭部：衣服用途上歸到胸／頸
        if ((bestName === 'head' || bestName === 'neck') && p.y < 1.6) bestName = Math.abs(p.x - 0.045) > 0.085 || p.y < 1.48 ? 'chest' : 'neck';
        dominant[i] = boneIndex.get(bestName);
    }
    // 平滑法線：同位置的頂點（UV 接縫）共用法線，往外推時才不會裂開
    const normal = geo.attributes.normal;
    const smoothN = new Float32Array(count * 3);
    const keyMap = new Map();
    for (let i = 0; i < count; i++) {
        const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
        let acc = keyMap.get(key);
        if (!acc) { acc = [0, 0, 0, []]; keyMap.set(key, acc); }
        acc[0] += normal.getX(i); acc[1] += normal.getY(i); acc[2] += normal.getZ(i);
        acc[3].push(i);
    }
    for (const acc of keyMap.values()) {
        const len = Math.hypot(acc[0], acc[1], acc[2]) || 1;
        for (const i of acc[3]) {
            smoothN[i * 3] = acc[0] / len;
            smoothN[i * 3 + 1] = acc[1] / len;
            smoothN[i * 3 + 2] = acc[2] / len;
        }
    }
    analysisCache = { base, dominant, excluded, smoothN, boneNames: SKIN_BONES };
    return analysisCache;
}

// ───────── 布料貼圖（canvas 程序化圖樣） ─────────
const texCache = new Map();
function canvasTexture(key, w, h, draw, repeat = [1, 1]) {
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = 4;
    texCache.set(key, t);
    return t;
}
function fabricNoise(g, w, h, alpha = 0.06) {
    for (let i = 0; i < w * h / 30; i++) {
        g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1);
    }
}
// 麻の葉
function asanoha(g, w, h, bg, line, cell = 64) {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = line; g.lineWidth = 1.6;
    const ch = cell * Math.sqrt(3) / 2;
    for (let y = -ch; y < h + ch; y += ch) {
        for (let x = -cell; x < w + cell; x += cell) {
            const ox = (Math.round(y / ch) % 2) * cell / 2;
            const cx = x + ox; const cy = y;
            const pts = [];
            for (let k = 0; k < 6; k++) pts.push([cx + Math.cos(k * Math.PI / 3) * cell / 2, cy + Math.sin(k * Math.PI / 3) * cell / 2]);
            g.beginPath();
            for (const [px, py] of pts) { g.moveTo(cx, cy); g.lineTo(px, py); }
            for (let k = 0; k < 6; k++) {
                const a = pts[k]; const b = pts[(k + 1) % 6];
                const mx = (a[0] + b[0] + cx) / 3; const my = (a[1] + b[1] + cy) / 3;
                g.moveTo(a[0], a[1]); g.lineTo(mx, my); g.lineTo(b[0], b[1]); g.moveTo(cx, cy); g.lineTo(mx, my);
            }
            g.stroke();
        }
    }
}
// 青海波
function seigaiha(g, w, h, bg, line, r = 32) {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = line; g.lineWidth = 2;
    for (let row = -1, y = 0; y < h + r; row++, y += r / 2) {
        for (let x = (row % 2) * r - r; x < w + r; x += r * 2) {
            for (let k = 4; k >= 1; k--) {
                g.fillStyle = bg;
                g.beginPath(); g.arc(x, y, r * k / 4, Math.PI, 0); g.fill(); g.stroke();
            }
        }
    }
}
// 櫻花（浴衣）
function sakuraPrint(g, w, h, bg, colors) {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
        const x = Math.random() * w; const y = Math.random() * h; const s = 10 + Math.random() * 16;
        g.fillStyle = colors[i % colors.length];
        for (let k = 0; k < 5; k++) {
            const a = k * TAU / 5 + i;
            g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.42, s * 0.3, a, 0, TAU); g.fill();
        }
        g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(x, y, s * 0.16, 0, TAU); g.fill();
    }
}

const TEX = {
    roninTop: () => canvasTexture('roninTop', 512, 512, (g, w, h) => { asanoha(g, w, h, '#1f2a44', 'rgba(170,190,225,0.35)', 56); fabricNoise(g, w, h); }, [4, 2]),
    hakamaStripe: (base, line) => canvasTexture('hakama' + base, 256, 256, (g, w, h) => {
        g.fillStyle = base; g.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 16) { g.fillStyle = line; g.fillRect(x, 0, 3, h); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x + 8, 0, 6, h); }
        fabricNoise(g, w, h, 0.05);
    }, [6, 1]),
    plainWeave: (color, key) => canvasTexture('weave' + key, 256, 256, (g, w, h) => {
        g.fillStyle = color; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 4) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(0, y, w, 1); }
        for (let x = 0; x < w; x += 4) { g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(x, 0, 1, h); }
        fabricNoise(g, w, h, 0.04);
    }, [4, 3]),
    shinobi: () => canvasTexture('shinobi', 256, 256, (g, w, h) => {
        g.fillStyle = '#20232b'; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(120,130,150,0.18)'; g.lineWidth = 1;
        for (let i = -h; i < w; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); }
        fabricNoise(g, w, h, 0.05);
    }, [6, 3]),
    bandage: () => canvasTexture('bandage', 128, 256, (g, w, h) => {
        g.fillStyle = '#d8d0bd'; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 18) {
            g.fillStyle = 'rgba(90,70,50,0.35)'; g.save(); g.translate(0, y); g.rotate(-0.12); g.fillRect(-10, 0, w + 20, 2); g.restore();
        }
        fabricNoise(g, w, h, 0.08);
    }, [3, 4]),
    lamellar: (base, lace) => canvasTexture('lamellar' + base, 256, 256, (g, w, h) => {
        g.fillStyle = base; g.fillRect(0, 0, w, h);
        const rowH = 32;
        for (let y = 0; y < h; y += rowH) {
            const grd = g.createLinearGradient(0, y, 0, y + rowH);
            grd.addColorStop(0, 'rgba(255,255,255,0.28)'); grd.addColorStop(0.25, 'rgba(255,255,255,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.38)');
            g.fillStyle = grd; g.fillRect(0, y, w, rowH);
            g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, y + rowH - 2, w, 2);
            g.fillStyle = lace;
            for (let x = 4; x < w; x += 16) g.fillRect(x, y + 6, 4, rowH - 12);
        }
    }, [6, 1]),
    yukata: () => canvasTexture('yukata', 512, 512, (g, w, h) => { sakuraPrint(g, w, h, '#f4f1ea', ['#e8577a', '#f39bb2', '#5a7fd1']); fabricNoise(g, w, h, 0.03); }, [3, 2]),
    seigaiha: (bg, line) => canvasTexture('sgh' + bg, 256, 256, (g, w, h) => seigaiha(g, w, h, bg, line, 32), [4, 2]),
    /** 和服上衣：圖樣＋正面交叉衣領（u=0.5 是正面、v 對應高度） */
    kimono: (key, pattern, collar, collarEdge) => canvasTexture('kimono' + key, 1024, 512, (g, w, h) => {
        pattern(g, w, h);
        // 衣領：左前（穿著者左襟蓋在右襟上）
        const band = (fromX, toX, color, width) => {
            g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'butt';
            g.beginPath(); g.moveTo(fromX * w, 0); g.lineTo(toX * w, h * 0.62); g.lineTo(toX * w, h * 0.7); g.stroke();
        };
        band(0.6, 0.47, collarEdge, 40); band(0.6, 0.47, collar, 30);
        band(0.4, 0.53, collarEdge, 40); band(0.4, 0.53, collar, 30);
        // 後領
        g.fillStyle = collar; g.fillRect(0, 0, w * 0.1, 14); g.fillRect(w * 0.9, 0, w * 0.1, 14);
    }, [1, 1]),
    obi: (color) => canvasTexture('obiTex' + color, 256, 64, (g, w, h) => {
        g.fillStyle = color; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, h * 0.18, w, 3); g.fillRect(0, h * 0.78, w, 3);
        g.fillStyle = 'rgba(0,0,0,0.15)'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 1, h);
    }, [4, 1]),
    straw: () => canvasTexture('straw', 256, 256, (g, w, h) => {
        g.fillStyle = '#c9a866'; g.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(${90 + Math.random() * 60},${60 + Math.random() * 40},20,${0.25 + Math.random() * 0.3})`; g.fillRect(x, 0, 1, h); }
        for (let y = 0; y < h; y += 22) { g.fillStyle = 'rgba(80,50,15,0.5)'; g.fillRect(0, y, w, 2); }
    }, [6, 1])
};

function mat(map, { color = 0xffffff, rough = 0.85, metal = 0, side = THREE.DoubleSide, emissive } = {}) {
    const m = new THREE.MeshStandardMaterial({ map: map || null, color, roughness: rough, metalness: metal, side });
    if (emissive) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = 0.4; }
    m.userData.outfit = true;
    return m;
}

// ───────── 貼身衣物：沿著身體量測輪廓，長出平滑的布料管 ─────────
// chain：一串中心點（例如 腰→胸、肩→肘→腕、髖→膝→踝）。沿著它每隔一段取一個切面，
// 量出身體在該切面各角度的最大半徑，平滑後再往外加厚度 → 剛好包住身體、但表面平滑的衣服。
const _d = new THREE.Vector3();
const _c = new THREE.Vector3();
function chainFrames(chain, rings) {
    const lengths = [0];
    for (let i = 1; i < chain.length; i++) lengths.push(lengths[i - 1] + chain[i].distanceTo(chain[i - 1]));
    const total = lengths[lengths.length - 1];
    const frames = [];
    for (let k = 0; k < rings; k++) {
        const s = (k / (rings - 1)) * total;
        let seg = 0;
        while (seg < chain.length - 2 && lengths[seg + 1] < s) seg++;
        const a = chain[seg]; const b = chain[seg + 1];
        const local = (s - lengths[seg]) / Math.max(1e-6, lengths[seg + 1] - lengths[seg]);
        const center = a.clone().lerp(b, THREE.MathUtils.clamp(local, 0, 1));
        // 切線：在關節處平滑過渡
        const t1 = new THREE.Vector3().subVectors(b, a).normalize();
        let tangent = t1.clone();
        if (seg < chain.length - 2 && local > 0.7) tangent.lerp(new THREE.Vector3().subVectors(chain[seg + 2], b).normalize(), (local - 0.7) / 0.6).normalize();
        if (seg > 0 && local < 0.3) tangent.lerp(new THREE.Vector3().subVectors(a, chain[seg - 1]).normalize(), (0.3 - local) / 0.6).normalize();
        // e1：世界正前方（+Z）投影到切面；e2 = tangent × e1
        const ref = Math.abs(tangent.z) > 0.9 ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, 1);
        const e1 = ref.clone().addScaledVector(tangent, -ref.dot(tangent)).normalize();
        const e2 = new THREE.Vector3().crossVectors(tangent, e1).normalize();
        frames.push({ center, tangent, e1, e2, s, t: k / (rings - 1) });
    }
    return { frames, total };
}

/**
 * opts: { chain:[Vector3], bones:[骨頭], rings, segments, keep(p), offset(t, angle, dirWorld) , weights(t, angle, p), name, material,
 *         vRepeat（貼圖沿長度的比例）, fallback（量不到時的半徑）, capture（切面厚度）}
 */
function clothTube(base, opts) {
    const A = analyse(base);
    const pos = base.geometry.attributes.position;
    const rings = opts.rings || 24;
    const segs = opts.segments || 40;
    const { frames, total } = chainFrames(opts.chain, rings);
    const radius = new Float32Array(rings * segs);
    const boneSet = new Set(opts.bones);
    const step = total / (rings - 1);
    const p = new THREE.Vector3();
    const chain = opts.chain;
    for (let i = 0; i < pos.count; i++) {
        if (A.excluded[i]) continue;
        if (!boneSet.has(A.boneNames[A.dominant[i]])) continue;
        p.fromBufferAttribute(pos, i);
        if (opts.keep && !opts.keep(p)) continue;
        // 找最近的鏈段 → 弧長位置
        let bestD = Infinity; let bestS = 0; let acc = 0;
        for (let j = 0; j < chain.length - 1; j++) {
            const a = chain[j]; const b = chain[j + 1];
            const len = a.distanceTo(b);
            const t = THREE.MathUtils.clamp(segT(p, a, b), 0, 1);
            _c.copy(a).lerp(b, t);
            const d = _c.distanceTo(p);
            if (d < bestD) { bestD = d; bestS = acc + t * len; }
            acc += len;
        }
        if (bestD > (opts.maxRadius || 0.4)) continue;
        const k = Math.round(bestS / step);
        if (k < 0 || k >= rings) continue;
        const f = frames[k];
        _d.subVectors(p, f.center);
        _d.addScaledVector(f.tangent, -_d.dot(f.tangent));
        const ang = Math.atan2(_d.dot(f.e2), _d.dot(f.e1));
        const sIdx = Math.floor(((ang / TAU) + 0.5) * segs) % segs;
        const r = _d.length();
        const idx = k * segs + sIdx;
        if (r > radius[idx]) radius[idx] = r;
    }
    // 補洞：角度方向線性插值；整圈都空就用上下切面
    for (let k = 0; k < rings; k++) {
        const row = radius.subarray(k * segs, (k + 1) * segs);
        const filled = [];
        for (let s = 0; s < segs; s++) if (row[s] > 0) filled.push(s);
        if (!filled.length) continue;
        for (let s = 0; s < segs; s++) {
            if (row[s] > 0) continue;
            let prev = s; let next = s; let dp = 0; let dn = 0;
            while (row[prev] <= 0 || prev === s) { prev = (prev + segs - 1) % segs; dp++; if (dp > segs) break; }
            while (row[next] <= 0 || next === s) { next = (next + 1) % segs; dn++; if (dn > segs) break; }
            row[s] = (row[prev] * dn + row[next] * dp) / (dp + dn);
        }
    }
    for (let k = 0; k < rings; k++) {
        if (radius[k * segs] > 0) continue;
        let a = k; while (a >= 0 && radius[a * segs] <= 0) a--;
        let b = k; while (b < rings && radius[b * segs] <= 0) b++;
        for (let s = 0; s < segs; s++) {
            const ra = a >= 0 ? radius[a * segs + s] : 0; const rb = b < rings ? radius[b * segs + s] : 0;
            radius[k * segs + s] = (ra && rb) ? (ra + rb) / 2 : (ra || rb || opts.fallback || 0.08);
        }
    }
    // 平滑（保留外凸：先取鄰近最大值的 70%＋平均 30%，再平均）
    const tmp = new Float32Array(radius.length);
    for (let pass = 0; pass < (opts.smoothPasses ?? 4); pass++) {
        for (let k = 0; k < rings; k++) for (let s = 0; s < segs; s++) {
            const at = (kk, ss) => radius[THREE.MathUtils.clamp(kk, 0, rings - 1) * segs + ((ss + segs) % segs)];
            const n = [at(k, s), at(k, s - 1), at(k, s + 1), at(k - 1, s), at(k + 1, s)];
            const avg = n.reduce((x, y) => x + y, 0) / n.length;
            tmp[k * segs + s] = pass < 2 ? Math.max(avg, n[0] * 0.97) : avg * 0.6 + n[0] * 0.4;
        }
        radius.set(tmp);
    }
    if (opts.minRadius) {
        for (let k = 0; k < rings; k++) { const m = opts.minRadius(frames[k].t); for (let q = 0; q < segs; q++) radius[k * segs + q] = Math.max(radius[k * segs + q], m); }
    }
    // 建網格
    const positions = []; const uvs = []; const weightsInfo = []; const indices = [];
    const dir = new THREE.Vector3();
    for (let k = 0; k < rings; k++) {
        const f = frames[k];
        for (let s = 0; s <= segs; s++) {
            const ang = (s / segs - 0.5) * TAU;
            dir.copy(f.e1).multiplyScalar(Math.cos(ang)).addScaledVector(f.e2, Math.sin(ang));
            const r = radius[k * segs + (s % segs)] + opts.offset(f.t, ang, dir);
            const x = f.center.x + dir.x * r; const y = f.center.y + dir.y * r; const z = f.center.z + dir.z * r;
            positions.push(x, y, z);
            uvs.push(s / segs, (f.s / total) * (opts.vRepeat ?? 1));
            weightsInfo.push([f.t, ang]);
        }
    }
    const row = segs + 1;
    for (let k = 0; k < rings - 1; k++) for (let s = 0; s < segs; s++) {
        const a = k * row + s; const b = a + 1; const c = a + row; const d = c + 1;
        indices.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    // 接縫處（s=0 與 s=segs）法線平均，避免一條亮線
    const nrm = g.attributes.normal;
    for (let k = 0; k < rings; k++) {
        const a = k * row; const b = a + segs;
        const nx = nrm.getX(a) + nrm.getX(b); const ny = nrm.getY(a) + nrm.getY(b); const nz = nrm.getZ(a) + nrm.getZ(b);
        const l = Math.hypot(nx, ny, nz) || 1;
        nrm.setXYZ(a, nx / l, ny / l, nz / l); nrm.setXYZ(b, nx / l, ny / l, nz / l);
    }
    const wfn = opts.weights;
    let vi = 0;
    const perVertex = weightsInfo.map(([t, ang]) => {
        const i = vi++;
        return wfn(t, ang, new THREE.Vector3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]));
    });
    return { name: opts.name, geometry: g, material: opts.material, info: { fixedPerVertex: perVertex } };
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TORSO_X = 0.05; const TORSO_Z = -0.14;
/** 軀幹權重：依高度在 hips / spine / chest / neck 之間平滑過渡 */
function torsoWeights(y) {
    const w = {};
    const add = (n, v) => { if (v > 0.001) w[n] = (w[n] || 0) + v; };
    const h = 1 - smooth(y, 1.02, 1.18);
    const c = smooth(y, 1.2, 1.38);
    const n = smooth(y, 1.5, 1.58);
    add('hips', h);
    add('spine', Math.max(0, 1 - h - c));
    add('chest', c * (1 - n));
    add('neck', n);
    return w;
}
/** 鏈狀權重：t 在 [0,1]，依序分配到 bones 清單（每段之間平滑交接） */
function chainWeights(bones, t, cuts) {
    const n = bones.length;
    const w = {};
    for (let i = 0; i < n; i++) {
        const lo = i === 0 ? -1 : cuts[i - 1];
        const hi = i === n - 1 ? 2 : cuts[i];
        const v = smooth(t, lo - 0.06, lo + 0.06) * (1 - smooth(t, hi - 0.06, hi + 0.06));
        if (v > 0.001) w[bones[i]] = (w[bones[i]] || 0) + v;
    }
    return w;
}

function torsoTube(base, material, { y0 = 0.84, y1 = 1.57, offset = 0.015, flareBottom = 0, name = 'torso', vRepeat = 1, rings = 30, frontOpen = 0 } = {}) {
    return clothTube(base, {
        name, material, rings, segments: 48, vRepeat,
        chain: [V(TORSO_X, y0, TORSO_Z), V(TORSO_X, y1, TORSO_Z + 0.02)],
        bones: ['hips', 'spine', 'chest', 'neck', 'thighR', 'thighL'],
        maxRadius: 0.3,
        // 肩頭交給袖子：軀幹管只量到肩膀內側，才不會變成墊肩
        keep: (p) => !(p.y > 1.3 && Math.abs(p.x - TORSO_X) > 0.16),
        offset: (t, ang) => offset + flareBottom * Math.pow(1 - t, 2) + frontOpen * 0,
        weights: (t, ang, p) => torsoWeights(p.y)
    });
}

/** 衣領（半襟）：包住脖子下半段 */
function neckCollar(base, color) {
    return clothTube(base, {
        name: 'eri', material: mat(TEX.plainWeave(color, 'eri' + color), { rough: 0.85 }), rings: 6, segments: 32,
        chain: [V(0.04, 1.5, -0.125), V(0.033, 1.61, -0.1)], bones: ['neck', 'chest', 'head'], maxRadius: 0.09, fallback: 0.06,
        keep: (p) => p.y > 1.49 && p.y < 1.62 && Math.abs(p.x - 0.04) < 0.075,
        offset: (t) => 0.014 + 0.01 * (1 - t),
        weights: (t) => ({ neck: 0.3 + t * 0.6, chest: 0.7 - t * 0.6 })
    });
}

function armChain(side, toWrist) {
    const R = side < 0;
    const up = BONES[R ? 'upperArmR' : 'upperArmL']; const fo = BONES[R ? 'forearmR' : 'forearmL'];
    const shoulderIn = up.head.clone().lerp(V(TORSO_X, up.head.y + 0.02, TORSO_Z), 0.45);
    const chain = [shoulderIn, up.head.clone(), up.tail.clone()];
    if (toWrist) chain.push(fo.tail.clone().lerp(fo.head, 0.08));
    else chain.push(up.tail.clone().lerp(fo.tail, 0.42));
    return chain;
}
/** 袖子：沿手臂的布料管；bag > 0 時袖子下方鼓成和服大袖 */
function sleeveTube(base, side, material, { toWrist = true, offset = 0.014, bag = 0, cuffFlare = 0, name = 'sleeve' } = {}) {
    const R = side < 0;
    const names = R ? ['chest', 'upperArmR', 'forearmR'] : ['chest', 'upperArmL', 'forearmL'];
    return clothTube(base, {
        name, material, rings: 22, segments: 28, vRepeat: 0.6,
        chain: armChain(side, toWrist),
        bones: [names[1], names[2], 'chest'],
        // 肩膀：只取手臂那一側（離軀幹中線 11cm 以外）的胸部頂點，形成自然的落肩
        keep: (p) => Math.abs(p.x - TORSO_X) > 0.11 || p.y < 1.3,
        maxRadius: 0.17, fallback: 0.07,
        offset: (t, ang, dir) => {
            const down = Math.max(0, -dir.y);
            const bagAmount = bag * Math.pow(down, 1.6) * smooth(t, 0.2, 0.7);
            return offset + bagAmount + cuffFlare * smooth(t, 0.7, 1);
        },
        weights: (t) => chainWeights(names, t, toWrist ? [0.12, 0.55] : [0.13, 0.8])
    });
}
function legChain(side, bottomY) {
    const R = side < 0;
    const th = BONES[R ? 'thighR' : 'thighL']; const sh = BONES[R ? 'shinR' : 'shinL'];
    const top = th.head.clone(); top.y += 0.06;
    const end = sh.head.clone().lerp(sh.tail, THREE.MathUtils.clamp((sh.head.y - bottomY) / (sh.head.y - sh.tail.y), 0, 1.1));
    return [top, th.tail.clone(), end];
}
/** 褲管（袴／忍者褲／臑當）：flare 往下逐漸變寬，back 讓後方多一點布 */
function legTube(base, side, material, { bottomY = 0.16, topY = 1.0, offset = 0.018, flare = 0, name = 'leg', fromKnee = false } = {}) {
    const R = side < 0;
    const names = R ? ['hips', 'thighR', 'shinR'] : ['hips', 'thighL', 'shinL'];
    let chain = legChain(side, bottomY);
    if (fromKnee) chain = [chain[1].clone().lerp(chain[0], 0.05), chain[2]];
    return clothTube(base, {
        name, material, rings: fromKnee ? 14 : 26, segments: 32, vRepeat: 0.7,
        chain,
        bones: fromKnee ? [names[2]] : [names[1], names[2], 'hips'],
        keep: (p) => p.y < topY && p.y > bottomY - 0.02, maxRadius: 0.2, fallback: 0.07,
        offset: (t) => offset + flare * smooth(t, 0.1, 1),
        weights: (t) => fromKnee ? { [names[2]]: 1 } : chainWeights(names, t, [0.08, 0.52])
    });
}
/** 腰圍下的裙片（袴上緣、浴衣下襬、草摺底布）：依角度把權重分給左右大腿 */
function hipSkirt(base, material, { y0 = 0.62, y1 = 1.02, offset = 0.02, flare = 0.08, name = 'skirt' } = {}) {
    return clothTube(base, {
        name, material, rings: 16, segments: 48, vRepeat: 0.5,
        chain: [V(TORSO_X, y1, TORSO_Z), V(TORSO_X - 0.01, y0, TORSO_Z)],
        bones: ['hips', 'thighR', 'thighL'],
        keep: (p) => p.y > y0 - 0.02 && p.y < y1 + 0.02, maxRadius: 0.32,
        offset: (t) => offset + flare * smooth(t, 0, 1),
        weights: (t, ang, p) => {
            const legW = smooth(t, 0.15, 1) * 0.75;
            const right = p.x < TORSO_X - 0.02 ? 1 : p.x > TORSO_X + 0.02 ? 0 : 0.5;
            return { hips: 1 - legW, thighR: legW * right, thighL: legW * (1 - right) };
        }
    });
}

// ───────── 立體配件 ─────────
function rigid(name, geometry, material, bone) {
    return { name, geometry, material, info: { fixed: typeof bone === 'string' ? { [bone]: 1 } : bone } };
}
/** 依高度混合兩根骨頭的權重（下襬、圍巾等會擺動的部件） */
function blended(name, geometry, material, fn) {
    return { name, geometry, material, info: { fixedFn: fn } };
}
function place(geometry, { pos = [0, 0, 0], rot = [0, 0, 0], scale } = {}) {
    if (scale) geometry.scale(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
    geometry.rotateX(rot[0]); geometry.rotateY(rot[1]); geometry.rotateZ(rot[2]);
    geometry.translate(...pos);
    return geometry;
}
/** 把物件的 +Y 對齊到骨段方向，放在骨段上 t 位置 */
function alongBone(geometry, boneName, t = 0.5, out = [0, 0, 0]) {
    const b = BONES[boneName];
    const dir = new THREE.Vector3().subVectors(b.tail, b.head).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
    geometry.applyQuaternion(q);
    const at = b.head.clone().lerp(b.tail, t);
    geometry.translate(at.x + out[0], at.y + out[1], at.z + out[2]);
    return geometry;
}

// 量測某一高度切片的身體外輪廓（含頭髮），讓腰帶、頭盔等配件剛好包住
function radialProfile(base, y0, y1, cx, cz, segments = 48, { includeHair = true, skipArms = true } = {}) {
    const A = analyse(base);
    const pos = base.geometry.attributes.position;
    const r = new Float32Array(segments).fill(0);
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        if (p.y < y0 || p.y > y1) continue;
        if (A.excluded[i] === 2) continue;
        if (!includeHair && A.excluded[i] === 1) continue;
        const bone = A.boneNames[A.dominant[i]];
        if (skipArms && /Arm|forearm|hand/.test(bone)) continue;
        const dx = p.x - cx; const dz = p.z - cz;
        const a = Math.atan2(dx, dz);
        const s = Math.floor(((a / TAU) + 0.5) * segments) % segments;
        r[s] = Math.max(r[s], Math.hypot(dx, dz));
    }
    // 補洞＋平滑
    for (let pass = 0; pass < 3; pass++) {
        const c = r.slice();
        for (let s = 0; s < segments; s++) {
            const a = c[(s + segments - 1) % segments]; const b = c[(s + 1) % segments];
            r[s] = Math.max(c[s], (a + b) / 2 * 0.98);
        }
    }
    return r;
}
/** 依輪廓做一圈帶子（腰帶、頭帶、鉢金） */
function bandFromProfile(profile, y0, y1, cx, cz, pad = 0.012, tilt = 0) {
    const seg = profile.length;
    const positions = []; const uvs = []; const indices = [];
    for (let s = 0; s <= seg; s++) {
        const a = (s / seg - 0.5) * TAU;
        const r = profile[s % seg] + pad;
        for (const [k, y] of [[0, y0], [1, y1]]) {
            const x = cx + Math.sin(a) * r; const z = cz + Math.cos(a) * r;
            positions.push(x, y + Math.cos(a) * tilt, z);
            uvs.push(s / seg, k);
        }
    }
    for (let s = 0; s < seg; s++) {
        const i = s * 2;
        indices.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
}

function kasaHat() {
    const cone = new THREE.ConeGeometry(0.3, 0.15, 40, 3, true);
    place(cone, { pos: [0.03, 1.915, -0.07], rot: [-0.1, 0, 0] });
    const rim = new THREE.TorusGeometry(0.297, 0.01, 6, 40);
    place(rim, { pos: [0.03, 1.84, -0.063], rot: [Math.PI / 2 - 0.1, 0, 0] });
    const knob = new THREE.SphereGeometry(0.03, 10, 8);
    place(knob, { pos: [0.03, 1.995, -0.078] });
    const strap = new THREE.TorusGeometry(0.1, 0.006, 4, 24, Math.PI);
    place(strap, { pos: [0.03, 1.72, -0.04], rot: [0, Math.PI / 2, Math.PI] });
    return [
        rigid('kasa', cone, mat(TEX.straw(), { rough: 0.95 }), 'head'),
        rigid('kasaRim', rim, mat(null, { color: 0x6b4a1c }), 'head'),
        rigid('kasaKnob', knob, mat(null, { color: 0x6b4a1c }), 'head')
    ];
}

/** 一條沿曲線延伸的布條（雙面） */
function ribbon(points, width, twist = 0) {
    const curve = new THREE.CatmullRomCurve3(points);
    const n = 28;
    const positions = []; const uvs = []; const indices = [];
    const side = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        const pt = curve.getPoint(t); const tan = curve.getTangent(t);
        side.set(1, 0, 0).addScaledVector(tan, -tan.x).normalize();
        side.applyAxisAngle(tan, Math.sin(t * 6) * twist);
        const w = width * (1 - t * 0.25);
        positions.push(pt.x - side.x * w / 2, pt.y - side.y * w / 2, pt.z - side.z * w / 2, pt.x + side.x * w / 2, pt.y + side.y * w / 2, pt.z + side.z * w / 2);
        uvs.push(0, t, 1, t);
        if (i < n) { const k = i * 2; indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
}

function scarf(base, color, { tail = 0.9 } = {}) {
    const m = mat(TEX.plainWeave('#' + color.toString(16).padStart(6, '0'), 'scarf' + color), { rough: 0.9 });
        const r = 0.085;
    const parts = [];
    for (const [y, tilt] of [[1.535, 0.18], [1.575, 0.1]]) {
        const ring = new THREE.TorusGeometry(r, 0.03, 8, 28);
        place(ring, { rot: [Math.PI / 2 + tilt, 0, 0], scale: [1.08, 1, 1], pos: [0.035, y, -0.11] });
        parts.push(rigid('scarfRing', ring, m, { neck: 0.65, chest: 0.35 }));
    }
    for (const [dx, phase, len] of [[-0.03, 0, tail], [0.06, 1.6, tail * 0.75]]) {
        const pts = [];
        for (let i = 0; i <= 8; i++) {
            const t = i / 8;
            pts.push(V(0.035 + dx + Math.sin(t * 4 + phase) * 0.05 * t, 1.53 - t * len * 0.75, -0.11 - r - 0.03 - t * len * 0.4 - Math.sin(t * 3 + phase) * 0.03));
        }
        parts.push(blended('scarfTail', ribbon(pts, 0.1, 0.6), m, (pt) => {
            const t = THREE.MathUtils.clamp((1.53 - pt.y) / (len * 0.75), 0, 1);
            return { neck: 0.4 * (1 - t), chest: 0.6 + 0.4 * t };
        }));
    }
    return parts;
}

function obi(base, color, { y0 = 0.95, y1 = 1.06, bow = false, knotColor, offset = 0.034 } = {}) {
    const m = mat(TEX.obi(color), { rough: 0.65 });
    const band = torsoTube(base, m, { y0, y1, offset, name: 'obi', rings: 5 });
    const parts = [band];
    // 背後位置：量該高度身體最後方
    const prof = radialProfile(base, y0, y1, TORSO_X, TORSO_Z, 48, { includeHair: false });
    const back = prof[0] + offset + 0.01;
    const front = prof[24] + offset;
    const km = mat(null, { color: knotColor || new THREE.Color(color).getHex(), rough: 0.65 });
    const yc = (y0 + y1) / 2;
    if (bow) {
        for (const s of [-1, 1]) {
            const wing = new THREE.SphereGeometry(0.11, 16, 10);
            place(wing, { scale: [1, 0.6, 0.3], rot: [0, 0, s * 0.3], pos: [TORSO_X + s * 0.1, yc + 0.03, TORSO_Z - back - 0.035] });
            parts.push(rigid('obiBow', wing, km, { hips: 0.4, spine: 0.6 }));
            const tailG = new THREE.BoxGeometry(0.07, 0.24, 0.015);
            place(tailG, { rot: [0.15, 0, s * 0.18], pos: [TORSO_X + s * 0.05, yc - 0.12, TORSO_Z - back - 0.03] });
            parts.push(rigid('obiTail', tailG, km, { hips: 0.7, spine: 0.3 }));
        }
        const knot = new THREE.BoxGeometry(0.08, 0.1, 0.06);
        place(knot, { pos: [TORSO_X, yc + 0.01, TORSO_Z - back - 0.03] });
        parts.push(rigid('obiKnot', knot, km, { hips: 0.4, spine: 0.6 }));
    } else {
        const cord = new THREE.TorusGeometry(0.025, 0.007, 5, 12);
        place(cord, { pos: [TORSO_X + 0.04, yc, TORSO_Z + front + 0.006] });
        parts.push(rigid('obiCord', cord, km, 'hips'));
    }
    return parts;
}

function faceMask(color) {
    // 下半臉面罩：半球殼
    const g = new THREE.SphereGeometry(0.105, 24, 12, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.45, Math.PI * 0.36);
    place(g, { pos: [0.028, 1.685, -0.072], scale: [0.8, 0.95, 1.0] });
    return rigid('mask', g, mat(TEX.shinobi(), { color, rough: 0.9 }), 'head');
}

function hachigane(base, metal) {
    const prof = radialProfile(base, 1.76, 1.82, 0.025, -0.07, 40, { includeHair: true, skipArms: true });
    const band = bandFromProfile(prof, 1.765, 1.805, 0.025, -0.07, 0.008, 0.03);
    const plate = new THREE.BoxGeometry(0.1, 0.045, 0.012);
    place(plate, { pos: [0.025, 1.79 + 0.03, -0.07 + prof[20] + 0.02], rot: [-0.25, 0, 0] });
    return [
        rigid('hachimaki', band, mat(null, { color: 0x1d1d26, rough: 0.9 }), 'head'),
        rigid('hachigane', plate, mat(null, { color: metal, rough: 0.35, metal: 0.8 }), 'head')
    ];
}

function hairBow(colorA, colorB) {
    const m1 = mat(null, { color: colorA, rough: 0.7 }); const m2 = mat(null, { color: colorB, rough: 0.7 });
    const parts = [];
    for (const s of [-1, 1]) {
        const loop = new THREE.TorusGeometry(0.055, 0.016, 6, 16);
        place(loop, { scale: [1.2, 0.8, 0.4], rot: [0, 0, s * 0.5], pos: [0.02 + s * 0.06, 1.66, -0.24] });
        parts.push(rigid('bow', loop, m1, 'head'));
        const ribbon = new THREE.PlaneGeometry(0.05, 0.3);
        place(ribbon, { rot: [0.15, 0, s * 0.12], pos: [0.02 + s * 0.035, 1.5, -0.27] });
        parts.push(blended('ribbon', ribbon, m2, () => ({ head: 0.5, neck: 0.2, chest: 0.3 })));
    }
    const knot = new THREE.SphereGeometry(0.025, 10, 8);
    place(knot, { pos: [0.02, 1.66, -0.24] });
    parts.push(rigid('bowKnot', knot, m1, 'head'));
    return parts;
}

// 鎧：大袖（肩甲）
function sode(side, material, cordMat) {
    const upper = side < 0 ? 'upperArmR' : 'upperArmL';
    const parts = [];
    for (let row = 0; row < 5; row++) {
        const plate = new THREE.CylinderGeometry(0.095 + row * 0.006, 0.1 + row * 0.006, 0.05, 16, 1, true, -1.0, 2.0);
        // 圓弧面朝外側
        place(plate, { rot: [0, side < 0 ? -Math.PI / 2 : Math.PI / 2, 0], pos: [0, -row * 0.048, 0] });
        const b = BONES[upper];
        plate.translate(b.head.x - side * 0.01, b.head.y + 0.02, b.head.z);
        parts.push(rigid('sode', plate, material, { [upper]: 0.85, chest: 0.15 }));
    }
    const cord = new THREE.TorusGeometry(0.04, 0.008, 4, 12);
    const b = BONES[upper];
    place(cord, { pos: [b.head.x + side * 0.1, b.head.y + 0.05, b.head.z], rot: [0, Math.PI / 2, 0] });
    parts.push(rigid('sodeCord', cord, cordMat, upper));
    return parts;
}
// 草摺：腰間垂下的板
function kusazuri(base, material) {
    const parts = [];
    const prof = radialProfile(base, 0.9, 1.0, 0.05, -0.14, 16, { includeHair: false });
    const panels = [
        { a: 0, bone: { hips: 0.5, thighR: 0.25, thighL: 0.25 } },
        { a: Math.PI / 2, bone: { hips: 0.55, thighL: 0.45 } },
        { a: -Math.PI / 2, bone: { hips: 0.55, thighR: 0.45 } },
        { a: Math.PI, bone: { hips: 0.8, thighR: 0.1, thighL: 0.1 } }
    ];
    for (const { a, bone } of panels) {
        const s = Math.floor(((a / TAU) + 0.5) * 16) % 16;
        const r = (prof[s] || 0.17) + 0.05;
        for (let row = 0; row < 4; row++) {
            const width = 0.2 + row * 0.012;
            const plate = new THREE.CylinderGeometry(r + row * 0.012, r + row * 0.012, 0.055, 12, 1, true, a - width / r / 2, width / r);
            plate.translate(0.05, 0.93 - row * 0.05, -0.14);
            parts.push(rigid('kusazuri', plate, material, bone));
        }
    }
    return parts;
}
function kabuto(base, lacquer, gold) {
    const r = 0.135;
    const bowl = new THREE.SphereGeometry(r, 28, 14, 0, TAU, 0, Math.PI / 2);
    place(bowl, { pos: [0.025, 1.775, -0.085], scale: [1, 0.85, 1.08] });
    const shikoro = new THREE.CylinderGeometry(r + 0.005, r + 0.06, 0.1, 28, 3, true, Math.PI * 0.35, Math.PI * 1.3);
    place(shikoro, { pos: [0.025, 1.73, -0.085] });
    const parts = [
        rigid('kabuto', bowl, lacquer, 'head'),
        rigid('shikoro', shikoro, lacquer, 'head')
    ];
    // 鍬形（金色雙角）
    for (const s of [-1, 1]) {
        const pts = [];
        for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(s * (0.03 + t * 0.12 + t * t * 0.04), t * 0.26, Math.sin(t * 2) * 0.02)); }
        const horn = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.012, 6, false);
        horn.scale(1, 1, 0.4);
        place(horn, { pos: [0.025, 1.82, -0.085 + r * 1.05], rot: [-0.25, 0, 0] });
        parts.push(rigid('kuwagata', horn, gold, 'head'));
    }
    const crest = new THREE.CircleGeometry(0.03, 16);
    place(crest, { pos: [0.025, 1.83, -0.085 + r * 1.08 + 0.006] });
    parts.push(rigid('crest', crest, gold, 'head'));
    return parts;
}

// ───────── 各套服裝 ─────────
function forearmTube(base, side, material, { offset = 0.022, name = 'tekko', from = 0.15 } = {}) {
    const fo = BONES[side < 0 ? 'forearmR' : 'forearmL'];
    const bone = side < 0 ? 'forearmR' : 'forearmL';
    return clothTube(base, {
        name, material, rings: 10, segments: 24, vRepeat: 0.5,
        chain: [fo.head.clone().lerp(fo.tail, from), fo.tail.clone().lerp(fo.head, 0.05)],
        bones: [bone], maxRadius: 0.1, fallback: 0.045,
        offset: (t) => offset + 0.006 * Math.sin(t * Math.PI),
        weights: () => ({ [bone]: 1 })
    });
}

// 被衣服完全蓋住的身體部位就不畫（避免黑色緊身衣從布料縫隙穿出來）
const HIDE_TOP = [
    { bones: ['spine', 'chest'], yMin: 0.95, yMax: 1.5 },
    { bones: ['upperArmR', 'upperArmL', 'chest'], yMin: 1.1, yMax: 1.6, outer: 0.1 },
    { bones: ['hips'], yMin: 0.95, yMax: 1.2 }
];
const HIDE_LEGS = [{ bones: ['hips', 'thighR', 'thighL', 'shinR', 'shinL'], yMin: 0.24, yMax: 0.96 }];
const HIDE_FOREARMS = [{ bones: ['forearmR', 'forearmL'], yMin: 0.98, yMax: 1.3 }];
const HIDE_KIMONO_HAKAMA = [...HIDE_TOP, ...HIDE_LEGS];
const HIDE_FULL = [...HIDE_TOP, ...HIDE_LEGS, ...HIDE_FOREARMS];

export const OUTFITS = [
    {
        id: 'runner', name: '夜叉戰衣', cost: 0,
        desc: '原本的漆黑緊身戰衣。',
        build: () => []
    },
    {
        id: 'ronin', name: '浪人羽織', cost: 150, hide: HIDE_KIMONO_HAKAMA,
        desc: '藍染麻葉紋和服＋灰條紋袴，大袖飄逸，頭戴斗笠。',
        build: (base) => {
            const top = mat(TEX.kimono('ronin', (g, w, h) => asanoha(g, w, h, '#22304f', 'rgba(170,190,225,0.32)', 52), '#d9d4c7', '#22304f'), { rough: 0.9 });
            const sleeve = mat(TEX.roninTop(), { rough: 0.9 });
            const hakamaMat = mat(TEX.hakamaStripe('#4d535c', 'rgba(20,20,25,0.55)'), { rough: 0.92 });
            return [
                torsoTube(base, top, { y0: 0.86 }),
                neckCollar(base, '#d9d4c7'),
                sleeveTube(base, -1, sleeve, { bag: 0.13, toWrist: false }), sleeveTube(base, 1, sleeve, { bag: 0.13, toWrist: false }),
                hipSkirt(base, hakamaMat, { y0: 0.74, y1: 1.0, flare: 0.05 }),
                legTube(base, -1, hakamaMat, { flare: 0.11, topY: 0.98 }), legTube(base, 1, hakamaMat, { flare: 0.11, topY: 0.98 }),
                ...obi(base, '#e8e1cf', { y0: 0.95, y1: 1.05 }),
                ...kasaHat()
            ];
        }
    },
    {
        id: 'miko', name: '巫女裝束', cost: 200, hide: HIDE_KIMONO_HAKAMA,
        desc: '白衣緋袴的神社巫女，紅白髮帶。',
        build: (base) => {
            const white = mat(TEX.kimono('miko', (g, w, h) => { g.fillStyle = '#f7f5f0'; g.fillRect(0, 0, w, h); fabricNoise(g, w, h, 0.03); }, '#ffffff', '#c8222e'), { rough: 0.9 });
            const sleeve = mat(TEX.plainWeave('#f7f5f0', 'mikoSleeve'), { rough: 0.9 });
            const red = mat(TEX.hakamaStripe('#c3202c', 'rgba(90,0,10,0.32)'), { rough: 0.85 });
            return [
                torsoTube(base, white, { y0: 0.88 }),
                neckCollar(base, '#c8222e'),
                sleeveTube(base, -1, sleeve, { bag: 0.2, toWrist: false }), sleeveTube(base, 1, sleeve, { bag: 0.2, toWrist: false }),
                hipSkirt(base, red, { y0: 0.72, y1: 1.04, flare: 0.07 }),
                legTube(base, -1, red, { flare: 0.13, topY: 1.0 }), legTube(base, 1, red, { flare: 0.13, topY: 1.0 }),
                ...obi(base, '#c3202c', { y0: 0.99, y1: 1.05, offset: 0.04 }),
                ...hairBow(0xc8222e, 0xf6f4ef)
            ];
        }
    },
    {
        id: 'shinobi', name: '影忍び', cost: 250, hide: HIDE_FULL,
        desc: '炭黑忍裝、綁腿與手甲、面罩、鉢金，長長的赤色圍巾。',
        build: (base) => {
            const cloth = mat(TEX.kimono('shinobi', (g, w, h) => { g.fillStyle = '#22252d'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(120,130,150,0.16)'; for (let i = -h; i < w; i += 14) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); } fabricNoise(g, w, h, 0.05); }, '#3a3e48', '#14161b'), { rough: 0.95 });
            const plain = mat(TEX.shinobi(), { rough: 0.95 });
            const wrap = mat(TEX.bandage(), { rough: 0.95 });
            return [
                torsoTube(base, cloth, { y0: 0.86, offset: 0.012 }),
                sleeveTube(base, -1, plain, { offset: 0.012 }), sleeveTube(base, 1, plain, { offset: 0.012 }),
                hipSkirt(base, plain, { y0: 0.8, y1: 0.98, flare: 0.01, offset: 0.016 }),
                legTube(base, -1, plain, { flare: 0.02, topY: 0.96, offset: 0.014, bottomY: 0.4 }), legTube(base, 1, plain, { flare: 0.02, topY: 0.96, offset: 0.014, bottomY: 0.4 }),
                legTube(base, -1, wrap, { fromKnee: true, bottomY: 0.2, offset: 0.03, name: 'kyahan' }), legTube(base, 1, wrap, { fromKnee: true, bottomY: 0.2, offset: 0.03, name: 'kyahan' }),
                forearmTube(base, -1, wrap, { offset: 0.016 }), forearmTube(base, 1, wrap, { offset: 0.016 }),
                ...obi(base, '#454b57', { y0: 0.93, y1: 1.0, offset: 0.028 }),
                faceMask(0xffffff),
                ...hachigane(base, 0xb8c0cc),
                ...scarf(base, 0xb3121d, { tail: 0.95 })
            ];
        }
    },
    {
        id: 'yukata', name: '夏祭浴衣', cost: 300, hide: HIDE_TOP,
        desc: '白底櫻花浴衣，紫色腰帶在背後打成大蝴蝶結。',
        build: (base) => {
            const top = mat(TEX.kimono('yukata', (g, w, h) => sakuraPrint(g, w, h, '#f4f1ea', ['#e8577a', '#f39bb2', '#5a7fd1']), '#e9e4d8', '#5b3c8f'), { rough: 0.85 });
            const cloth = mat(TEX.yukata(), { rough: 0.85 });
            return [
                torsoTube(base, top, { y0: 0.86 }),
                neckCollar(base, '#5b3c8f'),
                hipSkirt(base, cloth, { y0: 0.5, y1: 0.98, flare: 0.07, offset: 0.025 }),
                sleeveTube(base, -1, cloth, { bag: 0.15, toWrist: false }), sleeveTube(base, 1, cloth, { bag: 0.15, toWrist: false }),
                ...obi(base, '#5b3c8f', { y0: 0.98, y1: 1.12, bow: true, knotColor: 0x7b5cc0 })
            ];
        }
    },
    {
        id: 'akazonae', name: '赤備え鎧武者', cost: 400, hide: HIDE_FULL,
        desc: '朱漆小札甲冑：胴、大袖、草摺、籠手、臑當與金色鍬形兜。',
        build: (base) => {
            const lacquer = mat(TEX.lamellar('#a3141c', '#f0c75a'), { rough: 0.38, metal: 0.15 });
            const dark = mat(TEX.lamellar('#2a1a1a', '#c8322e'), { rough: 0.4, metal: 0.2 });
            const gold = mat(null, { color: 0xe9b949, rough: 0.25, metal: 0.95 });
            const under = mat(TEX.plainWeave('#2b2430', 'under'), { rough: 0.9 });
            const hakamaMat = mat(TEX.hakamaStripe('#3a2d2d', 'rgba(0,0,0,0.4)'), { rough: 0.92 });
            return [
                torsoTube(base, under, { y0: 0.86, offset: 0.01 }),
                sleeveTube(base, -1, under, { offset: 0.012 }), sleeveTube(base, 1, under, { offset: 0.012 }),
                torsoTube(base, lacquer, { y0: 0.92, y1: 1.46, offset: 0.045, name: 'do', vRepeat: 1 }),
                ...sode(-1, lacquer, gold), ...sode(1, lacquer, gold),
                ...kusazuri(base, lacquer),
                legTube(base, -1, hakamaMat, { flare: 0.06, topY: 0.95 }), legTube(base, 1, hakamaMat, { flare: 0.06, topY: 0.95 }),
                forearmTube(base, -1, dark, { offset: 0.03, name: 'kote' }), forearmTube(base, 1, dark, { offset: 0.03, name: 'kote' }),
                legTube(base, -1, dark, { fromKnee: true, bottomY: 0.17, offset: 0.07, name: 'suneate' }), legTube(base, 1, dark, { fromKnee: true, bottomY: 0.17, offset: 0.07, name: 'suneate' }),
                ...kabuto(base, lacquer, gold)
            ];
        }
    }
];

/** 身體網格要保留的三角形（index 陣列）；null = 全部顯示 */
export function bodyIndexFor(base, id, originalIndex) {
    const outfit = OUTFITS.find((o) => o.id === id);
    if (!outfit?.hide) return null;
    const A = analyse(base);
    const pos = base.geometry.attributes.position;
    const hidden = new Uint8Array(pos.count);
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        if (A.excluded[i]) continue;
        const bone = A.boneNames[A.dominant[i]];
        p.fromBufferAttribute(pos, i);
        for (const rule of outfit.hide) {
            if (rule.bones.includes(bone) && p.y >= rule.yMin && p.y <= rule.yMax && (!rule.outer || Math.abs(p.x - TORSO_X) > rule.outer)) { hidden[i] = 1; break; }
        }
    }
    const src = originalIndex.array;
    const out = [];
    for (let t = 0; t < src.length; t += 3) {
        if (hidden[src[t]] && hidden[src[t + 1]] && hidden[src[t + 2]]) continue;
        out.push(src[t], src[t + 1], src[t + 2]);
    }
    return out;
}

/** 產生服裝部件（尚未蒙皮），每個部件都帶有自己的權重規則 */
export function buildOutfitParts(base, id) {
    const outfit = OUTFITS.find((o) => o.id === id) || OUTFITS[0];
    return outfit.build(base);
}

/** 給 buildRig 用的權重規則：服裝部件有固定權重時優先使用 */
export function outfitWeigh(part, index, p) {
    const info = part.info || {};
    if (info.fixed) return info.fixed;
    if (info.fixedFn) return info.fixedFn(p);
    return undefined;
}
