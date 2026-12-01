// Boss 與空中小怪的外部模型（皆為 CC0 授權）
//  - 鐵骸機兵：RobotExpressive.glb（Tomás Laulhé / Quaternius，CC0；取自 three.js 範例）
//  - 砲擊無人機、天眼母艦：enemy-flying.glb（Kenney Starter Kit FPS，CC0）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { scene, applyHorizonCurve } from './scene.js';

const loader = new GLTFLoader();
let robotGltf = null;
let droneGltf = null;
let colossus = null;
let hive = null;

export const assetsReady = Promise.allSettled([
    loader.loadAsync('./assets/models/robot-expressive.glb').then((gltf) => { robotGltf = gltf; }),
    loader.loadAsync('./assets/models/enemy-flying.glb').then((gltf) => { droneGltf = gltf; })
]);

export function hasBossModel(kind) {
    if (kind === 'colossus') return Boolean(robotGltf);
    if (kind === 'hive') return Boolean(droneGltf);
    return true;
}

function prepareMaterials(root, tint) {
    root.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.frustumCulled = false;
        const list = Array.isArray(child.material) ? child.material : [child.material];
        const next = list.map((material) => {
            const m = material.clone();
            tint?.(m);
            m.userData.baseEmissive = m.emissive ? m.emissive.clone() : null;
            m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 1;
            return applyHorizonCurve(m);
        });
        child.material = Array.isArray(child.material) ? next : next[0];
    });
}

function setOpacity(root, opacity) {
    root.traverse((child) => {
        if (!child.isMesh) return;
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
            const fading = opacity < 0.999;
            if (material.transparent !== fading) {
                material.transparent = fading;
                material.needsUpdate = true;
            }
            material.opacity = opacity;
        }
    });
}

function setFlash(root, amount) {
    root.traverse((child) => {
        if (!child.isMesh) return;
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
            if (!material.emissive || !material.userData.baseEmissive) continue;
            material.emissive.copy(material.userData.baseEmissive).lerp(new THREE.Color(0xffffff), amount);
            material.emissiveIntensity = material.userData.baseEmissiveIntensity + amount * 1.5;
        }
    });
}

// ═════════════ 鐵骸機兵 ═════════════
function buildColossus() {
    const root = new THREE.Group();
    const model = robotGltf.scene;
    prepareMaterials(model, (m) => {
        if (m.name === 'Main') {
            m.color.set(0x3b3f4a);
            m.metalness = 0.75;
            m.roughness = 0.35;
        } else if (m.name === 'Grey') {
            m.color.set(0x9aa0aa);
            m.metalness = 0.8;
            m.roughness = 0.3;
        } else if (m.name === 'Black') {
            // 眼睛與關節：紅色發光
            m.color.set(0x220000);
            m.emissive = new THREE.Color(0xff1a1a);
            m.emissiveIntensity = 1.6;
        }
        if (!m.emissive) m.emissive = new THREE.Color(0x000000);
    });
    root.add(model);
    // 背後的蒸汽排氣管＋胸口核心
    const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 16, 12),
        applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xff3300, emissive: 0xff3300, emissiveIntensity: 2.5 }))
    );
    core.position.set(0, 2.55, 0.62);
    root.add(core);
    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    for (const clip of robotGltf.animations) actions[clip.name] = mixer.clipAction(clip);
    for (const name of ['Jump', 'Punch', 'Death', 'Sitting', 'Standing', 'No', 'Yes', 'Wave', 'ThumbsUp']) {
        if (!actions[name]) continue;
        actions[name].setLoop(THREE.LoopOnce, 1);
        actions[name].clampWhenFinished = true;
    }
    let current = null;
    const actor = {
        kind: 'colossus',
        root,
        core,
        mixer,
        play(name, { fade = 0.18, speed = 1, restart = false } = {}) {
            const next = actions[name];
            if (!next) return;
            if (current === next && !restart) {
                next.timeScale = speed;
                return;
            }
            next.reset();
            next.timeScale = speed;
            next.play();
            if (current && current !== next) current.crossFadeTo(next, fade, false);
            current = next;
        },
        update(delta) {
            mixer.update(delta);
            core.material.emissiveIntensity = 2 + Math.sin(performance.now() * 0.01) * 0.8;
        },
        setOpacity: (o) => setOpacity(root, o),
        setFlash: (a) => setFlash(root, a)
    };
    root.visible = false;
    scene.add(root);
    return actor;
}

// ═════════════ 天眼母艦 ═════════════
function droneClone() {
    const model = droneGltf.scene.clone(true);
    return model;
}

function buildHive() {
    const root = new THREE.Group();
    const body = droneClone();
    prepareMaterials(body, (m) => {
        m.color.set(0x8a7fff);
        m.emissive = new THREE.Color(0x220044);
        m.emissiveIntensity = 1;
    });
    body.scale.setScalar(4.2);
    root.add(body);
    // 腹部巨大魔眼
    const eyeMat = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xff2255, emissive: 0xff1144, emissiveIntensity: 2.4 }));
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.8, 24, 16), eyeMat);
    eye.position.set(0, -0.5, 0.9);
    root.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), applyHorizonCurve(new THREE.MeshBasicMaterial({ color: 0x050008 })));
    pupil.position.set(0, -0.5, 1.55);
    pupil.scale.z = 0.4;
    root.add(pupil);
    // 環繞的尖刺光環
    const ring = new THREE.Group();
    const spikeMat = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x2a2440, metalness: 0.8, roughness: 0.3, emissive: 0x330055, emissiveIntensity: 0.6 }));
    for (let i = 0; i < 10; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.1, 6), spikeMat);
        const a = (i / 10) * Math.PI * 2;
        spike.position.set(Math.cos(a) * 2.9, 0, Math.sin(a) * 2.9);
        spike.rotation.z = -Math.PI / 2;
        spike.rotation.y = -a;
        ring.add(spike);
    }
    root.add(ring);
    // 四台護衛砲台
    const turrets = [];
    for (let i = 0; i < 4; i++) {
        const turret = droneClone();
        prepareMaterials(turret);
        turret.scale.setScalar(0.8);
        root.add(turret);
        turrets.push(turret);
    }
    const actor = {
        kind: 'hive',
        root,
        eye,
        pupil,
        play() {},
        update(delta, t = performance.now() / 1000) {
            ring.rotation.y += delta * 1.2;
            turrets.forEach((turret, i) => {
                const a = t * 1.6 + (i / turrets.length) * Math.PI * 2;
                turret.position.set(Math.cos(a) * 3.8, Math.sin(t * 3 + i) * 0.4 + 0.3, Math.sin(a) * 1.6);
                turret.rotation.y = 0;
            });
            eyeMat.emissiveIntensity = 2 + Math.sin(t * 6) * 0.6;
        },
        lookAt(dx) {
            pupil.position.x = THREE.MathUtils.clamp(dx * 0.12, -0.35, 0.35);
        },
        setOpacity: (o) => setOpacity(root, o),
        setFlash: (a) => setFlash(root, a)
    };
    root.visible = false;
    scene.add(root);
    return actor;
}

export function getBossActor(kind) {
    if (kind === 'colossus') {
        if (!robotGltf) return null;
        if (!colossus) colossus = buildColossus();
        return colossus;
    }
    if (kind === 'hive') {
        if (!droneGltf) return null;
        if (!hive) hive = buildHive();
        return hive;
    }
    return null;
}

/** 砲擊無人機小怪的模型（失敗時回傳 null，改用程序化模型） */
export function createDroneModel() {
    if (!droneGltf) return null;
    const model = droneClone();
    prepareMaterials(model);
    model.scale.setScalar(0.85);
    model.traverse((child) => { if (child.isMesh) child.castShadow = false; });
    return model;
}
