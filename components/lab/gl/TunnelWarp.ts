import * as THREE from "three";

const RADIUS = 6;
const LENGTH = 160;
const AROUND = 10;
// Tiles along the tube, chosen so each tile is roughly 16:10.
const ALONG = Math.round(LENGTH / ((2 * Math.PI * RADIUS) / AROUND / 1.6));

const VERT = /* glsl */ `
varying vec2 vUv;
varying float vDepth;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uTravel;
uniform float uWarp;
uniform float uTime;
uniform vec3 uAccent;
uniform vec3 uFog;
varying vec2 vUv;
varying float vDepth;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec3 wall(vec2 q) {
  vec2 cell = floor(q);
  vec2 local = fract(q);
  // Gutters between screens.
  vec2 inner = step(vec2(0.045, 0.07), local) * step(local, vec2(0.955, 0.93));
  float inside = inner.x * inner.y;

  float pick = hash(cell);
  float kind = hash(cell + 17.31);
  vec2 l = (local - vec2(0.045, 0.07)) / vec2(0.91, 0.86);

  vec3 color;
  if (kind < 0.04) {
    color = uAccent * 0.7;
  } else if (kind < 0.2) {
    // Ink panel with a faint dot matrix.
    vec2 d = fract(l * vec2(18.0, 11.0)) - 0.5;
    color = vec3(0.06) + vec3(0.07) * smoothstep(0.18, 0.05, length(d));
  } else {
    float index = floor(pick * 16.0);
    vec2 tile = vec2(mod(index, 4.0), floor(index / 4.0));
    vec2 uv = (tile + vec2(l.x, 1.0 - l.y)) / 4.0;
    color = texture2D(uAtlas, uv).rgb * 0.92;
  }
  return mix(vec3(0.035), color, inside);
}

void main() {
  vec2 g = vec2(vUv.x * ${AROUND.toFixed(1)}, vUv.y * ${ALONG.toFixed(1)} - uTravel);

  // Motion blur along the tube, with the colour channels pulled apart.
  float spread = uWarp * 1.6;
  float split = uWarp * 0.12;
  vec3 col = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float o = (float(i) / 4.0 - 0.5) * spread;
    col.r += wall(g + vec2(0.0, o + split)).r;
    col.g += wall(g + vec2(0.0, o)).g;
    col.b += wall(g + vec2(0.0, o - split)).b;
  }
  col /= 5.0;

  // Light streaks that appear with speed.
  float lane = floor(vUv.x * 220.0);
  float on = step(0.86, hash(vec2(lane, 3.7)));
  float thin = smoothstep(0.5, 0.0, abs(fract(vUv.x * 220.0) - 0.5));
  float dash = smoothstep(0.35, 0.0, abs(fract(vUv.y * 9.0 - uTravel * 0.25 + hash(vec2(lane, 9.1)) * 7.0) - 0.5) - 0.2);
  col += vec3(0.97, 0.96, 0.95) * on * thin * dash * smoothstep(0.15, 0.9, uWarp) * 0.9;

  // Depth: fade into the dark, brighter near the camera.
  float fog = smoothstep(14.0, 120.0, vDepth);
  col = mix(col, uFog, fog);
  col *= 1.0 - smoothstep(0.0, 3.5, 3.5 - vDepth) * 0.35;

  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * FX 09 — Hyperspace tunnel. A tube lined with every project screen.
 * Scrolling carries you down it; the faster you scroll, the more the
 * walls smear into streaks, split their colours and the lens widens.
 */
export default class TunnelWarp {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(68, 1, 0.1, 200);
  private material: THREE.ShaderMaterial;
  private texture: THREE.CanvasTexture;
  private raf = 0;
  private last = 0;
  private running = false;
  private time = 0;
  private progress = 0;
  private travel = 0;
  private lastTravel = 0;
  private warp = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    atlas: HTMLCanvasElement,
    accent: string,
    private readonly onFrame: (warp: number) => void
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x0a0a0a, 1);

    this.texture = new THREE.CanvasTexture(atlas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      uniforms: {
        uAtlas: { value: this.texture },
        uTravel: { value: 0 },
        uWarp: { value: 0 },
        uTime: { value: 0 },
        uAccent: { value: new THREE.Color(accent) },
        uFog: { value: new THREE.Color(0x0a0a0a) },
      },
    });

    const tube = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, LENGTH, 64, 1, true), this.material);
    tube.rotation.x = Math.PI / 2;
    tube.position.z = -LENGTH / 2 + 8;
    this.scene.add(tube);
    this.camera.position.set(0, 0, 0);
    this.resize();
  }

  setProgress(p: number) {
    this.progress = p;
  }

  setAccent(color: string) {
    (this.material.uniforms.uAccent.value as THREE.Color).set(color);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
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
      const dt = Math.min((now - this.last) / 1000, 1 / 20);
      this.last = now;
      this.update(dt);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  dispose() {
    this.setActive(false);
    this.texture.dispose();
    this.material.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private update(dt: number) {
    this.time += dt;

    // Scroll carries you most of the way; a slow drift keeps it alive.
    const target = this.progress * 240 + this.time * 0.5;
    this.travel += (target - this.travel) * (1 - Math.exp(-dt * 9));
    const speed = Math.abs(this.travel - this.lastTravel) / Math.max(dt, 1e-3);
    this.lastTravel = this.travel;
    const warpTarget = Math.min(1, Math.max(0, (speed - 2) / 70));
    this.warp += (warpTarget - this.warp) * (1 - Math.exp(-dt * (warpTarget > this.warp ? 6 : 2.5)));

    const u = this.material.uniforms;
    u.uTravel.value = this.travel;
    u.uWarp.value = this.warp;
    u.uTime.value = this.time;

    this.camera.fov = 66 + this.warp * 38;
    this.camera.rotation.z = this.progress * 1.1 + Math.sin(this.time * 0.3) * 0.04;
    this.camera.updateProjectionMatrix();

    this.renderer.render(this.scene, this.camera);
    this.onFrame(this.warp);
  }
}
