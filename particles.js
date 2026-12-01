import * as THREE from 'three';

const particleGeometry = new THREE.OctahedronGeometry(0.11, 0);
const particlePool = [];
const activeParticles = [];
const particleGroup = new THREE.Group();

export function initParticles(scene) {
    scene.add(particleGroup);
    if (particlePool.length > 0 || activeParticles.length > 0) return;

    for (let i = 0; i < 360; i++) {
        const mat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 1,
            depthWrite: false
        });
        const mesh = new THREE.Mesh(particleGeometry, mat);
        mesh.visible = false;
        particleGroup.add(mesh);
        particlePool.push({
            mesh,
            vx: 0, vy: 0, vz: 0,
            life: 0, maxLife: 1,
            gravity: 0,
            baseScale: 1
        });
    }
}

export function spawnParticle({ x, y, z, vx = 0, vy = 0, vz = 0, color = 0xffffff, size = 1, life = 0.45, gravity = 0, floor = false }) {
    const p = particlePool.pop();
    if (!p) return;
    p.mesh.position.set(x, y, z);
    p.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    p.mesh.scale.setScalar(size);
    p.mesh.material.color.setHex(color);
    p.mesh.material.opacity = 1;
    p.mesh.visible = true;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = life;
    p.gravity = gravity;
    p.floor = floor;
    p.baseScale = size;
    activeParticles.push(p);
}

export function spawnBurst(x, y, z, colors, count = 16, speed = 4.5, size = 1.1, life = 0.5, gravity = 6) {
    for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = speed * (0.45 + Math.random() * 0.75);
        spawnParticle({
            x, y, z,
            vx: Math.sin(phi) * Math.cos(theta) * spd,
            vy: Math.abs(Math.cos(phi)) * spd + 1.2,
            vz: Math.sin(phi) * Math.sin(theta) * spd,
            color: colors[i % colors.length],
            size: size * (0.7 + Math.random() * 0.6),
            life: life * (0.75 + Math.random() * 0.4),
            gravity
        });
    }
}

export function updateParticles(delta) {
    for (let i = activeParticles.length - 1; i >= 0; i--) {
        const p = activeParticles[i];
        p.life -= delta;
        if (p.life <= 0) {
            p.mesh.visible = false;
            particlePool.push(p);
            activeParticles.splice(i, 1);
            continue;
        }
        p.vy -= p.gravity * delta;
        p.mesh.position.x += p.vx * delta;
        p.mesh.position.y += p.vy * delta;
        p.mesh.position.z += p.vz * delta;
        if (p.floor && p.mesh.position.y < 0.05) {
            // 落地：停住並壓扁成小血點
            p.mesh.position.y = 0.05;
            p.vx = p.vy = p.vz = 0;
            p.gravity = 0;
            p.mesh.scale.y = 0.2;
            p.mesh.material.opacity = Math.min(1, p.life / p.maxLife * 2);
            continue;
        }
        p.mesh.rotation.x += delta * 6;
        p.mesh.rotation.y += delta * 6;
        const ratio = p.life / p.maxLife;
        p.mesh.material.opacity = ratio;
        p.mesh.scale.setScalar(p.baseScale * (0.35 + ratio * 0.65));
    }
}

export function clearParticles() {
    while (activeParticles.length > 0) {
        const p = activeParticles.pop();
        p.mesh.visible = false;
        particlePool.push(p);
    }
}