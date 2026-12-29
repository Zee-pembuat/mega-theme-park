import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ===== Konfigurasi: ubah angka di sini untuk menyeimbangkan game =====
const CONFIG = {
  startMoney: 300000,
  maxVisitors: 10,
  spawnInterval: 3,      // detik antar pengunjung baru
  walkSpeed: 2.2,        // unit per detik
  ticketPrice: 10000,
  rideCapacity: 4,
  rideDuration: 5,       // detik
  rideFee: 5000,
  treeCost: 20000,
  treeRefund: 10000,
};

// ===== Status game =====
const state = { money: CONFIG.startMoney, trips: 0, mode: 'place', spawnTimer: 0, nextId: 1 };
const visitors = [];
const trees = [];
let ridersOnboard = 0;

// ===== UI =====
const moneyEl = document.getElementById('money');
const visitorsEl = document.getElementById('visitors');
const tripsEl = document.getElementById('trips');
const fpsEl = document.getElementById('fps');
const toastEl = document.getElementById('toast');
const btnPlace = document.getElementById('btnPlace');
const btnRemove = document.getElementById('btnRemove');

function formatRp(n) {
  return 'Rp ' + n.toLocaleString('id-ID');
}

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1500);
}

function setMode(mode) {
  state.mode = mode;
  btnPlace.classList.toggle('active', mode === 'place');
  btnRemove.classList.toggle('active', mode === 'remove');
}
btnPlace.addEventListener('click', () => setMode('place'));
btnRemove.addEventListener('click', () => setMode('remove'));

// ===== Renderer, scene, kamera =====
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa8dcff);
scene.fog = new THREE.Fog(0xa8dcff, 30, 70);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 14, 20);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.minDistance = 8;
controls.maxDistance = 35;
controls.maxPolarAngle = Math.PI / 2.2;
controls.update();

// Pencahayaan ringan tanpa shadow agar hemat GPU
scene.add(new THREE.HemisphereLight(0xffffff, 0x6b8f4e, 1.3));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(8, 16, 6);
scene.add(sun);

// ===== Lingkungan =====
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60),
  new THREE.MeshLambertMaterial({ color: 0x7ccf6a })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const pathMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(3, 24),
  new THREE.MeshLambertMaterial({ color: 0xd9c29a })
);
pathMesh.rotation.x = -Math.PI / 2;
pathMesh.position.set(0, 0.01, 2);
scene.add(pathMesh);

// Loket tiket
const booth = new THREE.Mesh(
  new THREE.BoxGeometry(2, 1.6, 1.2),
  new THREE.MeshLambertMaterial({ color: 0x4d96ff })
);
booth.position.set(2.8, 0.8, 5);
scene.add(booth);

// Wahana: carousel
const rideCenter = new THREE.Vector3(0, 0, -8);
const carousel = new THREE.Group();
const platform = new THREE.Mesh(
  new THREE.CylinderGeometry(3, 3, 0.4, 20),
  new THREE.MeshLambertMaterial({ color: 0xe84a5f })
);
platform.position.y = 0.2;
const roof = new THREE.Mesh(
  new THREE.ConeGeometry(3.4, 2, 20),
  new THREE.MeshLambertMaterial({ color: 0xffd34d })
);
roof.position.y = 3.4;
const pole = new THREE.Mesh(
  new THREE.CylinderGeometry(0.15, 0.15, 3, 8),
  new THREE.MeshLambertMaterial({ color: 0xffffff })
);
pole.position.y = 1.9;
carousel.add(platform, roof, pole);
carousel.position.copy(rideCenter);
scene.add(carousel);

// ===== Pohon (geometri dan material dipakai bersama agar ringan) =====
const trunkGeo = new THREE.CylinderGeometry(0.2, 0.25, 1.2, 6);
const leafGeo = new THREE.ConeGeometry(1.1, 2.4, 6);
const trunkMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b });
const leafMat = new THREE.MeshLambertMaterial({ color: 0x2f9e44 });

function createTree(x, z) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.6;
  const leaves = new THREE.Mesh(leafGeo, leafMat);
  leaves.position.y = 2.2;
  g.add(trunk, leaves);
  g.position.set(x, 0, z);
  scene.add(g);
  return g;
}

[[-6, -3], [6, -2], [-7, 3], [7, 9], [-5, 9]].forEach(([x, z]) => trees.push(createTree(x, z)));

// ===== Pengunjung =====
const SPAWN = new THREE.Vector3(0, 0, 12);
const GATE = new THREE.Vector3(0, 0, 5);
const EXIT = new THREE.Vector3(0, 0, 12);

const bodyGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.8, 6);
const headGeo = new THREE.SphereGeometry(0.2, 6, 4);
const shirtMats = [0xff6b6b, 0x4d96ff, 0xffd93d, 0x6bcb77, 0xb983ff].map(
  (c) => new THREE.MeshLambertMaterial({ color: c })
);
const skinMat = new THREE.MeshLambertMaterial({ color: 0xffdbac });

function createVisitor() {
  const group = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, shirtMats[Math.floor(Math.random() * shirtMats.length)]);
  body.position.y = 0.4;
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.0;
  group.add(body, head);
  group.position.copy(SPAWN);
  scene.add(group);
  return { id: state.nextId++, mesh: group, phase: 'toGate', timer: 0, done: false };
}

function queueSlot(i, n) {
  // Antrean berbaris di depan wahana, berpusat di sumbu x
  return new THREE.Vector3((i - (n - 1) / 2) * 1.0, 0, -3.8);
}

// Berjalan menuju target. Mengembalikan true jika sudah sampai.
function walkTo(v, target, dt) {
  const pos = v.mesh.position;
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const dist = Math.hypot(dx, dz);
  const step = CONFIG.walkSpeed * dt;
  if (dist <= step) {
    pos.x = target.x;
    pos.z = target.z;
    return true;
  }
  pos.x += (dx / dist) * step;
  pos.z += (dz / dist) * step;
  v.mesh.rotation.y = Math.atan2(dx, dz);
  return false;
}

function boardRide(v) {
  v.phase = 'riding';
  v.timer = CONFIG.rideDuration;
  v.mesh.visible = false;
  ridersOnboard++;
  state.money += CONFIG.rideFee;
}

function leaveRide(v) {
  v.phase = 'leaving';
  ridersOnboard--;
  state.trips++;
  v.mesh.visible = true;
  v.mesh.position.set(3.8, 0, rideCenter.z);
}

// ===== Pembangunan: pasang dan hapus pohon =====
function canPlaceAt(x, z) {
  if (Math.abs(x) < 2.2 && z > -10 && z < 14) return false;             // jalur pengunjung
  if (Math.hypot(x - 2.8, z - 5) < 2.2) return false;                    // loket tiket
  if (Math.hypot(x - rideCenter.x, z - rideCenter.z) < 4.5) return false; // wahana
  for (const t of trees) {
    if (Math.hypot(t.position.x - x, t.position.z - z) < 1.6) return false;
  }
  return true;
}

function removeTree(tree) {
  scene.remove(tree);
  trees.splice(trees.indexOf(tree), 1);
  state.money += CONFIG.treeRefund;
  showToast('Pohon dihapus, +' + formatRp(CONFIG.treeRefund));
}

// ===== Input: tap dibedakan dari drag kamera =====
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const downPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  downPos.x = e.clientX;
  downPos.y = e.clientY;
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 10) return; // ini drag, bukan tap
  handleTap(e.clientX, e.clientY);
});

function handleTap(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  ndc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);

  if (state.mode === 'remove') {
    const hit = raycaster.intersectObjects(trees, true)[0];
    if (!hit) {
      showToast('Ketuk pohon untuk menghapus');
      return;
    }
    let root = hit.object;
    while (root.parent && !trees.includes(root)) root = root.parent;
    removeTree(root);
    return;
  }

  const hit = raycaster.intersectObject(ground)[0];
  if (!hit) return;
  const p = hit.point;
  if (!canPlaceAt(p.x, p.z)) {
    showToast('Tempat ini tidak bisa dipakai');
    return;
  }
  if (state.money < CONFIG.treeCost) {
    showToast('Uang tidak cukup');
    return;
  }
  state.money -= CONFIG.treeCost;
  trees.push(createTree(p.x, p.z));
}

// ===== Update logika =====
function update(dt) {
  state.spawnTimer += dt;
  if (state.spawnTimer >= CONFIG.spawnInterval && visitors.length < CONFIG.maxVisitors) {
    state.spawnTimer = 0;
    visitors.push(createVisitor());
  }

  const queue = visitors.filter((v) => v.phase === 'queue').sort((a, b) => a.id - b.id);

  for (const v of visitors) {
    if (v.phase === 'toGate') {
      if (walkTo(v, GATE, dt)) {
        state.money += CONFIG.ticketPrice;
        v.phase = 'queue';
      }
    } else if (v.phase === 'queue') {
      const idx = queue.indexOf(v);
      const arrived = walkTo(v, queueSlot(idx, queue.length), dt);
      if (arrived && idx === 0 && ridersOnboard < CONFIG.rideCapacity) boardRide(v);
    } else if (v.phase === 'riding') {
      v.timer -= dt;
      if (v.timer <= 0) leaveRide(v);
    } else if (v.phase === 'leaving') {
      if (walkTo(v, EXIT, dt)) v.done = true;
    }
  }

  for (let i = visitors.length - 1; i >= 0; i--) {
    if (visitors[i].done) {
      scene.remove(visitors[i].mesh);
      visitors.splice(i, 1);
    }
  }

  carousel.rotation.y += dt * 0.8;
}

let hudTimer = 0;
function updateHUD(dt) {
  hudTimer += dt;
  if (hudTimer < 0.25) return;
  hudTimer = 0;
  moneyEl.textContent = formatRp(state.money);
  visitorsEl.textContent = visitors.length;
  tripsEl.textContent = state.trips;
}

// ===== Loop utama =====
const clock = new THREE.Clock();
let frameCount = 0;
let fpsAccum = 0;

function animate() {
  requestAnimationFrame(animate);
  const raw = clock.getDelta();
  const dt = Math.min(raw, 0.05);

  update(dt);
  updateHUD(dt);
  controls.update();
  renderer.render(scene, camera);

  frameCount++;
  fpsAccum += raw;
  if (fpsAccum >= 0.5) {
    fpsEl.textContent = Math.round(frameCount / fpsAccum);
    frameCount = 0;
    fpsAccum = 0;
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

updateHUD(1);
animate();
