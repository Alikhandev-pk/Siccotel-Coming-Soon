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

/** Flowing sheets of crimson glass, and a thin glass eclipse that bends them. */
export const backdropFrag = /* glsl */ `
varying vec2 vUv;
uniform float uTime, uFlowTime, uAspect, uPx, uWaves, uRush, uRingLight, uBody, uPulse, uPortrait, uPhone, uTheta;
uniform vec3 uRing;     // centre xy, radius
uniform vec2 uCentre;   // phone centre
uniform vec2 uMouse;
${COMMON}

vec3 flow(vec2 p) {
  p = vec2(0.955 * p.x + 0.296 * p.y, -0.296 * p.x + 0.955 * p.y);
  p.x *= mix(1.0, 1.7, uPortrait);
  float t = uFlowTime, through = 1.0, lamp = 0.35 + uMouse.x * 0.35;
  // Three folds of the same length of glass, the nearest in focus.
  vec3 c = sheet(p, through, vec4(-0.02, 0.120, 2.05, 0.9), t, 0.0025, lamp);
  c += sheet(p, through, vec4(0.05, 0.150, 1.70, 2.6), t * 0.85, 0.005, lamp + 0.9) * 0.85;
  c += sheet(p, through, vec4(-0.07, 0.190, 1.35, 4.9), t * 0.70, 0.016, lamp - 0.5) * 0.70;
  return c;
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float R = uRing.z, t = uTime;
  vec2 q = p - uRing.xy;
  float len = length(q), ang = atan(q.x, q.y);
  vec2 dir = q / max(len, 1e-4);
  float r = len - R;
  float a = max(R * mix(0.05, 0.026, uBody) * (1.0 + 0.30 * sin(ang * 2.0 + t * 0.4 + 0.8) * uBody), uPx * 2.2);
  float x = r / a, edge = uPx / a;
  float cover = smoothstep(1.0 + edge, 1.0 - edge, abs(x)) * uRingLight;

  // Lamps on the ring: a key that leans towards the pointer, its faint opposite, and the
  // travelling light, which the phone's frame picks up at the same angle.
  float src = 0.95 + uMouse.x * 0.55 + 0.18 * sin(t * 0.21);
  float key = pow(0.5 + 0.5 * cos(ang - src), 4.0) + 0.42 * pow(0.5 + 0.5 * cos(ang - src + 2.75), 7.0);
  float behind = mod(uTheta - ang, 6.28318);
  float comet = smoothstep(0.0, 0.45, behind) * exp(-behind * 1.9) * 1.7;
  float lit = mix(1.0, key * 0.72 + comet * 1.10, uBody) * (1.0 + uPulse);

  // Seen through the tube, the background is squeezed and flipped.
  float cx = clamp(x, -0.999, 0.999);
  vec2 look = p - dir * cx * a * 5.0 * step(0.001, cover);

  // Darker towards the type and away from the phone.
  vec2 g = (p - uCentre) * vec2(mix(0.66, 1.1, uPortrait), 1.0);
  float focus = 0.10 + 1.15 * exp(-dot(g, g) * 4.6);
  float type = mix(smoothstep(-0.42, -0.06, p.y), smoothstep(-0.30, 0.02, p.y), uPortrait);
  vec3 col = flow(look) * focus * mix(0.16, 1.0, type) * uWaves * (1.15 + 0.65 * uRush + 0.4 * uPulse);

  // The eclipsed disc sits in its own shade.
  col *= 1.0 - 0.50 * uBody * uRingLight * smoothstep(a, -R * 0.35, r);

  float d = max(abs(r) - a * 0.5, 0.0) / max(R, 0.05);
  float glow = (r > 0.0 ? exp(-d * 13.0) * 0.30 + exp(-d * 3.6) * 0.085 : exp(-d * 22.0) * 0.26) * lit * uRingLight;
  col += vec3(0.95, 0.0, 0.070) * glow * (1.0 - 0.7 * cover);
  // Second surface, a hair inside the first.
  col += vec3(0.9, 0.05, 0.09) * glint(r + a * 2.7, uPx * 0.9, uPx * 0.5) * lit * 0.32 * uBody * uRingLight;

  if (cover > 0.001) {
    float z = sqrt(1.0 - cx * cx);
    float fres = 0.04 + 0.96 * pow(1.0 - z, 3.0);
    float caustic = glint(cx - 0.42 - 0.16 * sin(ang * 2.0 - t * 0.5), 0.16, edge) + 0.55 * glint(cx + 0.55, 0.10, edge);
    vec3 glass = col * 0.9 + vec3(0.030, 0.0, 0.003);
    glass += vec3(0.95, 0.0, 0.075) * lit * (0.16 + caustic * 0.85 + fres * 0.65);
    glass += vec3(1.0, 0.80, 0.78) * (glint(cx - 0.30, 0.10, edge) * pow(sat(key), 5.0) * 0.55 + caustic * pow(comet, 1.6) * 1.05);
    glass += vec3(0.30, 0.27, 0.28) * fres * 0.10;
    col = mix(col, glass, cover);
  }

  vec2 v = vUv - 0.5;
  col *= 1.0 - dot(v, v) * 0.8;
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) / 150.0;
  gl_FragColor = vec4(max(col, vec3(FLOOR)), 1.0);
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
  outgoingLight *= mix(0.12 + 1.20 * fall, 0.75 + 1.25 * fall, edge);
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
uniform float uTheta;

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
  return c * 1.75 * (1.0 - 0.84 * centre) * (1.0 + uPulse) + vec3(0.010, 0.0, 0.001);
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
  col += RED * roll * (0.05 + 0.55 * comet);
  col *= mix(0.0, 1.0, uLit);
  gl_FragColor = vec4(col, 1.0);
}`
