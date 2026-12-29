/** Shared colour ramp: black, burgundy, HIQO red, silver. Output is display-ready. */
export const RAMP = /* glsl */ `
vec3 ramp(float h) {
  h = max(h, 0.0);
  vec3 c = mix(vec3(0.0), vec3(0.20, 0.0, 0.022), smoothstep(0.0, 0.32, h));
  c = mix(c, vec3(1.0, 0.0, 0.082), smoothstep(0.24, 0.78, h));
  c = mix(c, vec3(1.0, 0.86, 0.85), smoothstep(0.86, 1.35, h));
  return c;
}`

export const LOGO = /* glsl */ `
uniform sampler2D uLogoField;
uniform vec2 uLogoExtent;
float logoSd(vec2 q) {
  vec2 c = clamp(q, -uLogoExtent * 0.995, uLogoExtent * 0.995);
  return texture2D(uLogoField, c / uLogoExtent * 0.5 + 0.5).r + length(q - c);
}`

/** Signed distance behind a liquid front that crosses the logo from left to right. */
export const LIQUID = /* glsl */ `
float liquid(vec2 p, float fill, float t) {
  float wave = 0.030 * sin(p.y * 21.0 + t * 3.1) + 0.016 * sin(p.y * 47.0 - t * 4.3) + p.y * 0.22;
  return fill * 1.24 - 0.12 - (p.x + 0.5) + wave;
}`

export const fullscreenVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** Pass 1, low resolution: sheets of light that begin life as one straight line. */
export const wavesFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime, uLine, uFlow, uAspect, uPulse;

// One sheet: a crisp lit edge on one side, a long silk falloff on the other.
float sheet(vec2 p, float id, float offset, float amp, float freq, float speed, float soft) {
  float t = uTime * speed + id * 2.4;
  float a = p.x * freq + t;
  float b = p.x * freq * 0.47 - t * 0.7 + id;
  float y = offset + amp * (sin(a) * 0.55 + sin(b));
  float slope = amp * freq * (cos(a) * 0.55 + cos(b) * 0.47);
  float d = (p.y - y * uFlow) / sqrt(1.0 + slope * slope * uFlow);
  float fold = 0.62 + 0.38 * sin(p.x * freq * 0.8 - t * 1.3 + id * 4.0);
  float k = mix(120.0, soft / (0.45 + fold), uFlow);
  float e = mix(260.0, 70.0, uFlow);
  float lit = d > 0.0 ? exp(-d * k) : exp(d * e);
  float core = exp(-abs(d) * mix(420.0, 110.0, uFlow));
  return lit * mix(1.0, 0.25 + 0.75 * fold, uFlow) + core * mix(0.7, 0.55 * fold * fold, uFlow);
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float ang = 0.30 * uFlow;
  p = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p;
  // Portrait screens see a narrower slice, so the waves are compressed to keep their shape.
  p.x *= mix(1.5, 1.0, smoothstep(0.5, 1.4, uAspect));

  float h = 0.0;
  h += sheet(p, 0.0, -0.02, 0.150, 2.1, 0.23, 7.0) * 0.86;
  h += sheet(p, 1.0, -0.20, 0.120, 2.7, 0.18, 9.0) * 0.62;
  h += sheet(p, 2.0,  0.17, 0.130, 1.8, 0.20, 11.0) * 0.46;
  // In portrait the last sheet drops behind the button and carries more light.
  float tall = 1.0 - smoothstep(0.6, 1.1, uAspect);
  h += sheet(p, 3.0, -0.36 - 0.05 * tall * uFlow, mix(0.090, 0.035, tall), 3.1, 0.26, 8.0) * mix(0.40, 0.95, tall);
  // In landscape a low sheet runs under the button on the right.
  h += sheet(p, 4.0, -0.575, 0.030, 2.2, 0.20, 12.0) * 0.95 * uFlow * (1.0 - tall);
  h *= mix(0.42, 0.98, uFlow);

  // The line grows from the centre with a feathered tip.
  float reach = uLine * (uAspect * 0.5 + 0.35);
  h *= smoothstep(reach, reach - 0.35, abs(p.x)) * smoothstep(0.0, 0.12, uLine);
  h *= 1.0 + uPulse * 0.7;
  // Intensity only. Colour is applied after grading, so dimmed light turns burgundy, never grey.
  gl_FragColor = vec4(h, 0.0, 0.0, 1.0);
}`

/** Pass 2, full resolution: colour, grading, dither. */
export const compositeFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uWaves;
uniform vec2 uRes, uGlow;
uniform float uTime, uLight, uHero, uPhone, uPulse, uPortrait;
${RAMP}

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

void main() {
  vec2 uv = vUv;
  float heat = texture2D(uWaves, uv).r * uLight;
  vec3 col = ramp(heat);

  if (uHero > 0.0) {
    // Keep the copy area quiet so white type always sits on near-black.
    float copy = smoothstep(0.10, 0.66, uv.y);
    float graded = mix(0.34, 1.0, copy);
    // One sheet stays lit low in the frame: it is what the glass button refracts.
    graded = max(graded, 0.72 * smoothstep(0.30, 0.06, uv.y));
    col = ramp(heat * mix(1.0, graded, uHero));
    vec2 g = (uv - uGlow) * vec2(uRes.x / uRes.y, 1.0);
    float halo = exp(-dot(g, g) * mix(9.0, 14.0, uPortrait));
    col += vec3(0.36, 0.0, 0.03) * halo * uHero * uPhone * (1.0 + uPulse);
  }

  vec2 v = uv - 0.5;
  col *= 1.0 - dot(v, v) * 0.75;
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 160.0;
  gl_FragColor = vec4(max(col, vec3(0.0196)), 1.0); // floor is #050505
}`

export const faceVert = /* glsl */ `
varying vec2 vFace;
varying vec3 vWorld, vNormalW, vRight, vUp;
void main() {
  vFace = position.xy;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
  vRight = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  vUp = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** Phone front: bezel, display, punch-hole camera and studio reflections in one material. */
export const faceFrag = /* glsl */ `
precision highp float;
varying vec2 vFace;
varying vec3 vWorld, vNormalW, vRight, vUp;
uniform vec2 uHalf;
uniform float uRadius, uBezel, uTime, uOn, uPulse, uSweep;
${RAMP}
${LOGO}

// Rounded rectangle with the same superelliptic corner as the frame.
float shape(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  vec2 m = max(q, 0.0);
  return min(max(q.x, q.y), 0.0) + pow(pow(m.x, 2.5) + pow(m.y, 2.5) + 1e-9, 0.4) - r;
}

vec3 wallpaper(vec2 p) {
  float t = uTime * 0.22;
  vec2 q = p * vec2(0.95, 0.72);
  q = mat2(0.86, -0.5, 0.5, 0.86) * q;
  for (int i = 1; i < 5; i++) {
    float f = float(i);
    q.x += 0.62 / f * sin(f * 1.35 * q.y + t + f * 1.7);
    q.y += 0.46 / f * cos(f * 1.15 * q.x - t * 0.8 + f * 0.9);
  }
  float s = sin(q.x * 2.3 + q.y * 1.2);
  float ridge = pow(1.0 - abs(s), 2.2);
  float slope = 0.5 + 0.5 * cos(q.x * 2.3 + q.y * 1.2 - 0.6);
  float h = ridge * (0.45 + 0.8 * slope) + pow(slope, 3.0) * 0.40;
  h *= 0.72 + 0.28 * sin(q.y * 1.7 + 1.0);
  return ramp(h * (1.0 + uPulse * 0.35));
}

float strip(float x, float c, float w, float f) { return smoothstep(c - w - f, c - w, x) * smoothstep(c + w + f, c + w, x); }

// Reflected studio: a tall key softbox, a thin companion and a red side wall.
vec3 studio(vec3 P, vec3 R) {
  vec2 h = P.xy + R.xy * (7.0 - P.z) / max(R.z, 0.12);
  float x = h.x + h.y * 0.34 + uSweep;
  vec3 c = vec3(0.92, 0.94, 0.96) * strip(x, -4.4, 0.62, 0.22) * 0.62;
  c += vec3(0.92, 0.94, 0.96) * strip(x, -3.25, 0.09, 0.08) * 0.55;
  c += vec3(1.0, 0.02, 0.08) * strip(x, -8.2, 1.2, 1.4) * 0.9;
  return c;
}

void main() {
  float outer = shape(vFace, uHalf, uRadius);
  float inner = shape(vFace, uHalf - uBezel, uRadius - uBezel);
  float aa = fwidth(inner);

  vec2 p = vFace;
  vec3 screen = wallpaper(p);

  // On-screen mark: every few seconds a pane of liquid glass passes through it,
  // thinning the solid letters to a hairline and refilling them behind.
  vec2 lp = p / 0.62;
  float lx = lp.x + 0.030 * sin(lp.y * 21.0 + uTime * 2.1) + 0.016 * sin(lp.y * 47.0 - uTime * 2.9) - lp.y * 0.22;
  float centre = mod(uTime, 6.5) / 6.5 * 2.6 - 1.3;
  float pane = abs(lx - centre) - 0.24;
  float bend = exp(-pane * pane / 0.0030);
  float base = logoSd(lp);
  float la = fwidth(base);
  float logo = logoSd(lp + vec2(0.045 * bend * sign(lx - centre), 0.022 * bend * sin(lp.y * 34.0 + uTime * 2.0)));
  float solid = smoothstep(la, -la, logo) * smoothstep(-0.006, 0.006, pane);
  float hair = smoothstep(la * 1.5, la * 0.4, abs(logo)) * 0.9;
  screen = mix(screen * (1.0 - 0.35 * exp(-max(base, 0.0) * 14.0)), vec3(1.0), max(solid, hair));
  screen *= uOn;

  // Punch-hole camera with a hint of lens glass.
  vec2 c = p - vec2(0.0, uHalf.y - uBezel - 0.088);
  float r = length(c);
  float ra = fwidth(r);
  vec3 lens = vec3(0.004) + vec3(0.10, 0.10, 0.115) * smoothstep(0.024, 0.0, length(c - vec2(-0.004, 0.006)) ) * 0.5;
  lens += vec3(0.5) * smoothstep(0.0065, 0.002, length(c - vec2(-0.010, 0.011)));
  screen = mix(lens, screen, smoothstep(0.036 - ra, 0.036 + ra, r));

  vec3 col = mix(vec3(0.006), screen, smoothstep(aa, -aa, inner));

  // The glass rolls off towards the frame, which catches a fine edge highlight.
  float roll = smoothstep(-0.034, 0.0, outer);
  vec2 g = vec2(shape(vFace + vec2(0.002, 0.0), uHalf, uRadius) - outer, shape(vFace + vec2(0.0, 0.002), uHalf, uRadius) - outer) / 0.002;
  vec3 N = normalize(vNormalW + (vRight * g.x + vUp * g.y) * roll * roll * 0.9);
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = 0.045 + 0.955 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  vec3 R = reflect(-V, N);
  col += studio(vWorld, R) * (0.17 + fres * 1.6);
  col += vec3(1.0, 0.03, 0.09) * roll * roll * (0.10 + 0.5 * pow(1.0 - max(dot(N, V), 0.0), 2.0));
  gl_FragColor = vec4(col, 1.0);
}`
