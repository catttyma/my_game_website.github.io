// 日式動畫風格後製：細描邊（只描近景輪廓）＋柔和賽璐璐上色＋清透色彩；不使用網點，保持前方畫面清楚
import * as THREE from 'three';

let enabled = true;
let renderTarget = null;
let postScene = null;
let postCamera = null;
let postMaterial = null;

const comicShader = {
    uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        resolution: { value: new THREE.Vector2(1, 1) },
        cameraNear: { value: 0.1 },
        cameraFar: { value: 1000 },
        inkStrength: { value: 1.0 },
        pixelRatio: { value: 1 },
        uComic: { value: 1 },
        uImpact: { value: 0 },
        uFlash: { value: 0 },
        uFlashColor: { value: new THREE.Color(1, 1, 1) },
        uChroma: { value: 0 },
        uZoomBlur: { value: 0 },
        uFocus: { value: 0 },
        uFocusCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uDesat: { value: 0 },
        uTime: { value: 0 },
        uShockCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uShockRadius: { value: 0 },
        uShockStrength: { value: 0 }
    },
    vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
        }
    `,
    fragmentShader: /* glsl */`
        #include <packing>
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 resolution;
        uniform float cameraNear;
        uniform float cameraFar;
        uniform float inkStrength;
        uniform float pixelRatio;
        uniform float uComic;
        uniform float uImpact;
        uniform float uFlash;
        uniform vec3 uFlashColor;
        uniform float uChroma;
        uniform float uZoomBlur;
        uniform float uFocus;
        uniform vec2 uFocusCenter;
        uniform float uDesat;
        uniform float uTime;
        uniform vec2 uShockCenter;
        uniform float uShockRadius;
        uniform float uShockStrength;
        varying vec2 vUv;

        float hash(float n) { return fract(sin(n) * 43758.5453123); }

        // 色散＋放射模糊取樣
        vec3 sampleScene(vec2 uv) {
            vec3 c;
            // 衝擊波：以命中點為中心向外擴散的空氣扭曲環（取代閃光）
            if (uShockStrength > 0.001) {
                vec2 aspectV = vec2(resolution.x / resolution.y, 1.0);
                vec2 d = (uv - uShockCenter) * aspectV;
                float r = length(d);
                float band = exp(-pow((r - uShockRadius) * 11.0, 2.0));
                uv -= normalize(d + 1e-5) / aspectV * band * uShockStrength * 0.035;
            }
            if (uChroma > 0.0005) {
                vec2 dir = uv - 0.5;
                c.r = texture2D(tColor, uv + dir * uChroma * 2.0).r;
                c.g = texture2D(tColor, uv).g;
                c.b = texture2D(tColor, uv - dir * uChroma * 2.0).b;
            } else {
                c = texture2D(tColor, uv).rgb;
            }
            if (uZoomBlur > 0.002) {
                vec2 toC = uFocusCenter - uv;
                vec3 acc = c;
                for (int i = 1; i < 7; i++) {
                    acc += texture2D(tColor, uv + toC * uZoomBlur * float(i) / 6.0).rgb;
                }
                c = acc / 7.0;
            }
            return c;
        }

        float linearDepth(vec2 uv) {
            float fragCoordZ = texture2D(tDepth, uv).x;
            float viewZ = perspectiveDepthToViewZ(fragCoordZ, cameraNear, cameraFar);
            return -viewZ;
        }
        float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
        vec3 toSRGB(vec3 c) {
            return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        }

        void main() {
            vec2 px = pixelRatio * 1.15 / resolution;
            vec3 base = toSRGB(sampleScene(vUv));

            // ── 深度描邊（物體輪廓） ──
            float d = linearDepth(vUv);
            float dl = linearDepth(vUv - vec2(px.x, 0.0));
            float dr = linearDepth(vUv + vec2(px.x, 0.0));
            float du = linearDepth(vUv + vec2(0.0, px.y));
            float dd = linearDepth(vUv - vec2(0.0, px.y));
            float depthEdge = (abs(dl - d) + abs(dr - d) + abs(du - d) + abs(dd - d)) / max(d, 0.001);
            float inkDepth = smoothstep(0.05, 0.12, depthEdge);

            // ── 色彩描邊（物體內部的線條） ──
            float lc = luma(base);
            float ll = luma(toSRGB(texture2D(tColor, vUv - vec2(px.x, 0.0)).rgb));
            float lr = luma(toSRGB(texture2D(tColor, vUv + vec2(px.x, 0.0)).rgb));
            float lu = luma(toSRGB(texture2D(tColor, vUv + vec2(0.0, px.y)).rgb));
            float ld = luma(toSRGB(texture2D(tColor, vUv - vec2(0.0, px.y)).rgb));
            float colorEdge = abs(ll - lr) + abs(lu - ld);
            float inkColor = smoothstep(0.35, 0.6, colorEdge) * 0.25;

            // 遠處線條淡出，避免地平線變成一團黑
            float distanceFade = 1.0 - smoothstep(22.0, 55.0, d);
            float ink = max(inkDepth, inkColor) * distanceFade * inkStrength * uComic * 0.8;
            if (d > cameraFar * 0.95) ink = 0.0;

            // ── 賽璐璐色階：保留色相、亮度分 4 階 ──
            float lum = max(lc, 0.0001);
            float banded = floor(lum * 4.0 + 0.5) / 4.0;
            banded = mix(lum, max(banded, 0.08), 0.3 * uComic);
            vec3 col = base * (banded / lum);

            // 飽和度提升（美式漫畫鮮豔原色）
            float g = luma(col);
            col = mix(vec3(g), col, mix(1.0, 1.12, uComic));
            // 動畫背景常見的清透感：暗部略帶藍紫、亮部稍微提亮
            col = mix(col, col * vec3(0.92, 0.95, 1.08), (1.0 - smoothstep(0.1, 0.5, g)) * 0.35 * uComic);
            col = col + smoothstep(0.65, 1.0, g) * 0.04 * uComic;

            // 墨線
            col = mix(col, vec3(0.12, 0.09, 0.14), clamp(ink, 0.0, 1.0));

            // 輕微暗角
            vec2 v = vUv - 0.5;
            col *= 1.0 - dot(v, v) * 0.25;

            // ── 戰鬥演出 ──
            // 去色（居合蓄力／停格）：高對比黑白，保留一點紅
            if (uDesat > 0.001) {
                float gy = luma(col);
                gy = smoothstep(0.08, 0.85, gy);
                float red = clamp(col.r - max(col.g, col.b), 0.0, 1.0);
                vec3 mono = mix(vec3(gy), vec3(gy * 1.2, gy * 0.2, gy * 0.25), smoothstep(0.15, 0.4, red));
                col = mix(col, mono, uDesat);
            }
            // 漫畫集中線：從焦點向外的放射黑線，每 1/24 秒重抽一次（手繪感）
            if (uFocus > 0.01) {
                vec2 aspect = vec2(resolution.x / resolution.y, 1.0);
                vec2 rel = (vUv - uFocusCenter) * aspect;
                float r = length(rel);
                float ang = atan(rel.y, rel.x);
                float frame = floor(uTime * 10.0);
                float slot = floor((ang + 3.14159) * 70.0);
                float n = hash(slot * 1.7 + frame * 13.1);
                float width = fract((ang + 3.14159) * 70.0);
                float taper = 1.0 - abs(width - 0.5) * 2.0;
                float inner = 0.22 + hash(slot + frame) * 0.25;
                float line = step(1.0 - 0.45 * uFocus, n) * smoothstep(inner, inner + 0.25, r) * smoothstep(0.15, 0.6, taper);
                col = mix(col, vec3(0.06), clamp(line * uFocus * 0.8, 0.0, 0.75));
            }
            // 衝擊幀：1 = 反白（白底黑影）、2 = 黑白剪影、3 = 紅黑
            // 打擊強調：短暫提高對比與色調（不做黑白反轉，避免畫面閃爍）
            if (uImpact > 0.5) {
                vec3 punch = (col - 0.5) * 1.3 + 0.5;
                vec3 tint = uImpact < 1.5 ? vec3(1.0) : (uImpact < 2.5 ? vec3(0.92, 0.97, 1.06) : vec3(1.08, 0.9, 0.9));
                col = mix(col, clamp(punch * tint, 0.0, 1.0), 0.55);
            }
            col = mix(col, uFlashColor, clamp(uFlash * 0.22, 0.0, 0.18));

            gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
    `
};

export function initComicRenderer(renderer) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const depthTexture = new THREE.DepthTexture(size.x, size.y);
    depthTexture.type = THREE.UnsignedIntType;
    renderTarget = new THREE.WebGLRenderTarget(size.x, size.y, {
        depthTexture,
        depthBuffer: true,
        samples: 0
    });
    postMaterial = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.clone(comicShader.uniforms),
        vertexShader: comicShader.vertexShader,
        fragmentShader: comicShader.fragmentShader,
        depthTest: false,
        depthWrite: false
    });
    postMaterial.uniforms.tColor.value = renderTarget.texture;
    postMaterial.uniforms.tDepth.value = depthTexture;
    postScene = new THREE.Scene();
    postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial));
    resizeComicRenderer(renderer);
}

export function resizeComicRenderer(renderer) {
    if (!renderTarget) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    renderTarget.setSize(size.x, size.y);
    postMaterial.uniforms.resolution.value.set(size.x, size.y);
    postMaterial.uniforms.pixelRatio.value = renderer.getPixelRatio();
}

export function setComicEnabled(value) {
    enabled = Boolean(value);
}

export function isComicEnabled() {
    return enabled;
}

let fxActive = false;
/** 戰鬥演出參數（每幀由 combat-fx.js 設定） */
export function setPostFX(params) {
    if (!postMaterial) return;
    const u = postMaterial.uniforms;
    u.uImpact.value = params.impact;
    u.uFlash.value = params.flash;
    u.uFlashColor.value.copy(params.flashColor);
    u.uChroma.value = params.chroma;
    u.uZoomBlur.value = params.zoomBlur;
    u.uFocus.value = params.focus;
    u.uFocusCenter.value.copy(params.focusCenter);
    u.uDesat.value = params.desat;
    u.uTime.value = params.time;
    u.uShockCenter.value.copy(params.shockCenter);
    u.uShockRadius.value = params.shockRadius;
    u.uShockStrength.value = params.shockStrength;
    fxActive = params.impact > 0 || params.flash > 0.01 || params.chroma > 0.0005 || params.zoomBlur > 0.002 || params.focus > 0.01 || params.desat > 0.01 || params.shockStrength > 0.001;
}

export function renderFrame(renderer, scene, camera) {
    if (postMaterial) postMaterial.uniforms.uComic.value = enabled ? 1 : 0;
    if ((!enabled && !fxActive) || !renderTarget) {
        renderer.render(scene, camera);
        return;
    }
    postMaterial.uniforms.cameraNear.value = camera.near;
    postMaterial.uniforms.cameraFar.value = camera.far;
    renderer.setRenderTarget(renderTarget);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCamera);
}
