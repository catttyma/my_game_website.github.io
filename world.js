import * as THREE from 'three';
import {
    LANE_SPACING,
    TRAIN_ROOF_HEIGHT,
    RUN_SPEED,
    MAX_RUN_SPEED,
    RUN_ACCELERATION,
    SPAWN_LOOKAHEAD,
    DESPAWN_BEHIND,
    DIFFICULTY_RAMP_DISTANCE,
    TRAIN_ACTIVATION_DISTANCE,
    TRAIN_SWEEP_RESERVE,
    JETPACK_TAKEOFF_DURATION,
    JETPACK_LANDING_DURATION,
    JETPACK_FLIGHT_HEIGHT
} from './config.js';
import { savedData } from './storage.js';
import { scene, applyHorizonCurve, sharedGeometries, sharedMaterials } from './scene.js';
import { playerRoot, setAction, playJetpackLanding, actions, activeAction } from './player.js';
import { spawnParticle, spawnBurst } from './particles.js';

export let worldEntities = [];

// 外部掛勾：由 main.js 設定（在每段空檔生成小怪）
let enemySpawner = null;
export function setEnemySpawner(fn) {
    enemySpawner = fn;
}

/** 把某個障礙物／列車用「撞飛」動畫移除（鬼神化、斬鐵技能用） */
export function smashEntity(entity, direction = Math.random() < 0.5 ? -1 : 1) {
    if (!entity || entity.knocked) return;
    knockAway(entity, direction);
}

/** Boss 登場：清除前方 minAhead 公尺以外的所有物件，讓出戰場 */
export function clearAhead(state, minAhead) {
    const removed = new Set();
    for (const entity of worldEntities) {
        const target = entity.anchor || entity;
        if (target.worldDistance - state.distanceTravelled > minAhead) removed.add(entity);
    }
    for (const entity of worldEntities) {
        if (entity.anchor && removed.has(entity.anchor)) removed.add(entity);
    }
    for (const entity of removed) removeWorldEntity(entity);
    worldEntities = worldEntities.filter((entity) => !removed.has(entity));
}

function addWorldEntity(entity) {
    if (entity.length === undefined) entity.length = 0;
    scene.add(entity.mesh);
    worldEntities.push(entity);
    return entity;
}

function removeWorldEntity(entity) {
    scene.remove(entity.mesh);
    if (entity.kind === 'obstacle') {
        entity.mesh.traverse(child => {
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
                    if (!material.userData?.shared) material.dispose();
                }
            }
        });
    } else if (entity.kind === 'grind') {
        entity.mesh.traverse(child => {
            if (child.userData.disposable) child.geometry.dispose();
        });
    }
}

export function clearWorldEntities() {
    for (const entity of worldEntities) removeWorldEntity(entity);
    worldEntities = [];
}

function createObstacle(type, lane, worldDistance) {
    const obstacle = new THREE.Group();
    const { metal, stripeRed, stripeHazard, duckSign, redLamp, orangeLamp, concrete } = sharedMaterials.obstacles;
    const part = (geometry, material, x, y, z = 0, rotZ = 0) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.rotation.z = rotZ;
        obstacle.add(mesh);
        return mesh;
    };

    if (type === 'low') {
        // 紅白條紋施工路障（需跳過）
        part(new THREE.BoxGeometry(2.05, 0.34, 0.1), stripeRed, 0, 0.6);
        part(new THREE.BoxGeometry(2.05, 0.18, 0.1), stripeRed, 0, 0.24);
        for (const x of [-0.85, 0.85]) {
            for (const z of [-0.22, 0.22]) {
                const leg = part(new THREE.BoxGeometry(0.07, 0.82, 0.07), metal, x, 0.4, z);
                leg.rotation.x = z > 0 ? -0.28 : 0.28;
            }
            part(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 10), orangeLamp, x, 0.82, 0);
        }
    } else if (type === 'overhead') {
        // 高架條紋橫桿（需滑過）
        for (const postX of [-1.12, 1.12]) {
            part(new THREE.BoxGeometry(0.16, 2.05, 0.2), metal, postX, 1.025);
            part(new THREE.BoxGeometry(0.4, 0.08, 0.5), metal, postX, 0.04);
        }
        part(new THREE.BoxGeometry(2.45, 0.38, 0.22), stripeRed, 0, 1.8);
        for (const x of [-0.9, 0.9]) part(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 10), orangeLamp, x, 2.05);
    } else if (type === 'sign') {
        // 黃色「請蹲下」箭頭指示牌（需滑過）
        for (const postX of [-1.02, 1.02]) {
            part(new THREE.BoxGeometry(0.13, 2.25, 0.16), metal, postX, 1.125);
        }
        part(new THREE.BoxGeometry(2.15, 0.5, 0.12), duckSign, 0, 1.68);
        part(new THREE.BoxGeometry(2.2, 0.06, 0.16), metal, 0, 1.95);
    } else if (type === 'arch') {
        // 警示門架＋紅燈（需滑過）
        for (const postX of [-1.08, 1.08]) {
            part(new THREE.BoxGeometry(0.14, 2.35, 0.18), stripeHazard, postX, 1.175);
        }
        part(new THREE.BoxGeometry(2.42, 0.2, 0.2), metal, 0, 2.2);
        part(new THREE.BoxGeometry(1.7, 0.42, 0.18), stripeHazard, 0, 1.87);
        for (const x of [-0.55, 0.55]) part(new THREE.SphereGeometry(0.1, 10, 8), redLamp, x, 2.38);
    } else {
        // 軌道終端車擋（無法通過，需換道）
        part(new THREE.BoxGeometry(2.2, 1.0, 1.2), concrete, 0, 0.5);
        part(new THREE.BoxGeometry(2.22, 0.8, 0.9), stripeHazard, 0, 1.4, 0.12);
        part(new THREE.BoxGeometry(2.0, 0.22, 0.3), metal, 0, 1.15, 0.65);
        for (const x of [-0.7, 0.7]) {
            part(new THREE.CylinderGeometry(0.17, 0.17, 0.18, 12), metal, x, 1.15, 0.85).rotation.x = Math.PI / 2;
            part(new THREE.SphereGeometry(0.13, 12, 8), redLamp, x, 1.95, 0.2);
        }
    }

    obstacle.traverse(child => {
        if (child.isMesh) child.castShadow = true;
    });
    obstacle.position.set((lane - 1) * LANE_SPACING, 0, -worldDistance);
    return addWorldEntity({
        mesh: obstacle,
        kind: 'obstacle',
        type,
        lane,
        worldDistance,
        length: 1.2,
        nearMissed: false
    });
}

function createTrain(lane, worldDistance, moving, hasRamp, speed = moving ? 5 + Math.random() * 3 : 0) {
    const trainLength = 14;
    const trainWidth = 2.2;
    const overlapsAnotherTrain = worldEntities.some((entity) => {
        if (entity.kind !== 'train') return false;
        const longitudinalGap = Math.abs(entity.worldDistance - worldDistance);
        const lateralGap = Math.abs((entity.lane - lane) * LANE_SPACING);
        return longitudinalGap < (entity.length + trainLength) / 2 && lateralGap < trainWidth;
    });
    if (overlapsAnotherTrain) return null;

    const train = new THREE.Group();
    const livery = sharedMaterials.trainLiveries[Math.floor(Math.random() * sharedMaterials.trainLiveries.length)];
    const body = new THREE.Mesh(sharedGeometries.trainBody, livery);
    body.position.y = 1.45;
    body.castShadow = true;
    body.receiveShadow = true;
    train.add(body);

    const roof = new THREE.Mesh(sharedGeometries.trainRoof, sharedMaterials.trains[1]);
    roof.position.y = 2.75;
    roof.castShadow = true;
    roof.receiveShadow = true;
    train.add(roof);

    if (hasRamp) {
        const ramp = new THREE.Group();
        const slope = Math.atan2(2.64, 6);
        const rampSurface = new THREE.Mesh(sharedGeometries.trainRamp, sharedMaterials.trainRamp);
        rampSurface.position.y = 1;
        rampSurface.rotation.x = slope;
        rampSurface.castShadow = true;
        ramp.add(rampSurface);
        for (const side of [-1, 1]) {
            const rail = new THREE.Mesh(sharedGeometries.trainRampRail, sharedMaterials.obstacles.stripeHazard);
            rail.position.set(side * 1.03, 1.08, 0);
            rail.rotation.x = slope;
            ramp.add(rail);
        }
        ramp.position.set(0, 0, 10);
        train.add(ramp);
    }

    for (const z of [-5.2, 5.2]) {
        for (const side of [-1, 1]) {
            const wheel = new THREE.Mesh(sharedGeometries.trainWheel, sharedMaterials.trainWheel);
            wheel.rotation.z = Math.PI / 2;
            wheel.position.set(side * 1.0, 0.22, z);
            train.add(wheel);
        }
    }
    const coupler = new THREE.Mesh(sharedGeometries.trainCoupler, sharedMaterials.trainWheel);
    coupler.position.set(0, 0.55, 7.15);
    train.add(coupler);

    train.position.set((lane - 1) * LANE_SPACING, 0, -worldDistance);
    const entity = addWorldEntity({
        mesh: train,
        kind: 'train',
        lane,
        worldDistance,
        length: trainLength,
        moving,
        speed,
        hasRamp,
        nearMissed: false
    });

    for (let zOffset = -5; zOffset <= 5; zOffset += 2.5) {
        createCoin(lane, worldDistance - zOffset, TRAIN_ROOF_HEIGHT + 0.28, entity, -zOffset);
    }
    if (hasRamp) {
        for (let step = 0; step < 4; step++) {
            createCoin(
                lane,
                worldDistance - 11.8 + step * 1.5,
                0.35 + step * 0.65,
                entity,
                -11.8 + step * 1.5
            );
        }
    }
    return entity;
}

function createCoin(lane, worldDistance, height = 1.12, anchor = null, anchorOffset = 0) {
    const coin = new THREE.Mesh(sharedGeometries.coin, sharedMaterials.coin);
    coin.position.set((lane - 1) * LANE_SPACING, height, -worldDistance);
    return addWorldEntity({
        mesh: coin,
        kind: 'coin',
        lane,
        worldDistance,
        height,
        anchor,
        anchorOffset,
        phase: Math.random() * Math.PI * 2
    });
}

function createCoinLine(lane, startDistance, count = 8, spacing = 2.1, height = 1.12) {
    for (let i = 0; i < count; i++) {
        createCoin(lane, startDistance + i * spacing, height);
    }
}

export function createJetpackCoinPath(startDistance, coinCount) {
    const paths = [
        Array.from({ length: coinCount }, (_, index) => ({
            lane: 1,
            height: 9.4 + Math.sin(index / Math.max(coinCount - 1, 1) * Math.PI * 2) * 0.35
        })),
        Array.from({ length: coinCount }, (_, index) => ({
            lane: Math.min(2, Math.floor(index / coinCount * 3)),
            height: 9.4 + Math.sin(index / Math.max(coinCount - 1, 1) * Math.PI * 4) * 0.25
        })),
        Array.from({ length: coinCount }, (_, index) => ({
            lane: [0, 1, 2, 1][Math.floor(index / Math.max(1, Math.ceil(coinCount / 12))) % 4],
            height: 9.15 + (index % 4) * 0.16
        }))
    ];
    const path = paths[Math.floor(Math.random() * paths.length)];
    for (const [index, coin] of path.entries()) {
        createCoin(coin.lane, startDistance + index * 2.8, coin.height);
    }
}

// ───────────────────────── 道具造型 ─────────────────────────
// 每種道具都有自己的小模型＋底部發光圈，遠遠就能認出是什麼
let powerupAssets = null;
function getPowerupAssets() {
    if (powerupAssets) return powerupAssets;
    const mat = (color, extra = {}) => {
        const material = applyHorizonCurve(new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.25, ...extra }));
        material.userData.shared = true;
        return material;
    };
    const glow = (color) => {
        const material = applyHorizonCurve(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        material.userData.shared = true;
        return material;
    };
    powerupAssets = {
        orange: mat(0xff7a1a), orangeGlow: mat(0xffb347, { emissive: 0xff5a00, emissiveIntensity: 1.2 }),
        steel: mat(0xc9d3da, { metalness: 0.8, roughness: 0.25 }), dark: mat(0x2b2f36),
        teal: mat(0x2fd6a8), white: mat(0xf4f6f8),
        wing: mat(0xffffff, { emissive: 0x9ff7ff, emissiveIntensity: 0.6, side: THREE.DoubleSide }),
        purple: mat(0x8f5bff, { metalness: 0.5 }),
        gold: mat(0xffd23f, { metalness: 0.8, roughness: 0.25, emissive: 0x6a4a00, emissiveIntensity: 0.4 }),
        red: mat(0xe8321f), blue: mat(0x2f8bff), yellow: mat(0xffd93b),
        rings: { jetpack: glow(0xff8a3a), shoes: glow(0x3bffcc), board: glow(0xb381ff), magnet: glow(0xff4b6e), surfboard: glow(0x35b9ff) },
        ringGeometry: new THREE.RingGeometry(0.42, 0.62, 32),
        box: new THREE.BoxGeometry(1, 1, 1),
        cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
        cone: new THREE.ConeGeometry(1, 1, 12),
        sphere: new THREE.SphereGeometry(1, 16, 12),
        halfTorus: new THREE.TorusGeometry(0.28, 0.1, 10, 24, Math.PI),
        star: (() => {
            const shape = new THREE.Shape();
            for (let i = 0; i < 10; i++) {
                const r = i % 2 ? 0.09 : 0.2;
                const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
                if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            return new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
        })()
    };
    return powerupAssets;
}

function addPart(group, geometry, material, [x, y, z], [sx, sy, sz], [rx = 0, ry = 0, rz = 0] = []) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
}

function buildPowerupModel(type) {
    const a = getPowerupAssets();
    const model = new THREE.Group();
    if (type === 'jetpack') {
        // 噴射背包：黑色背架＋兩支橘色燃料罐＋發光噴焰
        addPart(model, a.box, a.dark, [0, 0, 0], [0.5, 0.55, 0.22]);
        for (const x of [-0.17, 0.17]) {
            addPart(model, a.cyl, a.orange, [x, 0.02, 0.12], [0.11, 0.62, 0.11]);
            addPart(model, a.sphere, a.orange, [x, 0.33, 0.12], [0.11, 0.08, 0.11]);
            addPart(model, a.cone, a.orangeGlow, [x, -0.42, 0.12], [0.09, 0.26, 0.09], [Math.PI, 0, 0]);
        }
        addPart(model, a.box, a.steel, [0, 0.1, -0.12], [0.36, 0.05, 0.05]);
    } else if (type === 'shoes') {
        // 彈跳鞋：白色鞋底＋青綠鞋身＋發光小翅膀
        addPart(model, a.box, a.white, [0, -0.2, 0], [0.32, 0.08, 0.62]);
        addPart(model, a.box, a.teal, [0, -0.04, -0.06], [0.3, 0.26, 0.42]);
        addPart(model, a.sphere, a.teal, [0, -0.06, 0.18], [0.15, 0.13, 0.17]);
        addPart(model, a.box, a.white, [0, 0.12, -0.18], [0.26, 0.12, 0.16]);
        for (const side of [-1, 1]) {
            addPart(model, a.box, a.wing, [side * 0.26, 0.08, -0.12], [0.03, 0.2, 0.34], [0.35, 0, side * 0.6]);
        }
    } else if (type === 'board') {
        // 免死盾牌：紫色圓盾＋金邊＋金星徽章
        addPart(model, a.cyl, a.gold, [0, 0, -0.02], [0.47, 0.06, 0.55], [Math.PI / 2, 0, 0]);
        addPart(model, a.cyl, a.purple, [0, 0, 0], [0.42, 0.08, 0.5], [Math.PI / 2, 0, 0]);
        addPart(model, a.star, a.gold, [0, -0.02, 0.03], [1, 1, 1]);
    } else if (type === 'magnet') {
        // 磁鐵：紅色 U 形＋銀色磁極
        addPart(model, a.halfTorus, a.red, [0, 0.05, 0], [1, 1, 1.4]);
        for (const x of [-0.28, 0.28]) {
            addPart(model, a.box, a.red, [x, -0.12, 0], [0.2, 0.3, 0.28]);
            addPart(model, a.box, a.steel, [x, -0.32, 0], [0.2, 0.12, 0.28]);
        }
    } else {
        // 衝浪滑板：藍色板身＋黃色中線＋白色尾鰭
        addPart(model, a.sphere, a.blue, [0, 0, 0], [0.24, 0.05, 0.62], [0, 0, 0.6]);
        addPart(model, a.box, a.yellow, [0, 0, 0.01], [0.06, 0.07, 1.0], [0, 0, 0.6]);
        addPart(model, a.cone, a.white, [0, -0.08, -0.4], [0.05, 0.14, 0.12], [Math.PI, 0, 0.6]);
    }
    model.rotation.x = -0.15;
    return model;
}

function createPowerup(type, lane, worldDistance) {
    const a = getPowerupAssets();
    const group = new THREE.Group();
    const model = buildPowerupModel(type);
    group.add(model);
    const ring = new THREE.Mesh(a.ringGeometry, a.rings[type]);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.25;
    group.add(ring);
    const halo = new THREE.Mesh(a.ringGeometry, a.rings[type]);
    halo.scale.setScalar(1.25);
    halo.position.z = -0.25;
    group.add(halo);
    group.position.set((lane - 1) * LANE_SPACING, 1.35, -worldDistance);
    return addWorldEntity({ mesh: group, kind: 'powerup', type, lane, worldDistance, phase: Math.random() * 6, model, ring, halo });
}

// ───────────────────────── 神秘盲盒 ─────────────────────────
let mysteryAssets = null;
function getMysteryAssets() {
    if (mysteryAssets) return mysteryAssets;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 128, 128);
    gradient.addColorStop(0, '#8f5bff');
    gradient.addColorStop(1, '#ff5fb1');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, 116, 116);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 86px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#3a0a5a';
    ctx.shadowBlur = 10;
    ctx.fillText('?', 64, 70);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const boxMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({
        map: texture,
        emissive: 0x7a33d6,
        emissiveIntensity: 0.5,
        roughness: 0.35,
        metalness: 0.15
    }));
    const ringMaterial = applyHorizonCurve(new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.8 }));
    boxMaterial.userData.shared = true;
    ringMaterial.userData.shared = true;
    mysteryAssets = {
        boxMaterial,
        ringMaterial,
        boxGeometry: new THREE.BoxGeometry(0.86, 0.86, 0.86),
        ringGeometry: new THREE.TorusGeometry(0.78, 0.05, 8, 36)
    };
    return mysteryAssets;
}

function createMysteryBox(lane, worldDistance) {
    const assets = getMysteryAssets();
    const group = new THREE.Group();
    const box = new THREE.Mesh(assets.boxGeometry, assets.boxMaterial);
    box.castShadow = true;
    group.add(box);
    const ring = new THREE.Mesh(assets.ringGeometry, assets.ringMaterial);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    group.position.set((lane - 1) * LANE_SPACING, 1.3, -worldDistance);
    return addWorldEntity({ mesh: group, kind: 'mystery', lane, worldDistance, phase: Math.random() * 6, box, ring });
}

// ───────────────────────── 滑軌（Grind Rail）與加速板 ─────────────────────────
const GRIND_HEIGHT = 1.0;
const GRIND_RAMP = 3;
let grindAssets = null;
function getGrindAssets() {
    if (grindAssets) return grindAssets;
    const pipe = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xdfe6ea, metalness: 0.9, roughness: 0.18 }));
    const post = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xff4f3a, roughness: 0.5 }));
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1b1b1b';
    ctx.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 3; i++) {
        const y = 30 + i * 75;
        ctx.fillStyle = i === 1 ? '#ffe14d' : '#ff9a1f';
        ctx.beginPath();
        ctx.moveTo(14, y + 50);
        ctx.lineTo(64, y);
        ctx.lineTo(114, y + 50);
        ctx.lineTo(90, y + 50);
        ctx.lineTo(64, y + 26);
        ctx.lineTo(38, y + 50);
        ctx.fill();
    }
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 120, 248);
    const padTexture = new THREE.CanvasTexture(canvas);
    padTexture.colorSpace = THREE.SRGBColorSpace;
    const pad = applyHorizonCurve(new THREE.MeshStandardMaterial({
        map: padTexture,
        emissive: 0xffffff,
        emissiveMap: padTexture,
        emissiveIntensity: 0.8
    }));
    for (const material of [pipe, post, pad]) material.userData.shared = true;
    grindAssets = {
        pipe,
        post,
        pad,
        postGeometry: new THREE.BoxGeometry(0.14, GRIND_HEIGHT, 0.14),
        footGeometry: new THREE.BoxGeometry(0.5, 0.06, 0.4),
        padGeometry: new THREE.PlaneGeometry(1.9, 3.2)
    };
    return grindAssets;
}

function createGrindRail(lane, startDistance, length) {
    const assets = getGrindAssets();
    const group = new THREE.Group();
    // 主管：從 startDistance 延伸 length 公尺（-Z 為前方）
    const mainLength = length - GRIND_RAMP;
    const main = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, mainLength, 10, 8), assets.pipe);
    main.rotation.x = Math.PI / 2;
    main.position.set(0, GRIND_HEIGHT, -(GRIND_RAMP + mainLength / 2));
    main.castShadow = true;
    main.userData.disposable = true;
    group.add(main);
    // 起點斜坡管（從地面爬升）
    const rampLength = Math.hypot(GRIND_RAMP, GRIND_HEIGHT);
    const ramp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, rampLength, 10, 2), assets.pipe);
    ramp.rotation.x = Math.PI / 2 - Math.atan2(GRIND_HEIGHT, GRIND_RAMP);
    ramp.position.set(0, GRIND_HEIGHT / 2, -GRIND_RAMP / 2);
    ramp.userData.disposable = true;
    group.add(ramp);
    for (let z = GRIND_RAMP; z <= length; z += 3.2) {
        const post = new THREE.Mesh(assets.postGeometry, assets.post);
        post.position.set(0, GRIND_HEIGHT / 2, -z);
        group.add(post);
        const foot = new THREE.Mesh(assets.footGeometry, assets.post);
        foot.position.set(0, 0.03, -z);
        group.add(foot);
    }
    const center = startDistance + length / 2;
    // 子物件改以中心為原點（world loop 每幀會把 mesh.z 設為 -worldDistance）
    for (const child of group.children) child.position.z += length / 2;
    group.position.set((lane - 1) * LANE_SPACING, 0, -center);
    const entity = addWorldEntity({ mesh: group, kind: 'grind', lane, worldDistance: center, length, startOffset: length / 2 });
    return entity;
}

function createBoostPad(lane, worldDistance) {
    const assets = getGrindAssets();
    const pad = new THREE.Mesh(assets.padGeometry, assets.pad);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set((lane - 1) * LANE_SPACING, 0.04, -worldDistance);
    return addWorldEntity({ mesh: pad, kind: 'boostpad', lane, worldDistance, length: 3.2 });
}

// ───────────────────────── 程序化關卡生成 ─────────────────────────
const PASSABLE_TYPES = ['low', 'low', 'overhead', 'sign', 'arch'];
// 高架障礙物的最高點（腳底超過這個高度就能從上方越過）
const ROOF_HANDOFF = 1.2;
const OVERHEAD_TOP = { overhead: 2.12, sign: 2.0, arch: 2.45 };
const POWERUP_TYPES = ['jetpack', 'shoes', 'board', 'magnet', 'surfboard'];

const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = list => list[Math.floor(Math.random() * list.length)];
const shuffle = list => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
};

function difficultyAt(distance) {
    return THREE.MathUtils.clamp((distance - 60) / DIFFICULTY_RAMP_DISTANCE, 0, 1);
}

function expectedSpeedAt(distance) {
    return Math.min(MAX_RUN_SPEED, Math.sqrt(RUN_SPEED * RUN_SPEED + 2 * RUN_ACCELERATION * distance));
}

function pickWeighted(options) {
    const total = options.reduce((sum, [, weight]) => sum + Math.max(0, weight), 0);
    let roll = Math.random() * total;
    for (const [value, weight] of options) {
        roll -= Math.max(0, weight);
        if (roll <= 0) return value;
    }
    return options[0][0];
}

function passableType() {
    return pick(PASSABLE_TYPES);
}

function anyObstacleType(difficulty) {
    return Math.random() < 0.22 + difficulty * 0.33 ? 'block' : passableType();
}

function laneIsFree(state, lane, from, to) {
    return !state.rowHistory.some(row => row.lanes.has(lane) && row.end > from && row.start < to);
}

function addCoinArc(lane, centerDistance) {
    for (let i = -2; i <= 2; i++) {
        const height = 1.05 + 1.45 * Math.cos((i / 2.6) * Math.PI / 2);
        createCoin(lane, centerDistance + i * 1.9, height);
    }
}

export function resetWorldGenerator(state) {
    state.spawnCursor = 46;
    state.rowHistory = [];
    state.lastOpenLane = 1;
    state.rowsSpawned = 0;
}

function spawnRow(state) {
    const at = state.spawnCursor;
    const difficulty = difficultyAt(at);
    const speed = expectedSpeedAt(at);
    const reactionDistance = speed * THREE.MathUtils.lerp(1.05, 0.72, difficulty);
    const occupied = new Set();
    let length = 1.2;
    let safeLanes = [0, 1, 2];
    const lowObstacles = [];

    const rowType = state.rowsSpawned < 2 ? pick(['single', 'train']) : pickWeighted([
        ['single', 1.0 - difficulty * 0.8],
        ['double', 0.35 + difficulty * 0.55],
        ['triple', Math.max(0, difficulty - 0.18) * 1.3],
        ['train', 0.55],
        ['trainWall', Math.max(0, difficulty - 0.08) * 0.95],
        ['zigzag', Math.max(0, difficulty - 0.28) * 1.15],
        ['combo', Math.max(0, difficulty - 0.45) * 1.05]
    ]);

    const placeObstacle = (type, lane, distance) => {
        createObstacle(type, lane, distance);
        occupied.add(lane);
        if (type === 'low') lowObstacles.push({ lane, distance });
    };

    if (rowType === 'single') {
        const lane = randInt(0, 2);
        placeObstacle(anyObstacleType(difficulty), lane, at);
        safeLanes = [0, 1, 2].filter(l => l !== lane);
    } else if (rowType === 'double') {
        // 高難度時強迫玩家換道
        let open = randInt(0, 2);
        if (Math.random() < 0.3 + difficulty * 0.5 && open === state.lastOpenLane) open = (open + randInt(1, 2)) % 3;
        for (const lane of [0, 1, 2]) {
            if (lane !== open) placeObstacle(anyObstacleType(difficulty), lane, at);
        }
        safeLanes = [open];
    } else if (rowType === 'triple') {
        const maxBlocks = difficulty > 0.7 ? 2 : 1;
        const lanes = shuffle([0, 1, 2]);
        const blocks = Math.random() < 0.35 + difficulty * 0.4 ? randInt(1, maxBlocks) : 0;
        safeLanes = [];
        lanes.forEach((lane, index) => {
            const type = index < blocks ? 'block' : passableType();
            placeObstacle(type, lane, at);
            if (type !== 'block') safeLanes.push(lane);
        });
    } else if (rowType === 'train') {
        const lane = randInt(0, 2);
        const canMove = laneIsFree(state, lane, at - TRAIN_SWEEP_RESERVE, at);
        const moving = canMove && Math.random() < 0.25 + difficulty * 0.35;
        const hasRamp = !moving && Math.random() < 0.6;
        const front = at + (hasRamp ? 6 : 0);
        createTrain(lane, front + 7, moving, hasRamp, moving ? 5 + Math.random() * (3 + difficulty * 3) : 0);
        occupied.add(lane);
        length = (hasRamp ? 6 : 0) + 14;
        safeLanes = [0, 1, 2].filter(l => l !== lane);
        if (difficulty > 0.3 && Math.random() < 0.55) {
            const other = pick(safeLanes);
            placeObstacle(Math.random() < 0.6 ? passableType() : 'block', other, at + 4);
            if (Math.random() < 0.5) safeLanes = safeLanes.filter(l => l !== other);
        }
    } else if (rowType === 'trainWall') {
        const open = randInt(0, 2);
        const trainLanes = [0, 1, 2].filter(l => l !== open);
        const moving = Math.random() < difficulty * 0.35 &&
            trainLanes.every(lane => laneIsFree(state, lane, at - TRAIN_SWEEP_RESERVE, at));
        const speedValue = moving ? 5 + Math.random() * 3 : 0;
        const rampLane = !moving && Math.random() < 0.55 ? pick(trainLanes) : -1;
        for (const lane of trainLanes) {
            const hasRamp = lane === rampLane;
            createTrain(lane, at + (hasRamp ? 6 : 0) + 7 + (hasRamp ? 0 : randInt(0, 3)), moving, hasRamp, speedValue);
            occupied.add(lane);
        }
        length = 6 + 14 + 3;
        safeLanes = [open];
        if (difficulty > 0.5 && Math.random() < 0.65) {
            placeObstacle(passableType(), open, at + randInt(3, 9));
        }
    } else if (rowType === 'zigzag') {
        // 連續雙車道封鎖，開放車道左右遊走
        const steps = difficulty > 0.72 ? 4 : 3;
        const spacing = Math.max(11, speed * THREE.MathUtils.lerp(0.8, 0.56, difficulty));
        let open = randInt(0, 2);
        for (let step = 0; step < steps; step++) {
            const distance = at + step * spacing;
            for (const lane of [0, 1, 2]) {
                if (lane === open) continue;
                const hardWall = difficulty > 0.6 && Math.random() < 0.5;
                placeObstacle(hardWall || Math.random() < 0.5 ? 'block' : passableType(), lane, distance);
            }
            if (step < steps - 1) {
                createCoinLine(open, distance + 2.5, Math.max(2, Math.floor((spacing - 5) / 2)), 2);
                open = open === 1 ? pick([0, 2]) : 1;
            }
        }
        length = (steps - 1) * spacing + 1.2;
        safeLanes = [open];
    } else if (rowType === 'combo') {
        // 同一車道先跳後滑（或先滑後跳），兩側用列車或路障封住
        const open = randInt(0, 2);
        const spacing = Math.max(9.5, speed * 0.5);
        const first = Math.random() < 0.5 ? 'low' : pick(['overhead', 'sign', 'arch']);
        const second = first === 'low' ? pick(['overhead', 'sign', 'arch']) : 'low';
        placeObstacle(first, open, at);
        placeObstacle(second, open, at + spacing);
        for (const lane of [0, 1, 2]) {
            if (lane === open) continue;
            if (Math.random() < 0.6) {
                createTrain(lane, at - 1 + 7, false, false, 0);
                occupied.add(lane);
            } else {
                placeObstacle('block', lane, at);
                placeObstacle('block', lane, at + spacing);
            }
        }
        length = Math.max(14, spacing + 1.2);
        safeLanes = [open];
    }

    // 低矮路障上方偶爾放一道跳躍金幣弧線
    if (lowObstacles.length && Math.random() < 0.45) {
        const target = pick(lowObstacles);
        addCoinArc(target.lane, target.distance);
    }

    state.rowHistory.push({ start: at - 1, end: at + length, lanes: occupied });
    if (state.rowHistory.length > 8) state.rowHistory.shift();
    state.lastOpenLane = pick(safeLanes.length ? safeLanes : [1]);
    state.rowsSpawned++;

    const baseGap = THREE.MathUtils.lerp(46, 17, difficulty) + Math.random() * THREE.MathUtils.lerp(14, 7, difficulty);
    const gap = Math.max(baseGap, reactionDistance);
    const gapStart = at + length + 3;
    const gapRoom = gap - 7;


    // Denshattack 式路線：間隔夠長時放一段滑軌（上面附金幣），前方可能有加速板
    if (gap > 24 && Math.random() < 0.2 + difficulty * 0.15) {
        const grindLane = safeLanes.length ? pick(safeLanes) : randInt(0, 2);
        const grindStart = at + length + 4;
        const grindLength = Math.min(gap - 9, 36);
        createGrindRail(grindLane, grindStart, grindLength);
        for (let d = grindStart + GRIND_RAMP + 1.5; d < grindStart + grindLength - 1; d += 2.4) {
            createCoin(grindLane, d, GRIND_HEIGHT + 1.15);
        }
        state.rowHistory.push({ start: grindStart, end: grindStart + grindLength, lanes: new Set([grindLane]) });
        enemySpawner?.(state, gapStart, at + length + gap - 5, safeLanes, difficulty, new Set([grindLane]));
        state.spawnCursor = at + length + gap;
        return;
    }
    // 間隔中的金幣：優先放在安全車道，引導玩家走位
    let coinLane = -1;
    if (gapRoom > 4 && rowType !== 'zigzag') {
        coinLane = safeLanes.length ? pick(safeLanes) : randInt(0, 2);
        createCoinLine(coinLane, gapStart, Math.min(8, Math.floor(gapRoom / 2.1)), 2.1);
    }
    if (gap > 18 && Math.random() < 0.14) {
        const padLanes = [0, 1, 2].filter(l => l !== coinLane && safeLanes.includes(l));
        if (padLanes.length) createBoostPad(pick(padLanes), at + length + Math.min(gap - 6, 9));
    }

    // 盲盒與道具放在間隔中段、避開金幣車道
    const pickupRoll = Math.random();
    const pickupLanes = [0, 1, 2].filter(l => l !== coinLane);
    const pickupDistance = at + length + gap * 0.55;
    if (gap > 14) {
        if (pickupRoll < 0.085 + difficulty * 0.03) {
            createMysteryBox(pick(pickupLanes), pickupDistance);
        } else if (pickupRoll < 0.16) {
            createPowerup(pick(POWERUP_TYPES), pick(pickupLanes), pickupDistance);
        }
    }

    enemySpawner?.(state, gapStart, at + length + gap - 5, safeLanes, difficulty, new Set());
    state.spawnCursor = at + length + gap;
}

function knockAway(entity, direction = 1) {
    entity.cleared = true;
    entity.knocked = {
        t: 0,
        vx: direction * (4 + Math.random() * 3),
        vy: entity.kind === 'train' ? 4 : 7,
        vz: -6,
        spin: (Math.random() - 0.5) * 6
    };
}

export function updateWorldEntities(state, delta, callbacks) {
    let spawnGuard = 0;
    if (state.spawnPaused) {
        // Boss 戰期間不生成新的障礙物
        state.spawnCursor = Math.max(state.spawnCursor, state.distanceTravelled + SPAWN_LOOKAHEAD);
    } else {
        while (state.spawnCursor < state.distanceTravelled + SPAWN_LOOKAHEAD && spawnGuard++ < 12) {
            spawnRow(state);
        }
    }

    state.activePowerups.shoes = Math.max(0, state.activePowerups.shoes - delta);
    state.activePowerups.magnet = Math.max(0, state.activePowerups.magnet - delta);
    state.activePowerups.surfboard = Math.max(0, state.activePowerups.surfboard - delta);

    for (const entity of worldEntities) {
        if (!entity.moving || entity.knocked) continue;
        // 行駛列車進入觸發距離後才開始衝刺，避免在遠方就穿過其他障礙物
        if (!entity.active && entity.worldDistance - state.distanceTravelled < TRAIN_ACTIVATION_DISTANCE) entity.active = true;
        if (entity.active) entity.worldDistance -= entity.speed * delta;
    }

    const previousRoof = state.trainRoof;
    const previousJumpHeight = state.jumpHeight;
    const previousTotalHeight = state.playerElevation + state.jumpHeight;
    state.jumpHeight = 0;

    if (state.jumpInProgress) {
        const progress = (state.elapsedGameTime - state.jumpStartedAt) / state.jumpDuration;
        if (progress >= 0 && progress < 1) {
            state.jumpHeight = state.currentJumpPeak * Math.sin(Math.PI * progress);
        } else {
            state.jumpInProgress = false;
            state.stuntInProgress = false;
            state.stuntAngle = 0;
            if (state.playerElevation === 0 || state.grindRail) {
                callbacks.onLanded(state.currentJumpPeak);
            }
        }
    }

    if (state.stuntInProgress) {
        const stuntProgress = Math.min(1, (state.elapsedGameTime - state.stuntStartedAt) / state.stuntDuration);
        state.stuntAngle = stuntProgress * Math.PI * 2;
        if (stuntProgress >= 1) {
            state.stuntInProgress = false;
            state.stuntAngle = 0;
        }
    }

    if (state.jetpackPhase === 'takeoff') {
        state.jetpackPhaseTime += delta;
        state.activePowerups.jetpack = Math.max(0, state.activePowerups.jetpack - delta);
        const progress = Math.min(1, state.jetpackPhaseTime / JETPACK_TAKEOFF_DURATION);
        const eased = progress * progress * (3 - 2 * progress);
        state.jumpHeight = JETPACK_FLIGHT_HEIGHT * eased;
        if (progress === 1) {
            state.jetpackPhase = 'cruise';
            state.jetpackPhaseTime = 0;
            if (actions['flying']) setAction('flying');
            else setAction('running');
        }
    } else if (state.jetpackPhase === 'cruise') {
        state.jetpackPhaseTime += delta;
        state.activePowerups.jetpack = Math.max(0, state.activePowerups.jetpack - delta);
        state.jumpHeight = JETPACK_FLIGHT_HEIGHT + Math.sin(state.elapsedGameTime * 4) * 0.06;
        if (state.activePowerups.jetpack === 0) {
            state.jetpackPhase = 'landing';
            state.jetpackPhaseTime = 0;
            playJetpackLanding();
        }
    } else if (state.jetpackPhase === 'landing') {
        state.jetpackPhaseTime += delta;
        const progress = Math.min(1, state.jetpackPhaseTime / JETPACK_LANDING_DURATION);
        const eased = progress * progress * (3 - 2 * progress);
        state.jumpHeight = JETPACK_FLIGHT_HEIGHT * (1 - eased);
        if (progress === 1) {
            state.jetpackPhase = 'inactive';
            state.jetpackPhaseTime = 0;
            state.jumpHeight = 0;
            callbacks.onLanded(2.2);
            if (activeAction === actions['jumping'] || activeAction === actions['flying']) setAction('running');
        }
    }

    if (state.trainRoof) {
        const roofAhead = state.trainRoof.worldDistance - state.distanceTravelled;
        const roofLaneX = (state.trainRoof.lane - 1) * LANE_SPACING;
        // 車道間距 2.4，以中線 1.2 為交接點：換到隔壁車頂時不會出現「兩邊都不算」的空窗
        const leftTrainSide = Math.abs(state.characterX - roofLaneX) > ROOF_HANDOFF;
        const currentRoofValid = !state.trainRoof.collected &&
            Math.abs(roofAhead) <= state.trainRoof.length / 2 - 0.1 &&
            !leftTrainSide;
        if (currentRoofValid) {
            state.playerElevation = TRAIN_ROOF_HEIGHT;
        } else {
            let adjacentRoof = null;
            for (const entity of worldEntities) {
                if (entity.kind !== 'train' || entity.collected || entity.knocked) continue;
                const ahead = entity.worldDistance - state.distanceTravelled;
                const laneX = (entity.lane - 1) * LANE_SPACING;
                // 前後兩節車廂間的小縫（≤1.2m）直接跨過去，不會掉下去撞車頭
                if (ahead <= entity.length / 2 + 1.2 && ahead >= -entity.length / 2 + 0.1 &&
                    Math.abs(state.characterX - laneX) <= ROOF_HANDOFF + 0.05) {
                    adjacentRoof = entity;
                    break;
                }
            }
            if (state.trainRoof !== adjacentRoof) {
                state.trainRoof.roofLeftAt = state.elapsedGameTime;
                state.lastRoofLeftAt = state.elapsedGameTime;
            }
            state.trainRoof = adjacentRoof;
            if (state.trainRoof) {
                // 車頂之間的跳躍/換道：保留跳躍弧線，不再被強制中斷
                state.playerElevation = TRAIN_ROOF_HEIGHT;
            }
        }
    }

    if (!state.trainRoof && !state.grindRail && state.playerElevation > 0) {
        state.playerElevation = Math.max(0, state.playerElevation - delta * 9);
        if (state.playerElevation === 0 && previousTotalHeight > 0.8) {
            callbacks.onLanded(TRAIN_ROOF_HEIGHT);
        }
    }

    playerRoot.position.y = state.playerElevation + state.jumpHeight;

    const playerFeet = state.playerElevation + state.jumpHeight;
    const roofBefore = previousRoof;

    for (let i = worldEntities.length - 1; i >= 0; i--) {
        const entity = worldEntities[i];

        // 被盾牌撞飛的物件：播放飛出動畫後再移除
        if (entity.knocked) {
            const k = entity.knocked;
            k.t += delta;
            k.vy -= 22 * delta;
            entity.mesh.position.x += k.vx * delta;
            entity.mesh.position.y = Math.max(-1, entity.mesh.position.y + k.vy * delta);
            entity.mesh.position.z += k.vz * delta;
            entity.mesh.rotation.z += k.spin * delta;
            entity.mesh.rotation.x -= 2.5 * delta;
            const shrink = 1 - THREE.MathUtils.smoothstep(k.t, 0.45, 0.9);
            entity.mesh.scale.setScalar(Math.max(0.01, shrink));
            if (k.t > 0.9) {
                removeWorldEntity(entity);
                worldEntities.splice(i, 1);
            }
            continue;
        }

        if (entity.anchor) {
            entity.worldDistance = entity.anchor.worldDistance + entity.anchorOffset;
            entity.mesh.position.x = entity.anchor.mesh.position.x;
        }
        let ahead = entity.worldDistance - state.distanceTravelled;
        entity.mesh.position.z = -entity.worldDistance;
        const laneX = (entity.lane - 1) * LANE_SPACING;
        const playerOnLane = Math.abs(state.characterX - laneX) < 1.15;

        if (entity.kind === 'coin') {
            entity.mesh.rotation.y += delta * 4;
            entity.mesh.position.y = entity.height + Math.sin(state.elapsedGameTime * 4 + entity.phase) * 0.12;
            const magnetRange = 7 + savedData.upgrades.magnet * 2;
            const playerHead = playerFeet + 1;
            const coinBottom = entity.mesh.position.y - 0.45;
            const coinTop = entity.mesh.position.y + 0.45;
            const heightOverlap = playerHead >= coinBottom && playerFeet <= coinTop;

            const offsetX = state.characterX - entity.mesh.position.x;
            const offsetY = (playerRoot.position.y + 0.75) - entity.mesh.position.y;
            const offsetZ = playerRoot.position.z - entity.mesh.position.z;
            const magnetDistance = Math.hypot(offsetX, offsetY, offsetZ);
            const magnetized = (state.activePowerups.magnet > 0 && magnetDistance < 12) ||
                (state.activePowerups.shoes > 0 && playerOnLane && Math.abs(ahead) < magnetRange);

            if (magnetized) {
                entity.anchor = null;
                const attraction = Math.min(1, 15 * delta / Math.max(magnetDistance, 0.001));
                entity.mesh.position.x += offsetX * attraction;
                entity.mesh.position.y += offsetY * attraction;
                entity.mesh.position.z += offsetZ * attraction;
                entity.worldDistance = -entity.mesh.position.z;
                ahead = entity.worldDistance - state.distanceTravelled;
                if (Math.random() < 0.22) {
                    spawnParticle({
                        x: entity.mesh.position.x,
                        y: entity.mesh.position.y,
                        z: entity.mesh.position.z,
                        vx: (Math.random() - 0.5) * 0.8,
                        vy: (Math.random() - 0.5) * 0.8,
                        vz: (Math.random() - 0.5) * 0.8,
                        color: state.activePowerups.magnet > 0 ? 0xff7597 : 0x49d5a5,
                        size: 0.45,
                        life: 0.22
                    });
                }
            }

            if ((Math.abs(ahead) < 2 && playerOnLane && heightOverlap) ||
                (magnetized && magnetDistance < 0.9)) {
                entity.collected = true;
                spawnBurst(entity.mesh.position.x, entity.mesh.position.y, entity.mesh.position.z, [0xffe46b, 0xffb703], 5, 2.4, 0.65, 0.28, 3);
                callbacks.onCoinCollected(entity);
            }
        } else if (entity.kind === 'powerup') {
            entity.model.rotation.y += delta * 2.2;
            entity.mesh.position.y = 1.35 + Math.sin(state.elapsedGameTime * 3 + entity.phase) * 0.18;
            entity.ring.position.y = -1.3 - Math.sin(state.elapsedGameTime * 3 + entity.phase) * 0.18;
            entity.ring.scale.setScalar(1 + Math.sin(state.elapsedGameTime * 5 + entity.phase) * 0.12);
            entity.halo.rotation.z += delta * 1.5;
            if (Math.abs(ahead) < 1.8 && playerOnLane && playerFeet < 2.4) {
                entity.collected = true;
                callbacks.onPowerupCollected(entity);
            }
        } else if (entity.kind === 'mystery') {
            entity.box.rotation.y += delta * 1.8;
            entity.box.rotation.x = Math.sin(state.elapsedGameTime * 2 + entity.phase) * 0.25;
            entity.ring.rotation.z += delta * 3;
            entity.ring.scale.setScalar(1 + Math.sin(state.elapsedGameTime * 5 + entity.phase) * 0.08);
            entity.mesh.position.y = 1.3 + Math.sin(state.elapsedGameTime * 3 + entity.phase) * 0.2;
            if (Math.random() < delta * 6) {
                spawnParticle({
                    x: entity.mesh.position.x + (Math.random() - 0.5) * 0.9,
                    y: entity.mesh.position.y + (Math.random() - 0.5) * 0.9,
                    z: entity.mesh.position.z + (Math.random() - 0.5) * 0.9,
                    vx: 0, vy: 0.9, vz: 0,
                    color: Math.random() < 0.5 ? 0xffe066 : 0xc38bff,
                    size: 0.5,
                    life: 0.45
                });
            }
            if (Math.abs(ahead) < 1.8 && playerOnLane && playerFeet < 2.5) {
                entity.collected = true;
                spawnBurst(entity.mesh.position.x, entity.mesh.position.y, entity.mesh.position.z, [0xc38bff, 0xffe066, 0xff6fae, 0xffffff], 28, 6, 1.2, 0.55, 4);
                callbacks.onMysteryBox(entity);
            }
        } else if (entity.kind === 'train') {
            const halfLength = entity.length / 2;
            const lateralDistance = Math.abs(state.characterX - laneX);
            const previousLateral = entity.prevLateral ?? lateralDistance;
            const previousAhead = entity.prevAhead ?? ahead;
            entity.prevLateral = lateralDistance;
            entity.prevAhead = ahead;

            const onRamp = entity.hasRamp &&
                lateralDistance < 0.9 &&
                ahead <= halfLength + 6 &&
                ahead >= halfLength;
            if (entity.hasRamp && lateralDistance < 0.9) {
                const rampLength = 6;
                const rampProgress = (halfLength + rampLength - ahead) / rampLength;
                if (rampProgress >= 0 && rampProgress < 1 && !(state.trainRoof && state.trainRoof !== entity)) {
                    const rampTop = rampProgress * TRAIN_ROOF_HEIGHT;
                    const jumpFromHigh = state.jumpInProgress && (state.jumpStartElevation || 0) > 0.3;
                    if (jumpFromHigh) {
                        // 在斜坡上起跳：跳躍弧線疊加在斜坡高度上，不會被吃掉
                        state.playerElevation = Math.max(state.playerElevation, rampTop);
                    } else if (!state.jumpInProgress || state.playerElevation + state.jumpHeight <= rampTop) {
                        if (state.jumpInProgress) jumpHeightReset(state);
                        state.playerElevation = Math.max(state.playerElevation, rampTop);
                    }
                } else if (rampProgress >= 1 && ahead >= -halfLength) {
                    state.trainRoof = entity;
                    state.playerElevation = TRAIN_ROOF_HEIGHT;
                }
            }

            const insideRoofSpan = ahead < halfLength - 0.1 && ahead > -halfLength + 0.1;
            const landingOnRoof = !state.trainRoof && insideRoofSpan &&
                lateralDistance < 0.9 &&
                ((state.jumpInProgress && state.elapsedGameTime - state.jumpStartedAt > state.jumpDuration * 0.5) ||
                    (!state.jumpInProgress && state.playerElevation > 0 && !state.grindRail)) &&
                previousTotalHeight >= TRAIN_ROOF_HEIGHT - 0.05 &&
                state.playerElevation + state.jumpHeight < TRAIN_ROOF_HEIGHT + 0.05;
            if (landingOnRoof) {
                state.trainRoof = entity;
                state.playerElevation = TRAIN_ROOF_HEIGHT;
                jumpHeightReset(state);
                state.movementState = 'running';
                setAction('running');
                callbacks.onLanded(1.8);
            }

            const currentFeet = state.playerElevation + state.jumpHeight;
            const belowRoof = currentFeet < TRAIN_ROOF_HEIGHT - 0.05;
            const justLeftThisRoof = (entity.roofLeftAt !== undefined && state.elapsedGameTime - entity.roofLeftAt < 0.7) ||
                // 剛從任何車頂下來、腳還在車頂高度附近：是在車頂間移動，不算側面擦撞
                (state.lastRoofLeftAt !== undefined && state.elapsedGameTime - state.lastRoofLeftAt < 0.5 && currentFeet > TRAIN_ROOF_HEIGHT - 1.2);
            const canCollide = state.trainRoof !== entity && state.jetpackPhase === 'inactive' && belowRoof && !onRamp;

            // 近身擦過（Near Miss）：貼著火車車頭側面切過
            if (!entity.nearMissed && canCollide &&
                Math.abs(ahead - halfLength) < 1.35 && lateralDistance >= 1.42 && lateralDistance < 2.05) {
                entity.nearMissed = true;
                const sparkX = (state.characterX + laneX) * 0.5;
                spawnBurst(sparkX, playerRoot.position.y + 1.0, playerRoot.position.z - 0.4, [0xff758f, 0xffe066], 10, 3.6, 0.85, 0.35, 3);
                callbacks.onNearMiss(entity);
            }

            if (canCollide && lateralDistance < 1.42) {
                // 車體實際佔用範圍：車頭 (ahead = halfLength) 到車尾
                const crossedFront = previousAhead >= halfLength - 0.15 && ahead <= halfLength + 0.35;
                const alongBody = ahead < halfLength + 0.35 && ahead > -halfLength - 0.35;
                const frontHit = lateralDistance < 0.9 && previousLateral < 1.0 &&
                    (crossedFront || Math.abs(ahead - halfLength) < 1.1);

                if (frontHit) {
                    if (state.boardCharges > 0) {
                        state.boardCharges--;
                        knockAway(entity, Math.random() < 0.5 ? -1 : 1);
                        spawnBurst(playerRoot.position.x, playerRoot.position.y + 1.1, playerRoot.position.z - 0.8, [0x9b72ff, 0x73f7ff, 0xffffff], 24, 6, 1.3, 0.55, 5);
                        callbacks.onShieldBlock('免死盾牌把列車撞飛了！');
                        continue;
                    }
                    if (callbacks.onFatalHit({ snapDistance: entity.worldDistance - halfLength - 0.55, source: 'train', entity })) continue;
                    return;
                }

                if (alongBody && !justLeftThisRoof) {
                    // 側面碰撞：把角色推回原車道，絕不允許身體嵌進車廂
                    const side = Math.sign(state.characterX - laneX) || (entity.lane === 0 ? 1 : -1);
                    state.characterX = laneX + side * 1.42;
                    playerRoot.position.x = state.characterX;
                    const pushedLane = THREE.MathUtils.clamp(entity.lane - 1 + side, -1, 1);
                    state.currentLane = pushedLane === entity.lane - 1 ? entity.lane - 1 - side : pushedLane;
                    if (!entity.scraped) {
                        entity.scraped = true;
                        spawnBurst(state.characterX - side * 0.3, playerRoot.position.y + 1.0, playerRoot.position.z, [0xffa33a, 0xffffff], 12, 3.6, 0.85, 0.35, 6);
                        callbacks.onStumble('擦撞列車側面');
                    }
                }
            }
        } else if (entity.kind === 'grind') {
            const along = state.distanceTravelled - (entity.worldDistance - entity.startOffset);
            const inside = along >= 0 && along <= entity.length;
            const lateralDistance = Math.abs(state.characterX - laneX);
            const railTop = along < GRIND_RAMP ? Math.max(0, along / GRIND_RAMP) * GRIND_HEIGHT : GRIND_HEIGHT;
            const feet = state.playerElevation + state.jumpHeight;
            if (state.grindRail === entity) {
                if (!inside || lateralDistance > 0.75 || state.jetpackPhase !== 'inactive') {
                    state.grindRail = null;
                    callbacks.onGrindEnd?.(!inside);
                } else if (state.jumpInProgress) {
                    state.grindRail = null;
                    callbacks.onGrindEnd?.(false);
                } else {
                    state.playerElevation = railTop;
                    callbacks.onGrindTick?.(delta, entity);
                }
            } else if (inside && lateralDistance < 0.55 && !state.trainRoof && !state.grindRail && !entity.noRemount &&
                state.jetpackPhase === 'inactive' && along < entity.length - 1.5) {
                const descending = state.jumpInProgress && state.elapsedGameTime - state.jumpStartedAt > state.jumpDuration * 0.5;
                if (!state.jumpInProgress && feet <= railTop + 0.2) {
                    state.grindRail = entity;
                    state.playerElevation = railTop;
                    callbacks.onGrindStart?.(entity, false);
                } else if (descending && feet <= railTop + 0.3 && feet >= railTop - 0.7) {
                    jumpHeightReset(state);
                    state.grindRail = entity;
                    state.playerElevation = railTop;
                    callbacks.onLanded(1.2);
                    callbacks.onGrindStart?.(entity, true);
                }
            }
        } else if (entity.kind === 'boostpad') {
            entity.mesh.material.emissiveIntensity = 0.6 + Math.sin(state.elapsedGameTime * 10) * 0.3;
            if (!entity.used && Math.abs(ahead) < 1.7 && Math.abs(state.characterX - laneX) < 0.9 &&
                state.playerElevation + state.jumpHeight < 0.4) {
                entity.used = true;
                callbacks.onBoostPad?.(entity);
            }
        } else if (entity.kind === 'obstacle') {
            if (entity.cleared) {
                // 已成功閃過：保留模型直到離開鏡頭，不再判定碰撞
            } else {
                const hitRange = entity.length / 2 + 0.8;
                const lateralDistance = Math.abs(state.characterX - laneX);

                // 近身擦過（Near Miss）：貼身變道躲過障礙物
                if (!entity.nearMissed && state.jetpackPhase === 'inactive' && state.trainRoof === null &&
                    Math.abs(ahead) <= hitRange + 0.25 && lateralDistance >= 1.5 && lateralDistance < 2.05) {
                    entity.nearMissed = true;
                    const sparkX = (state.characterX + laneX) * 0.5;
                    spawnBurst(sparkX, playerRoot.position.y + 0.9, playerRoot.position.z - 0.3, [0xff758f, 0xffe066], 10, 3.4, 0.85, 0.35, 3);
                    callbacks.onNearMiss(entity);
                }

                if (Math.abs(ahead) <= hitRange && lateralDistance < 1.5) {
                    const airborneJetpack = state.jetpackPhase !== 'inactive';
                    const cleared = airborneJetpack ||
                        state.trainRoof !== null ||
                        (entity.type === 'low' && (playerFeet > 0.95 || state.activePowerups.shoes > 0)) ||
                        (['overhead', 'sign', 'arch'].includes(entity.type) && state.movementState === 'sliding') ||
                        // 跳得夠高也能從高架橫桿上方越過（不再被看不見的空氣牆擋住）
                        (['overhead', 'sign', 'arch'].includes(entity.type) && playerFeet > OVERHEAD_TOP[entity.type]) ||
                        (entity.type === 'block' && state.activePowerups.shoes > 0 && state.jumpInProgress && state.currentJumpPeak > 2);
                    if (cleared) {
                        entity.cleared = true;
                        if (!entity.nearMissed && !airborneJetpack && state.trainRoof === null) {
                            entity.nearMissed = true;
                            callbacks.onNearMiss(entity);
                        }
                    } else if (lateralDistance > 0.9) {
                        const side = Math.sign(state.characterX - laneX) || 1;
                        state.characterX = laneX + side * 1.5;
                        playerRoot.position.x = state.characterX;
                        if (!entity.scraped) {
                            entity.scraped = true;
                            spawnBurst(playerRoot.position.x, playerRoot.position.y + 0.9, playerRoot.position.z, [0xffa33a, 0xffffff], 10, 3.5, 0.85, 0.35, 6);
                            const obstacleLane = entity.lane - 1;
                            let safeLane = THREE.MathUtils.clamp(obstacleLane + side, -1, 1);
                            if (safeLane === obstacleLane) safeLane = THREE.MathUtils.clamp(obstacleLane - side, -1, 1);
                            state.currentLane = safeLane;
                            callbacks.onStumble('擦撞障礙物');
                        }
                    } else if (state.boardCharges > 0) {
                        state.boardCharges--;
                        knockAway(entity, Math.sign(laneX - state.characterX) || (Math.random() < 0.5 ? -1 : 1));
                        spawnBurst(playerRoot.position.x, playerRoot.position.y + 1.1, playerRoot.position.z - 0.6, [0x9b72ff, 0x73f7ff, 0xffffff], 24, 6, 1.3, 0.55, 5);
                        callbacks.onShieldBlock('免死盾牌抵擋了一次撞擊！');
                        continue;
                    } else {
                        const depth = entity.type === 'block' ? 1.0 : 0.62;
                        if (callbacks.onFatalHit({ snapDistance: entity.worldDistance - depth / 2 - 0.42, source: entity.type, entity })) continue;
                        return;
                    }
                }
            }
        }

        // 物件完整離開鏡頭（鏡頭在角色後方約 7.4 公尺）後才移除，避免閃過的障礙物憑空消失
        if (entity.collected || ahead < -entity.length / 2 - DESPAWN_BEHIND) {
            removeWorldEntity(entity);
            worldEntities.splice(i, 1);
        }
    }

    if (!roofBefore && state.trainRoof) callbacks.onRoofLanding?.();
}

function jumpHeightReset(state) {
    state.jumpHeight = 0;
    state.jumpInProgress = false;
    state.stuntInProgress = false;
    state.stuntAngle = 0;
}
// 測試用：直接放一段特技桿
export function debugSpawnGrind(lane, start, length) { return createGrindRail(lane, start, length); }
export function debugSpawnObstacle(type, lane, distance) { return createObstacle(type, lane, distance); }
export function debugSpawnTrain(lane, distance, hasRamp = false) { return createTrain(lane, distance, false, hasRamp); }
