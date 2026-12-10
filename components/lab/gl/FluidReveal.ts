// Liquid cursor reveal. A small stable-fluids solver (after Jos Stam,
// structured like Pavel Dobryakov's WebGL fluid) pushes a single dye
// channel around; the display pass treats that dye as a mask between
// the paper surface and the image underneath.

const VERT = `#version 300 es
precision highp float;
in vec2 aPos;
uniform vec2 uTexel;
out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vL = vUv - vec2(uTexel.x, 0.0);
  vR = vUv + vec2(uTexel.x, 0.0);
  vT = vUv + vec2(0.0, uTexel.y);
  vB = vUv - vec2(0.0, uTexel.y);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 outColor;
`;

const SPLAT = `${HEAD}
uniform sampler2D uTarget;
uniform float uAspect;
uniform vec3 uColor;
uniform vec2 uPoint;
uniform float uRadius;
void main() {
  vec2 p = vUv - uPoint;
  p.x *= uAspect;
  vec3 splat = exp(-dot(p, p) / uRadius) * uColor;
  outColor = vec4(texture(uTarget, vUv).xyz + splat, 1.0);
}`;

const ADVECT = `${HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uVelocityTexel;
uniform float uDt;
uniform float uDissipation;
void main() {
  vec2 coord = vUv - uDt * texture(uVelocity, vUv).xy * uVelocityTexel;
  outColor = texture(uSource, coord) / (1.0 + uDissipation * uDt);
}`;

const DIVERGENCE = `${HEAD}
uniform sampler2D uVelocity;
void main() {
  float L = texture(uVelocity, vL).x;
  float R = texture(uVelocity, vR).x;
  float T = texture(uVelocity, vT).y;
  float B = texture(uVelocity, vB).y;
  vec2 C = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) L = -C.x;
  if (vR.x > 1.0) R = -C.x;
  if (vT.y > 1.0) T = -C.y;
  if (vB.y < 0.0) B = -C.y;
  outColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;

const CURL = `${HEAD}
uniform sampler2D uVelocity;
void main() {
  float L = texture(uVelocity, vL).y;
  float R = texture(uVelocity, vR).y;
  float T = texture(uVelocity, vT).x;
  float B = texture(uVelocity, vB).x;
  outColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`;

const VORTICITY = `${HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float uCurlStrength;
uniform float uDt;
void main() {
  float L = texture(uCurl, vL).x;
  float R = texture(uCurl, vR).x;
  float T = texture(uCurl, vT).x;
  float B = texture(uCurl, vB).x;
  float C = texture(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= uCurlStrength * C;
  force.y *= -1.0;
  vec2 velocity = texture(uVelocity, vUv).xy + force * uDt;
  outColor = vec4(clamp(velocity, -1000.0, 1000.0), 0.0, 1.0);
}`;

const PRESSURE = `${HEAD}
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main() {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  float divergence = texture(uDivergence, vUv).x;
  outColor = vec4((L + R + B + T - divergence) * 0.25, 0.0, 0.0, 1.0);
}`;

const GRADIENT = `${HEAD}
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main() {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  vec2 velocity = texture(uVelocity, vUv).xy - vec2(R - L, T - B);
  outColor = vec4(velocity, 0.0, 1.0);
}`;

const SCALE = `${HEAD}
uniform sampler2D uTexture;
uniform float uValue;
void main() {
  outColor = uValue * texture(uTexture, vUv);
}`;

const DISPLAY = `${HEAD}
uniform sampler2D uDye;
uniform sampler2D uUnder;
uniform vec3 uPaper;
uniform vec3 uAccent;
uniform vec2 uDyeTexel;
uniform vec2 uAspect;
uniform float uTime;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

void main() {
  // A small blur of the dye before thresholding keeps the edge gooey
  // instead of shredded.
  vec2 o = uDyeTexel * 1.5;
  float d = texture(uDye, vUv).r * 0.25;
  d += (texture(uDye, vUv + vec2(o.x, 0.0)).r + texture(uDye, vUv - vec2(o.x, 0.0)).r
      + texture(uDye, vUv + vec2(0.0, o.y)).r + texture(uDye, vUv - vec2(0.0, o.y)).r) * 0.125;
  d += (texture(uDye, vUv + o).r + texture(uDye, vUv - o).r
      + texture(uDye, vUv + vec2(o.x, -o.y)).r + texture(uDye, vUv + vec2(-o.x, o.y)).r) * 0.0625;

  float gx = texture(uDye, vUv + vec2(o.x, 0.0)).r - texture(uDye, vUv - vec2(o.x, 0.0)).r;
  float gy = texture(uDye, vUv + vec2(0.0, o.y)).r - texture(uDye, vUv - vec2(0.0, o.y)).r;

  // Low-frequency noise breaks up the threshold so edges read as liquid,
  // not as a soft brush.
  float n = fbm(vUv * uAspect * 2.6 + vec2(uTime * 0.05, -uTime * 0.035));
  float field = d + (n - 0.5) * 0.1;

  float reveal = smoothstep(0.2, 0.26, field);
  float rim = smoothstep(0.155, 0.185, field) * (1.0 - smoothstep(0.185, 0.215, field));

  // The dye gradient bends the image like a lens near the edge.
  // Only the band near the edge refracts; the middle stays a clean read.
  float edge = 1.0 - smoothstep(0.26, 0.5, field);
  vec2 refract = vec2(gx, gy) * 0.035 * edge;
  vec3 under = texture(uUnder, vUv - refract).rgb;
  under += vec3(0.08) * edge * reveal;

  vec3 color = mix(uPaper, under, reveal);
  color = mix(color, uAccent, rim * 0.75);
  outColor = vec4(color, 1.0);
}`;

type Target = {
  texture: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
  texelX: number;
  texelY: number;
};

type DoubleTarget = {
  read: Target;
  write: Target;
  swap(): void;
};

type Program = {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
};

export type FluidColors = {
  paper: [number, number, number];
  accent: [number, number, number];
};

export default class FluidReveal {
  private gl: WebGL2RenderingContext;
  private programs: Record<string, Program> = {};
  private velocity!: DoubleTarget;
  private dye!: DoubleTarget;
  private pressure!: DoubleTarget;
  private divergence!: Target;
  private curl!: Target;
  private underTexture: WebGLTexture;
  private raf = 0;
  private last = 0;
  private time = 0;
  private running = false;
  private pointer = { x: 0.5, y: 0.5, dx: 0, dy: 0, moved: false, ready: false };
  private script: { start: number; duration: number } | null = null;
  private colors: FluidColors;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    under: HTMLCanvasElement,
    colors: FluidColors
  ) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("WebGL2 unavailable");
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) {
      throw new Error("Float render targets unavailable");
    }
    this.gl = gl;
    this.colors = colors;

    this.programs.splat = this.compile(SPLAT);
    this.programs.advect = this.compile(ADVECT);
    this.programs.divergence = this.compile(DIVERGENCE);
    this.programs.curl = this.compile(CURL);
    this.programs.vorticity = this.compile(VORTICITY);
    this.programs.pressure = this.compile(PRESSURE);
    this.programs.gradient = this.compile(GRADIENT);
    this.programs.scale = this.compile(SCALE);
    this.programs.display = this.compile(DISPLAY);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    const indices = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);

    this.underTexture = gl.createTexture()!;
    this.setUnder(under);
    this.allocate();
  }

  setColors(colors: Partial<FluidColors>) {
    this.colors = { ...this.colors, ...colors };
  }

  setUnder(under: HTMLCanvasElement) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.underTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, under);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Call after the canvas's drawing-buffer size changes. Clears the fluid. */
  resize() {
    this.allocate();
  }

  /** Pointer position in 0..1 with y pointing up. */
  move(x: number, y: number) {
    const p = this.pointer;
    if (!p.ready) {
      p.x = x;
      p.y = y;
      p.ready = true;
      return;
    }
    p.dx += x - p.x;
    p.dy += y - p.y;
    p.x = x;
    p.y = y;
    p.moved = true;
    // A real pointer always wins over the scripted intro.
    this.script = null;
  }

  /** A short scripted swirl across the name so the effect announces itself. */
  intro(delay = 0.5, duration = 1.7) {
    this.script = { start: this.time + delay, duration };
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
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  // ── internals ─────────────────────────────────────────────

  private compile(fragment: string): Program {
    const gl = this.gl;
    const make = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "shader error");
      }
      return shader;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, make(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(program, 0, "aPos");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "link error");
    }
    const uniforms: Program["uniforms"] = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(program, i)!.name;
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  }

  private target(width: number, height: number, internal: number, format: number): Target {
    const gl = this.gl;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { texture, fbo, width, height, texelX: 1 / width, texelY: 1 / height };
  }

  private double(width: number, height: number, internal: number, format: number): DoubleTarget {
    let read = this.target(width, height, internal, format);
    let write = this.target(width, height, internal, format);
    return {
      get read() {
        return read;
      },
      get write() {
        return write;
      },
      swap() {
        [read, write] = [write, read];
      },
    } as DoubleTarget;
  }

  private release(target?: Target) {
    if (!target) return;
    this.gl.deleteTexture(target.texture);
    this.gl.deleteFramebuffer(target.fbo);
  }

  private allocate() {
    const gl = this.gl;
    [this.velocity, this.dye, this.pressure].forEach((d) => {
      if (!d) return;
      this.release(d.read);
      this.release(d.write);
    });
    this.release(this.divergence);
    this.release(this.curl);

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const size = (base: number) =>
      aspect >= 1
        ? [Math.round(base * aspect), base]
        : [base, Math.round(base / aspect)];

    const [sw, sh] = size(128);
    const [dw, dh] = size(512);
    this.velocity = this.double(sw, sh, gl.RG16F, gl.RG);
    this.dye = this.double(dw, dh, gl.R16F, gl.RED);
    this.pressure = this.double(sw, sh, gl.R16F, gl.RED);
    this.divergence = this.target(sw, sh, gl.R16F, gl.RED);
    this.curl = this.target(sw, sh, gl.R16F, gl.RED);
  }

  private use(name: string, texel?: { x: number; y: number }) {
    const gl = this.gl;
    const p = this.programs[name];
    gl.useProgram(p.program);
    if (texel && p.uniforms.uTexel) gl.uniform2f(p.uniforms.uTexel, texel.x, texel.y);
    return p.uniforms;
  }

  private bind(unit: number, texture: WebGLTexture, location: WebGLUniformLocation | null) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(location, unit);
  }

  private blit(target: Target | null) {
    const gl = this.gl;
    if (target) {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    } else {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }

  private splat(x: number, y: number, dx: number, dy: number, amount: number, radius: number) {
    const gl = this.gl;
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const r = radius * (aspect > 1 ? aspect : 1) * 0.01;

    let u = this.use("splat", { x: this.velocity.read.texelX, y: this.velocity.read.texelY });
    this.bind(0, this.velocity.read.texture, u.uTarget);
    gl.uniform1f(u.uAspect, aspect);
    gl.uniform2f(u.uPoint, x, y);
    gl.uniform3f(u.uColor, dx, dy, 0);
    gl.uniform1f(u.uRadius, r);
    this.blit(this.velocity.write);
    this.velocity.swap();

    u = this.use("splat", { x: this.dye.read.texelX, y: this.dye.read.texelY });
    this.bind(0, this.dye.read.texture, u.uTarget);
    gl.uniform1f(u.uAspect, aspect);
    gl.uniform2f(u.uPoint, x, y);
    gl.uniform3f(u.uColor, amount, 0, 0);
    gl.uniform1f(u.uRadius, r);
    this.blit(this.dye.write);
    this.dye.swap();
  }

  private input() {
    const p = this.pointer;

    if (this.script) {
      const t = (this.time - this.script.start) / this.script.duration;
      if (t >= 1) this.script = null;
      if (t >= 0 && t < 1) {
        // A loose figure-S across the left two thirds, where the name sits.
        const x = 0.12 + t * 0.62;
        const y = 0.52 + Math.sin(t * Math.PI * 2.2) * 0.14;
        if (p.ready) {
          this.splat(x, y, (x - p.x) * 5200, (y - p.y) * 5200, 0.5, 0.55);
        }
        p.x = x;
        p.y = y;
        p.ready = true;
      }
    }

    if (!p.moved) return;
    const distance = Math.hypot(p.dx, p.dy);
    const amount = Math.min(0.75, 0.2 + distance * 14);
    this.splat(p.x, p.y, p.dx * 6000, p.dy * 6000, amount, 0.45);
    p.dx = 0;
    p.dy = 0;
    p.moved = false;
  }

  private step(dt: number) {
    const gl = this.gl;
    const v = this.velocity;
    const texel = { x: v.read.texelX, y: v.read.texelY };

    let u = this.use("curl", texel);
    this.bind(0, v.read.texture, u.uVelocity);
    this.blit(this.curl);

    u = this.use("vorticity", texel);
    this.bind(0, v.read.texture, u.uVelocity);
    this.bind(1, this.curl.texture, u.uCurl);
    gl.uniform1f(u.uCurlStrength, 7);
    gl.uniform1f(u.uDt, dt);
    this.blit(v.write);
    v.swap();

    u = this.use("divergence", texel);
    this.bind(0, v.read.texture, u.uVelocity);
    this.blit(this.divergence);

    u = this.use("scale", texel);
    this.bind(0, this.pressure.read.texture, u.uTexture);
    gl.uniform1f(u.uValue, 0.8);
    this.blit(this.pressure.write);
    this.pressure.swap();

    u = this.use("pressure", texel);
    this.bind(1, this.divergence.texture, u.uDivergence);
    for (let i = 0; i < 20; i++) {
      this.bind(0, this.pressure.read.texture, u.uPressure);
      this.blit(this.pressure.write);
      this.pressure.swap();
    }

    u = this.use("gradient", texel);
    this.bind(0, this.pressure.read.texture, u.uPressure);
    this.bind(1, v.read.texture, u.uVelocity);
    this.blit(v.write);
    v.swap();

    u = this.use("advect", texel);
    gl.uniform2f(u.uVelocityTexel, texel.x, texel.y);
    this.bind(0, v.read.texture, u.uVelocity);
    this.bind(1, v.read.texture, u.uSource);
    gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uDissipation, 0.7);
    this.blit(v.write);
    v.swap();

    u = this.use("advect", { x: this.dye.read.texelX, y: this.dye.read.texelY });
    gl.uniform2f(u.uVelocityTexel, texel.x, texel.y);
    this.bind(0, v.read.texture, u.uVelocity);
    this.bind(1, this.dye.read.texture, u.uSource);
    gl.uniform1f(u.uDt, dt);
    // The paper slowly closes back over the reveal.
    gl.uniform1f(u.uDissipation, 0.55);
    this.blit(this.dye.write);
    this.dye.swap();
  }

  private render() {
    const gl = this.gl;
    const u = this.use("display", { x: this.dye.read.texelX, y: this.dye.read.texelY });
    this.bind(0, this.dye.read.texture, u.uDye);
    this.bind(1, this.underTexture, u.uUnder);
    gl.uniform3f(u.uPaper, ...this.colors.paper);
    gl.uniform3f(u.uAccent, ...this.colors.accent);
    gl.uniform2f(u.uDyeTexel, this.dye.read.texelX * 2, this.dye.read.texelY * 2);
    gl.uniform2f(u.uAspect, this.canvas.width / Math.max(1, this.canvas.height), 1);
    gl.uniform1f(u.uTime, this.time);
    this.blit(null);
  }

  private update(dt: number) {
    this.time += dt;
    this.input();
    this.step(dt);
    this.render();
  }
}
