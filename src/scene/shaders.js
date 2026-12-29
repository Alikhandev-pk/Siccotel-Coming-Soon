export const COMMON = /* glsl */ `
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
}

// One long sheet of red glass that slowly twists along its length. Light catches it only
// where it turns towards a lamp, so highlights swell and die away instead of drawing lines.
// Bends p for whatever lies behind it and dims the light that passes through.
//   s = offset, half width, frequency, phase
vec3 sheet(inout vec2 p, inout float through, vec4 s, float t, float soft, float lamp) {
  float a = p.x * s.z + t * 0.23 + s.w, b = p.x * s.z * 1.83 - t * 0.17 + s.w * 2.3;
  float y = s.x + 0.115 * sin(a) + 0.050 * sin(b);
  float k = 0.115 * s.z * cos(a) + 0.050 * s.z * 1.83 * cos(b);
  float d = (p.y - y) / sqrt(1.0 + k * k);
  float twist = p.x * s.z * 0.95 + t * 0.19 + s.w * 1.7;
  float w = s.y * sqrt(cos(twist) * cos(twist) * 0.94 + 0.06);
  float v = d / w, e = soft / w;
  float cover = smoothstep(1.0 + e, 1.0 - e, abs(v));
  if (cover < 0.002) return vec3(0.0);
  v = clamp(v, -1.0, 1.0);
  float face = twist + v * 1.25 + 0.22 * sin(v * 5.0 + a * 1.4);
  float along = 0.5 + 0.5 * sin(p.x * s.z * 0.8 - t * 0.12 + s.w * 3.1);
  float silk = pow(0.5 + 0.5 * cos(face - lamp), 9.0);
  float gloss = pow(0.5 + 0.5 * cos(face - lamp - 0.34), 90.0) * along * along;
  float back = pow(0.5 + 0.5 * cos(face - lamp - 2.5), 14.0) * 0.34;
  float rim = pow(abs(v), 14.0) * (0.10 + 0.55 * along * along);
  vec3 c = vec3(0.040, 0.0, 0.004) * (0.4 + along);
  c += vec3(0.78, 0.0, 0.058) * (silk * (0.35 + 0.65 * along) + back) * 0.70;
  c += vec3(0.95, 0.05, 0.10) * rim * 0.22 + vec3(1.0, 0.62, 0.60) * gloss * 0.26;
  p += vec2(-k, 1.0) * v * (1.0 - v * v) * s.y * 1.1; // nothing at the rim, so sheets behind never look cut
  c *= through * cover;
  through *= 1.0 - cover * (0.42 + 0.30 * abs(v));
  return c;
}`

export const fullscreenVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.99999, 1.0); }`

/** Black, with a soft pool of deep red behind the phone. */
export const backdropFrag = /* glsl */ `
varying vec2 vUv;
uniform float uTime, uAspect, uGlow, uPulse, uPortrait;
uniform vec2 uCentre, uMouse;
${COMMON}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) - uCentre - vec2(uMouse.x * -0.02, uMouse.y * 0.015);
  p.x *= mix(1.0, 1.55, uPortrait);
  float breathe = 1.0 + 0.10 * sin(uTime * 0.5);
  float near = exp(-dot(p, p) * 9.0), wide = exp(-dot(p * vec2(0.62, 1.05), p * vec2(0.62, 1.05)) * 6.0);
  vec3 col = (vec3(0.215, 0.0, 0.016) * near + vec3(0.070, 0.0, 0.006) * wide) * uGlow * breathe * (1.0 + 0.8 * uPulse);
  // Dither: the glow is so dark that it would band without it.
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 160.0;
  gl_FragColor = vec4(max(col, vec3(FLOOR)), 1.0);
}`

export const orbitVert = /* glsl */ `
attribute vec3 arc;
varying vec3 vP, vN, vArc;
uniform float uFlow;
void main() {
  // A slow swell travels round the loop.
  vec3 q = position + normal * arc.z * 0.13 * sin(arc.x * 3.0 - uFlow * 0.55);
  vec4 w = modelMatrix * vec4(q, 1.0);
  vP = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vArc = arc;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** Clear red glass: refracts the picture behind it, mirrors the studio, carries moving light. */
export const orbitFrag = /* glsl */ `
varying vec3 vP, vN, vArc;
uniform sampler2D uScene;
uniform vec2 uRes, uMouse;
uniform float uTime, uFlow, uTheta, uLight, uPulse, uInner, uFace;
${COMMON}
// Three studio lamps: a long bar overhead, a tall window right, a strip left.
float lamps(vec3 d, float soft) {
  float mx = uMouse.x * 0.35, sway = 0.12 * sin(uTime * 0.31);
  float s = softbox(d, vec3(-0.45 + mx + sway, 0.85, 0.30), vec2(0.55, 0.13), soft);
  s += softbox(d, vec3(0.80 + mx - sway, 0.35, 0.35), vec2(0.16, 0.60), soft);
  s += softbox(d, vec3(-0.92 + mx, 0.05, 0.30), vec2(0.10, 0.70), soft) * 0.8;
  return s;
}
void main() {
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN) * (uInner > 0.5 ? -1.0 : 1.0);
  float ndv = sat(dot(N, V)), rim = 1.0 - ndv, px = fwidth(rim);
  float a = vArc.x;
  float turn = cos(a) * cos(a);                        // 1 at the two ends
  float front = 0.5 + 0.5 * sin(a);

  // Light inside the glass: one red wave and, half a lap away, a silver one.
  float r1 = mod(uTheta - a, 6.28318), r2 = mod(uTheta - a + 3.6, 6.28318);
  float red = smoothstep(0.0, 0.45, r1) * exp(-r1 * 1.5) * 1.7;
  float silver = smoothstep(0.0, 0.30, r2) * exp(-r2 * 2.6) * 1.8;
  float light = mix(0.40 + 1.05 * turn + 0.20 * front, 1.15, uFace) * (0.62 + 0.95 * red) * (1.0 + uPulse);

  // Folds in the wall, drawn out along the loop and slowly turning round its section.
  float drift = a * 1.0 - uFlow * 0.30 + 0.8 * sin(a * 2.0 + uFlow * 0.25);
  float fold = abs(sin(vArc.y * 0.5 + drift * 0.5)), fold2 = abs(sin(vArc.y * 0.5 - drift * 0.8 + 1.1));
  float line = glint(fold, 0.035, fwidth(fold)) + 0.7 * glint(fold2, 0.022, fwidth(fold2));
  float sheen = exp(-fold * 3.6);

  vec3 R = reflect(-V, N), T = refract(-V, N, 0.67);
  float mirror = lamps(R, 0.03), within = lamps(reflect(T, -N), 0.10);

  // Distance to the silhouette in pixels, so the outline is one clean line at any thickness.
  float e = ndv * ndv, off = e / max(fwidth(e), 0.012), wide = uRes.y / 620.0;
  float outline = exp(-off * off / (wide * wide * 1.6));

  vec3 glow = vec3(1.0, 0.0, 0.055) * light * (pow(rim, 4.0) * 0.60 + sheen * 0.36 * (0.3 + 0.7 * turn) + 0.030 + 0.050 * turn);
  // Polished outline, and the inner wall a little inside it.
  glow += mix(vec3(1.0, 0.06, 0.10), vec3(1.0, 0.72, 0.72), sat(0.25 + 0.5 * turn * red + silver)) * light * (outline * 0.80 + glint(rim - 0.56, 0.030, px) * 0.42);
  glow += mix(vec3(1.0, 0.10, 0.14), vec3(1.0, 0.85, 0.85), sat(silver)) * line * light * 0.40;
  glow += vec3(1.0, 0.93, 0.93) * (mirror * (0.14 + 1.30 * turn) + within * 0.75 * turn) * (0.75 + 0.85 * silver);
  glow += vec3(1.0, 0.84, 0.84) * silver * (pow(rim, 3.0) * 0.45 + sheen * 0.22);

  if (uInner > 0.5) {
    gl_FragColor = vec4(glow * 0.30 * uLight, 1.0);
    return;
  }
  // What lies behind, bent by the section and only lightly stained.
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 bend = -N.xy * pow(rim, 1.5) * vec2(uRes.y / uRes.x, 1.0) * 0.060;
  vec3 seen = texture2D(uScene, clamp(uv + bend, 0.001, 0.999)).rgb;
  vec3 col = seen * vec3(0.96, 0.58, 0.60);
  col *= 1.0 - 0.40 * smoothstep(0.45, 0.85, rim) * smoothstep(0.0, 4.0, off); // denser where the wall is seen edge-on
  gl_FragColor = vec4(mix(texture2D(uScene, uv).rgb, col + glow, uLight), 1.0);
}`

export const phoneVert = /* glsl */ `
varying vec3 vP, vN, vL, vNl;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  vL = position;
  vNl = normal;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const STUDIO = /* glsl */ `
varying vec3 vP, vN, vL, vNl;
uniform vec2 uMouse;
uniform float uTime, uLit, uPulse, uSweep;
${COMMON}
vec3 studio(vec3 R, float soft) {
  float mx = uMouse.x * 0.40, my = uMouse.y * 0.30;
  vec3 c = vec3(0.93, 0.94, 0.97) * softbox(R, vec3(-0.85 + mx, 0.35 - my, 0.55), vec2(0.10, 0.90), soft) * 0.9;
  c += vec3(0.93, 0.94, 0.97) * softbox(R, vec3(0.20 + mx, 0.95, 0.35), vec2(0.80, 0.10), soft) * 0.8;
  c += vec3(1.0, 0.01, 0.07) * softbox(R, vec3(1.0, 0.10, -0.25), vec2(0.60, 1.10), soft * 3.0) * 1.1;
  c += vec3(1.0, 0.01, 0.07) * softbox(R, vec3(-1.0, -0.20, -0.30), vec2(0.50, 0.90), soft * 3.0) * 0.8;
  return c;
}`

/** Extra light for the physical titanium: brushed grain, polished chamfers, antenna breaks, the ring's light. */
export const metalPatch = {
  vertexHead: 'varying vec3 vWp, vLp, vLn;\n',
  vertexBody: 'vLp = position; vLn = normal; vWp = (modelMatrix * vec4(position, 1.0)).xyz;\n',
  fragmentHead: /* glsl */ `
varying vec3 vWp, vLp, vLn;
uniform float uLit, uTheta, uPulse;
uniform vec2 uOrigin;
float chamfer() { return smoothstep(0.22, 0.55, abs(vLn.z)); }
float grain() { return fract(sin(floor(vLp.z * 1100.0) * 12.9898) * 43758.5453); }
`,
  roughness: /* glsl */ `
roughnessFactor = mix(roughnessFactor + 0.05 * grain(), 0.12, chamfer());`,
  output: /* glsl */ `
{
  float at = atan(vWp.x - uOrigin.x, vWp.y - uOrigin.y), behind = mod(uTheta - at, 6.28318);
  float comet = smoothstep(0.0, 0.15, behind) * exp(-behind * 2.6) * (1.0 + uPulse);
  float rear = smoothstep(0.02, -0.075, vLp.z);
  float edge = chamfer();
  // Lamps stand close to the phone, so their light falls off along its length.
  float fall = exp(-pow((vLp.y - 0.75) / 0.85, 2.0)) + 0.45 * exp(-pow((vLp.y + 1.25) / 0.40, 2.0));
  outgoingLight *= mix(0.16 + 1.30 * fall, 1.25 + 1.70 * fall, edge);
  outgoingLight += vec3(1.0, 0.0, 0.05) * (0.006 + 0.42 * comet) * mix(0.45 + 0.55 * rear, 1.0, edge);
  outgoingLight += vec3(1.0, 0.55, 0.52) * edge * pow(comet, 1.5) * 0.9;
  // Antenna breaks across the band.
  float gap = min(min(abs(vLp.x + 0.42), abs(vLp.x - 0.42)) + step(abs(vLp.y), 1.5) * 9.0, abs(abs(vLp.y) - 1.22) + step(vLp.x, 0.0) * step(0.0, vLp.y) * 9.0);
  outgoingLight *= 0.25 + 0.75 * smoothstep(0.004, 0.009, gap);
  outgoingLight *= uLit;
}
#include <opaque_fragment>`,
}

/** Front of the phone: bezel, live wallpaper, kinetic logo, camera, curved glass. */
export const faceFrag = /* glsl */ `
${STUDIO}
uniform vec2 uHalf, uLogoExtent;
uniform float uRadius, uBezel, uOn, uMarkOpen, uMarkFill, uMarkShine;
uniform sampler2D uLogoField;
uniform mat3 uFrame;
uniform vec2 uOrigin;
uniform float uTheta, uGlow;

float logoSd(vec2 q) {
  vec2 c = clamp(q, -uLogoExtent * 0.995, uLogoExtent * 0.995);
  return texture2D(uLogoField, c / uLogoExtent * 0.5 + 0.5).r + length(q - c);
}
// Rounded rectangle with the same superelliptic corner as the frame.
float shape(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r, m = max(q, 0.0);
  return min(max(q.x, q.y), 0.0) + pow(pow(m.x, 2.5) + pow(m.y, 2.5) + 1e-9, 0.4) - r;
}

// The same glass as the background, folded across the display and kept clear of the centre.
vec3 wallpaper(vec2 p) {
  float t = uTime * 1.15 + 3.0, through = 1.0, lamp = 0.35 + uMouse.x * 0.5;
  vec2 q = vec2(0.80 * p.x + 0.60 * p.y, -0.60 * p.x + 0.80 * p.y);
  vec3 c = sheet(q, through, vec4(-0.62, 0.42, 1.30, 0.4), t, 0.006, lamp);
  c += sheet(q, through, vec4(0.66, 0.46, 1.15, 3.5), t * 0.9, 0.012, lamp + 0.5);
  c += sheet(q, through, vec4(-0.20, 0.55, 0.90, 5.2), t * 0.7, 0.060, lamp - 0.4) * 0.60;
  float centre = exp(-(p.x * p.x * 0.55 + p.y * p.y * 3.2));
  return c * 2.7 * (1.0 - 0.86 * centre) * (1.0 + uPulse) + vec3(0.010, 0.0, 0.001);
}

// The headline's liquid mask: one curved wave that travels through the word, narrow at its
// tip and full behind. Returns 1 where the wave has passed.
float opened(vec2 l, float progress) {
  float x = l.x - l.y * 0.21;                                  // follow the italic
  float q = smoothstep(0.0, 1.0, sat((progress - (x + 0.5) * 0.55) / 0.45));
  float bell = 4.0 * q * (1.0 - q);
  float mid = 0.018 + 0.040 * bell * sin(x * 9.0 + progress * 5.0);
  float reach = 0.20 * pow(q, 1.35) + 0.022 * bell * sin(x * 15.0 - progress * 6.0);
  float w = fwidth(l.y) * 1.2;
  return q >= 1.0 ? 1.0 : smoothstep(reach + w, reach - w, abs(l.y - mid)) * step(0.0001, q);
}

void main() {
  float outer = shape(vL.xy, uHalf, uRadius);
  float inner = shape(vL.xy, uHalf - uBezel, uRadius - uBezel);
  float aa = fwidth(inner);
  vec2 p = vL.xy;

  vec3 screen = uOn > 0.002 && inner < aa ? wallpaper(p) : vec3(0.0);
  vec2 l = p / 0.86;
  float sd = logoSd(l), w = fwidth(sd);
  float solid = smoothstep(w * 0.7, -w * 0.7, sd);
  float fill = max(1.0 - opened(l, uMarkOpen), opened(l, uMarkFill));
  float hair = smoothstep(w * 1.4, w * 0.4, abs(sd + w * 0.5)) * (1.0 - fill);
  screen = mix(screen, vec3(1.0), max(solid * fill, hair * 0.9));
  // Now and then a soft light crosses the whole display.
  float sweep = gauss(l.x + l.y * 0.55 - (uMarkShine * 3.6 - 1.8), 0.30) * step(0.001, uMarkShine) * step(uMarkShine, 0.999);
  screen = mix(screen + vec3(0.10, 0.016, 0.022) * sweep, vec3(1.0, 0.76, 0.76), solid * fill * sweep * 0.45);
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
  col += studio(R, 0.05) * (fres * 1.1 + roll * 0.16);
  // A large, very soft lamp in the upper left, moving with the pointer.
  vec2 h = vec2(p.x + 0.62 - uSweep * 0.8, (p.y - 1.05) * 0.55 + uMouse.y * 0.12);
  col += vec3(0.80, 0.81, 0.86) * exp(-dot(h, h) * 3.4) * 0.040;
  // The rim of the glass catches the ring's travelling light.
  float at = atan(vP.x - uOrigin.x, vP.y - uOrigin.y), behind = mod(uTheta - at, 6.28318);
  float comet = smoothstep(0.0, 0.15, behind) * exp(-behind * 2.6);
  col += vec3(0.88, 0.89, 0.93) * glint(outer + 0.009, 0.0045, fwidth(outer)) * (0.10 + 0.40 * gauss(p.x + 0.72, 0.30) * smoothstep(-0.6, 1.4, p.y));
  col += RED * roll * (0.08 + 0.60 * comet);
  // The front of the orbit throws a little red on the glass it crosses.
  float cross_ = p.y + 0.98 - p.x * 0.42;
  col += RED * exp(-cross_ * cross_ * 9.0) * 0.055 * uGlow;
  col *= mix(0.0, 1.0, uLit);
  gl_FragColor = vec4(col, 1.0);
}`
