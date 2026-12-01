import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bakeMeshes, buildRig, sampleTextureBrightness, RigAnimator, skinExtraParts } from './autorig.js';
import { buildOutfitParts, bodyIndexFor } from './outfits.js';
import { createSkateboard } from './skateboard.js';
import { playSkatePush } from './audio.js';
import { PLAYER_RIG, MONSTER_RIG, playerPose, monsterPose, applySlashPose } from './character-rigs.js';
import { CHARACTER_LOOKS, BOARD_LOOKS } from './config.js';
import { savedData } from './storage.js';
import { scene } from './scene.js';
import { spawnParticle } from './particles.js';

export const playerRoot = new THREE.Group();
scene.add(playerRoot);

export const pursuerRoot = new THREE.Group();
pursuerRoot.visible = false;
scene.add(pursuerRoot);

// 追逐者內建剪影模型（未提供 monster.fbx 時自動啟用）
const pursuerFallback = new THREE.Group();
pursuerFallback.rotation.y = Math.PI;
const pursuerCloak = new THREE.Mesh(
    new THREE.ConeGeometry(0.7, 1.8, 8),
    new THREE.MeshStandardMaterial({ color: 0x171421, roughness: 0.9 })
);
pursuerCloak.position.y = 0.9;
pursuerFallback.add(pursuerCloak);
const pursuerHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0x282133, roughness: 0.8 })
);
pursuerHead.position.y = 1.65;
pursuerFallback.add(pursuerHead);
const pursuerEyeMaterial = new THREE.MeshStandardMaterial({
    color: 0xff293f,
    emissive: 0xff071e,
    emissiveIntensity: 2.2
});
for (const eyeX of [-0.16, 0.16]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), pursuerEyeMaterial);
    eye.position.set(eyeX, 1.72, 0.34);
    pursuerFallback.add(eye);
}
pursuerRoot.add(pursuerFallback);

function createBlobShadowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    gradient.addColorStop(0, 'rgba(6, 15, 22, 0.72)');
    gradient.addColorStop(0.6, 'rgba(6, 15, 22, 0.28)');
    gradient.addColorStop(1, 'rgba(6, 15, 22, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
}

export const blobShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.75, 24),
    new THREE.MeshBasicMaterial({
        map: createBlobShadowTexture(),
        transparent: true,
        opacity: 0.65,
        depthWrite: false
    })
);
blobShadow.rotation.x = -Math.PI / 2;
blobShadow.position.set(0, 0.03, 0);
blobShadow.visible = false;
scene.add(blobShadow);

// 五種道具的 3D 實體裝備
export const powerupGear = {
    jetpack: new THREE.Group(),
    shoes: new THREE.Group(),
    shield: new THREE.Group(),
    magnet: new THREE.Group()
};

// 1. 噴射背包
(() => {
    const packMat = new THREE.MeshStandardMaterial({ color: 0xff6b35, metalness: 0.45, roughness: 0.35 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xd9e6eb, metalness: 0.75, roughness: 0.25 });
    const flameMat = new THREE.MeshStandardMaterial({ color: 0x7ef9ff, emissive: 0x35d0ff, emissiveIntensity: 1.8 });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.16), metalMat);
    bridge.position.set(0, 1.05, 0.24);
    powerupGear.jetpack.add(bridge);

    for (const side of [-1, 1]) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.66, 12), packMat);
        tank.position.set(side * 0.18, 1.08, 0.32);
        tank.castShadow = true;
        powerupGear.jetpack.add(tank);

        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), metalMat);
        cap.position.set(side * 0.18, 1.41, 0.32);
        powerupGear.jetpack.add(cap);

        const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.18, 10, 1, true), metalMat);
        nozzle.position.set(side * 0.18, 0.7, 0.32);
        powerupGear.jetpack.add(nozzle);

        const core = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), flameMat);
        core.position.set(side * 0.18, 0.64, 0.32);
        powerupGear.jetpack.add(core);
    }
    powerupGear.jetpack.visible = false;
    playerRoot.add(powerupGear.jetpack);
})();

// 2. 彈跳鞋
(() => {
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x3be8b0, emissive: 0x169e74, emissiveIntensity: 0.75, roughness: 0.3 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xb8860b, emissiveIntensity: 0.6 });
    for (const side of [-1, 1]) {
        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.42), shoeMat);
        boot.position.set(side * 0.22, 0.11, -0.04);
        powerupGear.shoes.add(boot);

        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.24), wingMat);
        wing.position.set(side * 0.35, 0.18, 0.04);
        wing.rotation.y = side * 0.35;
        wing.rotation.z = side * -0.25;
        powerupGear.shoes.add(wing);
    }
    powerupGear.shoes.visible = false;
    playerRoot.add(powerupGear.shoes);
})();

// 3. 免死盾牌
let shieldWireMesh = null;
(() => {
    const shellMat = new THREE.MeshStandardMaterial({
        color: 0x9b72ff,
        emissive: 0x4c28b5,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.24,
        depthWrite: false
    });
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1.18, 20, 16), shellMat);
    shell.position.y = 1.05;
    powerupGear.shield.add(shell);

    const wireMat = new THREE.MeshBasicMaterial({
        color: 0x73f7ff,
        wireframe: true,
        transparent: true,
        opacity: 0.42
    });
    shieldWireMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.22, 1), wireMat);
    shieldWireMesh.position.y = 1.05;
    powerupGear.shield.add(shieldWireMesh);

    powerupGear.shield.visible = false;
    playerRoot.add(powerupGear.shield);
})();

// 4. 磁鐵
(() => {
    const redMat = new THREE.MeshStandardMaterial({ color: 0xff4b6e, emissive: 0x991633, emissiveIntensity: 0.55, metalness: 0.35, roughness: 0.3 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0xe6f2f8, emissive: 0x4b7799, emissiveIntensity: 0.35, metalness: 0.8, roughness: 0.2 });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.065, 8, 16, Math.PI), redMat);
    arch.position.y = 2.38;
    powerupGear.magnet.add(arch);

    for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.22, 10), redMat);
        arm.position.set(side * 0.24, 2.27, 0);
        powerupGear.magnet.add(arm);

        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.09, 10), tipMat);
        tip.position.set(side * 0.24, 2.13, 0);
        powerupGear.magnet.add(tip);
    }
    powerupGear.magnet.visible = false;
    playerRoot.add(powerupGear.magnet);
})();

export let characterModel = null;
export let characterMeshNode = null;
export const characterMeshes = [];
export let mixer = null;
export let pursuerMixer = null;
export const actions = {};
export let activeAction = null;
let boardModel = null;
let boardGlowMesh = null;
let particleEmitClock = 0;

function prepareAnimation(clip) {
    for (const track of clip.tracks) {
        if (!/hips|root/i.test(track.name) || !track.name.endsWith('.position')) continue;
        const firstX = track.values[0];
        const firstZ = track.values[2];
        for (let i = 0; i < track.values.length; i += 3) {
            track.values[i] = firstX;
            track.values[i + 2] = firstZ;
        }
    }
    return clip;
}

function setupPursuerAnimation(model, clip) {
    const compatibleTracks = clip.clone().tracks
        .filter((track) => model.getObjectByName(track.name.split('.')[0]));
    if (compatibleTracks.length === 0) return;

    const compatibleClip = new THREE.AnimationClip(clip.name, clip.duration, compatibleTracks);
    pursuerMixer = new THREE.AnimationMixer(model);
    pursuerMixer.clipAction(prepareAnimation(compatibleClip))
        .setLoop(THREE.LoopRepeat, Infinity)
        .setEffectiveTimeScale(1.2)
        .play();
}

export function setAction(name) {
    if (!actions[name]) return;
    const nextAction = actions[name];
    nextAction.timeScale = 1;
    if (activeAction === nextAction) {
        if (name !== 'running') nextAction.reset().fadeIn(0.1).play();
        return;
    }
    const prevAction = activeAction;
    activeAction = nextAction;
    if (prevAction) prevAction.fadeOut(0.15);
    activeAction.reset().fadeIn(0.1).play();
}

export function playJetpackLanding() {
    const action = actions['jumping'];
    if (!action) {
        setAction('running');
        return;
    }
    if (activeAction) activeAction.fadeOut(0.12);
    activeAction = action;
    action.reset();
    action.time = action.getClip().duration;
    action.timeScale = -1;
    action.setLoop(THREE.LoopOnce);
    action.clampWhenFinished = true;
    action.fadeIn(0.12).play();
}

// ───────── 換裝：在同一副骨架上加掛服裝網格 ─────────
let playerRigRef = null;
let bodyPart = null;
let bodyFullIndex = null;
let outfitMeshes = [];
let appliedOutfit = null;

export function applyCharacterLook() {
    if (!playerRigRef || !bodyPart) return;
    const id = CHARACTER_LOOKS.some((item) => item.id === savedData.selectedCharacter) ? savedData.selectedCharacter : 'runner';
    if (id === appliedOutfit) return;
    appliedOutfit = id;
    for (const mesh of outfitMeshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
    }
    outfitMeshes = [];
    // 身體：恢復原色；被衣服蓋住的部位不畫
    for (const mesh of characterMeshes) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) material.color.setHex(0xffffff);
    }
    const keep = bodyIndexFor(bodyPart, id, bodyFullIndex);
    bodyPart.geometry.setIndex(keep ? keep : bodyFullIndex);
    try {
        const parts = buildOutfitParts(bodyPart, id);
        outfitMeshes = skinExtraParts(playerRigRef, parts, PLAYER_RIG);
        for (const mesh of outfitMeshes) mesh.receiveShadow = true;
    } catch (error) {
        console.error('服裝生成失敗', error);
        bodyPart.geometry.setIndex(bodyFullIndex);
    }
}

/** 腳下有沒有滑板（裝備了非預設滑板，或衝浪滑板道具生效中） */
export function isRidingBoard(state) {
    return savedData.selectedBoard !== 'metro' || state.activePowerups.surfboard > 0;
}

export function createBoardModel(forceShow = false) {
    if (boardModel) playerRoot.remove(boardModel);
    boardModel = new THREE.Group();
    const look = BOARD_LOOKS.find(item => item.id === savedData.selectedBoard) || BOARD_LOOKS[0];
    boardModel.add(createSkateboard(look.id, 1.3));

    // 衝浪滑板加速時的光暈（貼在板子下方）
    const glowMat = new THREE.MeshBasicMaterial({
        color: 0x45e6ff,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
    });
    boardGlowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.18), glowMat);
    boardGlowMesh.rotation.x = -Math.PI / 2;
    boardGlowMesh.position.y = 0.02;
    boardGlowMesh.visible = false;
    boardModel.add(boardGlowMesh);

    boardModel.visible = savedData.selectedBoard !== 'metro' || forceShow;
    playerRoot.add(boardModel);
}

export function setPursuerOpacity(opacity) {
    if (pursuerMagicMaterial) pursuerMagicMaterial.userData.fade = opacity;
    pursuerRoot.traverse((child) => {
        if (!child.isMesh) return;
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
            if (material === pursuerMagicMaterial) continue;
            // 完全不透明時關閉透明排序，避免模型各部件互相穿透
            const fading = opacity < 0.999;
            if (material.transparent !== fading) {
                material.transparent = fading;
                material.needsUpdate = true;
            }
            material.opacity = opacity;
        }
    });
}

// ───────────── 角色模型（靜態模型＋程序化動作） ─────────────
// 玩家：models/player/player.glb（ZYRETHIA，由原始 72MB 模型減面壓縮而成）
// 怪物：models/death/source/Horsemen_Sketchfab_1.fbx（死神騎士＋戰馬）
export const PLAYER_MODEL_URL = './models/player/player.glb';
export const PLAYER_HEIGHT = 1.9;
export const CHARACTER_PIVOT = PLAYER_HEIGHT / 2;   // 翻滾特技以腰部為軸心
export const MONSTER_HEIGHT = 2.7;
const MONSTER_MODEL_URL = './models/death/source/Horsemen_Sketchfab_1.fbx';
const MONSTER_TEXTURE_DIR = './models/death/textures/';

let poseRig = null;          // 玩家整體姿勢層（腳底為軸心：側身滑桿、飛行前傾）
let pursuerRig = null;       // 怪物整體層
let playerAnimator = null;   // 玩家骨架動畫
let monsterAnimator = null;  // 怪物骨架動畫
let animClock = 0;
let pursuerMagicMaterial = null;
let pursuerHalfLength = 0.6;
const pose = { phase: 0, squash: 0, rotX: 0, rotY: 0, rotZ: 0, y: 0, scaleY: 1 };
let gallopPhase = 0;
let lastPushCycle = -1;

export function getPursuerReach() {
    // 怪物抓到玩家時，馬頭剛好貼在玩家身後
    return pursuerHalfLength + 0.35;
}

function normalizeModel(object, targetHeight) {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const scale = targetHeight / size.y;
    object.scale.multiplyScalar(scale);
    const scaledBox = new THREE.Box3().setFromObject(object);
    const center = scaledBox.getCenter(new THREE.Vector3());
    object.position.x -= center.x;
    object.position.z -= center.z;
    object.position.y -= scaledBox.min.y;
    return scaledBox.getSize(new THREE.Vector3());
}

export function initPlayerModels(state) {
    const textureLoader = new THREE.TextureLoader();
    const loadTexture = (file, srgb = true) => {
        const texture = textureLoader.load(MONSTER_TEXTURE_DIR + file);
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
    };

    // ── 怪物：死神騎士（模型本身朝 +Z，轉 180° 面向玩家奔跑方向） ──
    new FBXLoader().load(MONSTER_MODEL_URL, (fbx) => {
        const partTextures = { Binky_Mat: 'Horse', Death_Mat: 'Hunter', Sickle_Mat1: 'Sickle' };
        fbx.traverse((child) => {
            if (!child.isMesh) return;
            const part = partTextures[child.material?.name];
            if (part) {
                child.material = new THREE.MeshStandardMaterial({
                    map: loadTexture(`${part}_Color.png`),
                    normalMap: loadTexture(`${part}_Normal.png`, false),
                    emissiveMap: loadTexture(`${part}_Emmisive.png`),
                    emissive: 0xffffff,
                    emissiveIntensity: 1.4,
                    metalness: 0.35,
                    roughness: 0.55
                });
            } else {
                // 魔法飄帶：半透明發光
                pursuerMagicMaterial = pursuerMagicMaterial || new THREE.MeshBasicMaterial({
                    color: 0x5dffd0,
                    transparent: true,
                    opacity: 0.4,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending
                });
                child.material = pursuerMagicMaterial;
            }
            child.castShadow = true;
            child.frustumCulled = false;
        });
        const holder = new THREE.Group();
        holder.add(fbx);
        holder.rotation.y = Math.PI;
        const rigSpace = new THREE.Group();
        rigSpace.add(holder);
        const size = normalizeModel(holder, MONSTER_HEIGHT);
        pursuerHalfLength = size.z / 2;
        // 自動綁骨：馬（四腳、頸、頭、尾）＋騎士（腰、胸、頭、手）＋鐮刀
        const rig = buildRig(bakeMeshes(holder, rigSpace), MONSTER_RIG);
        monsterAnimator = new RigAnimator(rig);
        pursuerRig = new THREE.Group();
        pursuerRig.add(rig.group);
        pursuerFallback.visible = false;
        pursuerRoot.add(pursuerRig);
        setPursuerOpacity(state.pursuerOpacity ?? 1);
    }, undefined, () => {
        console.info('找不到死神騎士模型，追逐者改用內建剪影。');
    });

    // ── 玩家：ZYRETHIA（模型朝 +Z；main.js 會把 characterModel 轉 180° 面向前進方向） ──
    new GLTFLoader().load(PLAYER_MODEL_URL, (gltf) => {
        const model = gltf.scene;
        const rigSpace = new THREE.Group();
        rigSpace.add(model);
        normalizeModel(model, PLAYER_HEIGHT);
        // 自動綁骨：18 根骨頭；長劍整把綁在右手、白髮依高度綁在頭／胸
        const parts = bakeMeshes(model, rigSpace);
        for (const part of parts) {
            part.info = { brightness: sampleTextureBrightness(part.geometry, part.material?.map) };
        }
        const rig = buildRig(parts, PLAYER_RIG);
        playerRigRef = rig;
        bodyPart = parts[0];
        bodyFullIndex = bodyPart.geometry.index;
        appliedOutfit = null;
        for (const mesh of rig.meshes) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            characterMeshNode = mesh;
            characterMeshes.push(mesh);
        }
        model.traverse((child) => { if (child.isMesh) child.geometry.dispose(); });
        playerAnimator = new RigAnimator(rig);
        poseRig = new THREE.Group();
        poseRig.add(rig.group);
        poseRig.position.y = -CHARACTER_PIVOT;
        characterModel = new THREE.Group();
        characterModel.add(poseRig);
        characterModel.position.set(0, CHARACTER_PIVOT, 0);
        playerRoot.add(characterModel);
        applyCharacterLook();
        createBoardModel(state.activePowerups.surfboard > 0);
    }, undefined, (error) => {
        console.error('❌ 玩家模型 player.glb 載入失敗，請檢查 models/player/ 資料夾！', error);
    });
}

/** 落地、受擊時的壓扁回彈 */
export function poseImpulse(amount = 0.12) {
    pose.squash = Math.max(pose.squash, amount);
}

// 每個動畫狀態對應：骨架姿勢＋整體姿勢層（旋轉／高度）＋切換速度
const BODY_LAYER = {
    run: { rotX: 0.04 },
    sprint: { rotX: 0.06 },
    idle: {},
    'taunt-hop': {},
    taunt: {},
    scared: { rotX: -0.05 },
    jump: {},
    tuck: {},
    spread: {},
    superman: { rotX: 0.9 },
    slide: { rotX: -0.18 },
    grind: { rotY: 1.05 },
    skate: { rotY: 1.3 },
    'grind-trick': { rotY: 1.05 },
    fly: { rotX: 0.55 },
    caught: {}
};

/**
 * 玩家動畫。name：run / idle / taunt / taunt-hop / scared / jump / tuck / spread / superman /
 *                  slide / grind / grind-trick / fly / caught
 * opts：{ cadence, rising, snap }
 */
export function updateCharacterPose(name, opts, delta) {
    if (!poseRig || delta <= 0) return;
    const cadence = opts?.cadence ?? 1;
    animClock += delta;
    pose.phase += delta * cadence * 10.5;
    if (playerAnimator) {
        let skeletal = playerPose(name, animClock, { phase: pose.phase, rising: opts?.rising ?? 1 });
        // 太刀斬擊：上半身換成斬擊姿勢，雙腿繼續跑
        if (opts?.attack) skeletal = applySlashPose(skeletal, opts.attack.type, opts.attack.progress);
        // 翻滾、斬擊類動作要快速到位，其餘平滑過渡
        const speed = opts?.attack ? 40 : opts?.snap ? 26 : name === 'run' ? 16 : 12;
        playerAnimator.apply(skeletal, 1 - Math.exp(-delta * speed));
    }
    const layer = BODY_LAYER[name] || {};
    const k = 1 - Math.exp(-delta * (opts?.attack ? 22 : 12));
    // 滑板上揮刀：身體轉回正面再斬，斬完再轉回側身滑行
    const targetRotY = name === 'skate' && opts?.attack ? 0.25 : (layer.rotY ?? 0);
    pose.rotX += ((layer.rotX ?? 0) - pose.rotX) * k;
    pose.rotY += (targetRotY - pose.rotY) * k;
    if (name === 'skate') {
        // 每次後腳踢地推進時，播一聲輪子／鞋底擦地聲
        const cycleIndex = Math.floor(animClock / 2.4);
        if (cycleIndex !== lastPushCycle) { lastPushCycle = cycleIndex; playSkatePush(); }
    }
    pose.rotZ += ((layer.rotZ ?? 0) - pose.rotZ) * k;
    pose.squash = Math.max(0, pose.squash - delta * 0.9);
    poseRig.rotation.set(pose.rotX, pose.rotY, pose.rotZ);
    poseRig.position.y = -CHARACTER_PIVOT;
    const squash = Math.sin(Math.min(1, pose.squash / 0.12) * Math.PI) * pose.squash;
    poseRig.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
}

/**
 * 怪物動畫。opts：{ gallop: 步頻倍率（0 = 原地）, rear: 0~1 人立怒吼, swing: 0~1 揮鐮進度 }
 */
export function animatePursuer(delta, opts = {}) {
    if (!pursuerRig || delta <= 0) return;
    const gallop = opts.gallop ?? 1;
    const rear = opts.rear ?? 0;
    const swing = opts.swing ?? -1;
    gallopPhase += delta * Math.max(0.6, gallop) * 8.5;
    if (monsterAnimator) {
        let target;
        if (rear > 0.05) target = monsterPose('roar', animClock, { amount: rear });
        else if (swing >= 0) target = monsterPose('swing', animClock, { progress: swing });
        else if (gallop > 0.3) target = monsterPose(gallop > 1.5 ? 'charge' : 'gallop', animClock, { phase: gallopPhase });
        else target = monsterPose('idle', animClock);
        monsterAnimator.apply(target, 1 - Math.exp(-delta * 10));
    }
    if (pursuerMagicMaterial) {
        pursuerMagicMaterial.opacity = (0.3 + Math.sin(gallopPhase * 0.7) * 0.12) * (pursuerMagicMaterial.userData.fade ?? 1);
    }
}

export function updatePowerupVisuals(state, delta) {
    const px = playerRoot.position.x;
    const py = playerRoot.position.y;
    const pz = playerRoot.position.z;
    const hasJetpack = state.jetpackPhase !== 'inactive';
    const hasShoes = state.activePowerups.shoes > 0;
    const hasShield = state.boardCharges > 0;
    const hasMagnet = state.activePowerups.magnet > 0;
    const hasSurfboard = state.activePowerups.surfboard > 0;

    powerupGear.jetpack.visible = hasJetpack;
    powerupGear.shoes.visible = hasShoes;
    powerupGear.shield.visible = hasShield;
    powerupGear.magnet.visible = hasMagnet;

    if (boardModel) {
        boardModel.visible = savedData.selectedBoard !== 'metro' || hasSurfboard;
        if (boardGlowMesh) {
            boardGlowMesh.visible = hasSurfboard;
            if (hasSurfboard) {
                boardGlowMesh.material.opacity = 0.45 + Math.sin(state.elapsedGameTime * 14) * 0.2;
            }
        }
    }

    if (characterModel) {
        const trickAxis = state.trickAxis || 'x';
        const trickProgress = state.stuntAngle / (Math.PI * 2);
        if (state.stuntInProgress && trickAxis === 'x') {
            // 前空翻（模型面向 -Z，繞 X 軸正向旋轉即為向前翻滾）
            characterModel.rotation.x = state.stuntAngle;
            characterModel.rotation.z = 0;
        } else if (state.stuntInProgress && trickAxis === 'z') {
            // 螺旋翻（側滾＋半圈前翻）
            characterModel.rotation.z = state.stuntAngle;
            characterModel.rotation.x = Math.sin(trickProgress * Math.PI) * 0.9;
        } else if (state.stuntInProgress && trickAxis === 'grab') {
            // 超人抓板：身體前傾伸展再收回
            // 超人：整個身體往前俯衝（四肢伸展由骨架動畫負責）
            characterModel.rotation.x = Math.sin(trickProgress * Math.PI) * 0.35;
            characterModel.rotation.z = Math.sin(trickProgress * Math.PI * 2) * 0.12;
        } else {
            const targetTilt = state.jetpackPhase === 'cruise' ? -0.32 : (state.grindRail ? 0.12 : 0);
            characterModel.rotation.x = THREE.MathUtils.lerp(characterModel.rotation.x, targetTilt, 1 - Math.exp(-delta * 10));
            // y 軸旋轉（360 轉體）由 main.js 每幀寫入；z 軸回正
            const targetRoll = state.grindRail ? Math.sin(state.elapsedGameTime * 9) * 0.08 : 0;
            characterModel.rotation.z = THREE.MathUtils.lerp(characterModel.rotation.z, targetRoll, 1 - Math.exp(-delta * 12));
        }
        const targetFootOffset = hasSurfboard ? 0.16 : 0;
        characterModel.position.y = THREE.MathUtils.lerp(characterModel.position.y, CHARACTER_PIVOT + targetFootOffset, 1 - Math.exp(-delta * 14));
    }

    if (hasShield && shieldWireMesh) {
        shieldWireMesh.rotation.y += delta * 1.8;
        shieldWireMesh.rotation.z = Math.sin(state.elapsedGameTime * 2.5) * 0.18;
    }
    if (hasMagnet) {
        powerupGear.magnet.position.y = Math.sin(state.elapsedGameTime * 6) * 0.08;
        powerupGear.magnet.rotation.y = Math.sin(state.elapsedGameTime * 3.5) * 0.25;
    }

    if (state.gameState !== 'running') return;

    particleEmitClock += delta;
    if (particleEmitClock < 0.035) return;
    particleEmitClock = 0;

    // 空中特技翻滾軌跡光粒
    if (state.stuntInProgress) {
        spawnParticle({
            x: px + (Math.random() - 0.5) * 0.7,
            y: py + 0.9 + (Math.random() - 0.5) * 0.7,
            z: pz + (Math.random() - 0.5) * 0.7,
            vx: (Math.random() - 0.5) * 1.5,
            vy: (Math.random() - 0.5) * 1.5,
            vz: 1.8 + Math.random(),
            color: Math.random() < 0.5 ? 0x7ef9ff : 0xffe066,
            size: 0.75,
            life: 0.28
        });
    }

    if (hasJetpack) {
        for (const side of [-1, 1]) {
            spawnParticle({
                x: px + side * 0.18 + (Math.random() - 0.5) * 0.06,
                y: py + 0.62,
                z: pz + 0.34,
                vx: (Math.random() - 0.5) * 0.9,
                vy: -4.2 - Math.random() * 2.2,
                vz: 2.2 + Math.random() * 1.5,
                color: Math.random() < 0.55 ? 0xff7b29 : 0x7ef9ff,
                size: 0.95 + Math.random() * 0.4,
                life: 0.26
            });
        }
    }

    if (hasShoes && Math.random() < 0.65) {
        const side = Math.random() < 0.5 ? -1 : 1;
        spawnParticle({
            x: px + side * 0.22 + (Math.random() - 0.5) * 0.15,
            y: py + 0.14,
            z: pz + 0.1,
            vx: (Math.random() - 0.5) * 1.1,
            vy: 0.6 + Math.random() * 1.1,
            vz: 1.6 + Math.random() * 1.2,
            color: Math.random() < 0.6 ? 0x3be8b0 : 0xffe066,
            size: 0.6,
            life: 0.32
        });
    }

    if (hasShield && Math.random() < 0.55) {
        const angle = Math.random() * Math.PI * 2;
        spawnParticle({
            x: px + Math.cos(angle) * 1.12,
            y: py + 0.35 + Math.random() * 1.4,
            z: pz + Math.sin(angle) * 1.12,
            vx: -Math.sin(angle) * 0.8,
            vy: 0.85,
            vz: Math.cos(angle) * 0.8,
            color: Math.random() < 0.5 ? 0x73f7ff : 0xb381ff,
            size: 0.5,
            life: 0.36
        });
    }

    if (hasMagnet && Math.random() < 0.7) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 1.45;
        spawnParticle({
            x: px + Math.cos(angle) * radius,
            y: py + 2.25 + (Math.random() - 0.5) * 0.35,
            z: pz + Math.sin(angle) * radius,
            vx: -Math.cos(angle) * 3.4,
            vy: (Math.random() - 0.5) * 0.4,
            vz: -Math.sin(angle) * 3.4,
            color: Math.random() < 0.5 ? 0xff4b6e : 0xffccd5,
            size: 0.55,
            life: 0.3
        });
    }

    if (hasSurfboard) {
        for (const side of [-0.26, 0.26]) {
            spawnParticle({
                x: px + side + (Math.random() - 0.5) * 0.08,
                y: py + 0.08,
                z: pz + 0.85,
                vx: side * 0.9,
                vy: 0.25 + Math.random() * 0.4,
                vz: 3.5 + Math.random() * 2.0,
                color: Math.random() < 0.6 ? 0x35b9ff : 0xdbf4ff,
                size: 0.75,
                life: 0.28
            });
        }
    }

    if (state.movementState === 'sliding' && !hasJetpack && Math.random() < 0.75) {
        spawnParticle({
            x: px + (Math.random() - 0.5) * 0.45,
            y: py + 0.08,
            z: pz + 0.3,
            vx: (Math.random() - 0.5) * 1.8,
            vy: 0.5 + Math.random() * 0.9,
            vz: 2.2 + Math.random() * 1.4,
            color: Math.random() < 0.4 ? 0xffd166 : 0xd8e2dc,
            size: 0.65,
            life: 0.28,
            gravity: 3
        });
    }
}