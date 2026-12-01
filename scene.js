import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
    BASE_FOV,
    LANE_SPACING,
    SEGMENT_LENGTH,
    SEGMENT_COUNT,
    SCENE_DISTRICT_LENGTH,
    SCENE_LOOKS
} from './config.js';
import { savedData } from './storage.js';
import {
    initJapanScene,
    addMachiya,
    addZakkyo,
    addTrackWall,
    addUtilityPole,
    addVendingMachines,
    addTree,
    addStoneLantern,
    addTorii,
    addSenbonTorii,
    addNobori,
    addLanternString,
    addPagoda,
    addRadioTower,
    addNeonTower,
    addNeonGate,
    createSky,
    updateSky,
    applyJapanPalette
} from './japan-scene.js';
import {
    toTexture,
    createGravelTexture,
    createTrackBedTexture,
    createGroundTexture,
    createGraffitiWallTexture,
    createBrickFacadeTextures,
    createRoofTexture,
    createChainLinkTexture,
    createBillboardTexture,
    createTrainSideTexture,
    createTrainFrontTexture,
    createStripeTexture,
    createDuckSignTexture,
    createRampTexture,
    TRAIN_LIVERIES
} from './textures.js';

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 45, 150);

export const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 4, 10);
camera.lookAt(0, 1, -6);

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.domElement.id = 'game-canvas';
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
scene.add(ambientLight);

export const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
dirLight.position.set(10, 22, 12);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(1024, 1024);
dirLight.shadow.camera.near = 2;
dirLight.shadow.camera.far = 70;
dirLight.shadow.camera.left = -16;
dirLight.shadow.camera.right = 16;
dirLight.shadow.camera.top = 24;
dirLight.shadow.camera.bottom = -20;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);
scene.add(dirLight.target);

// 彎道視覺：數值越大，前方軌道向左右彎得越多（由 main.js 的甩尾彎道系統控制）
export const curveUniforms = { bend: { value: 0 } };

// 地鐵跑酷經典弧形地平線曲率著色器（＋左右彎道）
export function applyHorizonCurve(material) {
    if (!material || material.userData.horizonCurved) return material;
    material.userData.horizonCurved = true;
    material.customProgramCacheKey = () => 'city-dash-horizon-curve-v2';
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uCurveBend = curveUniforms.bend;
        shader.vertexShader = 'uniform float uCurveBend;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
            '#include <project_vertex>',
            `
            vec4 mvPosition = vec4( transformed, 1.0 );
            #ifdef USE_INSTANCING
                mvPosition = instanceMatrix * mvPosition;
            #endif
            mvPosition = modelViewMatrix * mvPosition;
            float horizonDist = max( 0.0, -mvPosition.z - 14.0 );
            mvPosition.y -= horizonDist * horizonDist * 0.00115;
            float bendDist = max( 0.0, -mvPosition.z - 6.0 );
            mvPosition.x += bendDist * bendDist * uCurveBend;
            gl_Position = projectionMatrix * mvPosition;
            `
        );
    };
    return material;
}

// 動態鏡頭震動系統
const cameraShakes = [];
let shakeClock = 0;

export function triggerCameraShake(intensity = 0.2, duration = 0.3) {
    cameraShakes.push({ intensity, duration, elapsed: 0 });
}

export function clearCameraShakes() {
    cameraShakes.length = 0;
}

export function getCameraShakeOffset(delta) {
    shakeClock += delta;
    let totalAmp = 0;
    for (let i = cameraShakes.length - 1; i >= 0; i--) {
        const s = cameraShakes[i];
        s.elapsed += delta;
        if (s.elapsed >= s.duration) {
            cameraShakes.splice(i, 1);
            continue;
        }
        const decay = 1 - s.elapsed / s.duration;
        totalAmp += s.intensity * decay * decay;
    }
    if (totalAmp <= 0.0001) return { x: 0, y: 0, roll: 0 };
    return {
        x: Math.sin(shakeClock * 74) * totalAmp,
        y: Math.cos(shakeClock * 61) * totalAmp * 0.55,
        roll: Math.sin(shakeClock * 53) * totalAmp * 0.08
    };
}

// 共用幾何體與材質（供世界物件與跑道段共用）
export const sharedGeometries = {
    coin: new THREE.TorusGeometry(0.28, 0.09, 8, 16),
    trainBody: new THREE.BoxGeometry(2.1, 2.6, 14, 1, 1, 6),
    trainRoof: new THREE.BoxGeometry(2.2, 0.1, 14.1, 1, 1, 6),
    trainFront: new THREE.BoxGeometry(1.65, 0.52, 0.12),
    trainRamp: new THREE.BoxGeometry(2.2, 0.16, 6, 1, 1, 3),
    trainRampRail: new THREE.BoxGeometry(0.12, 0.2, 6, 1, 1, 3),
    trainHeadlight: new THREE.BoxGeometry(0.24, 0.16, 0.1),
    trainWindow: new THREE.BoxGeometry(0.06, 0.65, 1.25),
    trainWheel: new THREE.CylinderGeometry(0.2, 0.2, 0.15, 10),
    trainBogie: new THREE.BoxGeometry(1.7, 0.42, 2.6),
    trainRoofUnit: new THREE.BoxGeometry(1.3, 0.28, 2.2),
    trainCoupler: new THREE.BoxGeometry(0.3, 0.25, 0.5),
    powerup: new THREE.OctahedronGeometry(0.48, 0)
};

export const sharedMaterials = {
    coin: applyHorizonCurve(new THREE.MeshStandardMaterial({
        color: 0xffd64b,
        emissive: 0x68410a,
        emissiveIntensity: 0.45,
        metalness: 0.7,
        roughness: 0.24
    })),
    trains: [
        applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x278b98, metalness: 0.4, roughness: 0.36 })),
        applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xd7e9e9, metalness: 0.3, roughness: 0.35 }))
    ],
    trainFront: applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x164f5b, metalness: 0.35, roughness: 0.4 })),
    trainHeadlight: applyHorizonCurve(new THREE.MeshStandardMaterial({
        color: 0xffe6a1,
        emissive: 0xffb52e,
        emissiveIntensity: 0.65
    })),
    trainWindow: applyHorizonCurve(new THREE.MeshStandardMaterial({
        color: 0x203c50,
        emissive: 0x122430,
        emissiveIntensity: 0.25,
        metalness: 0.25,
        roughness: 0.25
    })),
    trainWheel: applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x28343a, metalness: 0.6 })),
    obstacles: {
        wood: applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xf0a33a, roughness: 0.8 })),
        red: applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xd9534f, roughness: 0.7 })),
        metal: applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x455b67, metalness: 0.45, roughness: 0.45 })),
        warning: applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xffd45c, emissive: 0x5c3b0a, emissiveIntensity: 0.3 }))
    }
};

// 彩繪列車：每種塗裝一組 [右側, 左側, 車頂, 車底, 車頭, 車尾] 材質
const flatTrainSurface = color => applyHorizonCurve(new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.45 }));
sharedMaterials.trainLiveries = TRAIN_LIVERIES.map((livery, index) => {
    const side = applyHorizonCurve(new THREE.MeshStandardMaterial({
        map: toTexture(createTrainSideTexture(livery, 51 + index * 7)),
        metalness: 0.3,
        roughness: 0.42
    }));
    const front = createTrainFrontTexture(livery);
    const frontMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({
        map: toTexture(front.map),
        emissiveMap: toTexture(front.emissive),
        emissive: 0xffffff,
        emissiveIntensity: 0.9,
        metalness: 0.3,
        roughness: 0.4
    }));
    const roof = flatTrainSurface(0x9aa3a8);
    const under = flatTrainSurface(0x2a2f33);
    const back = flatTrainSurface(new THREE.Color(livery.base).getHex());
    return [side, side, roof, under, frontMaterial, back];
});
sharedMaterials.trainRoofUnit = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x7d878d, metalness: 0.5, roughness: 0.5 }));
sharedMaterials.trainRamp = applyHorizonCurve(new THREE.MeshStandardMaterial({
    map: toTexture(createRampTexture(), { repeatX: 1, repeatY: 2 }),
    metalness: 0.5,
    roughness: 0.5
}));
// 障礙物：紅白條紋路障、黃黑警示、下蹲提示牌、車擋紅燈
sharedMaterials.obstacles.stripeRed = applyHorizonCurve(new THREE.MeshStandardMaterial({
    map: toTexture(createStripeTexture('#f4f4f4', '#e23b32', 6)), roughness: 0.6
}));
sharedMaterials.obstacles.stripeHazard = applyHorizonCurve(new THREE.MeshStandardMaterial({
    map: toTexture(createStripeTexture('#ffcc1a', '#1c1c1c', 5)), roughness: 0.6
}));
sharedMaterials.obstacles.duckSign = applyHorizonCurve(new THREE.MeshStandardMaterial({
    map: toTexture(createDuckSignTexture()), emissive: 0x332500, emissiveIntensity: 0.4, roughness: 0.5
}));
sharedMaterials.obstacles.redLamp = applyHorizonCurve(new THREE.MeshStandardMaterial({
    color: 0xff3b30, emissive: 0xff1a0d, emissiveIntensity: 1.4
}));
sharedMaterials.obstacles.orangeLamp = applyHorizonCurve(new THREE.MeshStandardMaterial({
    color: 0xffa31a, emissive: 0xff8a00, emissiveIntensity: 1.2
}));
sharedMaterials.obstacles.concrete = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x9c978d, roughness: 0.95 }));
for (const mat of Object.values(sharedMaterials.obstacles)) mat.userData.shared = true;

function createSceneLandmarks(segment, index) {
    function addSkylineTower(group, side, sideIndex, bodyMaterial, trimMaterial, style) {
        const variation = index + sideIndex;
        const width = 4.6 + (variation % 2) * 0.8;
        const depth = 5.2 + (variation % 3) * 0.7;
        const height = style === 'sunset' ? 9 + (variation % 3) * 2 : 13 + (variation % 3) * 3;
        const x = side * (24 + (variation % 2) * 5);
        const z = ((variation % 3) - 1) * 9;

        const tower = new THREE.Mesh(buildingGeometry, bodyMaterial);
        tower.scale.set(width, height, depth);
        tower.position.set(x, height / 2 - 0.08, z);
        group.add(tower);

        const roof = new THREE.Mesh(buildingGeometry, trimMaterial);
        roof.scale.set(width * 1.08, 0.28, depth * 1.08);
        roof.position.set(x, height - 0.08, z);
        group.add(roof);

        const windowRows = Math.min(4, Math.floor((height - 2) / 2.4));
        for (let row = 0; row < windowRows; row++) {
            for (const column of [-1, 1]) {
                const windowMesh = new THREE.Mesh(windowGeometry, windowMaterials[0]);
                windowMesh.position.set(x + column * width * 0.23, 1.7 + row * 2.3, z + depth / 2 + 0.045);
                group.add(windowMesh);
            }
        }

        if (style === 'neon') {
            for (const [stripIndex, row] of [0.35, 0.72].entries()) {
                const lightStrip = new THREE.Mesh(neonBarGeometry, neonMaterials[(variation + stripIndex) % 2 + 1]);
                lightStrip.scale.x = width * 0.82;
                lightStrip.position.set(x, height * row, z + depth / 2 + 0.14);
                group.add(lightStrip);
            }
        } else {
            const mast = new THREE.Mesh(rooftopLegGeometry, trimMaterial);
            mast.position.set(x + side * width * 0.28, height + 0.72, z);
            group.add(mast);
        }
    }

    // ── 晴天下町：遠方高樓、紅白電波塔、盛開的櫻花 ──
    const city = new THREE.Group();
    city.userData.theme = 'city';
    for (const side of [-1, 1]) addSkylineTower(city, side, side < 0 ? 0 : 1, cityMaterials[0], cityMaterials[1], 'city');
    if (index % 6 === 1) addRadioTower(city, (index % 12 === 1 ? -1 : 1) * 34, -6, 1.1);
    for (const side of [-1, 1]) {
        if ((index + (side > 0 ? 1 : 0)) % 2 === 0) addTree(city, side * 8.4, index % 3 === 0 ? -3 : 5, 'sakura', 1.05);
    }
    segment.add(city);

    // ── 夕暮古都：五重塔、楓紅、石燈籠、祭典燈籠串 ──
    const sunset = new THREE.Group();
    sunset.userData.theme = 'sunset';
    for (const side of [-1, 1]) addSkylineTower(sunset, side, side < 0 ? 1 : 0, sunsetMaterials[0], sunsetMaterials[1], 'sunset');
    if (index % 5 === 1) addPagoda(sunset, (index % 10 === 1 ? 1 : -1) * 24, -4, 1);
    for (const side of [-1, 1]) {
        if ((index + (side > 0 ? 1 : 0)) % 2 === 0) addTree(sunset, side * 8.4, index % 3 === 0 ? -3 : 5, 'maple', 1);
        if ((index + (side > 0 ? 0 : 1)) % 3 === 0) addStoneLantern(sunset, side * 7.2, 13);
    }
    if (index % 2 === 0) addLanternString(sunset, -10, 0.7);
    segment.add(sunset);

    // ── 夜之繁華街：大型霓虹招牌、入口拱門、燈籠串 ──
    const neon = new THREE.Group();
    neon.userData.theme = 'neon';
    for (const side of [-1, 1]) addSkylineTower(neon, side, side < 0 ? 0 : 1, neonMaterials[0], neonMaterials[1], 'neon');
    for (const side of [-1, 1]) addNeonTower(neon, side * (BUILDING_FRONT_X - 0.3), (index % 2 ? -1 : 1) * 6 + side, index + (side > 0 ? 1 : 0));
    if (index % 5 === 3) addNeonGate(neon, -10);
    else if (index % 2 === 1) addLanternString(neon, -10, 0.5);
    segment.add(neon);

    segment.userData.sceneLandmarks = [city, sunset, neon];
    segment.userData.moduleIndex = index;
}


function setSegmentTheme(segment, themeId) {
    for (const group of segment.userData.sceneLandmarks || []) {
        group.visible = group.userData.theme === themeId;
    }
}

// ───────────────────── 地鐵調車場場景 ─────────────────────
// 三條軌道（碎石道床＋枕木＋鋼軌），兩側為塗鴉混凝土牆／鐵絲網、
// 電車線桿、紅磚倉庫（防火梯、屋頂水塔、廣告看板），偶爾出現車站月台與高架陸橋。
const BUILDING_FRONT_X = 10.2;
const trackSegments = [];
initJapanScene(applyHorizonCurve);
createSky(scene);

const tex = {
    gravel: toTexture(createGravelTexture(3), { repeatX: 3, repeatY: 10 }),
    trackBed: toTexture(createTrackBedTexture(7), { repeatX: 1, repeatY: 10 }),
    ground: toTexture(createGroundTexture(11), { repeatX: 20, repeatY: 8 }),
    walls: [21, 22, 23, 24].map(seed => toTexture(createGraffitiWallTexture(seed), { repeatX: 2.5, repeatY: 1 })),
    roof: toTexture(createRoofTexture(41), { repeatX: 3, repeatY: 3 }),
    chainLink: toTexture(createChainLinkTexture(), { repeatX: 13, repeatY: 1.2 }),
    billboards: [0, 1, 2, 3].map(variant => toTexture(createBillboardTexture(variant)))
};
const brickTextures = [31, 32].map(seed => {
    const result = createBrickFacadeTextures(seed);
    return { map: toTexture(result.map), emissive: toTexture(result.emissive) };
});

const groundGeometry = new THREE.PlaneGeometry(100, SEGMENT_LENGTH, 1, 16);
const ballastGeometry = new THREE.PlaneGeometry(10.4, SEGMENT_LENGTH, 1, 16);
const ballastShoulderGeometry = new THREE.BoxGeometry(0.9, 0.35, SEGMENT_LENGTH, 1, 1, 16);
const trackBedGeometry = new THREE.PlaneGeometry(2.3, SEGMENT_LENGTH, 1, 16);
const railGeometry = new THREE.BoxGeometry(0.09, 0.15, SEGMENT_LENGTH, 1, 1, 16);
const railFootGeometry = new THREE.BoxGeometry(0.2, 0.03, SEGMENT_LENGTH, 1, 1, 16);
const wallGeometry = new THREE.BoxGeometry(0.4, 2.6, SEGMENT_LENGTH, 1, 1, 16);
const wallCapGeometry = new THREE.BoxGeometry(0.55, 0.14, SEGMENT_LENGTH, 1, 1, 16);
const fenceGeometry = new THREE.PlaneGeometry(SEGMENT_LENGTH, 3, 16, 1);
const fencePostGeometry = new THREE.CylinderGeometry(0.05, 0.05, 3.1, 6);
const mastGeometry = new THREE.BoxGeometry(0.22, 10.2, 0.22);
const mastArmGeometry = new THREE.BoxGeometry(5.2, 0.12, 0.12);
const crossBeamGeometry = new THREE.BoxGeometry(10.4, 0.22, 0.22);
const dropperGeometry = new THREE.BoxGeometry(0.03, 0.5, 0.03);
const contactWireGeometry = new THREE.CylinderGeometry(0.018, 0.018, SEGMENT_LENGTH, 4, 16);
const signalPostGeometry = new THREE.CylinderGeometry(0.07, 0.07, 3.6, 6);
const signalHeadGeometry = new THREE.BoxGeometry(0.32, 0.8, 0.26);
const signalLampGeometry = new THREE.CircleGeometry(0.09, 10);
const fireEscapePlatformGeometry = new THREE.BoxGeometry(0.9, 0.06, 3.2);
const fireEscapeRailGeometry = new THREE.BoxGeometry(0.04, 0.8, 3.2);
const fireEscapeStairGeometry = new THREE.BoxGeometry(0.45, 0.04, 3.4);
const billboardGeometry = new THREE.PlaneGeometry(6, 3);
const billboardFrameGeometry = new THREE.BoxGeometry(0.2, 3.3, 6.3);
const billboardLegGeometry = new THREE.BoxGeometry(0.16, 4, 0.16);
const dumpsterGeometry = new THREE.BoxGeometry(1.1, 1.1, 1.9);
const dumpsterLidGeometry = new THREE.BoxGeometry(1.2, 0.1, 2);
const crateGeometry = new THREE.BoxGeometry(0.9, 0.9, 0.9);
const coneGeometry = new THREE.ConeGeometry(0.2, 0.55, 10);
const bushGeometry = new THREE.IcosahedronGeometry(1, 1);
const platformGeometry = new THREE.BoxGeometry(4.6, 1.05, SEGMENT_LENGTH * 0.7);
const platformEdgeGeometry = new THREE.BoxGeometry(0.35, 0.03, SEGMENT_LENGTH * 0.7);
const canopyGeometry = new THREE.BoxGeometry(4.2, 0.18, SEGMENT_LENGTH * 0.6);
const canopyPillarGeometry = new THREE.CylinderGeometry(0.1, 0.1, 3.1, 8);
const benchGeometry = new THREE.BoxGeometry(0.5, 0.45, 2);
const bridgeDeckGeometry = new THREE.BoxGeometry(36, 1.3, 4.2);
const bridgePierGeometry = new THREE.BoxGeometry(1.2, 11.6, 3.2);
const bridgeRailGeometry = new THREE.BoxGeometry(36, 0.9, 0.12);
const windowGeometry = new THREE.BoxGeometry(0.62, 0.78, 0.08);
const lampPostGeometry = new THREE.CylinderGeometry(0.055, 0.09, 6, 6);
const lampArmGeometry = new THREE.BoxGeometry(1.1, 0.08, 0.08);
const lampGeometry = new THREE.BoxGeometry(0.5, 0.16, 0.34);
const buildingGeometry = new THREE.BoxGeometry(1, 1, 1);
const rooftopGeometry = new THREE.CylinderGeometry(0.75, 0.9, 1.1, 7);
const rooftopCapGeometry = new THREE.ConeGeometry(0.92, 0.55, 7);
const rooftopLegGeometry = new THREE.CylinderGeometry(0.045, 0.055, 1.5, 5);
const awningGeometry = new THREE.BoxGeometry(3.2, 0.18, 1.25);
const awningStripeGeometry = new THREE.BoxGeometry(3.22, 0.08, 0.12);
const neonPanelGeometry = new THREE.BoxGeometry(1.3, 3.2, 0.22);
const neonBarGeometry = new THREE.BoxGeometry(1.05, 0.1, 0.28);

const groundMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ map: tex.ground, roughness: 1 }));
const roadMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ map: tex.gravel, roughness: 1 }));
const sleeperMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ map: tex.trackBed, roughness: 0.95 }));
const railMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xb7c0c5, metalness: 0.85, roughness: 0.25 }));
const railFootMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x5b4a3e, metalness: 0.4, roughness: 0.7 }));
const markingMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xd7d2c8, roughness: 0.9 }));
const edgeMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xf0b64d, roughness: 0.6 }));
const wallMaterials = tex.walls.map(map => applyHorizonCurve(new THREE.MeshStandardMaterial({ map, roughness: 0.92 })));
const fenceMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({
    map: tex.chainLink,
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    metalness: 0.5,
    roughness: 0.5
}));
const brickMaterials = brickTextures.map(({ map, emissive }) => applyHorizonCurve(new THREE.MeshStandardMaterial({
    map,
    emissiveMap: emissive,
    emissive: 0xffd77b,
    emissiveIntensity: 0.35,
    roughness: 0.9
})));
const roofMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ map: tex.roof, roughness: 1 }));
const billboardMaterials = tex.billboards.map(map => applyHorizonCurve(new THREE.MeshStandardMaterial({
    map,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: 0.25,
    roughness: 0.6
})));
const windowMaterials = [
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xffd77b, emissive: 0x624219, emissiveIntensity: 0.35 })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x7db3c7, metalness: 0.25, roughness: 0.35 }))
];
const trunkMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x72523b }));
const foliageMaterials = [
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x3c985b, roughness: 1, flatShading: true })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x70b74d, roughness: 1, flatShading: true })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x2d7950, roughness: 1, flatShading: true }))
];
const planterMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x2f8a5b, roughness: 0.7 }));
const crateMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.9 }));
const coneMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xff6a1f, roughness: 0.6 }));
const lampMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x263943, metalness: 0.4 }));
const lampLightMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({
    color: 0xffe6a1,
    emissive: 0xffb547,
    emissiveIntensity: 0.8
}));
const signalLampMaterials = [
    applyHorizonCurve(new THREE.MeshBasicMaterial({ color: 0x38ff7a })),
    applyHorizonCurve(new THREE.MeshBasicMaterial({ color: 0xff3b30 }))
];
const fireEscapeMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x5d6a72, metalness: 0.6, roughness: 0.45 }));
const concreteMaterial = applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xbab5ab, roughness: 0.95 }));
const buildingMaterials = [
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xa65f52 })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xd3a66b })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x668b9e })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x91877d })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x6d8b73 }))
];
const sunsetMaterials = [
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xe7a66f, roughness: 0.88 })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xa85650, roughness: 0.9 })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xffc270, emissive: 0xc85937, emissiveIntensity: 0.65 }))
];
const neonMaterials = [
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x252447, roughness: 0.7 })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x45f0e2, emissive: 0x19bcae, emissiveIntensity: 1.5 })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0xff4cc9, emissive: 0xa3137b, emissiveIntensity: 1.5 }))
];
const cityMaterials = [
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x526c78, metalness: 0.25, roughness: 0.6 })),
    applyHorizonCurve(new THREE.MeshStandardMaterial({ color: 0x354b58, metalness: 0.2, roughness: 0.72 }))
];

// 依建築尺寸調整 BoxGeometry 的 UV，讓磚牆貼圖維持固定比例（tile 公尺一格）
function createTiledBox(width, height, depth, tile = 8) {
    const geometry = new THREE.BoxGeometry(width, height, depth, 1, 4, 1);
    const uv = geometry.attributes.uv;
    const normal = geometry.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
        const nx = Math.abs(normal.getX(i));
        const ny = Math.abs(normal.getY(i));
        let uScale;
        let vScale;
        if (nx > 0.5) { uScale = depth; vScale = height; }
        else if (ny > 0.5) { uScale = width; vScale = depth; }
        else { uScale = width; vScale = height; }
        uv.setXY(i, uv.getX(i) * uScale / tile, uv.getY(i) * vScale / tile);
    }
    return geometry;
}

const buildingGeometries = [
    createTiledBox(8, 8, 12), createTiledBox(8, 12, 10), createTiledBox(9, 16, 14), createTiledBox(8, 8, 16)
];

function addMesh(parent, geometry, material, x, y, z, { cast = false, receive = false, rotX = 0, rotY = 0, rotZ = 0 } = {}) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotX, rotY, rotZ);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    parent.add(mesh);
    return mesh;
}

function addWarehouse(segment, side, z, variant, index) {
    const geometry = buildingGeometries[variant % buildingGeometries.length];
    geometry.computeBoundingBox();
    const size = new THREE.Vector3();
    geometry.boundingBox.getSize(size);
    const x = side * (BUILDING_FRONT_X + size.x / 2);
    const brick = brickMaterials[(index + variant) % brickMaterials.length];
    const building = new THREE.Mesh(geometry, [brick, brick, roofMaterial, roofMaterial, brick, brick]);
    building.position.set(x, size.y / 2 - 0.05, z);
    building.castShadow = true;
    building.receiveShadow = true;
    segment.add(building);
    // 屋頂女兒牆
    const parapet = addMesh(segment, buildingGeometry, buildingMaterials[variant % buildingMaterials.length], x, size.y + 0.15, z);
    parapet.scale.set(size.x + 0.3, 0.35, size.z + 0.3);

    const faceX = side * BUILDING_FRONT_X;
    // 防火梯（面向軌道）
    if (size.y >= 12 || variant % 2 === 0) {
        const floors = Math.floor(size.y / 4);
        for (let f = 1; f < floors; f++) {
            const y = f * 4 - 0.2;
            addMesh(segment, fireEscapePlatformGeometry, fireEscapeMaterial, faceX - side * 0.45, y, z + 1.5);
            addMesh(segment, fireEscapeRailGeometry, fireEscapeMaterial, faceX - side * 0.88, y + 0.4, z + 1.5);
            addMesh(segment, fireEscapeStairGeometry, fireEscapeMaterial, faceX - side * 0.35, y - 2, z + 1.5, { rotX: f % 2 ? 0.62 : -0.62 });
        }
    }
    // 屋頂水塔
    if (variant % 3 !== 1) {
        const tx = x + side * 1.2;
        const ty = size.y + 1.5;
        addMesh(segment, rooftopGeometry, trunkMaterial, tx, ty + 0.6, z - 2, { cast: true });
        addMesh(segment, rooftopCapGeometry, roofMaterial, tx, ty + 1.45, z - 2);
        for (const lx of [-0.5, 0.5]) for (const lz of [-0.5, 0.5]) {
            addMesh(segment, rooftopLegGeometry, lampMaterial, tx + lx, size.y + 0.75, z - 2 + lz);
        }
    }
    // 屋頂廣告看板
    if (variant % 2 === 1) {
        const by = size.y + 3.6;
        const board = addMesh(segment, billboardGeometry, billboardMaterials[index % billboardMaterials.length], faceX + side * 1.4, by, z, { rotY: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
        board.position.x -= side * 0.12;
        addMesh(segment, billboardFrameGeometry, lampMaterial, faceX + side * 1.4, by, z);
        for (const lz of [-2.2, 2.2]) addMesh(segment, billboardLegGeometry, lampMaterial, faceX + side * 1.4, by - 2.6, z + lz);
    }
}

function addCatenary(segment, z) {
    for (const side of [-1, 1]) {
        addMesh(segment, mastGeometry, lampMaterial, side * 4.75, 5.1, z, { cast: true });
        addMesh(segment, mastArmGeometry, lampMaterial, side * 2.4, 9.7, z);
    }
    addMesh(segment, crossBeamGeometry, lampMaterial, 0, 10.1, z);
    for (const laneX of [-LANE_SPACING, 0, LANE_SPACING]) {
        addMesh(segment, dropperGeometry, railMaterial, laneX, 9.45, z);
    }
}

function addSignal(segment, side, z, index) {
    const x = side * 4.3;
    addMesh(segment, signalPostGeometry, lampMaterial, x, 1.8, z);
    addMesh(segment, signalHeadGeometry, lampMaterial, x, 3.7, z);
    addMesh(segment, signalLampGeometry, signalLampMaterials[0], x, 3.88, z + 0.135);
    addMesh(segment, signalLampGeometry, signalLampMaterials[index % 3 === 0 ? 1 : 0], x, 3.55, z + 0.135);
}

function addPlatform(segment, side) {
    const x = side * 6.45;
    addMesh(segment, platformGeometry, concreteMaterial, x, 0.5, 0, { receive: true, cast: true });
    addMesh(segment, platformEdgeGeometry, edgeMaterial, side * 4.32, 1.04, 0);
    addMesh(segment, canopyGeometry, planterMaterial, side * 6.7, 4.4, 0, { cast: true });
    for (let z = -10; z <= 10; z += 5) {
        addMesh(segment, canopyPillarGeometry, lampMaterial, side * 7.6, 2.6, z);
    }
    for (const z of [-7, 3]) addMesh(segment, benchGeometry, crateMaterial, side * 7.9, 1.28, z);
    for (const z of [-12, 0, 12]) {
        addMesh(segment, lampGeometry, lampLightMaterial, side * 6.7, 4.25, z);
    }
}

function addBridge(segment, z, index) {
    const deck = addMesh(segment, bridgeDeckGeometry, wallMaterials[index % wallMaterials.length], 0, 12.25, z, { cast: true });
    deck.receiveShadow = true;
    for (const side of [-1, 1]) {
        addMesh(segment, bridgePierGeometry, concreteMaterial, side * 6.5, 5.8, z, { cast: true });
        addMesh(segment, bridgeRailGeometry, lampMaterial, 0, 13.35, z + side * 2);
    }
}

for (let i = 0; i < SEGMENT_COUNT; i++) {
    const segment = new THREE.Group();
    segment.position.z = -i * SEGMENT_LENGTH;
    segment.userData.moduleIndex = i;

    const ground = addMesh(segment, groundGeometry, groundMaterial, 0, -0.1, 0, { rotX: -Math.PI / 2, receive: true });
    ground.renderOrder = -1;
    addMesh(segment, ballastGeometry, roadMaterial, 0, -0.03, 0, { rotX: -Math.PI / 2, receive: true });
    for (const side of [-1, 1]) {
        addMesh(segment, ballastShoulderGeometry, roadMaterial, side * 4.9, -0.12, 0, { rotZ: side * 0.35, receive: true });
    }

    for (const laneX of [-LANE_SPACING, 0, LANE_SPACING]) {
        addMesh(segment, trackBedGeometry, sleeperMaterial, laneX, 0.005, 0, { rotX: -Math.PI / 2, receive: true });
        for (const railX of [-0.68, 0.68]) {
            addMesh(segment, railFootGeometry, railFootMaterial, laneX + railX, 0.02, 0, { receive: true });
            addMesh(segment, railGeometry, railMaterial, laneX + railX, 0.1, 0, { receive: true });
        }
        const wire = addMesh(segment, contactWireGeometry, railMaterial, laneX, 9.2, 0, { rotX: Math.PI / 2 });
        wire.castShadow = false;
    }

    addCatenary(segment, 0);
    addCatenary(segment, -SEGMENT_LENGTH / 2);

    const platformSide = i % 6 === 3 ? (i % 12 === 3 ? -1 : 1) : 0;
    for (const side of [-1, 1]) {
        const variation = i * 2 + (side > 0 ? 1 : 0);
        if (side === platformSide) {
            addPlatform(segment, side);
        } else {
            // 土塀／竹垣／矮牆＋綠籬
            addTrackWall(segment, side, SEGMENT_LENGTH, 5.6, variation % 3, variation);
        }

        // 牆後的街屋：町家與雜居大樓交錯
        const buildingAt = (z, v) => ((v + i) % 3 === 0 ? addZakkyo : addMachiya)(segment, side, z, BUILDING_FRONT_X, v);
        buildingAt(-10, variation);
        if (variation % 4 !== 3) buildingAt(10, variation + 1);

        // 牆與建築之間的街道小物
        if (side !== platformSide) {
            addUtilityPole(segment, side * 7.4, -14, SEGMENT_LENGTH, true);
            if (variation % 4 === 1) addVendingMachines(segment, side, 8.4, 2, 2, variation);
            if (variation % 3 === 1) for (let f = 0; f < 4; f++) addNobori(segment, side, 6.4, -6 + f * 2.2, variation + f);
            if (variation % 6 === 4) addStoneLantern(segment, side * 7.0, 6);
        }
        if (variation % 4 === 0) addSignal(segment, side, 12, i);
    }

    if (i % 12 === 7) addSenbonTorii(segment, SEGMENT_LENGTH, [0, -SEGMENT_LENGTH / 2, SEGMENT_LENGTH / 2]);
    else if (i % 4 === 2) addTorii(segment, 10, 1.18);

    createSceneLandmarks(segment, i);
    for (const group of segment.userData.sceneLandmarks) mergeStaticMeshes(group);
    mergeStaticMeshes(segment, new Set(segment.userData.sceneLandmarks));
    scene.add(segment);
    trackSegments.push(segment);
}

// 把同一材質的靜態網格合併成一個（大幅減少 draw call；街景物件很多）
function mergeStaticMeshes(root, skip = new Set()) {
    const buckets = new Map();
    root.updateMatrixWorld(true);
    const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
    for (const child of [...root.children]) {
        if (skip.has(child) || !child.isMesh || Array.isArray(child.material) || child.children.length) continue;
        const geometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        if (!geometry.attributes.uv || !geometry.attributes.normal) continue;
        for (const name of Object.keys(geometry.attributes)) {
            if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
        }
        geometry.morphAttributes = {};
        geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInverse, child.matrixWorld));
        const key = child.material.uuid + (child.renderOrder || 0);
        if (!buckets.has(key)) buckets.set(key, { material: child.material, renderOrder: child.renderOrder, cast: false, receive: false, list: [] });
        const bucket = buckets.get(key);
        bucket.list.push(geometry);
        bucket.cast ||= child.castShadow;
        bucket.receive ||= child.receiveShadow;
        root.remove(child);
    }
    for (const bucket of buckets.values()) {
        const merged = bucket.list.length === 1 ? bucket.list[0] : mergeGeometries(bucket.list, false);
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, bucket.material);
        mesh.castShadow = bucket.cast;
        mesh.receiveShadow = bucket.receive;
        mesh.renderOrder = bucket.renderOrder;
        root.add(mesh);
        if (bucket.list.length > 1) bucket.list.forEach((g) => g.dispose());
    }
}

let activeSceneId = 'city';
let sceneThemeSequence = ['city'];
let sceneTransitionFrom = 'city';
let sceneTransitionTo = 'city';
let sceneTransitionStartedAt = 0;
let lastSceneBlendProgress = -1;

export function getActiveSceneId() {
    return activeSceneId;
}

function applySceneLook(sceneId = activeSceneId, paletteOverride = null) {
    const look = SCENE_LOOKS.find(item => item.id === sceneId) || SCENE_LOOKS[0];
    const palette = paletteOverride || look.palette;
    scene.background.setHex(palette.sky);
    scene.fog.color.setHex(palette.fog);
    scene.fog.near = palette.fogNear;
    scene.fog.far = palette.fogFar;
    ambientLight.color.setHex(palette.ambientColor);
    ambientLight.intensity = palette.ambientIntensity;
    dirLight.color.setHex(palette.sunColor);
    dirLight.intensity = palette.sunIntensity;

    groundMaterial.color.setHex(palette.ground);
    roadMaterial.color.setHex(palette.road);
    markingMaterial.color.setHex(palette.marking);
    edgeMaterial.color.setHex(palette.edge);
    railMaterial.color.setHex(palette.rail);
    sleeperMaterial.color.setHex(palette.sleeper);
    trunkMaterial.color.setHex(palette.trunk);
    planterMaterial.color.setHex(palette.planter);
    lampMaterial.color.setHex(palette.lamp);
    lampLightMaterial.color.setHex(palette.lampGlow);
    lampLightMaterial.emissive.setHex(palette.lampGlow);
    lampLightMaterial.emissiveIntensity = palette.lampIntensity;
    windowMaterials[0].color.setHex(palette.windowGlow);
    windowMaterials[0].emissive.setHex(palette.windowGlow);
    windowMaterials[0].emissiveIntensity = palette.windowIntensity;
    windowMaterials[1].color.setHex(palette.window);
    for (let i = 0; i < foliageMaterials.length; i++) foliageMaterials[i].color.setHex(palette.foliage[i]);
    for (let i = 0; i < buildingMaterials.length; i++) buildingMaterials[i].color.setHex(palette.buildings[i]);
    for (const material of wallMaterials) material.color.setHex(palette.marking);
    concreteMaterial.color.setHex(palette.marking);
    fenceMaterial.color.setHex(palette.rail);
    brickMaterials.forEach((material, i) => {
        material.color.setHex(palette.buildings[i]);
        material.emissive.setHex(palette.windowGlow);
        material.emissiveIntensity = palette.windowIntensity;
    });
    for (const material of billboardMaterials) material.emissiveIntensity = 0.15 + palette.lampIntensity * 0.25;
    sharedMaterials.trains[0].color.setHex(palette.train);
    sharedMaterials.trains[1].color.setHex(palette.trainTrim);
    sharedMaterials.trainFront.color.setHex(palette.trainFront);
    sharedMaterials.trainHeadlight.color.setHex(palette.lampGlow);
    sharedMaterials.trainHeadlight.emissive.setHex(palette.lampGlow);
    sharedMaterials.trainWindow.color.setHex(palette.window);
    sharedMaterials.trainWindow.emissive.setHex(palette.windowGlow);
    applyJapanPalette(palette);
}

function getAvailableSceneIds() {
    const unlocked = savedData.unlockedScenes.filter(id => SCENE_LOOKS.some(item => item.id === id));
    return unlocked.length ? unlocked : [SCENE_LOOKS[0].id];
}

function ensureSceneThemeSequence(districtIndex) {
    const available = getAvailableSceneIds();
    if (!sceneThemeSequence.length) {
        sceneThemeSequence = [available.includes(savedData.selectedScene) ? savedData.selectedScene : available[0]];
    }
    while (sceneThemeSequence.length <= districtIndex) {
        const previous = sceneThemeSequence[sceneThemeSequence.length - 1];
        const nextOptions = available.filter(id => id !== previous);
        sceneThemeSequence.push(nextOptions.length ? nextOptions[Math.floor(Math.random() * nextOptions.length)] : previous);
    }
    return sceneThemeSequence[districtIndex];
}

export function getSceneForDistance(distance) {
    return ensureSceneThemeSequence(Math.floor(Math.max(0, distance) / SCENE_DISTRICT_LENGTH));
}

export function resetSceneRotation() {
    const available = getAvailableSceneIds();
    const startingScene = available.includes(savedData.selectedScene) ? savedData.selectedScene : available[0];
    sceneThemeSequence = [startingScene];
    activeSceneId = startingScene;
    sceneTransitionFrom = startingScene;
    sceneTransitionTo = startingScene;
    sceneTransitionStartedAt = 0;
    lastSceneBlendProgress = 1;
    applySceneLook(startingScene);
    for (const [index, segment] of trackSegments.entries()) {
        segment.position.z = -index * SEGMENT_LENGTH;
        segment.userData.moduleIndex = index;
        setSegmentTheme(segment, getSceneForDistance(index * SEGMENT_LENGTH));
    }
}

function blendScenePalettes(fromPalette, toPalette, amount) {
    const colorKeys = [
        'sky', 'fog', 'ambientColor', 'sunColor', 'ground', 'road', 'marking', 'edge',
        'rail', 'sleeper', 'trunk', 'planter', 'lamp', 'lampGlow', 'windowGlow',
        'window', 'train', 'trainTrim', 'trainFront', 'skyTop', 'fuji', 'fujiSnow', 'orb', 'cloud'
    ];
    const arrayColorKeys = ['foliage', 'buildings'];
    const blended = { ...toPalette };
    const color = new THREE.Color();
    for (const key of colorKeys) {
        color.setHex(fromPalette[key]).lerp(new THREE.Color(toPalette[key]), amount);
        blended[key] = color.getHex();
    }
    for (const key of arrayColorKeys) {
        blended[key] = toPalette[key].map((value, index) => {
            color.setHex(fromPalette[key][index]).lerp(new THREE.Color(value), amount);
            return color.getHex();
        });
    }
    for (const key of ['fogNear', 'fogFar', 'ambientIntensity', 'sunIntensity', 'lampIntensity', 'windowIntensity', 'nightLevel']) {
        blended[key] = THREE.MathUtils.lerp(fromPalette[key], toPalette[key], amount);
    }
    return blended;
}

export function updateSceneRotation(distance) {
    const districtIndex = Math.floor(distance / SCENE_DISTRICT_LENGTH);
    const targetSceneId = getSceneForDistance(distance);
    if (targetSceneId !== sceneTransitionTo) {
        sceneTransitionFrom = activeSceneId;
        sceneTransitionTo = targetSceneId;
        sceneTransitionStartedAt = districtIndex * SCENE_DISTRICT_LENGTH;
        activeSceneId = targetSceneId;
        lastSceneBlendProgress = -1;
    }
    if (sceneTransitionFrom === sceneTransitionTo) return;
    const fromPalette = SCENE_LOOKS.find(item => item.id === sceneTransitionFrom).palette;
    const toPalette = SCENE_LOOKS.find(item => item.id === sceneTransitionTo).palette;
    const progress = THREE.MathUtils.smoothstep(distance - sceneTransitionStartedAt, 0, 80);
    if (progress === lastSceneBlendProgress) return;
    applySceneLook(sceneTransitionTo, blendScenePalettes(fromPalette, toPalette, progress));
    lastSceneBlendProgress = progress;
}

export function recycleTrackSegments(playerZ) {
    updateSky(0, playerZ + 6, performance.now() / 1000);
    for (const segment of trackSegments) {
        while (segment.position.z > playerZ + SEGMENT_LENGTH) {
            segment.position.z -= SEGMENT_LENGTH * SEGMENT_COUNT;
            segment.userData.moduleIndex += SEGMENT_COUNT;
            setSegmentTheme(segment, getSceneForDistance(segment.userData.moduleIndex * SEGMENT_LENGTH));
        }
    }
}

resetSceneRotation();