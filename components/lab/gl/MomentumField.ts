import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Tone = "ink" | "paper" | "stone" | "accent";

type Body = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  p: THREE.Vector3;
  v: THREE.Vector3;
  w: THREE.Vector3;
  r: number;
  tone: Tone;
};

const TONES: Record<Exclude<Tone, "accent">, string> = {
  ink: "#111111",
  paper: "#f3f1ec",
  stone: "#c9c6be",
};

function pickTone(): Tone {
  const x = Math.random();
  if (x < 0.4) return "ink";
  if (x < 0.68) return "paper";
  if (x < 0.84) return "stone";
  return "accent";
}

/** The glyph set, each with a collision radius at scale 1. */
function shapes() {
  const plusArm = () => new RoundedBoxGeometry(1.7, 0.48, 0.48, 3, 0.12);
  const plus = mergeGeometries([plusArm(), plusArm().rotateZ(Math.PI / 2)]);

  const bracketShape = new THREE.Shape();
  bracketShape.moveTo(0, 0);
  bracketShape.lineTo(0.72, 0);
  bracketShape.lineTo(0.72, 0.3);
  bracketShape.lineTo(0.3, 0.3);
  bracketShape.lineTo(0.3, 1.7);
  bracketShape.lineTo(0.72, 1.7);
  bracketShape.lineTo(0.72, 2);
  bracketShape.lineTo(0, 2);
  bracketShape.closePath();
  const bracket = new THREE.ExtrudeGeometry(bracketShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
  }).translate(-0.36, -1, -0.17);

  return [
    { geometry: new THREE.SphereGeometry(0.62, 40, 28), r: 0.62 },
    { geometry: new THREE.CapsuleGeometry(0.36, 0.95, 8, 24).rotateZ(0.6), r: 0.78 },
    { geometry: plus, r: 0.85 },
    { geometry: new THREE.TorusGeometry(0.58, 0.22, 20, 48), r: 0.8 },
    { geometry: new THREE.TorusGeometry(0.85, 0.2, 16, 40, Math.PI * 0.8).rotateZ(Math.PI * 0.6), r: 0.82 },
    { geometry: new RoundedBoxGeometry(0.36, 1.8, 0.36, 3, 0.1).rotateZ(-0.5), r: 0.85 },
    { geometry: new RoundedBoxGeometry(1.05, 1.05, 1.05, 4, 0.18), r: 0.72 },
    { geometry: bracket, r: 0.95 },
  ];
}

/**
 * FX 10 — Object click momentum. A loose pile of glossy glyphs, each a
 * rigid body with its own velocity and spin. The cursor shoves them,
 * a click blasts them outward, and they settle back toward the centre.
 */
export default class MomentumField {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private bodies: Body[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private accent: THREE.Color;
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private pointer = { p: new THREE.Vector3(999, 999, 0), v: new THREE.Vector3(), inside: false, t: 0 };
  private raf = 0;
  private last = 0;
  private running = false;
  private time = 0;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  // Where the pile rests: right of the copy on wide screens, below it on narrow ones.
  private center = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement, accent: string, count: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(4, 8, 10);
    this.scene.add(key);

    this.accent = new THREE.Color(accent);
    const kinds = shapes();
    this.geometries = kinds.map((k) => k.geometry);

    for (let i = 0; i < count; i++) {
      const kind = kinds[i % kinds.length];
      const scale = 0.75 + Math.random() * 0.45;
      const tone = pickTone();
      const material = new THREE.MeshPhysicalMaterial({
        roughness: 0.32,
        metalness: 0,
        clearcoat: 0.7,
        clearcoatRoughness: 0.2,
      });
      const mesh = new THREE.Mesh(kind.geometry, material);
      mesh.scale.setScalar(scale);
      mesh.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      const body: Body = {
        mesh,
        // Start above the frame and fall into the pile.
        p: new THREE.Vector3((Math.random() - 0.5) * 10 + 2, 7 + Math.random() * 9, (Math.random() - 0.5) * 1.5),
        v: new THREE.Vector3(0, -2 - Math.random() * 3, 0),
        w: new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3),
        r: kind.r * scale,
        tone,
      };
      this.paint(body);
      this.bodies.push(body);
      this.scene.add(mesh);
    }

    this.resize();
  }

  setAccent(color: string) {
    this.accent.set(color);
    this.bodies.forEach((b) => b.tone === "accent" && this.paint(b));
  }

  /** Gives a share of the pile new tones. */
  reroll(share: number) {
    this.bodies.forEach((b) => {
      if (Math.random() > share) return;
      b.tone = pickTone();
      this.paint(b);
    });
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Keep at least ~11 units of width and ~8 of height in frame.
    const half = Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const wide = this.camera.aspect > 1.15;
    const z = Math.max(4.8 / half, (wide ? 6 : 3.9) / (half * this.camera.aspect));
    this.camera.position.set(0, 0, z);
    this.camera.updateProjectionMatrix();
    const viewH = 2 * z * half;
    const viewW = viewH * this.camera.aspect;
    if (wide) this.center.set(viewW * 0.17, -viewH * 0.04, 0);
    else this.center.set(0, -viewH * 0.14, 0);
  }

  move(clientX: number, clientY: number) {
    const hit = this.project(clientX, clientY);
    if (!hit) return;
    const now = performance.now();
    const dt = Math.max(0.008, (now - this.pointer.t) / 1000);
    if (this.pointer.inside) {
      this.tmp.copy(hit).sub(this.pointer.p).divideScalar(dt);
      this.pointer.v.lerp(this.tmp, 0.5);
    }
    this.pointer.p.copy(hit);
    this.pointer.inside = true;
    this.pointer.t = now;
  }

  leave() {
    this.pointer.inside = false;
    this.pointer.p.set(999, 999, 0);
    this.pointer.v.set(0, 0, 0);
  }

  /** Blast everything near the click outward. */
  knock(clientX: number, clientY: number) {
    const hit = this.project(clientX, clientY);
    if (!hit) return;
    const reach = 4.2;
    this.bodies.forEach((b) => {
      this.tmp.copy(b.p).sub(hit);
      const d = this.tmp.length();
      if (d > reach) return;
      if (d < 1e-3) this.tmp.set(Math.random() - 0.5, Math.random() - 0.5, 0);
      this.tmp.z += (Math.random() - 0.5) * 0.6;
      this.tmp.normalize();
      const strength = 16 * Math.pow(1 - d / reach, 1.1) + 2;
      b.v.addScaledVector(this.tmp, strength);
      b.w.x += (Math.random() - 0.5) * 9;
      b.w.y += (Math.random() - 0.5) * 9;
      b.w.z += (Math.random() - 0.5) * 9;
    });
  }

  setActive(active: boolean) {
    if (active === this.running) return;
    this.running = active;
    if (!active) {
      cancelAnimationFrame(this.raf);
      return;
    }
    this.last = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      const dt = Math.min((now - this.last) / 1000, 1 / 30);
      this.last = now;
      this.step(dt / 2);
      this.step(dt / 2);
      this.render(dt);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  dispose() {
    this.setActive(false);
    this.bodies.forEach((b) => b.mesh.material.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private paint(b: Body) {
    const m = b.mesh.material;
    if (b.tone === "accent") m.color.copy(this.accent);
    else m.color.set(TONES[b.tone]);
    m.roughness = b.tone === "ink" ? 0.28 : 0.4;
  }

  private project(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.plane, hit) ? hit : null;
  }

  private step(dt: number) {
    const bodies = this.bodies;
    const damping = Math.exp(-dt * 1.6);
    const spinDamping = Math.exp(-dt * 1.4);

    for (const b of bodies) {
      // Pulled toward the centre, and held in a shallow slab.
      b.v.x += (this.center.x - b.p.x) * 2.4 * dt;
      b.v.y += (this.center.y - b.p.y) * 2.4 * dt;
      b.v.z += -b.p.z * 6 * dt;
      b.v.multiplyScalar(damping);
      b.w.multiplyScalar(spinDamping);
      b.p.addScaledVector(b.v, dt);
    }

    // Body–body contacts.
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        this.tmp.copy(a.p).sub(b.p);
        const min = a.r + b.r;
        const d2 = this.tmp.lengthSq();
        if (d2 >= min * min || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const n = this.tmp.divideScalar(d);
        const overlap = min - d;
        a.p.addScaledVector(n, overlap * 0.5);
        b.p.addScaledVector(n, -overlap * 0.5);
        const rel = this.tmp2.copy(a.v).sub(b.v);
        const vn = rel.dot(n);
        if (vn < 0) {
          const impulse = -(1 + 0.35) * vn * 0.5;
          a.v.addScaledVector(n, impulse);
          b.v.addScaledVector(n, -impulse);
          // Glancing hits set things spinning.
          rel.addScaledVector(n, -vn);
          const spin = this.tmp2.crossVectors(n, rel).multiplyScalar(0.35);
          a.w.add(spin);
          b.w.sub(spin);
        }
      }
    }

    // The cursor is a solid ball that shoves what it touches.
    if (this.pointer.inside) {
      const reach = 1.1;
      for (const b of bodies) {
        this.tmp.copy(b.p).sub(this.pointer.p);
        const min = b.r + reach;
        const d = this.tmp.length();
        if (d >= min || d < 1e-5) continue;
        const n = this.tmp.divideScalar(d);
        b.p.addScaledVector(n, min - d);
        const push = Math.max(0, this.pointer.v.dot(n));
        b.v.addScaledVector(n, push * 0.6 + 1.2);
        b.w.x += n.y * push * 0.3;
        b.w.y -= n.x * push * 0.3;
      }
      this.pointer.v.multiplyScalar(Math.exp(-dt * 8));
    }
  }

  private render(dt: number) {
    this.time += dt;
    for (const b of this.bodies) {
      b.mesh.position.copy(b.p);
      const angle = b.w.length() * dt;
      if (angle > 1e-5) {
        this.quat.setFromAxisAngle(this.tmp.copy(b.w).normalize(), angle);
        b.mesh.quaternion.premultiply(this.quat);
      }
    }
    this.renderer.render(this.scene, this.camera);
  }
}
