// 自動綁骨（Auto-Rig）：替沒有骨架的靜態模型，在載入時建立骨架並計算蒙皮權重
// 作法：每根骨頭視為一段「膠囊」，頂點依照到各骨段的距離取高斯權重（每點最多 4 根骨頭），
//       再把原本的 Mesh 換成共用同一副骨架的 SkinnedMesh。
import * as THREE from 'three';

const _p = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _ab = new THREE.Vector3();

function segmentDistance(p, a, b) {
    _ab.subVectors(b, a);
    const lengthSq = _ab.lengthSq();
    const t = lengthSq > 0 ? THREE.MathUtils.clamp(_a.subVectors(p, a).dot(_ab) / lengthSq, 0, 1) : 0;
    return _b.copy(a).addScaledVector(_ab, t).distanceTo(p);
}

/** 把 object 底下所有 Mesh 的幾何烘焙到 rigRoot 的座標系（之後骨頭位置就用這個座標系描述） */
export function bakeMeshes(object, rigRoot) {
    rigRoot.updateMatrixWorld(true);
    const inverse = rigRoot.matrixWorld.clone().invert();
    const parts = [];
    object.traverse((child) => {
        if (!child.isMesh) return;
        const matrix = inverse.clone().multiply(child.matrixWorld);
        const geometry = child.geometry.clone();
        geometry.applyMatrix4(matrix);
        parts.push({ name: child.name, geometry, material: child.material, castShadow: child.castShadow });
    });
    return parts;
}

/** 取得每個頂點在 baseColor 貼圖上的亮度（0~255），用來辨識頭髮等部位 */
export function sampleTextureBrightness(geometry, texture, size = 256) {
    const image = texture?.image;
    const uv = geometry.attributes.uv;
    if (!image || !uv) return null;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, size, size);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    const flipY = texture.flipY !== false;
    const out = new Uint8Array(uv.count);
    for (let i = 0; i < uv.count; i++) {
        const u = ((uv.getX(i) % 1) + 1) % 1;
        let v = ((uv.getY(i) % 1) + 1) % 1;
        if (flipY) v = 1 - v;
        const x = Math.min(size - 1, Math.floor(u * size));
        const y = Math.min(size - 1, Math.floor(v * size));
        const o = (y * size + x) * 4;
        out[i] = (pixels[o] + pixels[o + 1] + pixels[o + 2]) / 3;
    }
    return out;
}

/**
 * spec.bones: [{ name, parent, head:[x,y,z], tail:[x,y,z], radius, skin:true }]
 * spec.weigh(part, vertexIndex, position, info) → 可回傳：
 *     - { boneName: weight, ... }：直接指定權重（例如武器全部綁在手上）
 *     - { allow: Set(boneNames), bias: { boneName: 分數加減 } }：限制可影響此頂點的骨頭，並平滑地偏好／排斥某些骨頭
 *     - null：使用全部骨頭
 */

function skinBoneTable(spec) {
    const skinBones = spec.bones
        .map((def, index) => ({
            def,
            index,
            head: new THREE.Vector3(...def.head),
            tail: new THREE.Vector3(...(def.tail || def.head)),
            radius: def.radius || 0.1
        }))
        .filter((entry) => entry.def.skin !== false);
    const indexByName = new Map(spec.bones.map((def, index) => [def.name, index]));
    return { skinBones, indexByName };
}

/**
 * 計算單一部件的蒙皮權重並建立 SkinnedMesh。
 * part.weighPositions：用來算權重的「原始位置」（服裝外殼用身體原本的位置，才會跟身體一起動）
 * part.info.fixed / fixedFn：服裝配件指定的固定權重
 */
function skinPart(part, spec, skinBones, indexByName) {
    const scores = new Float32Array(skinBones.length);
    const geometry = part.geometry;
    const position = geometry.attributes.position;
    const count = position.count;
    const skinIndex = new Uint16Array(count * 4);
    const skinWeight = new Float32Array(count * 4);
    const info = part.info || {};
    const source = part.weighPositions;
    for (let i = 0; i < count; i++) {
        if (source) _p.fromArray(source, i * 3);
        else _p.fromBufferAttribute(position, i);
        let rule = info.fixedPerVertex?.[i] || info.fixed || (info.fixedFn ? info.fixedFn(_p) : null);
        if (!rule) rule = spec.weigh ? spec.weigh(part, i, _p, source ? {} : info) : null;
        let pairs;
        if (rule && !rule.allow) {
            pairs = Object.entries(rule).filter(([, w]) => w > 0).map(([name, weight]) => [indexByName.get(name), weight]);
        } else {
            const allow = rule?.allow;
            const bias = rule?.bias;
            let best = -Infinity;
            for (let k = 0; k < skinBones.length; k++) {
                const entry = skinBones[k];
                if (allow && !allow.has(entry.def.name)) {
                    scores[k] = -Infinity;
                    continue;
                }
                const d = segmentDistance(_p, entry.head, entry.tail) / entry.radius;
                scores[k] = -d * d + (bias?.[entry.def.name] ?? 0);
                if (scores[k] > best) best = scores[k];
            }
            pairs = [];
            for (let k = 0; k < skinBones.length; k++) {
                if (scores[k] === -Infinity) continue;
                const w = Math.exp(scores[k] - best);
                if (w > 0.02) pairs.push([skinBones[k].index, w]);
            }
            pairs.sort((x, y) => y[1] - x[1]);
            pairs = pairs.slice(0, 4);
        }
        const total = pairs.reduce((sum, pair) => sum + pair[1], 0) || 1;
        pairs.forEach(([boneIndex, weight], slot) => {
            skinIndex[i * 4 + slot] = boneIndex;
            skinWeight[i * 4 + slot] = weight / total;
        });
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    const mesh = new THREE.SkinnedMesh(geometry, part.material);
    mesh.name = part.name;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    return mesh;
}

/** 之後再加上去的部件（換裝）：共用同一副骨架；綁定矩陣與原本身體相同 */
export function skinExtraParts(rig, parts, spec) {
    const { skinBones, indexByName } = skinBoneTable(spec);
    const bindMatrix = rig.meshes[0]?.bindMatrix;
    const out = [];
    for (const part of parts) {
        const mesh = skinPart(part, spec, skinBones, indexByName);
        rig.group.add(mesh);
        mesh.bind(rig.skeleton, bindMatrix ? bindMatrix.clone() : undefined);
        out.push(mesh);
    }
    return out;
}

export function buildRig(parts, spec) {
    const byName = new Map(spec.bones.map((bone) => [bone.name, bone]));
    const bones = {};
    const boneList = [];
    for (const def of spec.bones) {
        const bone = new THREE.Bone();
        bone.name = def.name;
        const parentDef = def.parent ? byName.get(def.parent) : null;
        const parentHead = parentDef ? parentDef.head : [0, 0, 0];
        bone.position.set(def.head[0] - parentHead[0], def.head[1] - parentHead[1], def.head[2] - parentHead[2]);
        if (def.parent) bones[def.parent].add(bone);
        bones[def.name] = bone;
        boneList.push(bone);
    }
    const rootBone = boneList[0];
    const skeleton = new THREE.Skeleton(boneList);
    const group = new THREE.Group();
    group.add(rootBone);

    const { skinBones, indexByName } = skinBoneTable(spec);

    const meshes = [];
    for (const part of parts) {
        spec.prepare?.(part);
        const mesh = skinPart(part, spec, skinBones, indexByName);
        group.add(mesh);
        meshes.push(mesh);
    }
    group.updateMatrixWorld(true);
    for (const mesh of meshes) mesh.bind(skeleton);
    return { group, bones, skeleton, meshes };
}

// ───────────── 程序化動畫播放器 ─────────────
// pose：{ boneName: [rx, ry, rz] } 相對於靜止姿勢的旋轉（弧度）；另可帶 _offset: { boneName: [x,y,z] }
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export class RigAnimator {
    constructor(rig) {
        this.rig = rig;
        this.rest = {};
        for (const [name, bone] of Object.entries(rig.bones)) {
            this.rest[name] = { position: bone.position.clone(), quaternion: bone.quaternion.clone() };
        }
        this.time = 0;
    }

    /** blend：0~1，越大越快貼近目標姿勢 */
    apply(pose, blend = 1) {
        for (const [name, bone] of Object.entries(this.rig.bones)) {
            const rest = this.rest[name];
            const r = pose[name];
            if (r) _q.setFromEuler(_e.set(r[0], r[1], r[2], 'XYZ')).premultiply(rest.quaternion);
            else _q.copy(rest.quaternion);
            bone.quaternion.slerp(_q, blend);
            const offset = pose._offset?.[name];
            const tx = rest.position.x + (offset ? offset[0] : 0);
            const ty = rest.position.y + (offset ? offset[1] : 0);
            const tz = rest.position.z + (offset ? offset[2] : 0);
            bone.position.x += (tx - bone.position.x) * blend;
            bone.position.y += (ty - bone.position.y) * blend;
            bone.position.z += (tz - bone.position.z) * blend;
        }
    }
}
