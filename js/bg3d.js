/* =====================================================================
   bg3d.js — real-time 3D backdrop (WebGL 1, raymarched signed-distance scene)
   A paracetamol-like molecule + two-tone capsules over a reflective floor.
   The camera glides between presets chosen by each slide.
   No external libraries, works offline.
   ===================================================================== */
(function () {
  "use strict";

  const VERT = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }";

  const FRAG = `
precision highp float;
uniform vec2  uRes;
uniform float uTime;
uniform vec3  uCam, uTgt;
uniform float uFov;
uniform vec3  uMol;
uniform float uMolS;
uniform mat3  uMolR;
uniform vec3  uAtom[11];
uniform vec3  uBA[11];
uniform vec3  uBB[11];
uniform vec3  uPill[6];
uniform mat3  uPillR[6];
uniform float uDim;
uniform float uGlow;
uniform float uFloorY;
uniform float uShade;

float sdSphere(vec3 p, float r){ return length(p) - r; }
float sdCap(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - r; }
float sdCapY(vec3 p, float h, float r){ p.y -= clamp(p.y, -h, h); return length(p) - r; }

/* returns vec2(distance, material) — floor excluded (analytic) */
vec2 mapObj(vec3 p){
  vec2 res = vec2(1e5, 0.0);
  // molecule
  vec3 q = (uMolR * (p - uMol)) / uMolS;
  float bound = length(q) - 4.3;
  if (bound > 0.6) { res = vec2(bound * uMolS, 0.0); }
  else {
    for (int i = 0; i < 11; i++) {
      float r = (i == 6 || i == 9) ? 0.30 : (i == 7 ? 0.29 : 0.27);
      float d = sdSphere(q - uAtom[i], r) * uMolS;
      float m = (i == 6 || i == 9) ? 2.0 : (i == 7 ? 3.0 : 1.0);
      if (d < res.x) res = vec2(d, m);
    }
    for (int i = 0; i < 11; i++) {
      float d = sdCap(q, uBA[i], uBB[i], 0.075) * uMolS;
      if (d < res.x) res = vec2(d, 4.0);
    }
  }
  // capsules
  for (int i = 0; i < 6; i++) {
    vec3 lp = uPillR[i] * (p - uPill[i]);
    float d = sdCapY(lp, 0.40, 0.23);
    if (d < res.x) res = vec2(d, lp.y > 0.0 ? 5.0 : 6.0);
  }
  return res;
}

vec3 nrm(vec3 p){
  vec2 e = vec2(0.0015, 0.0);
  return normalize(vec3(mapObj(p + e.xyy).x - mapObj(p - e.xyy).x,
                        mapObj(p + e.yxy).x - mapObj(p - e.yxy).x,
                        mapObj(p + e.yyx).x - mapObj(p - e.yyx).x));
}

vec2 march(vec3 ro, vec3 rd, float maxd, int steps){
  float t = 0.0; float m = -1.0;
  for (int i = 0; i < 80; i++) {
    if (i >= steps) break;
    vec2 h = mapObj(ro + rd * t);
    if (h.x < 0.0015 * t + 0.0008) { m = h.y; break; }
    t += h.x * 0.92;
    if (t > maxd) break;
  }
  return vec2(t, m);
}

vec3 sky(vec3 rd){
  float h = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 c = mix(vec3(0.030, 0.020, 0.016), vec3(0.006, 0.006, 0.008), h);
  c += vec3(1.0, 0.33, 0.10) * 0.05 * pow(1.0 - abs(rd.y), 8.0);
  return c;
}

vec3 albedo(float m, vec3 p){
  if (m < 1.5) return vec3(0.09, 0.09, 0.10);          // carbon: graphite
  if (m < 2.5) return vec3(0.80, 0.10, 0.09);          // oxygen: red (limited)
  if (m < 3.5) return vec3(0.92, 0.92, 0.94);          // nitrogen: white
  if (m < 4.5) return vec3(0.55, 0.55, 0.58);          // bonds: steel
  if (m < 5.5) return vec3(1.00, 0.30, 0.07);          // capsule orange half
  return vec3(0.93, 0.92, 0.90);                       // capsule white half
}

vec3 shade(vec3 p, vec3 rd, float m, out vec3 n){
  n = nrm(p);
  vec3 base = albedo(m, p);
  vec3 L1 = normalize(vec3(-0.55, 0.85, 0.45));        // key (warm white)
  vec3 L2 = normalize(vec3(0.75, 0.25, -0.65));        // rim (orange)
  float dif = max(dot(n, L1), 0.0);
  float rim = max(dot(n, L2), 0.0);
  vec3 h1 = normalize(L1 - rd);
  float gloss = (m < 1.5 || m > 4.5) ? 90.0 : 60.0;
  float spec = pow(max(dot(n, h1), 0.0), gloss) * (m > 5.5 ? 0.6 : 1.1);
  float fres = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
  float ao = clamp(0.55 + 0.45 * n.y, 0.0, 1.0);
  vec3 col = base * (0.06 * ao + dif * vec3(1.0, 0.93, 0.86) * 0.95);
  col += base * rim * vec3(1.0, 0.42, 0.14) * (0.55 + uGlow * 0.5);
  col += spec * vec3(1.0, 0.96, 0.92);
  col += fres * vec3(1.0, 0.45, 0.16) * (0.45 + uGlow * 0.6);
  // subtle environment reflection
  vec3 r = reflect(rd, n);
  col += sky(r) * 0.6 + vec3(1.0, 0.4, 0.12) * 0.08 * smoothstep(-0.2, 0.4, -r.y) * fres;
  return col;
}

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 ww = normalize(uTgt - uCam);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(uv.x * uu + uv.y * vv + uFov * ww);
  vec3 ro = uCam;

  vec3 col = sky(rd);
  float tf = (rd.y < -0.001) ? (uFloorY - ro.y) / rd.y : 1e5;
  float maxd = min(tf, 40.0);
  vec2 hit = march(ro, rd, maxd, 72);
  vec3 n;

  if (hit.y > 0.0 && hit.x < maxd) {
    vec3 p = ro + rd * hit.x;
    col = shade(p, rd, hit.y, n);
    col = mix(col, sky(rd), 1.0 - exp(-0.0025 * hit.x * hit.x));
  } else if (tf < 40.0) {
    // reflective floor
    vec3 p = ro + rd * tf;
    vec3 fn = vec3(0.0, 1.0, 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(fn, -rd), 0.0), 5.0);
    vec3 fc = vec3(0.012, 0.011, 0.012);
    // stage glow ring under the molecule + soft spot
    float d = length(p.xz - uMol.xz);
    float ring = exp(-pow((d - 2.6 * uMolS) * 3.2, 2.0));
    float spot = exp(-d * d * 0.09);
    fc += vec3(1.0, 0.33, 0.08) * (ring * (0.55 + uGlow) + spot * 0.05);
    // faint grid
    vec2 g = abs(fract(p.xz * 0.5) - 0.5);
    float line = smoothstep(0.485, 0.5, max(g.x, g.y));
    fc += vec3(1.0, 0.35, 0.1) * line * 0.035 * exp(-tf * 0.08);
    // contact shadow of objects
    float occ = clamp(mapObj(p + vec3(0.0, 0.35, 0.0)).x / 0.6, 0.0, 1.0);
    fc *= 0.45 + 0.55 * occ;
    // one-bounce reflection
    vec3 rr = reflect(rd, fn);
    vec2 rh = march(p + fn * 0.01, rr, 14.0, 40);
    vec3 rc = sky(rr);
    if (rh.y > 0.0) { vec3 rp = p + rr * rh.x; vec3 rn; rc = shade(rp, rr, rh.y, rn) * 0.75; }
    col = fc + rc * fres * 0.9;
    col = mix(col, sky(rd), 1.0 - exp(-0.0016 * tf * tf));
  }

  // grade: dim for content-heavy slides, vignette, slight warm lift
  col *= mix(1.0, 0.42, uDim);
  vec2 sq = gl_FragCoord.xy / uRes;
  col *= mix(1.0, 0.28, uShade * smoothstep(0.42, 0.78, sq.x));
  vec2 q = gl_FragCoord.xy / uRes;
  col *= 0.35 + 0.65 * pow(16.0 * q.x * q.y * (1.0 - q.x) * (1.0 - q.y), 0.22);
  col = pow(col, vec3(0.4545));
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

  // ------------------------------------------------------------------ molecule geometry
  function moleculeGeometry() {
    const ring = [];
    for (let i = 0; i < 6; i++) { const a = Math.PI / 2 + i * Math.PI / 3; ring.push([Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0]); }
    // ring[0] top, ring[3] bottom (para positions)
    const O1 = [0, 2.05, 0];                     // hydroxyl oxygen
    const N = [0, -2.05, 0];                     // amide nitrogen
    const Cc = [0.88, -2.58, 0];                 // carbonyl carbon
    const O2 = [0.88, -3.58, 0];                 // carbonyl oxygen
    const Me = [1.78, -2.06, 0];                 // methyl carbon
    let atoms = ring.concat([O1, N, Cc, O2, Me]); // indices: 0-5 ring C, 6 O, 7 N, 8 C, 9 O, 10 C
    const bonds = [[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[0,6],[3,7],[7,8],[8,9],[8,10]];
    // centre the molecule
    const c = atoms.reduce((s, a) => [s[0] + a[0], s[1] + a[1], s[2] + a[2]], [0, 0, 0]).map(v => v / atoms.length);
    atoms = atoms.map(a => [a[0] - c[0], a[1] - c[1], a[2] - c[2]]);
    return { atoms, bonds };
  }

  // ------------------------------------------------------------------ math helpers
  function rotXYZ(ax, ay, az) {
    const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), cz = Math.cos(az), sz = Math.sin(az);
    // R = Rz * Ry * Rx (column-major for GLSL)
    const m = [
      cy * cz, cy * sz, -sy,
      sx * sy * cz - cx * sz, sx * sy * sz + cx * cz, sx * cy,
      cx * sy * cz + sx * sz, cx * sy * sz - sx * cz, cx * cy
    ];
    // we need the inverse (world -> local) = transpose
    return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  }
  const lerp = (a, b, k) => a + (b - a) * k;
  const lerp3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

  // ------------------------------------------------------------------ presets (camera choreography)
  const PRESETS = {
    hero:    { cam: [0.6, 0.7, 8.6],  tgt: [0.0, 0.1, 0],  mol: [-4.3, 2.3, -3.6], s: 0.66, dim: 0.00, glow: 0.35, spread: 1.0, fov: 1.55, shade: 0.80 },
    agenda:  { cam: [-3.5, 3.6, 9.5], tgt: [0.5, -0.6, 0], mol: [-3.6, 0.2, -3.0], s: 0.60, dim: 0.40, glow: 0.2, spread: 1.3, fov: 1.6, shade: 0.4 },
    left:    { cam: [-1.2, 0.6, 8.2], tgt: [0.0, 0.0, 0],  mol: [-3.8, 0.4, -1.0], s: 0.62, dim: 0.15, glow: 0.3, spread: 1.0, fov: 1.6, shade: 0.7 },
    right:   { cam: [1.6, 0.4, 8.0],  tgt: [0.0, 0.0, 0],  mol: [-2.0, 0.6, -3.5], s: 0.62, dim: 0.25, glow: 0.3, spread: 1.0, fov: 1.6, shade: 0.7 },
    low:     { cam: [0.0, -1.1, 7.2], tgt: [0.0, 0.6, 0],  mol: [-3.2, 1.2, -1.5], s: 0.66, dim: 0.30, glow: 0.4, spread: 1.1, fov: 1.5, shade: 0.6 },
    top:     { cam: [0.0, 8.0, 6.0],  tgt: [0.0, -1.5, -0.5], mol: [-3.0, -1.2, -1.5], s: 0.62, dim: 0.50, glow: 0.25, spread: 1.4, fov: 1.7, shade: 0.4 },
    far:     { cam: [2.0, 2.2, 15.0], tgt: [0.0, -0.6, 0], mol: [-4.5, 0.2, -3.0], s: 0.70, dim: 0.50, glow: 0.2, spread: 1.6, fov: 1.8, shade: 0.4 },
    close:   { cam: [-0.4, 0.3, 4.6], tgt: [-1.4, 0.2, 0], mol: [-3.0, 0.5, -2.0], s: 0.62, dim: 0.40, glow: 0.45, spread: 1.0, fov: 1.45, shade: 0.6 },
    orbitL:  { cam: [-7.5, 1.6, 4.5], tgt: [0.0, 0.0, 0],  mol: [-1.6, 0.5, 2.4],  s: 0.62, dim: 0.35, glow: 0.4, spread: 1.2, fov: 1.6, shade: 0.5 },
    orbitR:  { cam: [7.5, 1.2, 5.5],  tgt: [0.0, 0.0, 0],  mol: [-2.2, 0.7, 3.0],  s: 0.5, dim: 0.35, glow: 0.4, spread: 1.2, fov: 1.6, shade: 0.5 },
    deep:    { cam: [0.0, 1.2, 11.5], tgt: [0.0, -0.2, -6], mol: [-3.2, 0.6, -6.0], s: 0.75, dim: 0.55, glow: 0.2, spread: 1.8, fov: 1.7, shade: 0.4 },
    dark:    { cam: [0.0, 1.0, 10.0], tgt: [0.0, 0.0, 0],  mol: [-3.0, 0.6, -5.0], s: 0.70, dim: 0.75, glow: 0.15, spread: 1.5, fov: 1.6, shade: 0.3 },
    finale:  { cam: [0.0, 0.5, 9.2],  tgt: [0.0, 0.6, 0],  mol: [0.0, 2.6, -4.0], s: 0.72, dim: 0.25, glow: 0.7, spread: 1.15, fov: 1.55, shade: 0.0 }
  };

  const PILLS = [ // base position, spin axis speeds, phase
    { p: [-1.2, 2.0, -2.8], w: [0.35, 0.22, 0.15], ph: 0.0 },
    { p: [-6.2, -0.7, -1.2], w: [0.18, 0.31, 0.27], ph: 1.3 },
    { p: [-0.9, -2.1, -2.6], w: [0.27, 0.12, 0.33], ph: 2.1 },
    { p: [-4.6, 2.7, -4.8], w: [0.21, 0.29, 0.11], ph: 3.7 },
    { p: [4.8, 2.4, -7.0], w: [0.31, 0.17, 0.24], ph: 4.4 },
    { p: [-2.6, -1.5, 1.2], w: [0.14, 0.36, 0.2], ph: 5.2 }
  ];

  // ------------------------------------------------------------------ setup
  const BG = { ok: false, set() {}, kick() {}, pause() {}, resume() {}, frame: null };
  window.BG = BG;

  const canvas = document.getElementById("bg3d");
  const stage = document.getElementById("stage");
  if (!canvas) return;
  let gl = null;
  try {
    const opts = { antialias: false, depth: false, stencil: false, alpha: false, preserveDrawingBuffer: false, powerPreference: "high-performance" };
    gl = canvas.getContext("webgl", opts) || canvas.getContext("experimental-webgl", opts);
  } catch (e) { gl = null; }
  if (!gl || /[?&]nogl/.test(location.search)) { stage.classList.add("nogl"); return; }

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) { stage.classList.add("nogl"); return; }
  const prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); stage.classList.add("nogl"); return; }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  ["uRes", "uTime", "uCam", "uTgt", "uFov", "uMol", "uMolS", "uMolR", "uDim", "uGlow", "uFloorY", "uShade"].forEach(n => U[n] = gl.getUniformLocation(prog, n));
  const geo = moleculeGeometry();
  for (let i = 0; i < 11; i++) {
    gl.uniform3fv(gl.getUniformLocation(prog, "uAtom[" + i + "]"), geo.atoms[i]);
    gl.uniform3fv(gl.getUniformLocation(prog, "uBA[" + i + "]"), geo.atoms[geo.bonds[i][0]]);
    gl.uniform3fv(gl.getUniformLocation(prog, "uBB[" + i + "]"), geo.atoms[geo.bonds[i][1]]);
  }
  const uPill = [], uPillR = [];
  for (let i = 0; i < 6; i++) { uPill.push(gl.getUniformLocation(prog, "uPill[" + i + "]")); uPillR.push(gl.getUniformLocation(prog, "uPillR[" + i + "]")); }
  gl.uniform1f(U.uFloorY, -2.7);

  // ------------------------------------------------------------------ state
  const cur = JSON.parse(JSON.stringify(PRESETS.hero));
  let tgt = PRESETS.hero;
  let scale = 0.62;                         // render resolution relative to 1920x1080
  const MIN_S = 0.34, MAX_S = 0.8;
  let last = performance.now(), t0 = last, molAng = 0, fovKick = 0, paused = false;
  let frames = 0, acc = 0;

  function resize() {
    const w = Math.round(1920 * scale), h = Math.round(1080 * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); if (BG.frame) BG.frame(performance.now()); }
  }
  resize();

  BG.ok = true;
  BG.set = function (name) { tgt = PRESETS[name] || PRESETS.hero; };
  BG.kick = function (dir) { fovKick = 0.22 * (dir || 1); };
  BG.pause = function () { paused = true; };
  BG.resume = function () { if (paused) { paused = false; last = performance.now(); requestAnimationFrame(loop); } };
  BG.snap = function (name) { const p = PRESETS[name] || PRESETS.hero; Object.keys(p).forEach(k => cur[k] = Array.isArray(p[k]) ? p[k].slice() : p[k]); tgt = p; };
  BG.setScale = function (s) { scale = s; resize(); };

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = (now - t0) / 1000;
    const k = 1 - Math.exp(-dt * 1.6);
    cur.cam = lerp3(cur.cam, tgt.cam, k); cur.tgt = lerp3(cur.tgt, tgt.tgt, k); cur.mol = lerp3(cur.mol, tgt.mol, k);
    ["s", "dim", "glow", "spread", "fov", "shade"].forEach(n => cur[n] = lerp(cur[n], tgt[n], k));
    fovKick = lerp(fovKick, 0, 1 - Math.exp(-dt * 2.4));
    molAng += dt * 0.32;

    // gentle hand-held drift
    const cam = [cur.cam[0] + Math.sin(t * 0.21) * 0.18, cur.cam[1] + Math.sin(t * 0.17 + 1) * 0.12, cur.cam[2]];
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, t);
    gl.uniform3fv(U.uCam, cam);
    gl.uniform3fv(U.uTgt, cur.tgt);
    gl.uniform1f(U.uFov, cur.fov - fovKick);
    gl.uniform3f(U.uMol, cur.mol[0], cur.mol[1] + Math.sin(t * 0.6) * 0.12, cur.mol[2]);
    gl.uniform1f(U.uMolS, cur.s);
    gl.uniformMatrix3fv(U.uMolR, false, rotXYZ(0.35 + Math.sin(t * 0.23) * 0.25, molAng, 0.18 * Math.sin(t * 0.31)));
    gl.uniform1f(U.uDim, cur.dim);
    gl.uniform1f(U.uGlow, cur.glow);
    gl.uniform1f(U.uShade, cur.shade);
    for (let i = 0; i < 6; i++) {
      const P = PILLS[i];
      const pos = [P.p[0] * cur.spread + Math.sin(t * 0.4 + P.ph) * 0.25, P.p[1] + Math.sin(t * 0.55 + P.ph * 1.7) * 0.3, P.p[2]];
      gl.uniform3fv(uPill[i], pos);
      gl.uniformMatrix3fv(uPillR[i], false, rotXYZ(t * P.w[0] + P.ph, t * P.w[1], t * P.w[2] + P.ph * 0.5));
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return dt;
  }

  function loop(now) {
    if (paused) return;
    const t1 = performance.now();
    const dt = frame(now);
    // adaptive resolution: keep the presentation smooth on modest laptops / projectors
    acc += dt; frames++;
    if (frames >= 40) {
      const fps = frames / acc; frames = 0; acc = 0;
      if (fps < 40 && scale > MIN_S) { scale = Math.max(MIN_S, scale - 0.08); resize(); }
      else if (fps > 57 && scale < MAX_S) { scale = Math.min(MAX_S, scale + 0.04); resize(); }
    }
    requestAnimationFrame(loop);
  }
  BG.frame = frame;
  requestAnimationFrame(loop);
  document.addEventListener("visibilitychange", () => { if (document.hidden) BG.pause(); else BG.resume(); });
})();
