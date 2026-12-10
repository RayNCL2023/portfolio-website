import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type FlipItem = {
  /** One or more frames; several frames play as a loop on the screen. */
  frames: (HTMLImageElement | HTMLCanvasElement)[];
  interval: number;
  live: boolean;
};

const W = 1.6;
const H = 1.0;
const D = 0.075;
const SCREEN_W = 1.5;
const SCREEN_H = SCREEN_W * 0.625;

function shadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(128, 32, 0, 128, 32, 120);
  g.addColorStop(0, "rgba(10,10,10,0.55)");
  g.addColorStop(0.45, "rgba(10,10,10,0.18)");
  g.addColorStop(1, "rgba(10,10,10,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);
  return new THREE.CanvasTexture(canvas);
}

/**
 * FX 06 — 3D product flip. A double-sided device in the project rail:
 * scrolling turns it half a revolution per project, and the face that
 * comes round carries the next project's screen, swapped while it was
 * hidden, so the label changes mid-turn.
 */
export default class ProductFlip {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 1, 0.1, 30);
  private device = new THREE.Group();
  private front: THREE.MeshPhysicalMaterial;
  private back: THREE.MeshPhysicalMaterial;
  private led: THREE.MeshStandardMaterial;
  private shadow: THREE.Mesh;
  private textures: THREE.Texture[][];
  private target = 0;
  private angle = 0;
  private time = 0;
  private pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  private raf = 0;
  private last = 0;
  private running = false;
  private shownFront = -1;
  private shownBack = -1;
  private frameClock = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly items: FlipItem[], accent: string) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = items.map((item) =>
      item.frames.map((source) => {
        const texture = source instanceof HTMLCanvasElement ? new THREE.CanvasTexture(source) : new THREE.Texture(source);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(8, maxAniso);
        texture.needsUpdate = true;
        return texture;
      })
    );

    const body = new THREE.MeshPhysicalMaterial({
      color: 0x161616,
      metalness: 0.6,
      roughness: 0.34,
      clearcoat: 0.8,
      clearcoatRoughness: 0.22,
    });
    const slab = new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 5, 0.04), body);
    this.device.add(slab);

    const screen = () =>
      new THREE.MeshPhysicalMaterial({
        color: 0x000000,
        emissive: 0xffffff,
        emissiveIntensity: 1,
        roughness: 0.16,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        toneMapped: false,
      });
    this.front = screen();
    this.back = screen();
    const screenGeometry = new THREE.PlaneGeometry(SCREEN_W, SCREEN_H);
    const frontMesh = new THREE.Mesh(screenGeometry, this.front);
    frontMesh.position.z = D / 2 + 0.0015;
    const backMesh = new THREE.Mesh(screenGeometry, this.back);
    backMesh.position.z = -D / 2 - 0.0015;
    backMesh.rotation.y = Math.PI;
    this.device.add(frontMesh, backMesh);

    // Status light on the top edge: pulses for projects still in progress.
    this.led = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.4 });
    const led = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.09, 4, 12), this.led);
    led.rotation.z = Math.PI / 2;
    led.position.set(W / 2 - 0.18, H / 2 + 0.002, 0);
    this.device.add(led);

    this.scene.add(this.device);

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.5),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, toneMapped: false })
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = -0.82;
    this.scene.add(this.shadow);

    this.camera.position.set(0, 0.12, 4.4);
    this.camera.lookAt(0, -0.06, 0);
    this.resize();
    this.assign(0, 0);
  }

  /** Fractional project index from the scroll position. */
  setIndex(f: number) {
    this.target = f * Math.PI;
  }

  setPointer(x: number, y: number) {
    this.pointer.x = x;
    this.pointer.y = y;
  }

  setAccent(color: string) {
    this.led.color.set(color);
    this.led.emissive.set(color);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    // Keep the device's width filling ~84% of the canvas at any aspect.
    const fov = (this.camera.fov * Math.PI) / 180;
    const fitW = (W * 1.2) / (2 * Math.tan(fov / 2) * this.camera.aspect);
    const fitH = (H * 1.7) / (2 * Math.tan(fov / 2));
    this.camera.position.z = Math.max(fitW, fitH);
    this.camera.updateProjectionMatrix();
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
      this.update(dt);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  dispose() {
    this.setActive(false);
    this.textures.flat().forEach((t) => t.dispose());
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // Front shows the nearest even project, back the nearest odd one. A
  // face's project only changes when that face is turned away.
  private assign(frameFront: number, frameBack: number) {
    const n = this.items.length;
    const g = this.angle / Math.PI;
    const clampIndex = (i: number) => Math.min(n - 1, Math.max(0, i));
    const frontIndex = clampIndex(2 * Math.round(g / 2));
    const backIndex = clampIndex(2 * Math.round((g - 1) / 2) + 1);

    const frontFrames = this.textures[frontIndex];
    const backFrames = this.textures[backIndex];
    const f = frontFrames[frameFront % frontFrames.length];
    const b = backFrames[frameBack % backFrames.length];
    if (this.front.emissiveMap !== f) {
      this.front.emissiveMap = f;
      this.front.needsUpdate = true;
    }
    if (this.back.emissiveMap !== b) {
      this.back.emissiveMap = b;
      this.back.needsUpdate = true;
    }
    if (frontIndex !== this.shownFront || backIndex !== this.shownBack) {
      this.shownFront = frontIndex;
      this.shownBack = backIndex;
      this.frameClock = 0;
    }
  }

  private update(dt: number) {
    this.time += dt;
    this.angle += (this.target - this.angle) * (1 - Math.exp(-dt * 6));

    const k = 1 - Math.exp(-dt * 4);
    this.pointer.sx += (this.pointer.x - this.pointer.sx) * k;
    this.pointer.sy += (this.pointer.y - this.pointer.sy) * k;

    const turning = this.target - this.angle;
    this.device.rotation.set(
      -0.1 - this.pointer.sy * 0.12,
      this.angle + this.pointer.sx * 0.22,
      Math.sin(this.angle * 2) * 0.035 - turning * 0.04
    );
    this.device.position.y = Math.sin(this.time * 1.1) * 0.025;

    // Shadow narrows as the device turns edge-on.
    const facing = Math.abs(Math.cos(this.device.rotation.y));
    this.shadow.scale.set(0.38 + facing * 0.62, 1, 1);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.65 + facing * 0.35;

    // Facing project drives the loop and the status light.
    const facingIndex = Math.min(this.items.length - 1, Math.max(0, Math.round(this.angle / Math.PI)));
    const item = this.items[facingIndex];
    this.frameClock += dt * 1000;
    const frame = item.frames.length > 1 ? Math.floor(this.frameClock / item.interval) : 0;
    this.assign(frame, frame);
    this.led.emissiveIntensity = item.live ? 0.9 + Math.sin(this.time * 4) * 0.8 : 0.15;

    this.renderer.render(this.scene, this.camera);
  }
}
