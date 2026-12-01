// 兩個角色的骨架定義與動畫（全部程序化設計，取代原本的 FBX 動作）
// 座標：公尺；玩家模型面向 +Z、腳底 y=0；死神騎士已轉 180°，面向 -Z。
import * as THREE from 'three';

const TAU = Math.PI * 2;
const smooth = THREE.MathUtils.smoothstep;
const _seg = new THREE.Vector3();
const _segAB = new THREE.Vector3();
const _segAP = new THREE.Vector3();
function distToSegment(p, a, b) {
    _segAB.subVectors(b, a);
    const t = THREE.MathUtils.clamp(_segAP.subVectors(p, a).dot(_segAB) / _segAB.lengthSq(), 0, 1);
    return _seg.copy(a).addScaledVector(_segAB, t).distanceTo(p);
}

// ═════════════════════ 玩家：ZYRETHIA ═════════════════════
// 關節位置由模型實際切片量測（軀幹中心約在 x +0.05、z -0.15；左手垂在臀部後方）
export const PLAYER_RIG = {
    bones: [
        { name: 'root', head: [0.05, 0, -0.13], skin: false },
        { name: 'hips', parent: 'root', head: [0.05, 0.93, -0.13], tail: [0.05, 1.12, -0.14], radius: 0.13 },
        { name: 'spine', parent: 'hips', head: [0.05, 1.12, -0.14], tail: [0.05, 1.32, -0.15], radius: 0.13 },
        { name: 'chest', parent: 'spine', head: [0.05, 1.32, -0.15], tail: [0.05, 1.52, -0.14], radius: 0.13 },
        { name: 'neck', parent: 'chest', head: [0.04, 1.52, -0.12], tail: [0.03, 1.64, -0.08], radius: 0.06 },
        { name: 'head', parent: 'neck', head: [0.03, 1.64, -0.08], tail: [0.02, 1.88, -0.05], radius: 0.11 },
        { name: 'upperArmR', parent: 'chest', head: [-0.13, 1.47, -0.11], tail: [-0.15, 1.24, -0.04], radius: 0.05 },
        { name: 'forearmR', parent: 'upperArmR', head: [-0.15, 1.24, -0.04], tail: [-0.16, 1.02, 0.0], radius: 0.045 },
        { name: 'handR', parent: 'forearmR', head: [-0.16, 1.02, 0.0], tail: [-0.14, 0.9, -0.03], radius: 0.05 },
        { name: 'upperArmL', parent: 'chest', head: [0.2, 1.47, -0.2], tail: [0.21, 1.21, -0.25], radius: 0.05 },
        { name: 'forearmL', parent: 'upperArmL', head: [0.21, 1.21, -0.25], tail: [0.26, 0.96, -0.27], radius: 0.045 },
        { name: 'handL', parent: 'forearmL', head: [0.26, 0.96, -0.27], tail: [0.27, 0.85, -0.27], radius: 0.05 },
        { name: 'thighR', parent: 'hips', head: [-0.02, 0.9, -0.06], tail: [-0.16, 0.5, -0.03], radius: 0.085 },
        { name: 'shinR', parent: 'thighR', head: [-0.16, 0.5, -0.03], tail: [-0.27, 0.12, 0.0], radius: 0.06 },
        { name: 'footR', parent: 'shinR', head: [-0.27, 0.12, 0.0], tail: [-0.29, 0.03, 0.12], radius: 0.06 },
        { name: 'thighL', parent: 'hips', head: [0.13, 0.9, -0.17], tail: [0.12, 0.5, -0.25], radius: 0.085 },
        { name: 'shinL', parent: 'thighL', head: [0.12, 0.5, -0.25], tail: [0.07, 0.12, -0.29], radius: 0.06 },
        { name: 'footL', parent: 'shinL', head: [0.07, 0.12, -0.29], tail: [0.07, 0.03, -0.17], radius: 0.06 }
    ]
};

// 右手長劍：沿著「劍尖 → 劍柄」這條線的頂點全部綁在右手，劍才不會跟著腿彎曲
// 劍刃中心線以 PCA 從模型頂點擬合：劍柄 (-0.21, 0.97, -0.02) → 劍尖 (0.21, 0.20, 0.45)，再往上延伸到柄頭
const BLADE_TIP = new THREE.Vector3(0.215, 0.185, 0.455);
const BLADE_POMMEL = new THREE.Vector3(-0.273, 1.086, -0.09);
// 手臂中心線（用來避免把袖子上的白色飾線誤判成頭髮）
const ARM_SEGMENTS = [
    new THREE.Vector3(-0.13, 1.47, -0.11), new THREE.Vector3(-0.15, 1.24, -0.04), new THREE.Vector3(-0.16, 1.02, 0.0),
    new THREE.Vector3(0.2, 1.47, -0.2), new THREE.Vector3(0.21, 1.21, -0.25), new THREE.Vector3(0.26, 0.96, -0.27)
];
const ARM_R = ['upperArmR', 'forearmR', 'handR'];
const ARM_L = ['upperArmL', 'forearmL', 'handL'];
const LEG_R = ['thighR', 'shinR', 'footR'];
const LEG_L = ['thighL', 'shinL', 'footL'];

// 長劍辨識：從刀身中心線上的頂點出發，沿著網格相連的三角形往外擴散（距離中心線 7.5cm 內），
// 這樣能抓到護手與劍柄，卻不會跨到貼在旁邊、但沒有網格相連的大腿。
PLAYER_RIG.prepare = (part) => {
    const geometry = part.geometry;
    const position = geometry.attributes.position;
    const index = geometry.index;
    const count = position.count;
    const p = new THREE.Vector3();
    // 同位置的頂點（UV 接縫）合併成同一群
    const groupOf = new Int32Array(count);
    const keyToGroup = new Map();
    let groups = 0;
    for (let i = 0; i < count; i++) {
        const key = `${position.getX(i).toFixed(5)},${position.getY(i).toFixed(5)},${position.getZ(i).toFixed(5)}`;
        let g = keyToGroup.get(key);
        if (g === undefined) { g = groups++; keyToGroup.set(key, g); }
        groupOf[i] = g;
    }
    const near = new Uint8Array(groups);
    const groupVertex = new Int32Array(groups);
    for (let i = 0; i < count; i++) {
        p.fromBufferAttribute(position, i);
        const g = groupOf[i];
        groupVertex[g] = i;
        if (p.y < 1.16 && distToSegment(p, BLADE_TIP, BLADE_POMMEL) < 0.075) near[g] = 1;
    }
    const neighbours = new Map();
    const link = (a, b) => {
        if (!near[a] || !near[b] || a === b) return;
        if (!neighbours.has(a)) neighbours.set(a, []);
        neighbours.get(a).push(b);
    };
    for (let t = 0; t < index.count; t += 3) {
        const a = groupOf[index.getX(t)];
        const b = groupOf[index.getX(t + 1)];
        const c = groupOf[index.getX(t + 2)];
        link(a, b); link(b, a); link(b, c); link(c, b); link(a, c); link(c, a);
    }
    const sword = new Uint8Array(groups);
    const queue = [];
    for (let g = 0; g < groups; g++) {
        p.fromBufferAttribute(position, groupVertex[g]);
        if (near[g] && p.y > 0.25 && p.y < 0.8 && distToSegment(p, BLADE_TIP, BLADE_POMMEL) < 0.02) {
            sword[g] = 1;
            queue.push(g);
        }
    }
    while (queue.length) {
        const g = queue.pop();
        for (const n of neighbours.get(g) || []) {
            if (!sword[n]) { sword[n] = 1; queue.push(n); }
        }
    }
    const perVertex = new Uint8Array(count);
    for (let i = 0; i < count; i++) perVertex[i] = sword[groupOf[i]];
    part.info = part.info || {};
    part.info.sword = perVertex;
};

PLAYER_RIG.weigh = (part, index, p, info) => {
    if (info.sword ? info.sword[index] : (p.y < 1.16 && distToSegment(p, BLADE_TIP, BLADE_POMMEL) < 0.04)) return { handR: 1 };
    // 白色長髮：上半跟著頭，下半跟著胸口擺動，避免被手臂拉扯
    const brightness = info.brightness ? info.brightness[index] : 0;
    const nearArm = distToSegment(p, ARM_SEGMENTS[0], ARM_SEGMENTS[1]) < 0.075 || distToSegment(p, ARM_SEGMENTS[1], ARM_SEGMENTS[2]) < 0.075 ||
        distToSegment(p, ARM_SEGMENTS[3], ARM_SEGMENTS[4]) < 0.075 || distToSegment(p, ARM_SEGMENTS[4], ARM_SEGMENTS[5]) < 0.075;
    if (brightness > 200 && p.y > 1.15 && !nearArm && (p.z < -0.18 || p.y > 1.45)) {
        const toHead = smooth(p.y, 1.4, 1.62);
        if (toHead > 0.98) return { head: 1 };
        if (toHead < 0.02) return { chest: 1 };
        return { head: toHead, chest: 1 - toHead };
    }
    // 下垂的雙手貼在臀側：用平滑的權重偏好（而非硬切）分開「手」與「臀部」，抬手時才不會拉出三角面
    const allow = new Set(['hips', 'spine', 'chest']);
    const bias = {};
    if (p.y > 1.42) { allow.add('neck'); allow.add('head'); }
    if (p.y > 0.8) {
        if (p.x < -0.04) ARM_R.forEach((name) => allow.add(name));
        if (p.x > 0.13) ARM_L.forEach((name) => allow.add(name));
        const fade = 1 - smooth(p.y, 1.18, 1.34);
        const handR = smooth(-p.x, 0.125, 0.165);
        const handL = smooth(p.x, 0.2, 0.245) * smooth(-p.z, 0.14, 0.2);
        const torsoPenalty = -7 * Math.max(handR, handL) * fade;
        for (const name of ['hips', 'spine', 'chest', 'thighR', 'thighL']) bias[name] = torsoPenalty;
        for (const name of ARM_R) bias[name] = -7 * (1 - handR) * fade;
        for (const name of ARM_L) bias[name] = -7 * (1 - handL) * fade;
    }
    if (p.y < 1.0) {
        // 雙腿呈 A 字張開：左右分界線隨高度往右腳偏
        const splitX = -0.1 + THREE.MathUtils.clamp((p.y - 0.1) / 0.8, 0, 1) * 0.15;
        const overlap = p.y > 0.75 ? 0.03 : 0;
        if (p.x < splitX + overlap) LEG_R.forEach((name) => allow.add(name));
        if (p.x >= splitX - overlap) LEG_L.forEach((name) => allow.add(name));
        if (p.y < 0.75) { allow.delete('hips'); allow.delete('spine'); allow.delete('chest'); }
    }
    return { allow, bias };
};

/**
 * 玩家動畫姿勢。回傳 { 骨頭: [rx, ry, rz] }（相對靜止姿勢）
 * 旋轉方向：X 軸負值 = 往前抬（腿／手臂往 +Z），膝蓋往後彎 = 小腿 X 正值；脊椎 X 正值 = 前傾
 */
export function playerPose(name, t, opts = {}) {
    const pose = { _offset: {} };
    if (name === 'run' || name === 'sprint') {
        const s = opts.phase ?? t * 9;
        const sin = Math.sin(s);
        const cos = Math.cos(s);
        const lift = (x) => Math.max(0, x);
        pose.hips = [0.05, sin * 0.12, cos * 0.04];
        pose.spine = [0.18, -sin * 0.1, 0];
        pose.chest = [0.06, -sin * 0.12, 0];
        pose.neck = [-0.1, sin * 0.08, 0];
        pose.head = [-0.08, sin * 0.06, 0];
        // 腿：前後擺 ＋ 抬腿時膝蓋彎曲（左腳靜止姿勢偏後，給一點前移的基準值）
        pose.thighR = [-sin * 0.62 - 0.18, 0, 0.04];
        pose.shinR = [0.3 + lift(sin) * 1.1 + lift(-sin) * 0.5, 0, 0];
        pose.footR = [-0.15 + lift(-sin) * 0.35, 0, 0];
        pose.thighL = [sin * 0.62 - 0.5, 0, -0.04];
        pose.shinL = [0.2 + lift(-sin) * 1.1 + lift(sin) * 0.5, 0, 0];
        pose.footL = [-0.05 + lift(sin) * 0.35, 0, 0];
        // 手臂：與腿反向擺動；持劍的右手擺幅較小、劍尖朝後
        pose.upperArmR = [sin * 0.45 - 0.1, 0, -0.18];
        pose.forearmR = [-0.75 + sin * 0.15, 0, 0];
        pose.handR = [0.35, 0, 0];
        pose.upperArmL = [-sin * 0.55 - 0.2, 0, 0.12];
        pose.forearmL = [-1.0 - lift(sin) * 0.3, 0, 0];
        pose.handL = [0, 0, 0];
        pose._offset.hips = [0, -0.04 + Math.abs(cos) * 0.06, 0];
    } else if (name === 'idle' || name === 'taunt-hop') {
        const s = t * (name === 'taunt-hop' ? 7 : 2.2);
        const breathe = Math.sin(s);
        pose.hips = [0, Math.sin(s * 0.5) * 0.08, breathe * 0.03];
        pose.spine = [0.02, 0, -breathe * 0.02];
        pose.chest = [-0.03 + breathe * 0.02, 0, 0];
        pose.head = [0, Math.sin(s * 0.5) * 0.15, 0];
        pose.thighR = [-0.05, 0, 0];
        pose.shinR = [0.12 + Math.max(0, breathe) * 0.15, 0, 0];
        pose.thighL = [-0.15, 0, 0];
        pose.shinL = [0.15 + Math.max(0, -breathe) * 0.15, 0, 0];
        pose.upperArmR = [-0.15, 0, -0.1];
        pose.forearmR = [-0.35, 0, 0];
        pose.upperArmL = [0.05, 0, 0.25];
        pose.forearmL = [-0.6, 0, 0];
        pose._offset.hips = [0, name === 'taunt-hop' ? Math.abs(Math.sin(s)) * 0.07 - 0.03 : -0.015, 0];
    } else if (name === 'taunt') {
        // 劍指對手、左手叉腰、頭微抬
        const s = t * 3;
        pose.hips = [0, -0.25, 0.05];
        pose.spine = [-0.05, 0.15, 0];
        pose.chest = [-0.05, 0.1, 0];
        pose.head = [-0.15, 0.1 + Math.sin(s) * 0.08, 0.08];
        pose.upperArmR = [-1.25 + Math.sin(s * 2) * 0.08, 0.2, -0.35];
        pose.forearmR = [-0.25, 0, 0];
        pose.handR = [-0.9, 0, 0];
        pose.upperArmL = [0.05, 0, 0.25];
        pose.forearmL = [-0.9, 0, 0];
        pose.thighR = [-0.15, 0, 0.08];
        pose.shinR = [0.1, 0, 0];
        pose.thighL = [0.05, 0, -0.08];
        pose.shinL = [0.2, 0, 0];
    } else if (name === 'scared') {
        // 被怒吼嚇到：身體後縮、雙手護在胸前
        const shake = Math.sin(t * 40) * 0.03;
        pose.hips = [0, 0, shake];
        pose.spine = [-0.25, 0, 0];
        pose.chest = [-0.15, 0, 0];
        pose.head = [0.2, 0, shake * 2];
        pose.upperArmR = [-0.9, 0, -0.2];
        pose.forearmR = [-1.6, 0, 0];
        pose.handR = [0.6, 0, 0];
        pose.upperArmL = [-0.9, 0, 0.2];
        pose.forearmL = [-1.7, 0, 0];
        pose.thighR = [-0.3, 0, 0.05];
        pose.shinR = [0.55, 0, 0];
        pose.thighL = [-0.25, 0, -0.05];
        pose.shinL = [0.55, 0, 0];
        pose._offset.hips = [0, -0.07, 0];
    } else if (name === 'jump') {
        // 起跳上升時屈膝抱腿，下降時腿伸直準備著地
        const rising = opts.rising ?? 1;
        const tuck = 0.35 + rising * 0.65;
        pose.spine = [0.15 * tuck, 0, 0];
        pose.chest = [0.1, 0, 0];
        pose.head = [-0.15, 0, 0];
        pose.thighR = [-1.1 * tuck, 0, 0.12];
        pose.shinR = [1.6 * tuck, 0, 0];
        pose.footR = [0.3, 0, 0];
        pose.thighL = [-0.6 * tuck - 0.25, 0, -0.12];
        pose.shinL = [1.3 * tuck, 0, 0];
        pose.footL = [0.3, 0, 0];
        pose.upperArmR = [-0.75, 0, -0.4];
        pose.forearmR = [-0.6, 0, 0];
        pose.upperArmL = [-0.6, 0, 0.4];
        pose.forearmL = [-0.8, 0, 0];
    } else if (name === 'tuck') {
        // 空翻：完全抱膝
        pose.spine = [0.5, 0, 0];
        pose.chest = [0.35, 0, 0];
        pose.head = [0.3, 0, 0];
        pose.thighR = [-1.9, 0, 0.1];
        pose.shinR = [2.2, 0, 0];
        pose.thighL = [-1.9, 0, -0.1];
        pose.shinL = [2.2, 0, 0];
        pose.upperArmR = [-1.1, 0, -0.2];
        pose.forearmR = [-1.2, 0, 0];
        pose.upperArmL = [-1.1, 0, 0.2];
        pose.forearmL = [-1.3, 0, 0];
    } else if (name === 'spread') {
        // 360 轉體：雙手張開成 T 字
        pose.spine = [0.05, 0, 0];
        pose.upperArmR = [-1.1, 0, -0.45];
        pose.forearmR = [-0.2, 0, 0];
        pose.handR = [0.4, 0, 0];
        pose.upperArmL = [-1.0, 0, 0.45];
        pose.forearmL = [-0.3, 0, 0];
        pose.thighR = [-0.5, 0, 0.15];
        pose.shinR = [0.9, 0, 0];
        pose.thighL = [-0.2, 0, -0.15];
        pose.shinL = [0.5, 0, 0];
    } else if (name === 'superman') {
        // 超人：雙手前伸、雙腿向後打直
        pose.spine = [-0.15, 0, 0];
        pose.chest = [-0.15, 0, 0];
        pose.head = [-0.35, 0, 0];
        pose.upperArmR = [-1.55, 0, -0.1];
        pose.forearmR = [-0.1, 0, 0];
        pose.handR = [0.6, 0, 0];
        pose.upperArmL = [-1.5, 0, 0.1];
        pose.forearmL = [-0.1, 0, 0];
        pose.thighR = [0.45, 0, 0.1];
        pose.shinR = [0.15, 0, 0];
        pose.thighL = [0.55, 0, -0.1];
        pose.shinL = [0.2, 0, 0];
    } else if (name === 'slide') {
        // 滑鏟：右腳前伸、左腳收在身下、上身後仰、雙手往後撐
        pose.hips = [0, 0.25, 0];
        pose.spine = [-0.35, 0, 0];
        pose.chest = [-0.2, 0, 0];
        pose.head = [0.35, 0, 0];
        pose.thighR = [-1.35, 0, 0.1];
        pose.shinR = [0.15, 0, 0];
        pose.footR = [-0.3, 0, 0];
        pose.thighL = [-0.35, 0, -0.25];
        pose.shinL = [2.1, 0, 0];
        pose.upperArmR = [0.6, 0, -0.3];
        pose.forearmR = [-0.4, 0, 0];
        pose.upperArmL = [0.15, 0, 0.2];
        pose.forearmL = [-0.4, 0, 0];
        pose._offset.hips = [0, -0.42, 0];
    } else if (name === 'skate') {
        // 滑板：側身站在板上、膝蓋微彎、雙手張開平衡；每隔一段時間後腳下板踢地推進
        const cycle = 2.4;
        const ct = (t % cycle) / cycle;
        const push = ct < 0.34 ? Math.sin((ct / 0.34) * Math.PI) : 0;   // 0→1→0 的踢地動作
        const sway = Math.sin(t * 2.2);
        const bob = Math.sin(t * 4.4) * 0.012;
        pose.hips = [0, 0.05 + push * 0.12, sway * 0.03];
        pose.spine = [0.18 + push * 0.12, -0.05, -sway * 0.04];
        pose.chest = [0.05, 0.15 - push * 0.1, 0];
        pose.neck = [-0.05, -0.45, 0];
        pose.head = [-0.1, -0.55, 0];
        // 前腳（右腳）：踩在板頭，膝蓋彎；推進時蹲更低
        pose.thighR = [-0.14 - push * 0.36, 0, -0.3];
        pose.shinR = [0.28 + push * 0.7, 0, 0];
        pose.footR = [-0.3 - push * 0.15, 0, 0.12];
        // 後腳（左腳）：平常踩板尾；推進時踩到板子旁邊的地面、往後一蹬
        const sweep = ct < 0.34 ? ct / 0.34 : 0;
        pose.thighL = [-0.4 - push * 0.35 + sweep * push * 0.6, 0, 0.36 + push * 0.05];
        pose.shinL = [0.8 - push * 0.7, 0, 0];
        pose.footL = [-0.3 + push * 0.4, 0, -0.12];
        // 手臂張開保持平衡
        pose.upperArmR = [-0.35, 0, -0.75 + sway * 0.08];
        pose.forearmR = [-0.35, 0, 0];
        pose.handR = [0.3, 0, 0];
        pose.upperArmL = [-0.25, 0, 0.4 - sway * 0.06];
        pose.forearmL = [-0.35, 0, 0];
        pose._offset.hips = [0, 0.06 - push * 0.1 + bob, 0];
    } else if (name === 'grind') {
        // 滑桿：側身蹲低、雙手張開保持平衡，身體隨節奏微晃
        const wobble = Math.sin(t * 5);
        pose.hips = [0, 0, wobble * 0.04];
        pose.spine = [0.25, 0, -wobble * 0.05];
        pose.chest = [0.1, 0, 0];
        pose.head = [-0.15, -0.35, 0];
        pose.thighR = [-0.75, 0, 0.18];
        pose.shinR = [1.25, 0, 0];
        pose.footR = [-0.4, 0, 0];
        pose.thighL = [-0.55, 0, -0.18];
        pose.shinL = [1.15, 0, 0];
        pose.footL = [-0.4, 0, 0];
        pose.upperArmR = [-0.8, 0, -0.45 + wobble * 0.08];
        pose.forearmR = [-0.4, 0, 0];
        pose.handR = [0.5, 0, 0];
        pose.upperArmL = [-0.35, 0, 0.25 + wobble * 0.06];
        pose.forearmL = [-0.5, 0, 0];
        pose._offset.hips = [0, -0.2, 0];
    } else if (name === 'grind-trick') {
        // QTE 招式成功：單手舉劍
        pose.hips = [0, 0, 0];
        pose.spine = [0.1, 0, 0.1];
        pose.head = [-0.25, -0.35, 0];
        pose.thighR = [-0.7, 0, 0.2];
        pose.shinR = [1.2, 0, 0];
        pose.thighL = [-0.5, 0, -0.2];
        pose.shinL = [1.1, 0, 0];
        pose.upperArmR = [-1.85, 0, -0.3];
        pose.forearmR = [-0.3, 0, 0];
        pose.handR = [-0.6, 0, 0];
        pose.upperArmL = [-0.35, 0, 0.25];
        pose._offset.hips = [0, -0.18, 0];
    } else if (name === 'fly') {
        // 噴射背包：身體前傾、雙腿往後拖、手臂後擺
        const s = Math.sin(t * 3);
        pose.spine = [0.15, 0, s * 0.05];
        pose.head = [-0.5, 0, 0];
        pose.thighR = [0.3 + s * 0.1, 0, 0.08];
        pose.shinR = [0.6, 0, 0];
        pose.thighL = [0.45 - s * 0.1, 0, -0.08];
        pose.shinL = [0.8, 0, 0];
        pose.upperArmR = [0.6, 0, -0.3];
        pose.forearmR = [-0.3, 0, 0];
        pose.upperArmL = [0.1, 0, 0.2];
        pose.forearmL = [-0.3, 0, 0];
    } else if (name === 'stagger') {
        // 受到致命一擊：上身後仰、雙臂甩開、腳步踉蹌
        pose.spine = [-0.55, 0.25, 0.12];
        pose.chest = [-0.3, 0.15, 0];
        pose.neck = [-0.2, 0, 0];
        pose.head = [-0.45, 0.2, 0];
        pose.upperArmR = [-0.5, 0, -1.15];
        pose.forearmR = [-0.25, 0, 0];
        pose.handR = [0.4, 0, 0];
        pose.upperArmL = [-0.7, 0, 1.0];
        pose.forearmL = [-0.4, 0, 0];
        pose.thighR = [-0.6, 0, 0.1];
        pose.shinR = [0.7, 0, 0];
        pose.thighL = [0.35, 0, -0.1];
        pose.shinL = [0.5, 0, 0];
        pose._offset.hips = [0, -0.08, 0];
    } else if (name === 'kneel') {
        // 單膝跪地、低頭、右手以刀撐地；微微喘息
        const breath = Math.sin((opts.t ?? t) * 2.4) * 0.03;
        pose.hips = [0.1, 0.15, 0];
        pose.spine = [0.5 + breath, 0.1, 0.05];
        pose.chest = [0.25 + breath, 0.05, 0];
        pose.neck = [0.3, 0, 0];
        pose.head = [0.4, -0.15, 0.05];
        pose.thighR = [-1.45, 0, 0.12];
        pose.shinR = [1.5, 0, 0];
        pose.footR = [-0.1, 0, 0];
        pose.thighL = [0.1, 0, -0.08];
        pose.shinL = [1.65, 0, 0];
        pose.footL = [0.55, 0, 0];
        pose.upperArmR = [-0.65, 0, -0.35];
        pose.forearmR = [-0.55, 0, 0];
        pose.handR = [1.35, 0, 0];
        pose.upperArmL = [0.15, 0, 0.2];
        pose.forearmL = [-0.35, 0, 0];
        pose.handL = [0.2, 0, 0];
        pose._offset.hips = [0, -0.62, 0];
    } else if (name === 'caught') {
        // 被抓到：雙手舉起擋臉、膝蓋發軟
        pose.spine = [-0.2, 0.3, 0];
        pose.chest = [-0.1, 0.2, 0];
        pose.head = [0.25, 0.4, 0];
        pose.upperArmR = [-1.3, 0, -0.25];
        pose.forearmR = [-1.7, 0, 0];
        pose.handR = [0.8, 0, 0];
        pose.upperArmL = [-1.3, 0, 0.25];
        pose.forearmL = [-1.8, 0, 0];
        pose.thighR = [-0.4, 0, 0];
        pose.shinR = [0.9, 0, 0];
        pose.thighL = [-0.2, 0, 0];
        pose.shinL = [0.8, 0, 0];
        pose._offset.hips = [0, -0.18, 0];
    }
    return pose;
}

// ═════════════════════ 怪物：死神騎士 ═════════════════════
// 馬身中心約在 x = -0.45；頭在 -Z（約 z -2.2），尾巴往 +Z。
export const MONSTER_RIG = {
    bones: [
        { name: 'root', head: [-0.45, 0, -0.5], skin: false },
        { name: 'body', parent: 'root', head: [-0.45, 1.15, -0.15], tail: [-0.45, 1.2, -1.0], radius: 0.38 },
        { name: 'chest', parent: 'body', head: [-0.5, 1.2, -1.0], tail: [-0.55, 1.3, -1.35], radius: 0.32 },
        { name: 'neck', parent: 'chest', head: [-0.55, 1.45, -1.35], tail: [-0.6, 1.75, -1.8], radius: 0.2 },
        { name: 'head', parent: 'neck', head: [-0.6, 1.75, -1.8], tail: [-0.62, 1.8, -2.3], radius: 0.22 },
        { name: 'tail1', parent: 'body', head: [-0.45, 1.38, 0.1], tail: [-0.45, 1.33, 0.6], radius: 0.12 },
        { name: 'tail2', parent: 'tail1', head: [-0.45, 1.33, 0.6], tail: [-0.45, 1.3, 1.15], radius: 0.12 },
        // 前腳 A（彎曲抬起，偏內側）／前腳 B（前伸，偏外側）
        { name: 'frontA1', parent: 'chest', head: [-0.5, 1.05, -1.3], tail: [-0.53, 0.8, -1.55], radius: 0.1 },
        { name: 'frontA2', parent: 'frontA1', head: [-0.53, 0.8, -1.55], tail: [-0.55, 0.55, -1.6], radius: 0.08 },
        { name: 'frontB1', parent: 'chest', head: [-0.8, 1.05, -1.3], tail: [-0.85, 0.75, -1.75], radius: 0.1 },
        { name: 'frontB2', parent: 'frontB1', head: [-0.85, 0.75, -1.75], tail: [-0.88, 0.35, -1.97], radius: 0.08 },
        // 後腳 A（往後蹬，偏內側）／後腳 B（收在身下，偏外側）
        { name: 'hindA1', parent: 'body', head: [-0.6, 1.0, -0.05], tail: [-0.6, 0.55, 0.3], radius: 0.13 },
        { name: 'hindA2', parent: 'hindA1', head: [-0.6, 0.55, 0.3], tail: [-0.6, 0.15, 0.64], radius: 0.08 },
        { name: 'hindB1', parent: 'body', head: [-0.82, 1.0, -0.1], tail: [-0.85, 0.48, -0.25], radius: 0.13 },
        { name: 'hindB2', parent: 'hindB1', head: [-0.85, 0.48, -0.25], tail: [-0.85, 0.02, -0.39], radius: 0.08 },
        // 騎士
        { name: 'riderHips', parent: 'body', head: [-0.45, 1.45, -0.66], tail: [-0.45, 1.8, -0.78], radius: 0.25 },
        { name: 'riderChest', parent: 'riderHips', head: [-0.45, 1.8, -0.78], tail: [-0.45, 2.05, -0.9], radius: 0.25 },
        { name: 'riderHead', parent: 'riderChest', head: [-0.45, 2.05, -0.9], tail: [-0.42, 2.34, -1.0], radius: 0.18 },
        { name: 'riderArm', parent: 'riderChest', head: [-0.55, 1.95, -0.9], tail: [-0.65, 2.15, -1.33], radius: 0.12 },
        { name: 'scythe', parent: 'riderChest', head: [0.1, 1.55, -0.55], tail: [0.1, 1.55, -0.55], skin: false }
    ]
};

const HORSE_LEG_BONES = ['frontA1', 'frontA2', 'frontB1', 'frontB2', 'hindA1', 'hindA2', 'hindB1', 'hindB2'];
const HORSE_BONES = new Set(['body', 'chest', 'neck', 'head', 'tail1', 'tail2', ...HORSE_LEG_BONES]);
const HORSE_UPPER = new Set(['body', 'chest', 'neck', 'head', 'tail1', 'tail2']);
const RIDER_BONES = new Set(['riderHips', 'riderChest', 'riderHead', 'riderArm']);

MONSTER_RIG.weigh = (part, index, p) => {
    if (part.name === 'FathersWatch') return { scythe: 1 };
    if (part.name === 'Teeth1') return { head: 1 };
    if (part.name === 'Magic') return p.z > 0.2 ? { tail1: 0.5, body: 0.5 } : { body: 1 };
    if (part.name === 'Death') return { allow: RIDER_BONES };
    if (part.name.startsWith('polySurface') && part.name !== 'polySurface2') return { head: 1 };
    // 馬身：只有低於腹部的頂點才受腿骨影響
    return { allow: p.y < 1.1 ? HORSE_BONES : HORSE_UPPER };
};

/** 怪物動畫。gallop / roar / idle / swing */
export function monsterPose(name, t, opts = {}) {
    const pose = { _offset: {} };
    const s = opts.phase ?? t * 8;
    if (name === 'gallop' || name === 'charge') {
        const amp = name === 'charge' ? 1.25 : 1;
        const sin = Math.sin(s);
        const sin2 = Math.sin(s + 0.9);
        // 身體前後起伏（四拍步法：前腳與後腳交錯）
        pose.body = [sin * 0.06 * amp, 0, Math.sin(s * 0.5) * 0.02];
        pose.chest = [-sin * 0.04 * amp, 0, 0];
        pose.neck = [Math.sin(s - 0.6) * 0.18 * amp, 0, 0];
        pose.head = [-Math.sin(s - 0.6) * 0.12 * amp, Math.sin(s * 0.5) * 0.05, 0];
        pose.tail1 = [Math.sin(s + 1.2) * 0.25, Math.sin(s * 0.5) * 0.2, 0];
        pose.tail2 = [Math.sin(s + 1.8) * 0.3, Math.sin(s * 0.5 + 0.5) * 0.3, 0];
        // 腿：靜止姿勢本身就是奔馳中的一格，這裡以它為中心前後擺
        pose.frontA1 = [sin * 0.45 * amp, 0, 0];
        pose.frontA2 = [Math.max(0, sin) * 0.7 * amp, 0, 0];
        pose.frontB1 = [sin2 * 0.4 * amp, 0, 0];
        pose.frontB2 = [Math.max(0, sin2) * 0.6 * amp, 0, 0];
        pose.hindA1 = [-Math.sin(s + 2.2) * 0.4 * amp, 0, 0];
        pose.hindA2 = [-Math.max(0, Math.sin(s + 2.2)) * 0.5 * amp, 0, 0];
        pose.hindB1 = [-Math.sin(s + 3.1) * 0.4 * amp, 0, 0];
        pose.hindB2 = [-Math.max(0, Math.sin(s + 3.1)) * 0.5 * amp, 0, 0];
        // 騎士：隨馬匹起伏、鐮刀在身側擺動
        pose.riderHips = [-sin * 0.08, 0, 0];
        pose.riderChest = [0.08 + Math.sin(s - 0.4) * 0.06, Math.sin(s * 0.5) * 0.08, 0];
        pose.riderHead = [-Math.sin(s - 0.4) * 0.08, 0, 0];
        pose.riderArm = [Math.sin(s) * 0.12, 0, 0];
        pose.scythe = [Math.sin(s * 0.5) * 0.25 - 0.1, 0, Math.sin(s * 0.5 + 1) * 0.1];
        pose._offset.body = [0, Math.abs(Math.sin(s)) * 0.12 * amp, 0];
    } else if (name === 'roar') {
        // 人立怒吼：前腳在空中亂踢、頭往上甩、騎士高舉鐮刀
        const k = opts.amount ?? 1;
        const kick = Math.sin(t * 14);
        pose.body = [0.55 * k, 0, 0];
        pose.chest = [0.1 * k, 0, 0];
        pose.neck = [0.35 * k, 0, 0];
        pose.head = [0.3 * k + kick * 0.05, 0, kick * 0.05];
        pose.frontA1 = [(-0.6 + kick * 0.5) * k, 0, 0];
        pose.frontA2 = [0.9 * k, 0, 0];
        pose.frontB1 = [(-0.4 - kick * 0.5) * k, 0, 0];
        pose.frontB2 = [0.8 * k, 0, 0];
        pose.hindA1 = [-0.55 * k, 0, 0];
        pose.hindA2 = [0.3 * k, 0, 0];
        pose.hindB1 = [-0.35 * k, 0, 0];
        pose.tail1 = [-0.4 * k, Math.sin(t * 6) * 0.3, 0];
        pose.tail2 = [-0.3 * k, Math.sin(t * 6 + 1) * 0.4, 0];
        pose.riderHips = [-0.45 * k, 0, 0];
        pose.riderChest = [-0.2 * k, 0, 0];
        pose.riderHead = [-0.3 * k, 0, 0];
        pose.riderArm = [-0.6 * k, 0, 0];
        pose.scythe = [-1.4 * k, 0, -0.4 * k];
    } else if (name === 'swing') {
        // 揮鐮：騎士扭身橫掃
        const k = Math.sin(THREE.MathUtils.clamp(opts.progress ?? 0, 0, 1) * Math.PI);
        pose.riderChest = [0.1, -0.6 * k, 0];
        pose.riderHead = [0, 0.3 * k, 0];
        pose.scythe = [-0.8 * k, -1.6 * k, 0.3 * k];
        pose.neck = [0.1, 0, 0];
        pose.frontA1 = [Math.sin(t * 10) * 0.2, 0, 0];
        pose.frontB1 = [-Math.sin(t * 10) * 0.2, 0, 0];
    } else {
        // idle：原地踏步、甩尾、喘氣
        const b = Math.sin(t * 2.5);
        pose.body = [b * 0.02, 0, 0];
        pose.neck = [-0.1 + b * 0.05, Math.sin(t * 0.8) * 0.15, 0];
        pose.head = [Math.sin(t * 1.7) * 0.1, 0, 0];
        pose.frontA1 = [Math.max(0, Math.sin(t * 3)) * 0.4, 0, 0];
        pose.frontA2 = [Math.max(0, Math.sin(t * 3)) * 0.5, 0, 0];
        pose.tail1 = [0, Math.sin(t * 3) * 0.35, 0];
        pose.tail2 = [0, Math.sin(t * 3 + 0.8) * 0.45, 0];
        pose.riderChest = [b * 0.04, 0, 0];
        pose.scythe = [Math.sin(t * 1.2) * 0.1, 0, 0];
    }
    return pose;
}

export { TAU };

// ═════════════════════ 太刀斬擊（上半身疊加在跑步之上） ═════════════════════
// 每招三個關鍵格：蓄力 → 命中 → 收刀；progress 0~1，命中點約在 0.25~0.3
const SLASH_KEYS = {
    // 一段：由右往左橫斬
    slash1: [
        { spine: [0.05, -0.6, 0], chest: [0, -0.4, 0], upperArmR: [-0.9, 0, -0.85], forearmR: [-0.7, 0, 0], handR: [0.4, 0, 0], upperArmL: [-0.3, 0, 0.2] },
        { spine: [0.12, 0.35, 0], chest: [0.05, 0.3, 0], upperArmR: [-1.45, 0, -0.1], forearmR: [-0.1, 0, 0], handR: [1.0, 0, 0], upperArmL: [0.15, 0, 0.2] },
        { spine: [0.12, 0.7, 0], chest: [0.05, 0.45, 0], upperArmR: [-1.15, 0, 0.45], forearmR: [-0.45, 0, 0], handR: [0.9, 0, 0], upperArmL: [0.2, 0, 0.25] }
    ],
    // 二段：反手由左往右回斬
    slash2: [
        { spine: [0.05, 0.55, 0], chest: [0, 0.35, 0], upperArmR: [-1.3, 0, 0.55], forearmR: [-1.25, 0, 0], handR: [0.6, 0, 0], upperArmL: [0.1, 0, 0.2] },
        { spine: [0.12, -0.2, 0], chest: [0.05, -0.2, 0], upperArmR: [-1.5, 0, -0.3], forearmR: [-0.15, 0, 0], handR: [1.0, 0, 0], upperArmL: [-0.2, 0, 0.2] },
        { spine: [0.1, -0.6, 0], chest: [0.05, -0.35, 0], upperArmR: [-0.95, 0, -0.95], forearmR: [-0.3, 0, 0], handR: [0.8, 0, 0], upperArmL: [-0.3, 0, 0.25] }
    ],
    // 三段：高舉過頭的終結劈砍
    slash3: [
        { spine: [-0.3, 0, 0], chest: [-0.2, 0, 0], neck: [-0.15, 0, 0], upperArmR: [-2.5, 0, -0.25], forearmR: [-0.7, 0, 0], handR: [-0.3, 0, 0], upperArmL: [-2.2, 0, 0.2], forearmL: [-0.9, 0, 0] },
        { spine: [0.5, 0, 0], chest: [0.25, 0, 0], neck: [0.1, 0, 0], upperArmR: [-1.25, 0, -0.1], forearmR: [-0.05, 0, 0], handR: [1.1, 0, 0], upperArmL: [-1.0, 0, 0.15], forearmL: [-0.4, 0, 0] },
        { spine: [0.6, 0, 0], chest: [0.3, 0, 0], neck: [0.1, 0, 0], upperArmR: [-0.6, 0, -0.1], forearmR: [-0.1, 0, 0], handR: [1.1, 0, 0], upperArmL: [-0.4, 0, 0.2], forearmL: [-0.5, 0, 0] }
    ],
    // 拔刀斬・納刀蓄力：壓低重心、身體扭轉，右手握住左腰的刀柄
    iaiReady: [
        { spine: [0.55, 0.55, 0], chest: [0.2, 0.3, 0], neck: [-0.35, -0.5, 0], head: [-0.15, -0.3, 0], upperArmR: [-0.35, 0, 0.75], forearmR: [-1.35, 0, 0], handR: [0.2, 0, 0], upperArmL: [-0.25, 0, -0.35], forearmL: [-1.1, 0, 0] },
        { spine: [0.55, 0.55, 0], chest: [0.2, 0.3, 0], neck: [-0.35, -0.5, 0], head: [-0.15, -0.3, 0], upperArmR: [-0.35, 0, 0.75], forearmR: [-1.35, 0, 0], handR: [0.2, 0, 0], upperArmL: [-0.25, 0, -0.35], forearmL: [-1.1, 0, 0] },
        { spine: [0.55, 0.55, 0], chest: [0.2, 0.3, 0], neck: [-0.35, -0.5, 0], head: [-0.15, -0.3, 0], upperArmR: [-0.35, 0, 0.75], forearmR: [-1.35, 0, 0], handR: [0.2, 0, 0], upperArmL: [-0.25, 0, -0.35], forearmL: [-1.1, 0, 0] }
    ],
    // 拔刀：一瞬間由左腰拉出、手臂向右後方完全伸直（斬完定格）
    iaiDraw: [
        { spine: [0.55, 0.55, 0], chest: [0.2, 0.3, 0], neck: [-0.35, -0.5, 0], upperArmR: [-0.35, 0, 0.75], forearmR: [-1.35, 0, 0], handR: [0.2, 0, 0], upperArmL: [-0.25, 0, -0.35], forearmL: [-1.1, 0, 0] },
        { spine: [0.4, -0.75, 0], chest: [0.15, -0.5, 0], neck: [-0.2, 0.6, 0], upperArmR: [-1.35, 0, -1.25], forearmR: [0, 0, 0], handR: [1.2, 0, 0], upperArmL: [-0.4, 0, 0.6], forearmL: [-0.6, 0, 0] },
        { spine: [0.45, -0.8, 0], chest: [0.15, -0.55, 0], neck: [-0.2, 0.65, 0], upperArmR: [-1.3, 0, -1.3], forearmR: [0, 0, 0], handR: [1.2, 0, 0], upperArmL: [-0.4, 0, 0.6], forearmL: [-0.6, 0, 0] }
    ],
    // 收刀：甩血後把刀緩緩送回鞘
    iaiSheath: [
        { spine: [0.45, -0.8, 0], chest: [0.15, -0.55, 0], upperArmR: [-1.3, 0, -1.3], forearmR: [0, 0, 0], handR: [1.2, 0, 0], upperArmL: [-0.4, 0, 0.6], forearmL: [-0.6, 0, 0] },
        { spine: [0.2, 0.2, 0], chest: [0.05, 0.2, 0], upperArmR: [-0.6, 0, 0.5], forearmR: [-1.2, 0, 0], handR: [0.3, 0, 0], upperArmL: [-0.2, 0, -0.3], forearmL: [-1.0, 0, 0] },
        { spine: [0.1, 0.1, 0], upperArmR: [-0.4, 0, 0.6], forearmR: [-1.2, 0, 0], handR: [0.2, 0, 0], upperArmL: [-0.2, 0, -0.3], forearmL: [-0.9, 0, 0] }
    ],
    // 空中旋風斬：手臂伸直、刀身水平（身體旋轉由 main.js 處理）
    airspin: [
        { spine: [0.1, 0, 0], upperArmR: [-1.1, 0, -0.55], forearmR: [-0.2, 0, 0], handR: [0.9, 0, 0], upperArmL: [-0.6, 0, 0.45] },
        { spine: [0.1, 0, 0], upperArmR: [-1.3, 0, -0.45], forearmR: [0, 0, 0], handR: [1.1, 0, 0], upperArmL: [-0.6, 0, 0.45] },
        { spine: [0.1, 0, 0], upperArmR: [-1.2, 0, -0.5], forearmR: [-0.1, 0, 0], handR: [1.0, 0, 0], upperArmL: [-0.5, 0, 0.4] }
    ]
};
const UPPER_BODY = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArmR', 'forearmR', 'handR', 'upperArmL', 'forearmL', 'handL'];

function lerp3(a = [0, 0, 0], b = [0, 0, 0], t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** 把斬擊姿勢疊到基礎姿勢的上半身（下半身維持跑步／跳躍） */
export function applySlashPose(basePose, type, progress) {
    const keys = SLASH_KEYS[type];
    if (!keys) return basePose;
    const hit = type === 'slash3' ? 0.3 : 0.25;
    let from;
    let to;
    let k;
    if (progress < hit) { from = keys[0]; to = keys[1]; k = smooth(progress, 0, hit); }
    else if (progress < 0.65) { from = keys[1]; to = keys[2]; k = smooth(progress, hit, 0.65); }
    else { from = keys[2]; to = null; k = smooth(progress, 0.65, 1); }
    const pose = { ...basePose, _offset: { ...(basePose._offset || {}) } };
    for (const bone of UPPER_BODY) {
        const a = from[bone] || (bone === 'hips' ? basePose.hips : undefined);
        if (!a && !(to && to[bone])) continue;
        const target = to ? lerp3(a, to[bone], k) : lerp3(a, basePose[bone], k);
        pose[bone] = target;
    }
    return pose;
}
