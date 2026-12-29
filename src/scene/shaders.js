const COMMON = /* glsl */ `
precision highp float;
const vec3 RED = vec3(1.0, 0.0, 0.082);
const float FLOOR = 0.0118;   // #030303
float sat(float x) { return clamp(x, 0.0, 1.0); }
float gauss(float x, float w) { return exp(-(x * x) / (w * w)); }
// The same, averaged over one pixel, so thin highlights stay continuous instead of breaking into dashes.
float glint(float x, float w, float px) { float k = sqrt(w * w + px * px); return gauss(x, k) * w / k; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

// Black, deep crimson, HIQO red, warm silver.
vec3 ramp(float h) {
  vec3 c = mix(vec3(0.0), vec3(0.19, 0.0, 0.016), smoothstep(0.0, 0.30, h));
  c = mix(c, vec3(1.0, 0.0, 0.082), smoothstep(0.22, 0.86, h));
  return mix(c, vec3(1.0, 0.86, 0.84), smoothstep(0.92, 1.5, h));
}

// Rectangular studio light seen in direction d. L faces the light, size is its half extent.
float softbox(vec3 d, vec3 L, vec2 size, float soft) {
  L = normalize(L);
  vec3 U = normalize(cross(vec3(0.0, 1.0, 0.001), L));
  vec3 W = cross(L, U);
  float z = dot(d, L);
  vec2 h = abs(vec2(dot(d, U), dot(d, W)) / max(z, 0.02)) - size;
  return smoothstep(soft, -soft, h.x) * smoothstep(soft, -soft, h.y) * step(0.0, z);
}`

export const fullscreenVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** Liquid crimson sheets, with a glass eclipse that bends them. */
export const backdropFrag = /* glsl */ `
varying vec2 vUv;
uniform float uTime, uFlowTime, uAspect, uPx, uWaves, uRush, uRingLight, uBody, uPulse, uPortrait, uPhone;
uniform vec3 uRing;     // centre xy, radius
uniform vec2 uCentre;   // phone centre
uniform vec2 uMouse;
${COMMON}

// Overlapping sheets of liquid. Each has a soft lit body, a thickness that shows as a
// second refracted edge, and a glint that slides along the rim. Nearer sheets cover others.
vec2 sheets(vec2 p) {
  float t = uFlowTime;
  float c = cos(0.27), s = sin(0.27);
  p = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  p.x *= mix(1.0, 1.75, uPortrait);
  float heat = 0.0, spec = 0.0;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    float off = i == 0 ? 0.20 : i == 1 ? -0.03 : i == 2 ? -0.23 : -0.42;
    float amp = 0.150 - 0.022 * f, fr = 1.75 + 0.42 * f, sp = 0.20 + 0.035 * f, ph = f * 2.3 + 0.6;
    float a = p.x * fr + t * sp + ph, b = p.x * fr * 0.53 - t * sp * 0.72 + ph * 1.7;
    float y = off + amp * (0.6 * sin(a) + sin(b));
    float slope = amp * fr * (0.6 * cos(a) + 0.53 * cos(b));
    float d = (p.y - y) / sqrt(1.0 + slope * slope);
    float lit = 0.5 + 0.5 * sin(p.x * 1.9 - t * 0.33 + ph * 2.1);
    float thick = 0.030 + 0.030 * lit;
    float body = smoothstep(-0.004, 0.012, d) * exp(-max(d, 0.0) * (5.2 + 1.6 * f));
    heat *= 1.0 - 0.72 * body;
    heat += body * (0.20 + 0.62 * lit);
    heat += gauss(d - thick, thick * 0.42) * lit * 0.20;
    heat += gauss(d - 0.007, 0.009) * pow(lit, 2.5) * 0.42;
    spec += gauss(d - 0.013, 0.0045) * pow(lit, 9.0);
  }
  return vec2(heat, spec);
}

float corona(float r, float side, float R) {
  float d = r / R;
  return (d > 0.0 ? exp(-d * 8.0) * 0.60 + exp(-d * 2.4) * 0.26 : exp(d * 13.0) * 0.86) * side;
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float R = uRing.z, t = uTime;
  vec2 q = p - uRing.xy;
  float len = length(q), ang = atan(q.x, q.y);
  vec2 dir = q / max(len, 1e-4);
  float swell = 1.0 + 0.24 * sin(ang * 2.0 + t * 0.55) + 0.13 * sin(ang * 3.0 - t * 0.41 + 1.0);
  float r = len - R - R * uBody * (0.010 * sin(ang * 3.0 + t * 0.5) + 0.006 * sin(ang * 5.0 - t * 0.36));
  float a = R * mix(0.05, 0.082, uBody) * swell;
  float x = r / max(a, 1e-4);
  float edge = uPx / max(a, 1e-4);
  float cover = smoothstep(1.0 + edge, 1.0 - edge, abs(x)) * uRingLight;

  // Inside the tube the background is seen through a cylinder: squeezed and flipped.
  float cx = clamp(x, -0.999, 0.999);
  vec2 look = p - dir * cx * a * 2.9 * step(0.001, cover);
  vec2 sh = sheets(look);

  // Light is concentrated around the phone and kept off the type.
  vec2 g = (p - uCentre) * vec2(mix(0.72, 1.2, uPortrait), 1.0);
  float focus = 0.34 + 0.72 * exp(-dot(g, g) * 3.4);
  float typeFade = mix(smoothstep(-0.50, -0.14, p.y), smoothstep(-0.36, 0.02, p.y), uPortrait);
  float grade = focus * mix(0.42, 1.0, typeFade) * uWaves * (1.0 + 0.55 * uRush + 0.5 * uPulse);
  vec3 col = ramp(sh.x * grade) + vec3(1.0, 0.84, 0.82) * sh.y * grade * 0.55;

  float src = 0.75 + 0.35 * sin(t * 0.17) - uMouse.x * 0.45;
  float side = 0.30 + 0.70 * pow(0.5 + 0.5 * cos(ang - src), 1.5) + 0.42 * pow(0.5 + 0.5 * cos(ang - src + 3.0), 4.0);
  float glow = corona(r - sign(r) * a * 0.6, side, max(R, 0.05)) * uRingLight;
  col += ramp(glow * 0.72 * (1.0 + uPulse)) * (1.0 - 0.5 * cover);
  col += RED * 0.10 * exp(-dot(g, g) * 9.0) * uPhone;

  if (cover > 0.001) {
    float z = sqrt(1.0 - cx * cx);
    vec3 N = normalize(vec3(dir * cx, z) + vec3(vec2(dir.y, -dir.x) * 0.14 * sin(ang * 6.0 + t * 0.7 + cx * 2.2), 0.0));
    vec3 Rf = reflect(vec3(0.0, 0.0, -1.0), N);
    float fres = 0.05 + 0.95 * pow(1.0 - z, 4.0);
    float through = corona(r - cx * a * 2.7, side, max(R, 0.05));
    float c1 = gauss(cx - (0.50 + 0.18 * sin(ang * 2.0 - t * 0.6)), 0.09);
    float c2 = gauss(cx + (0.60 + 0.14 * sin(ang * 3.0 + t * 0.45)), 0.06);
    vec3 glass = col * 0.55 + ramp(through + side * (c1 * 0.80 + c2 * 0.50)) * mix(0.45, 0.85, z);
    float s = softbox(Rf, vec3(-0.62 + uMouse.x * 0.5, 0.72 - uMouse.y * 0.4, 0.62), vec2(0.34, 0.15), 0.06);
    s += softbox(Rf, vec3(0.92, 0.16, 0.42), vec2(0.07, 0.95), 0.04) * 0.8;
    glass += vec3(0.95, 0.95, 0.97) * s * (0.28 + fres);
    glass += mix(RED, vec3(1.0, 0.86, 0.85), 0.35) * fres * (0.08 + 0.8 * side);
    col = mix(col, glass, cover);
  }

  vec2 v = vUv - 0.5;
  col *= 1.0 - dot(v, v) * 0.7;
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) / 120.0;
  gl_FragColor = vec4(max(col, vec3(FLOOR)), 1.0);
}`

export const phoneVert = /* glsl */ `
attribute float along;
varying vec3 vP, vN, vL, vNl;
varying float vA;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  vL = position;
  vNl = normal;
  vA = along;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const STUDIO = /* glsl */ `
varying vec3 vP, vN, vL, vNl;
varying float vA;
uniform vec2 uMouse;
uniform float uTime, uLit, uTravel, uPulse, uSweep;
${COMMON}
float around(float a, float b) { return abs(fract(a - b + 0.5) - 0.5); }
vec3 studio(vec3 R, float soft) {
  float mx = uMouse.x * 0.40, my = uMouse.y * 0.30;
  vec3 c = vec3(0.93, 0.94, 0.97) * softbox(R, vec3(-0.85 + mx, 0.35 - my, 0.55), vec2(0.10, 0.90), soft) * 0.9;
  c += vec3(0.93, 0.94, 0.97) * softbox(R, vec3(0.20 + mx, 0.95, 0.35), vec2(0.80, 0.10), soft) * 0.8;
  c += vec3(1.0, 0.01, 0.07) * softbox(R, vec3(1.0, 0.10, -0.25), vec2(0.60, 1.10), soft * 3.0) * 1.1;
  c += vec3(1.0, 0.01, 0.07) * softbox(R, vec3(-1.0, -0.20, -0.30), vec2(0.50, 0.90), soft * 3.0) * 0.8;
  return c;
}`

/** Black polished titanium, lit by the eclipse behind and two white strips in front. */
export const metalFrag = /* glsl */ `
${STUDIO}
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP), R = reflect(-V, N);
  float ndv = sat(dot(N, V));
  vec3 F = mix(vec3(0.40, 0.40, 0.43), vec3(1.0), pow(1.0 - ndv, 5.0));
  float drift = 0.016 * sin(uTime * 0.4) + uMouse.x * 0.035;

  // Where the lights sit along the edge: upper left and lower right are silver, the right side red.
  float silver = gauss(around(vA, 0.205 + drift), 0.085) + 0.75 * gauss(around(vA, 0.665 - drift), 0.060) + 0.55 * gauss(around(vA, 0.985 + drift), 0.055);
  float red = gauss(around(vA, 0.865 + drift), 0.120) + 0.6 * gauss(around(vA, 0.400 - drift), 0.110);
  float brushed = 0.93 + 0.12 * fract(sin(floor(vL.z * 900.0) * 12.9898) * 43758.5453);

  vec3 col = vec3(0.012) + studio(R, 0.09 + length(fwidth(R)) * 0.6) * F * 0.55 * brushed;
  float back = smoothstep(0.07, -0.08, vL.z);
  col += RED * brushed * (0.05 + 0.60 * back * back) * (0.16 + 0.95 * red) * (1.0 + uPulse);
  col += vec3(0.80, 0.81, 0.85) * brushed * gauss(vL.z - 0.012, 0.022) * silver * 0.34;
  float nw = fwidth(vNl.z);
  float front = glint(vNl.z - 0.66, 0.30, nw), rear = glint(vNl.z + 0.62, 0.28, nw);
  col += vec3(0.95, 0.95, 0.98) * front * (0.24 + 0.95 * silver);
  col += RED * front * red * 0.55;
  col += mix(RED, vec3(1.0, 0.66, 0.64), silver * 0.5) * rear * (0.20 + 0.85 * red);

  // Light running along the frame.
  float d = around(vA, uTravel);
  col += (RED * gauss(d, 0.045) * 0.85 + vec3(1.0, 0.82, 0.80) * gauss(d, 0.013) * 0.75) * (0.35 + 0.65 * ndv) * brushed;

  // Antenna breaks.
  col *= 1.0 - 0.75 * (gauss(around(vA, 0.232), 0.0009) + gauss(around(vA, 0.462), 0.0009) + gauss(around(vA, 0.728), 0.0009));
  col *= uLit;
  col = col / (1.0 + max(max(col.r, col.g), col.b) * 0.16);
  gl_FragColor = vec4(max(col, vec3(FLOOR * uLit)), 1.0);
}`

/** Front of the phone: bezel, live wallpaper, kinetic logo, camera, curved glass. */
export const faceFrag = /* glsl */ `
${STUDIO}
uniform vec2 uHalf, uLogoExtent;
uniform float uRadius, uBezel, uOn, uMarkOpen, uMarkFill, uMarkShine;
uniform sampler2D uLogoField;
uniform mat3 uFrame;

float logoSd(vec2 q) {
  vec2 c = clamp(q, -uLogoExtent * 0.995, uLogoExtent * 0.995);
  return texture2D(uLogoField, c / uLogoExtent * 0.5 + 0.5).r + length(q - c);
}
// Rounded rectangle with the same superelliptic corner as the frame.
float shape(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r, m = max(q, 0.0);
  return min(max(q.x, q.y), 0.0) + pow(pow(m.x, 2.5) + pow(m.y, 2.5) + 1e-9, 0.4) - r;
}

// Liquid glass under the display: a flowing height field, lit like a wet surface.
float height(vec2 p, float t) {
  p = mat2(0.80, -0.60, 0.60, 0.80) * p;
  for (int i = 1; i < 4; i++) {
    float f = float(i);
    p.x += 0.50 / f * sin(f * 1.5 * p.y + t * 0.9 + f * 1.7);
    p.y += 0.40 / f * cos(f * 1.3 * p.x - t * 0.7 + f * 0.9);
  }
  return 0.5 + 0.5 * sin(p.x * 2.1 + p.y * 1.3);
}
vec3 wallpaper(vec2 p) {
  float t = uTime * 0.34;
  const float e = 0.012;
  float h = height(p, t);
  vec2 g = vec2(height(p + vec2(e, 0.0), t) - h, height(p + vec2(0.0, e), t) - h) / e;
  vec3 n = normalize(vec3(-g * 0.62, 1.0));
  float key = pow(sat(dot(n, normalize(vec3(-0.55, 0.62, 0.62)))), 7.0);
  float rim = pow(sat(dot(n, normalize(vec3(0.80, -0.20, 0.50)))), 5.0);
  float gloss = pow(sat(dot(n, normalize(vec3(-0.62 + uMouse.x * 0.2, 0.66, 0.42)))), 46.0);
  float deep = smoothstep(0.15, 0.95, h);
  vec3 c = ramp(deep * 0.20 + key * 0.62 + rim * 0.34);
  c *= 0.30 + 0.70 * smoothstep(0.02, 0.6, h);
  return c + vec3(1.0, 0.88, 0.86) * gloss * 0.55 + ramp(uPulse * 0.25 * deep);
}

// The same opening as the headline: a slit at mid height of each letter that widens into a
// wedge, sooner at the letter's sides than at its centre. Returns 1 where it has opened.
float opened(vec2 l, float progress) {
  float x = l.x - (l.y - 0.02) * 0.21;                         // follow the italic
  vec2 cell = x < -0.150 ? vec2(-0.335, 0.190) : x < -0.024 ? vec2(-0.087, 0.064) : x < 0.238 ? vec2(0.107, 0.132) : vec2(0.372, 0.132);
  float u = sat(abs(x - cell.x) / cell.y);
  float q = smoothstep(0.0, 1.0, sat((progress - (x + 0.5) * 0.50) / 0.50));
  float half_ = 0.17 * (0.012 * step(0.0001, q) + 1.05 * pow(q, 1.0 + 1.7 * (1.0 - pow(u, 1.3))));
  float w = fwidth(l.y) * 1.2;
  return q >= 1.0 ? 1.0 : smoothstep(half_ + w, half_ - w, abs(l.y - 0.018 + 0.010 * sin(x * 24.0))) * step(0.0001, q);
}

float band(float x, float c, float w, float f) { return smoothstep(c - w - f, c - w, x) * smoothstep(c + w + f, c + w, x); }

void main() {
  float outer = shape(vL.xy, uHalf, uRadius);
  float inner = shape(vL.xy, uHalf - uBezel, uRadius - uBezel);
  float aa = fwidth(inner);
  vec2 p = vL.xy;

  vec3 screen = wallpaper(p);
  vec2 l = p / 0.86;
  float sd = logoSd(l), w = fwidth(sd);
  // A pool of shade keeps the mark readable over any part of the wallpaper.
  screen *= 1.0 - 0.62 * exp(-max(sd, 0.0) * 9.0);
  float solid = smoothstep(w * 0.7, -w * 0.7, sd);
  float fill = max(1.0 - opened(l, uMarkOpen), opened(l, uMarkFill));
  float hair = smoothstep(w * 1.5, w * 0.5, abs(sd));
  float shine = gauss(l.x + l.y * 0.6 - (uMarkShine * 1.8 - 0.9), 0.07);
  screen = mix(screen, vec3(0.97), max(solid * fill, hair * 0.92));
  screen += vec3(0.30, 0.0, 0.02) * shine * (1.0 - solid) * exp(-max(sd, 0.0) * 30.0);
  screen = mix(screen, vec3(1.0, 0.70, 0.71), shine * solid * fill * 0.65);
  screen *= uOn;

  // Punch-hole camera.
  vec2 c = p - vec2(0.0, uHalf.y - uBezel - 0.086);
  float r = length(c), ra = fwidth(r);
  vec3 lens = vec3(0.004) + vec3(0.050, 0.050, 0.060) * smoothstep(0.024, 0.0, length(c - vec2(-0.004, 0.006)));
  lens += vec3(0.5) * smoothstep(0.0065, 0.002, length(c - vec2(-0.010, 0.011)));
  screen = mix(lens, screen, smoothstep(0.034 - ra, 0.034 + ra, r));
  vec3 col = mix(vec3(0.005), screen, smoothstep(aa, -aa, inner));

  // Curved glass over everything.
  vec2 g = vec2(shape(p + vec2(0.002, 0.0), uHalf, uRadius) - outer, shape(p + vec2(0.0, 0.002), uHalf, uRadius) - outer) / 0.002;
  float roll = pow(smoothstep(-0.042, 0.0, outer), 1.6);
  vec3 N = normalize(uFrame * vec3(g * roll * 1.3, 1.0));
  vec3 V = normalize(cameraPosition - vP), R = reflect(-V, N);
  float fres = 0.045 + 0.955 * pow(1.0 - sat(dot(N, V)), 5.0);
  col += studio(R, 0.05) * (fres * 1.2 + roll * 0.10);
  // Tall window reflection. It slides as the phone and the pointer move.
  float x = p.x * 0.93 + p.y * 0.36 - uSweep;
  float pane = band(x, 0.62, 0.17, 0.012) * 0.75 + band(x, 0.385, 0.022, 0.008) * 0.6;
  col += vec3(0.80, 0.81, 0.85) * pane * 0.105 * smoothstep(-1.5, 1.3, p.y);
  col += vec3(0.92, 0.93, 0.97) * gauss(outer + 0.010, 0.0045) * (0.10 + 0.42 * gauss(p.x + 0.72, 0.30) * smoothstep(-0.6, 1.4, p.y));
  col += RED * roll * 0.13;
  col *= mix(0.0, 1.0, uLit);
  gl_FragColor = vec4(col, 1.0);
}`
