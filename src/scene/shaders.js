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

/** Black, with soft crimson studio light on a wall far behind the phone. */
export const backdropFrag = /* glsl */ `
varying vec2 vUv;
uniform float uTime, uAspect, uGlow, uPulse, uPortrait;
uniform vec2 uCentre, uMouse;
${COMMON}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) - uCentre - vec2(uMouse.x * -0.025, uMouse.y * 0.015);
  p *= mix(vec2(1.0), vec2(2.1, 1.35), uPortrait);
  // Two lamps that slowly trade places in strength.
  float sway = sin(uTime * 0.42), breathe = 1.0 + 0.09 * sin(uTime * 0.6);
  vec2 a = p - vec2(0.10 + 0.03 * sway, -0.02), b = p - vec2(-0.20 - 0.03 * sway, 0.10);
  float near = exp(-dot(a * vec2(1.0, 0.92), a * vec2(1.0, 0.92)) * 12.0) * (1.0 + 0.10 * sway);
  float left = exp(-dot(b, b) * 11.0) * (1.0 - 0.18 * sway);
  float wide = exp(-dot(p * vec2(0.60, 1.05), p * vec2(0.60, 1.05)) * 5.0);
  // Thin haze, only felt as unevenness in the light.
  vec2 h = p * 3.2 + vec2(uTime * 0.035, 0.0);
  float haze = 1.0 + 0.10 * sin(h.x * 1.3 + 1.7 * sin(h.y * 0.9 + uTime * 0.05)) * sin(h.y * 1.7 - 1.2 * sin(h.x * 0.7));
  vec3 col = (vec3(0.265, 0.0, 0.018) * near + vec3(0.080, 0.0, 0.006) * left + vec3(0.026, 0.0, 0.003) * wide) * haze;
  col *= uGlow * breathe * (1.0 + 0.8 * uPulse);
  // Dither: the glow is so dark that it would band without it.
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 160.0;
  gl_FragColor = vec4(max(col, vec3(FLOOR)), 1.0);
}`

/** Tileable grain for the stone. xy = slope, z = height, w = flecks. */
export const stoneBakeFrag = /* glsl */ `
varying vec2 vUv;
${COMMON}
float value(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, n), b = mod(i + 1.0, n);
  return mix(mix(hash(a + n), hash(vec2(b.x, a.y) + n), f.x), mix(hash(vec2(a.x, b.y) + n), hash(b + n), f.x), f.y);
}
float rock(vec2 u) {
  float h = 0.0, amp = 0.5, n = 5.0;
  vec2 w = vec2(value(u * 4.0, 4.0), value(u * 4.0 + 1.7, 4.0)) * 0.10;
  for (int i = 0; i < 7; i++) {
    float v = value((u + w) * n, n);
    h += amp * (i < 3 ? 1.0 - abs(v * 2.0 - 1.0) : v); // ridges first, then plain grain
    amp *= 0.54; n *= 2.0;
  }
  float pit = value(u * 40.0, 40.0);
  return h - 0.22 * smoothstep(0.74, 0.92, pit);
}
void main() {
  const float e = 1.0 / 1024.0;
  float h = rock(vUv), x = rock(vUv + vec2(e, 0.0)), y = rock(vUv + vec2(0.0, e));
  float fleck = smoothstep(0.86, 0.97, value(vUv * 256.0, 256.0)) * smoothstep(0.45, 0.75, value(vUv * 24.0, 24.0));
  gl_FragColor = vec4(clamp(vec2(x - h, y - h) * 11.0 + 0.5, 0.0, 1.0), clamp(h * 0.75, 0.0, 1.0), fleck);
}`

export const stoneVert = /* glsl */ `
attribute float cavity;
varying vec3 vP, vN;
varying float vCavity;
void main() {
  vP = position; vN = normal; vCavity = cavity;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

/** Honed graphite. Lit in its own space, where the phone and the lamps stand still. */
export const stoneFrag = /* glsl */ `
varying vec3 vP, vN;
varying float vCavity;
uniform sampler2D uGrain;
uniform vec3 uCam, uCentre, uRest;   // the phone now, and where it stands in the end
uniform mat3 uAxes, uRestAxes;
uniform float uLift, uWave;
uniform vec2 uHalf;
uniform float uTime, uLit, uOn, uPulse, uWide, uShine;
${COMMON}
// Slope of the grain seen from three sides, as a vector in space.
vec4 grain(vec3 p, vec3 w) {
  // Sides that barely count are not read. Gradients are taken outside the branches.
  vec2 dx = dFdx(p.xy), dy = dFdy(p.xy); float zx = dFdx(p.z), zy = dFdy(p.z);
  const vec4 flat_ = vec4(0.5, 0.5, 0.5, 0.0);
  vec4 a = w.x > 0.04 ? textureGrad(uGrain, p.zy, vec2(zx, dx.y), vec2(zy, dy.y)) : flat_;
  vec4 b = w.y > 0.04 ? textureGrad(uGrain, p.xz, vec2(dx.x, zx), vec2(dy.x, zy)) : flat_;
  vec4 c = w.z > 0.04 ? textureGrad(uGrain, p.xy, dx, dy) : flat_;
  a.xy -= 0.5; b.xy -= 0.5; c.xy -= 0.5;
  return vec4(vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z, a.z * w.x + b.z * w.y + c.z * w.z);
}
float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
// Where a ray meets the phone. x = distance along the ray, y = distance outside its outline.
vec2 meet(vec3 q, vec3 d, out vec2 at) {
  float s = -q.z / (abs(d.z) < 1e-4 ? 1e-4 : d.z);
  at = q.xy + d.xy * s;
  return vec2(s, box(at, uHalf - 0.12) - 0.12);
}
float shadow(vec3 q, vec3 L, float size) {
  vec2 at; vec2 m = meet(q, L * uAxes, at);
  float soft = 0.05 + m.x * size;
  return m.x < 0.0 ? 1.0 : smoothstep(-soft, soft, m.y);
}
float ggx(float ndh, float r) { float a = r * r, k = ndh * ndh * (a * a - 1.0) + 1.0; return a * a / (3.1416 * k * k); }
vec3 lamp(vec3 N, vec3 V, vec3 L, float size, float rough, vec3 albedo) {
  float ndl = sat((dot(N, L) + 0.12) / 1.12), ndv = sat(dot(N, V)) + 0.05;
  vec3 H = normalize(L + V);
  float r = min(rough + size, 1.0), k = (r + 1.0) * (r + 1.0) / 8.0;
  float f = 0.045 + 0.955 * pow(1.0 - sat(dot(V, H)), 5.0);
  float s = ggx(sat(dot(N, H)), r) * f / (4.0 * (ndl * (1.0 - k) + k) * (ndv * (1.0 - k) + k));
  return (albedo / 3.1416 + min(s, 3.5)) * ndl;
}
void main() {
  // It sinks into the dark at its foot and towards its ends. Nothing to work out there.
  float fade = smoothstep(-0.68, -0.16, vP.y) * smoothstep(1.10, 0.66, abs(vP.x - uRest.x) / uWide) * uLit;
  if (fade < 0.004) { gl_FragColor = vec4(vec3(FLOOR), 1.0); return; }
  vec3 n = normalize(vN), V = normalize(uCam - vP);
  vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
  vec4 g1 = grain(vP * 0.42, w), g2 = grain(vP * 1.55 + 0.37, w);
  vec3 q = (vP - uCentre) * uAxes;                          // this point, seen from the phone
  vec3 q0 = (vP - uRest) * uRestAxes;
  float shelf = length(max(abs(q0.xz) - vec2(uHalf.x - 0.06, 0.06), 0.0));
  float honed = exp(-shelf * 3.2);                          // the seat is ground smoother
  vec4 g3 = grain(vP * 4.1 + 0.71, w);
  vec3 G = (g1.xyz * 2.3 + g2.xyz * 2.2 + g3.xyz * 1.0) * mix(1.0, 0.40, honed);
  vec3 N = normalize(n - (G - n * dot(G, n)));
  float h = g1.w * 0.45 + g2.w * 0.35 + g3.w * 0.20;
  float fleck = texture2D(uGrain, (w.y > 0.5 ? vP.xz : vP.xy) * 0.9).w;

  vec3 albedo = vec3(0.040, 0.040, 0.044) * (0.25 + 1.4 * h * h);
  float rough = clamp(0.30 + 0.34 * h - 0.08 * honed - 0.16 * fleck, 0.16, 0.9);
  // The contact shadow gathers as the phone comes down.
  float contact = 1.0 - 0.70 * exp(-shelf * shelf * 90.0 - uLift * 9.0) - 0.52 * exp(-shelf * 4.2 - uLift * 1.8);
  float ao = mix(0.35, 1.0, vCavity) * smoothstep(0.18, 0.62, h + 0.18) * max(contact, 0.03);

  // Red lamps behind the phone. They drift, and their reflections travel across the stone.
  float t = uTime, boost = 1.0 + 0.9 * uPulse;
  vec3 l1 = vec3(1.7 * sin(t * 0.38), 1.35, -2.4) - vP, l2 = vec3(uWide * 1.05 + 0.4 * sin(t * 0.27 + 1.0), 0.75, -0.9) - vP;
  vec3 l3 = vec3(-uWide * 1.10 + 0.5 * sin(t * 0.23 + 2.0), 0.95, -0.7) - vP;
  float d1 = dot(l1, l1), d2 = dot(l2, l2), d3 = dot(l3, l3);
  vec3 crimson = vec3(1.0, 0.0, 0.055);
  vec3 col = crimson * lamp(N, V, l1 / sqrt(d1), 0.16, rough, albedo) * 120.0 / (1.0 + d1) * shadow(q, l1, 0.16) * (1.0 + 0.14 * sin(t * 0.6));
  col += crimson * lamp(N, V, l2 / sqrt(d2), 0.12, rough, albedo) * 46.0 / (0.7 + d2) * (1.0 + 0.30 * sin(t * 0.47)) * shadow(q, l2, 0.2);
  col += crimson * lamp(N, V, l3 / sqrt(d3), 0.12, rough, albedo) * 36.0 / (0.7 + d3) * (1.0 - 0.30 * sin(t * 0.47)) * shadow(q, l3, 0.2);
  col *= boost;
  // A dim silver lamp, low and to the left, draws the relief; a weaker one overhead fills in.
  vec3 l4 = normalize(vec3(-3.4, 1.7, 0.2) - vP), l5 = normalize(vec3(1.2, 3.0, 2.2) - vP);
  vec3 silver = vec3(0.90, 0.92, 1.0);
  col += silver * lamp(N, V, l4, 0.10, rough, albedo) * 11.0 * exp(-dot(vP.xz, vP.xz) * 0.10) * shadow(q, l4, 0.25);
  col += silver * lamp(N, V, l5, 0.25, rough, albedo) * 5.5 * exp(-dot(vP.xz, vP.xz) * 0.12);
  // The light that crosses the display goes on across the stone.
  if (uShine > 0.001 && uShine < 0.999) {
    vec3 l6 = vec3(mix(-1.3, 1.3, uShine) * uWide, 0.85, 0.55) - vP;
    float d6 = dot(l6, l6);
    col += vec3(1.0, 0.86, 0.86) * lamp(N, V, l6 / sqrt(d6), 0.10, rough, albedo) * 9.0 / (0.5 + d6) * sin(uShine * 3.1416);
  }

  // The display lights the stone in front of it, and is mirrored in the honed part.
  float ahead = max(q.z, 0.0), low = box(q.xy + vec2(0.0, uHalf.y * 0.55), vec2(uHalf.x * 0.8, uHalf.y * 0.4));
  col += crimson * albedo * uOn * 6.5 * smoothstep(0.0, 0.25, ahead) * exp(-ahead * 1.3 - max(low, 0.0) * 1.6);
  vec3 R = reflect(-V, normalize(mix(n, N, 0.42)));
  vec2 at; vec2 m = meet(q, R * uAxes, at);
  if (m.x > 0.0 && q.z > 0.0) {
    float blur = 0.05 + m.x * 0.26, inside = smoothstep(blur, -blur, m.y);
    float bands = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(at.y * 2.3 - at.x * 1.6 + t * 0.35), 2.0);
    float f = 0.06 + 0.94 * pow(1.0 - sat(dot(n, V)), 5.0);
    float edge = exp(-pow(m.y / blur, 2.0));
    col = mix(col, col * 0.35, inside * f * 0.8);
    col += (crimson * bands * 1.6 * uOn * inside + vec3(0.75, 0.62, 0.64) * edge * 0.12) * f * (1.0 - rough * 0.8) * exp(-m.x * 0.55);
  }
  // The landing sends one ring of light out over the rock.
  if (uWave > 0.001 && uWave < 0.999) {
    float far = length(vP.xz), reach = uWave * uWide * 1.25, gone = 1.0 - uWave;
    float ring = exp(-pow((far - reach) / (0.10 + 0.28 * uWave), 2.0)) + 0.35 * exp(-max(reach - far, 0.0) * 2.4) * step(far, reach);
    vec3 away = normalize(vec3(-vP.x, 0.55 * far + 0.05, -vP.z)); // lit from inside the ring
    col += (crimson * 1.5 + vec3(0.55, 0.30, 0.30)) * ring * gone * gone * (0.06 + 0.9 * pow(sat(dot(N, away)), 2.0)) * (0.35 + h);
  }
  col += vec3(1.0, 0.55, 0.55) * fleck * dot(col, vec3(0.5)) * 0.8;
  col *= ao;

  col *= fade;
  col = 1.0 - exp(-col * 1.6);
  col += (hash(gl_FragCoord.xy + fract(t) * 37.0) - 0.5) / 220.0;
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

/** Extra light for the physical titanium: brushed grain, polished chamfers, antenna breaks, travelling light. */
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
  outgoingLight *= mix(0.24 + 1.60 * fall, 1.70 + 2.10 * fall, edge);
  outgoingLight += vec3(1.0, 0.0, 0.05) * (0.006 + 0.42 * comet) * mix(0.45 + 0.55 * rear, 1.0, edge);
  outgoingLight += vec3(1.0, 0.55, 0.52) * edge * pow(comet, 1.5) * 0.9;
  // Antenna breaks across the band.
  float gap = min(min(abs(vLp.x + 0.42), abs(vLp.x - 0.42)) + step(abs(vLp.y), 1.5) * 9.0, abs(abs(vLp.y) - 1.22) + step(vLp.x, 0.0) * step(0.0, vLp.y) * 9.0);
  outgoingLight *= 0.25 + 0.75 * smoothstep(0.004, 0.009, gap);
  // Darker where it meets the stone.
  outgoingLight *= mix(0.22, 1.0, smoothstep(-1.62, -1.36, vLp.y));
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
  float t = uTime * 1.45 + 3.0, through = 1.0, lamp = 0.35 + uMouse.x * 0.5;
  vec2 q = vec2(0.80 * p.x + 0.60 * p.y, -0.60 * p.x + 0.80 * p.y);
  vec3 c = sheet(q, through, vec4(-0.62, 0.42, 1.30, 0.4), t, 0.006, lamp);
  c += sheet(q, through, vec4(0.66, 0.46, 1.15, 3.5), t * 0.9, 0.012, lamp + 0.5);
  c += sheet(q, through, vec4(-0.20, 0.55, 0.90, 5.2), t * 0.7, 0.060, lamp - 0.4) * 0.60;
  float centre = exp(-(p.x * p.x * 0.55 + p.y * p.y * 3.2));
  return c * 3.2 * (1.0 - 0.86 * centre) * (1.0 + uPulse) + vec3(0.010, 0.0, 0.001);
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
  // The rim of the glass catches the light that travels round the frame.
  float at = atan(vP.x - uOrigin.x, vP.y - uOrigin.y), behind = mod(uTheta - at, 6.28318);
  float comet = smoothstep(0.0, 0.15, behind) * exp(-behind * 2.6);
  col += vec3(0.88, 0.89, 0.93) * glint(outer + 0.009, 0.0045, fwidth(outer)) * (0.10 + 0.40 * gauss(p.x + 0.72, 0.30) * smoothstep(-0.6, 1.4, p.y));
  col += RED * roll * (0.08 + 0.60 * comet);
  // Red light comes back up from the stone.
  col += RED * exp(-(p.y + uHalf.y) * 3.4) * 0.050 * uGlow;
  col *= mix(0.0, 1.0, uLit);
  gl_FragColor = vec4(col, 1.0);
}`
