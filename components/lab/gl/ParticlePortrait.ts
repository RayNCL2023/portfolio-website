import * as THREE from "three";
import { SIMPLEX_3D } from "./noise.glsl";

const TRAIL_SIZE = 160;

const TRAIL_FRAG = /* glsl */ `
uniform sampler2D uPrev;
uniform vec2 uPoint;
uniform vec2 uDir;
uniform float uStrength;
uniform float uDecay;
uniform float uAspect;
uniform float uRadius;
varying vec2 vUv;
void main() {
  vec4 prev = texture2D(uPrev, vUv);
  prev.rg *= uDecay;
  prev.b *= uDecay;
  vec2 d = vUv - uPoint;
  d.x *= uAspect;
  float f = exp(-dot(d, d) / uRadius) * uStrength;
  prev.rg += uDir * f;
  prev.b = min(prev.b + f, 1.6);
  gl_FragColor = prev;
}`;

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const POINTS_VERT = /* glsl */ `
${SIMPLEX_3D}
attribute float aSize;
attribute float aSeed;
attribute vec2 aUv;
uniform sampler2D uTrail;
uniform float uTime;
uniform float uPixelRatio;
uniform float uSizeScale;
uniform float uAssemble;
varying float vHeat;
varying float vAlpha;

void main() {
  vec4 t = texture2D(uTrail, aUv);
  float heat = clamp(t.b, 0.0, 1.4);
  vec3 p = position;

  // Entrance: particles condense from a loose cloud, darkest first.
  vec3 scatter = vec3(
    snoise(vec3(aSeed * 13.1, 1.7, 0.0)),
    snoise(vec3(4.2, aSeed * 17.3, 0.0)),
    snoise(vec3(0.0, 9.1, aSeed * 11.7))
  ) * vec3(2.6, 2.2, 3.4);
  float a = smoothstep(0.0, 1.0, clamp(uAssemble * 1.35 - aSeed * 0.35, 0.0, 1.0));
  p = mix(p + scatter, p, a);

  // Disintegration: the cursor's trail pushes particles along its
  // direction, then curl-ish noise carries them before they settle.
  vec3 q = p * 1.7 + vec3(0.0, 0.0, uTime * 0.22);
  vec3 flow = vec3(snoise(q), snoise(q + vec3(31.4, 0.0, 0.0)), snoise(q + vec3(0.0, 47.2, 0.0)));
  p += heat * (vec3(t.r * 1.5, -t.g * 1.5, 0.0) + flow * 0.42 + vec3(0.0, 0.0, 0.5 + aSeed * 0.9));
  p.z += sin(uTime * 0.8 + aSeed * 40.0) * 0.005;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uSizeScale * uPixelRatio * (1.0 + heat * 0.45) * (6.0 / -mv.z);
  vHeat = heat;
  vAlpha = a;
}`;

const POINTS_FRAG = /* glsl */ `
uniform vec3 uInk;
uniform vec3 uAccent;
varying float vHeat;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float alpha = smoothstep(0.5, 0.3, d) * vAlpha;
  vec3 color = mix(uInk, uAccent, smoothstep(0.03, 0.3, vHeat));
  gl_FragColor = vec4(color, alpha * 0.94);
}`;

/** Builds per-particle attributes from a greyscale portrait with an alpha cut-out. */
function sample(image: ImageData, density: number) {
  const { width, height, data } = image;
  const worldW = 3.2;
  const worldH = (worldW * height) / width;
  const positions: number[] = [];
  const sizes: number[] = [];
  const seeds: number[] = [];
  const uvs: number[] = [];

  for (let y = 0; y < height; y += density) {
    for (let x = 0; x < width; x += density) {
      const jx = x + (Math.random() - 0.5) * density;
      const jy = y + (Math.random() - 0.5) * density;
      const ix = Math.min(width - 1, Math.max(0, Math.round(jx)));
      const iy = Math.min(height - 1, Math.max(0, Math.round(jy)));
      const i = (iy * width + ix) * 4;
      const alpha = data[i + 3] / 255;
      // Soft edge: thin out particles where the cut-out feathers.
      if (alpha < 0.08 || Math.random() > alpha) continue;

      const lum = data[i] / 255;
      const dark = 1 - lum;
      const u = jx / width;
      const v = jy / height;

      positions.push((u - 0.5) * worldW, (0.5 - v) * worldH, (lum - 0.5) * 0.16 + (Math.random() - 0.5) * 0.02);
      // Halftone: darker pixels become bigger dots.
      sizes.push(0.32 + 2.75 * Math.pow(dark, 1.65));
      seeds.push(Math.random());
      uvs.push(u, v);
    }
  }

  return {
    positions: new Float32Array(positions),
    sizes: new Float32Array(sizes),
    seeds: new Float32Array(seeds),
    uvs: new Float32Array(uvs),
    worldW,
    worldH,
  };
}

export type PortraitColors = { ink: string; accent: string };

export default class ParticlePortrait {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private group = new THREE.Group();
  private material: THREE.ShaderMaterial;
  private trailScene = new THREE.Scene();
  private trailCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private trailMaterial: THREE.ShaderMaterial;
  private trail: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private worldW: number;
  private worldH: number;
  private pointer = { x: 0, y: 0, nx: 0, ny: 0, inside: false, u: 0, v: 0, du: 0, dv: 0, moved: false };
  private tilt = { x: 0, y: 0 };
  private raf = 0;
  private running = false;
  private last = 0;
  private time = 0;
  private assemble = 0;
  private count: number;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    image: ImageData,
    colors: PortraitColors,
    { density = 0.78 }: { density?: number } = {}
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);

    const options = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    };
    this.trail = [
      new THREE.WebGLRenderTarget(TRAIL_SIZE, TRAIL_SIZE, options),
      new THREE.WebGLRenderTarget(TRAIL_SIZE, TRAIL_SIZE, options),
    ];

    const { positions, sizes, seeds, uvs, worldW, worldH } = sample(image, density);
    this.worldW = worldW;
    this.worldH = worldH;
    this.count = sizes.length;

    this.trailMaterial = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: TRAIL_FRAG,
      uniforms: {
        uPrev: { value: null },
        uPoint: { value: new THREE.Vector2(-1, -1) },
        uDir: { value: new THREE.Vector2() },
        uStrength: { value: 0 },
        uDecay: { value: 0.95 },
        uAspect: { value: worldW / worldH },
        uRadius: { value: 0.0042 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.trailScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.trailMaterial));

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute("aUv", new THREE.BufferAttribute(uvs, 2));

    this.material = new THREE.ShaderMaterial({
      vertexShader: POINTS_VERT,
      fragmentShader: POINTS_FRAG,
      uniforms: {
        uTrail: { value: this.trail[0].texture },
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uSizeScale: { value: 1 },
        uAssemble: { value: 0 },
        uInk: { value: new THREE.Color(colors.ink) },
        uAccent: { value: new THREE.Color(colors.accent) },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });

    const points = new THREE.Points(geometry, this.material);
    points.frustumCulled = false;
    this.group.add(points);
    this.scene.add(this.group);
    this.camera.position.set(0, 0, 6);
    this.resize();
  }

  get particles() {
    return this.count;
  }

  setAccent(color: string) {
    (this.material.uniforms.uAccent.value as THREE.Color).set(color);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;

    // Fit the portrait with a little air, whichever side is tighter.
    const fov = (this.camera.fov * Math.PI) / 180;
    const fitH = (this.worldH * 1.08) / (2 * Math.tan(fov / 2));
    const fitW = (this.worldW * 1.08) / (2 * Math.tan(fov / 2) * this.camera.aspect);
    this.camera.position.z = Math.max(fitH, fitW);
    this.camera.updateProjectionMatrix();

    this.material.uniforms.uPixelRatio.value = dpr;
    // Dot sizes were tuned at a 520px-wide portrait.
    this.material.uniforms.uSizeScale.value = (width / 520) * (6 / this.camera.position.z);
  }

  /** Pointer in client coordinates. */
  move(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const p = this.pointer;
    p.nx = nx;
    p.ny = ny;

    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.plane, hit)) return;
    this.group.worldToLocal(hit);
    const u = hit.x / this.worldW + 0.5;
    const v = 0.5 - hit.y / this.worldH;
    const inside = u > -0.1 && u < 1.1 && v > -0.1 && v < 1.1;

    if (inside && p.inside) {
      p.du += u - p.u;
      p.dv += v - p.v;
      p.moved = true;
    }
    p.u = u;
    p.v = v;
    p.inside = inside;
  }

  leave() {
    this.pointer.inside = false;
    this.pointer.nx = 0;
    this.pointer.ny = 0;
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
    this.trail.forEach((t) => t.dispose());
    this.material.dispose();
    this.trailMaterial.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private update(dt: number) {
    this.time += dt;
    this.assemble = Math.min(1, this.assemble + dt / 2.4);
    const p = this.pointer;

    // Trail: decay, then stamp the cursor's latest movement.
    const u = this.trailMaterial.uniforms;
    u.uPrev.value = this.trail[0].texture;
    u.uDecay.value = Math.pow(0.952, dt * 60);
    if (p.moved) {
      const speed = Math.hypot(p.du, p.dv);
      u.uPoint.value.set(p.u, p.v);
      u.uDir.value.set(p.du, p.dv).multiplyScalar(1 / Math.max(speed, 1e-4));
      u.uStrength.value = Math.min(0.85, 0.12 + speed * 9);
      p.du = 0;
      p.dv = 0;
      p.moved = false;
    } else {
      u.uStrength.value = 0;
    }
    this.renderer.setRenderTarget(this.trail[1]);
    this.renderer.render(this.trailScene, this.trailCamera);
    this.renderer.setRenderTarget(null);
    this.trail.reverse();

    // Gentle parallax toward the pointer.
    const k = 1 - Math.exp(-dt * 3);
    this.tilt.x += (p.ny * -0.1 - this.tilt.x) * k;
    this.tilt.y += (p.nx * 0.16 - this.tilt.y) * k;
    this.group.rotation.x = this.tilt.x;
    this.group.rotation.y = this.tilt.y;

    const m = this.material.uniforms;
    m.uTrail.value = this.trail[0].texture;
    m.uTime.value = this.time;
    m.uAssemble.value = this.assemble;
    this.renderer.render(this.scene, this.camera);
  }
}
