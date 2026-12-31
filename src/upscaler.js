// PoorFlix Vision — super-resolução em tempo real no dispositivo (WebGL2).
// Reconstrói bordas com Catmull-Rom, reduz ruído por filtro bilateral,
// aplica nitidez adaptativa com proteção anti-halo e finaliza com grão sutil.
// Inspirado em técnicas públicas de upscaling (FSR 1.0 / FSRCNN), com shader próprio.

const VERTEX_SHADER = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex;
uniform vec2 uSrc;
uniform float uAmount;
uniform float uDenoise;
uniform float uContrast;
uniform float uVibrance;
uniform float uGrain;
uniform float uTime;

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

// Catmull-Rom (B = 0, C = 0.5)
float crWeight(float x) {
  x = abs(x);
  if (x <= 1.0) return (1.5 * x - 2.5) * x * x + 1.0;
  if (x < 2.0) return ((-0.5 * x + 2.5) * x - 4.0) * x + 2.0;
  return 0.0;
}

vec3 sourceAt(vec2 uv) {
  return texture(uTex, clamp(uv, vec2(0.0008), vec2(0.9992))).rgb;
}

vec3 sampledBicubic(vec2 uv) {
  vec2 pos = uv * uSrc;
  vec2 p = pos - 0.5;
  vec2 cell = floor(p);
  vec2 f = p - cell;
  vec2 invSrc = 1.0 / uSrc;
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  for (int y = -1; y <= 2; y++) {
    for (int x = -1; x <= 2; x++) {
      vec2 off = vec2(float(x), float(y));
      float w = crWeight(f.x - off.x) * crWeight(f.y - off.y);
      vec2 tc = (cell + off + 0.5) * invSrc;
      sum += sourceAt(tc) * w;
      wsum += w;
    }
  }
  return sum / max(wsum, 0.0001);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 px = 1.0 / uSrc;
  vec3 base = sampledBicubic(vUv);
  float centerL = luma(base);

  // Filtro bilateral leve: suaviza ruído de compressão sem atravessar bordas.
  vec3 softSum = base * 1.1;
  float softW = 1.1;

  // Máscara de alto ganho para nitidez adaptativa (sem halos).
  vec3 blurSum = base * 1.55;
  float blurW = 1.55;

  vec3 lo = base;
  vec3 hi = base;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      if (i == 0 && j == 0) continue;
      vec2 dir = vec2(float(i), float(j));
      float cardinal = (i == 0 || j == 0) ? 1.0 : 0.70710678;

      vec3 nS = sourceAt(vUv + dir * px * 1.25);
      float nL = luma(nS);
      float bw = exp(-abs(nL - centerL) * 46.0) * cardinal;
      softSum += nS * bw;
      softW += bw;
      lo = min(lo, nS);
      hi = max(hi, nS);

      vec3 wS = sourceAt(vUv + dir * px * 2.05);
      blurSum += wS * cardinal;
      blurW += cardinal;
    }
  }

  vec3 soft = softSum / softW;
  vec3 blur = blurSum / blurW;
  vec3 cleaned = mix(base, soft, uDenoise * 0.58);

  vec3 detail = base - blur;
  float detailL = luma(detail);
  float coring = smoothstep(0.0035, 0.028, abs(detailL));
  vec3 enhanced = cleaned + detail * (uAmount * 2.15) * coring;

  // Limita o realce para preservar o aspecto orgânico do filme.
  enhanced = clamp(enhanced, lo - 0.045, hi + 0.045);

  // Toque de contraste e vibrance, preservando o preto e o branco.
  enhanced = (enhanced - 0.5) * (1.0 + uContrast) + 0.5;
  float maxC = max(max(enhanced.r, enhanced.g), enhanced.b);
  float minC = min(min(enhanced.r, enhanced.g), enhanced.b);
  float sat = maxC - minC;
  vec3 gray = vec3(luma(enhanced));
  enhanced = mix(gray, enhanced, 1.0 + uVibrance * (1.0 - sat));

  // Grão sutil + dither para evitar banding em gradientes.
  float n = hash12(gl_FragCoord.xy + fract(uTime) * 61.7) - 0.5;
  enhanced += n * uGrain;

  outColor = vec4(clamp(enhanced, 0.0, 1.0), 1.0);
}`;

const PRESETS = {
  subtle: { amount: 0.4, denoise: 0.32, contrast: 0.012, vibrance: 0.04, grain: 0.0055 },
  balanced: { amount: 0.66, denoise: 0.46, contrast: 0.028, vibrance: 0.075, grain: 0.007 },
  strong: { amount: 0.94, denoise: 0.56, contrast: 0.042, vibrance: 0.11, grain: 0.009 },
};

export class VisionUpscaler {
  static isSupported() {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
      return !!gl;
    } catch {
      return false;
    }
  }

  constructor(canvas, video, { onContextLost = null } = {}) {
    this.canvas = canvas;
    this.video = video;
    this.onContextLost = onContextLost;
    this.ready = false;
    this.target = { width: 0, height: 0 };
    this.options = { ...PRESETS.balanced };
    this.gl = null;
    this.program = null;
    this.texture = null;
    this.buffer = null;
    this.uniforms = {};
    this._handleLost = (event) => {
      event.preventDefault();
      this.ready = false;
      if (typeof this.onContextLost === 'function') this.onContextLost(event);
    };
    this._handleRestored = () => {
      // Uma restauração de contexto é rara; recria os recursos do zero.
      try {
        this._init();
        if (this.video?.videoWidth) this.configure(this.video.videoWidth, this.video.videoHeight, this.currentStrength || 'balanced');
      } catch {
        this.ready = false;
      }
    };
    this._init();
  }

  _init() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 indisponível');
    this.gl = gl;
    if (!this._listenersBound) {
      this.canvas.addEventListener('webglcontextlost', this._handleLost, false);
      this.canvas.addEventListener('webglcontextrestored', this._handleRestored, false);
      this._listenersBound = true;
    }

    const program = this._createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    this.program = program;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    this.buffer = buffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    this.texture = texture;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    this.uniforms = {
      uTex: gl.getUniformLocation(program, 'uTex'),
      uSrc: gl.getUniformLocation(program, 'uSrc'),
      uAmount: gl.getUniformLocation(program, 'uAmount'),
      uDenoise: gl.getUniformLocation(program, 'uDenoise'),
      uContrast: gl.getUniformLocation(program, 'uContrast'),
      uVibrance: gl.getUniformLocation(program, 'uVibrance'),
      uGrain: gl.getUniformLocation(program, 'uGrain'),
      uTime: gl.getUniformLocation(program, 'uTime'),
    };
    gl.uniform1i(this.uniforms.uTex, 0);
    this.ready = true;
  }

  _createProgram(gl, vertexSource, fragmentSource) {
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(`Shader: ${log}`);
      }
      return shader;
    };
    const vertex = compile(gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Programa WebGL: ${log}`);
    }
    return program;
  }

  configure(sourceWidth, sourceHeight, strength = 'balanced') {
    if (!sourceWidth || !sourceHeight) return null;
    this.currentStrength = PRESETS[strength] ? strength : 'balanced';
    this.setPreset(this.currentStrength);
    const aspect = sourceWidth / sourceHeight;
    let targetHeight = 1080;
    let targetWidth = Math.round(targetHeight * aspect);
    if (targetWidth > 1920) {
      targetWidth = 1920;
      targetHeight = Math.round(targetWidth / aspect);
    }
    if (targetWidth < sourceWidth || targetHeight < sourceHeight) {
      targetWidth = Math.max(sourceWidth, targetWidth);
      targetHeight = Math.max(sourceHeight, targetHeight);
    }
    targetWidth = Math.max(2, Math.round(targetWidth / 2) * 2);
    targetHeight = Math.max(2, Math.round(targetHeight / 2) * 2);
    if (this.canvas.width !== targetWidth) this.canvas.width = targetWidth;
    if (this.canvas.height !== targetHeight) this.canvas.height = targetHeight;
    this.target = { width: targetWidth, height: targetHeight };
    this.source = { width: sourceWidth, height: sourceHeight };
    return this.target;
  }

  setPreset(name) {
    this.currentStrength = PRESETS[name] ? name : 'balanced';
    this.options = { ...PRESETS[this.currentStrength] };
  }

  render(time = 0) {
    const gl = this.gl;
    const video = this.video;
    if (!this.ready || !gl || !video) return false;
    if (gl.isContextLost()) return false;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return false;
    if (this.source && (this.source.width !== video.videoWidth || this.source.height !== video.videoHeight)) {
      this.configure(video.videoWidth, video.videoHeight, this.currentStrength);
    }
    if (!this.source) this.configure(video.videoWidth, video.videoHeight, this.currentStrength);

    try {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    } catch {
      return false;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.program);
    const u = this.uniforms;
    gl.uniform2f(u.uSrc, video.videoWidth, video.videoHeight);
    gl.uniform1f(u.uAmount, this.options.amount);
    gl.uniform1f(u.uDenoise, this.options.denoise);
    gl.uniform1f(u.uContrast, this.options.contrast);
    gl.uniform1f(u.uVibrance, this.options.vibrance);
    gl.uniform1f(u.uGrain, this.options.grain);
    gl.uniform1f(u.uTime, time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  capture(type = 'image/jpeg', quality = 0.92) {
    try {
      return this.canvas.toDataURL(type, quality);
    } catch {
      return '';
    }
  }

  destroy() {
    this.ready = false;
    try {
      if (this._listenersBound) {
        this.canvas.removeEventListener('webglcontextlost', this._handleLost);
        this.canvas.removeEventListener('webglcontextrestored', this._handleRestored);
        this._listenersBound = false;
      }
      const gl = this.gl;
      if (!gl) return;
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.buffer) gl.deleteBuffer(this.buffer);
      if (this.program) gl.deleteProgram(this.program);
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    } catch { /* ignora erros de limpeza */ }
    this.gl = null;
    this.texture = null;
    this.buffer = null;
    this.program = null;
  }
}

export const VISION_PRESETS = PRESETS;
