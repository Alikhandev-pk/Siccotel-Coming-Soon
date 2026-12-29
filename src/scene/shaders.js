const COMMON = /* glsl */ `
precision highp float;
const vec3 RED = vec3(1.0, 0.0, 0.082);
float sat(float x) { return clamp(x, 0.0, 1.0); }
float gauss(float x, float w) { return exp(-(x * x) / (w * w)); }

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

/**
 * The eclipse. A thread of light is an arc of zero curvature; raising the curvature
 * curls that same thread into a closed ring, and its body thickens into a glass tube
 * whose surface normals are exact, so reflections and refraction behave like glass.
 */
export const eclipseFrag = /* glsl */ `
varying vec2 vUv;
uniform float uTime, uAspect, uThread, uCurl, uBody, uLogo, uLogoAlpha, uLogoWidth, uPulse, uPx, uFade;
uniform vec3 uRing;      // centre xy, radius
uniform vec2 uMouse;
uniform sampler2D uLogoField;
uniform vec2 uLogoExtent;
${COMMON}

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float logoSd(vec2 q) {
  vec2 c = clamp(q, -uLogoExtent * 0.995, uLogoExtent * 0.995);
  return texture2D(uLogoField, c / uLogoExtent * 0.5 + 0.5).r + length(q - c);
}

// Light behind the disc: brightest where the hidden source sits, falling off into haze.
float corona(float r, float side, float R) {
  float d = r / R;
  float out1 = d > 0.0 ? exp(-d * 9.0) * 0.55 + exp(-d * 2.6) * 0.30 : exp(d * 20.0) * 0.85;
  return out1 * side;
}

vec3 ramp(float h) {
  vec3 c = mix(vec3(0.0), vec3(0.23, 0.0, 0.022), smoothstep(0.0, 0.30, h));
  c = mix(c, vec3(0.96, 0.0, 0.075), smoothstep(0.24, 0.85, h));
  return mix(c, vec3(1.0, 0.80, 0.78), smoothstep(0.95, 1.7, h));
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  float R = uRing.z;
  float t = uTime;

  // Arc with its midpoint rising as it curls, so the closed ring is centred on uRing.
  float curve = max(uCurl, 0.012);
  float rad = R / curve;
  vec2 q = p - uRing.xy - vec2(0.0, R * uCurl - rad);
  float len = length(q);
  float ang = atan(q.x, q.y);
  vec2 dir = q / max(len, 1e-4);
  float reach = mix(uThread * uAspect * 0.40, 3.14159 * R, smoothstep(0.0, 1.0, uCurl));
  float along = abs(ang) * rad;
  float closed = smoothstep(0.93, 1.0, uCurl);
  float tip = mix(smoothstep(reach, reach * 0.35, along), 1.0, closed);

  // Liquid: thickness and radius breathe unevenly around the ring.
  float swell = 1.0 + 0.30 * sin(ang * 2.0 + t * 0.42) + 0.17 * sin(ang * 3.0 - t * 0.31 + 1.0);
  float wob = uBody * R * (0.012 * sin(ang * 3.0 + t * 0.38) + 0.009 * sin(ang * 5.0 - t * 0.27));
  float r = len - rad - wob;
  float a = mix(0.0016, R * 0.108 * swell, uBody) * mix(sqrt(tip), 1.0, closed);

  // The hidden source drifts slowly and leans towards the pointer.
  float src = 2.35 + 0.35 * sin(t * 0.13) - uMouse.x * 0.5;
  float side = mix(1.0, 0.16 + 0.84 * pow(0.5 + 0.5 * cos(ang + src), 1.6), uBody);

  // --- atmosphere
  float glow = corona(r - sign(r) * a * 0.6, side, max(R, 0.2)) * uBody;
  float haze = noise(p * 2.6 + vec2(t * 0.035, -t * 0.02)) * 0.6 + noise(p * 6.0 - t * 0.03) * 0.4;
  float heat = glow * (0.55 + 0.75 * haze) * (1.0 + uPulse * 0.9);
  // The young thread: a bright core with a tight, photographic bloom.
  float thin = 1.0 - smoothstep(0.0, 0.55, uBody);
  heat += (gauss(r, 0.0021) * 1.75 + exp(-abs(r) * 60.0) * 0.24) * tip * tip * thin * smoothstep(0.0, 0.25, uThread);
  vec3 col = ramp(heat);

  // --- glass tube
  float x = r / max(a, 1e-4);
  float edge = uPx / max(a, 1e-4);
  float cover = smoothstep(1.0 + edge, 1.0 - edge, abs(x)) * smoothstep(0.02, 0.4, uBody) * tip;
  if (cover > 0.001) {
    float cx = clamp(x, -0.999, 0.999);
    float z = sqrt(1.0 - cx * cx);
    vec3 N = vec3(dir * cx, z);
    // Fine surface motion, as if the glass had not quite set.
    vec2 tang = vec2(dir.y, -dir.x);
    N = normalize(N + vec3(tang * 0.16 * sin(ang * 6.0 + t * 0.6 + cx * 2.2), 0.0));
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 Rf = reflect(-V, N);
    float fres = 0.05 + 0.95 * pow(1.0 - z, 4.0);

    // Refraction: a cylinder flips and squeezes what is behind it.
    float bent = r - cx * a * 2.7;
    float through = corona(bent, side, max(R, 0.2)) * 1.35;
    // Light gathers into caustic lines inside the tube.
    float c1 = gauss(cx - (0.52 + 0.20 * sin(ang * 2.0 - t * 0.5)), 0.085);
    float c2 = gauss(cx + (0.60 + 0.14 * sin(ang * 3.0 + t * 0.37)), 0.05);
    float c3 = gauss(cx - (0.05 + 0.35 * sin(ang + t * 0.23)), 0.20);
    float inner = through + side * (c1 * 0.95 + c2 * 0.60 + c3 * 0.22);
    vec3 glass = ramp(inner * (0.85 + 0.35 * uPulse)) * mix(0.55, 1.0, z);

    // Studio lights on the outer surface. The key follows the pointer.
    vec3 key = vec3(-0.62 + uMouse.x * 0.5, 0.72 - uMouse.y * 0.4, 0.62);
    float s = softbox(Rf, key, vec2(0.34, 0.16), 0.06) * 0.95;
    s += softbox(Rf, vec3(0.92, 0.16, 0.42), vec2(0.07, 0.95), 0.04) * 0.75;
    s += softbox(Rf, vec3(-0.30, -0.95, 0.22), vec2(0.70, 0.07), 0.05) * 0.45;
    glass += vec3(0.95, 0.95, 0.97) * s * (0.30 + fres);
    glass += mix(RED, vec3(1.0, 0.86, 0.85), 0.35) * fres * (0.10 + 0.95 * side);
    col = mix(col, glass, cover);
  }

  // --- official logo, uncovered by a pane of glass that crosses it
  if (uLogoAlpha > 0.001) {
    vec2 l = (p - uRing.xy) / uLogoWidth;
    float wave = 0.030 * sin(l.y * 21.0 + t * 2.3) + l.y * 0.24;
    float ahead = l.x + 0.5 - (uLogo * 1.5 - 0.25) + wave;   // > 0 is still hidden
    float lens = gauss(ahead, 0.085);
    vec2 lq = l + vec2(0.075 * lens * sign(ahead), 0.030 * lens * sin(l.y * 30.0 + t));
    float sd = logoSd(lq);
    float w = 1.2 * uPx / uLogoWidth;
    float shape = smoothstep(w, -w, sd) * smoothstep(0.075, 0.02, ahead);
    float shine = gauss(l.x + l.y * 0.5 - (uLogo * 2.6 - 1.5), 0.16);
    vec3 metal = mix(vec3(0.80), vec3(1.0), smoothstep(-0.16, 0.14, l.y)) + shine * 0.25;
    metal = mix(metal, vec3(1.0, 0.30, 0.32), lens * 0.75);
    col += RED * lens * 0.10 * smoothstep(0.30, 0.0, abs(l.y)) * uLogoAlpha * (1.0 - uLogo);
    col = mix(col, metal, shape * uLogoAlpha);
  }

  col *= uFade;
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) / 110.0;
  gl_FragColor = vec4(max(col, vec3(0.0196)), 1.0);      // floor is #050505
}`

export const phoneVert = /* glsl */ `
attribute float along;
varying vec3 vP, vN, vL, vNl;
varying float vA;
void main() {
  vNl = normal;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  vL = position;
  vA = along;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

const PHONE_LIGHT = /* glsl */ `
varying vec3 vP, vN, vL, vNl;
varying float vA;
uniform vec3 uGlow;      // ring centre in the world, z = radius
uniform vec2 uMouse, uCorner;
uniform float uTime, uLit, uTravel, uPulse, uFloor;
${COMMON}

// Only the corner is lit. The rest of the device stays in the dark.
// uFloor is where the copy begins on portrait screens: nothing is visible below it.
float secrecy(float fall) { return exp(-pow(length(vL.xy - uCorner) / fall, 1.7)) * smoothstep(uFloor, uFloor + uGlow.z * 0.75, vP.y); }

vec3 studio(vec3 R, float soft) {
  vec3 c = vec3(0.0);
  float mx = uMouse.x * 0.45, my = uMouse.y * 0.35;
  c += vec3(0.93, 0.94, 0.97) * softbox(R, vec3(-0.55 + mx, 0.80 - my, 0.50), vec2(0.55, 0.10), soft) * 0.95;
  c += vec3(0.93, 0.94, 0.97) * softbox(R, vec3(-0.95, 0.10 - my, 0.55 + mx), vec2(0.05, 1.10), soft) * 0.60;
  c += vec3(1.0, 0.01, 0.07) * softbox(R, vec3(-1.0, 0.30, -0.35), vec2(0.55, 0.80), soft * 3.0) * 1.15;
  c += vec3(1.0, 0.01, 0.07) * softbox(R, vec3(0.10, 1.0, -0.30), vec2(0.90, 0.35), soft * 3.0) * 0.95;
  return c;
}`

export const metalFrag = /* glsl */ `
${PHONE_LIGHT}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vP);
  vec3 R = reflect(-V, N);
  float ndv = sat(dot(N, V));
  vec3 F = mix(vec3(0.46, 0.46, 0.49), vec3(1.0), pow(1.0 - ndv, 5.0));

  // Position of the key light along the edge; it breathes, and follows the pointer.
  float at = 0.262 + 0.018 * sin(uTime * 0.21) + uMouse.x * 0.030;
  float near = gauss(vA - at, 0.075), wide = gauss(vA - at, 0.17);

  // Brushed grain: very fine, stretched along the length of the band.
  float grain = fract(sin(floor(vL.z * 900.0) * 12.9898) * 43758.5453);
  float brushed = 0.90 + 0.16 * grain;

  vec3 col = studio(R, 0.09) * F * 0.45 * brushed;
  // Satin side wall: eclipse light grazes in from the back and dies towards the front.
  float back = smoothstep(0.075, -0.085, vL.z);
  col += RED * brushed * (0.05 + 0.62 * back * back) * (0.18 + 0.82 * wide) * (1.0 + uPulse);
  col += vec3(0.80, 0.81, 0.85) * brushed * gauss(vL.z - 0.012 - 0.03 * sin(vA * 40.0), 0.020) * near * 0.34;
  // Polished shoulders: a fine silver line in front, a red one behind.
  float front = gauss(vNl.z - 0.62, 0.20), rear = gauss(vNl.z + 0.62, 0.24);
  col += vec3(0.95, 0.95, 0.98) * front * (0.14 + 1.05 * near + 0.25 * wide);
  col += mix(RED, vec3(1.0, 0.62, 0.60), near * 0.6) * rear * (0.22 + 0.9 * wide);

  // A streak of light running along the edge.
  float d = abs(fract(vA - uTravel + 0.5) - 0.5);
  float streak = gauss(d, 0.030), core = gauss(d, 0.009);
  float facing = 0.35 + 0.65 * pow(ndv, 0.7);
  col += (RED * streak * 0.75 + vec3(1.0, 0.80, 0.78) * core * 0.60) * facing * brushed;

  // Antenna break.
  col *= 1.0 - 0.8 * gauss(abs(vA - 0.2915), 0.0011);
  col *= secrecy(1.75) * uLit;
  col = col / (1.0 + max(max(col.r, col.g), col.b) * 0.18);
  gl_FragColor = vec4(max(col, vec3(0.0196)), 1.0);
}`

export const glassFrag = /* glsl */ `
${PHONE_LIGHT}
uniform vec2 uHalf;
uniform float uRadius;
float shape(vec2 p) {
  vec2 q = abs(p) - uHalf + uRadius;
  vec2 m = max(q, 0.0);
  return min(max(q.x, q.y), 0.0) + pow(pow(m.x, 2.5) + pow(m.y, 2.5) + 1e-9, 0.4) - uRadius;
}
uniform mat3 uFrame;
void main() {
  // Curved glass: the surface rolls away over the last few millimetres.
  float d = shape(vL.xy);
  vec2 g = vec2(shape(vL.xy + vec2(0.002, 0.0)) - d, shape(vL.xy + vec2(0.0, 0.002)) - d) / 0.002;
  float roll = pow(smoothstep(-0.105, 0.0, d), 1.7);
  vec3 N = normalize(uFrame * vec3(g * roll * 1.5, 1.0));
  vec3 V = normalize(cameraPosition - vP);
  vec3 R = reflect(-V, N);
  float ndv = sat(dot(N, V));
  float fres = 0.045 + 0.955 * pow(1.0 - ndv, 5.0);

  vec3 col = studio(R, 0.05) * (fres * 1.5 + roll * 0.16);
  vec2 c = vL.xy - uCorner;
  vec2 shift = vec2(uMouse.x, -uMouse.y) * 0.10;
  // A tall window of soft light lying across the black glass, crisp on one side.
  float across = c.x * 0.86 + c.y * 0.50 - shift.x + 0.02 * sin(uTime * 0.19);
  float pane = smoothstep(0.16, 0.185, across) * smoothstep(0.78, 0.20, across) + smoothstep(0.10, 0.112, across) * smoothstep(0.138, 0.126, across) * 0.7;
  col += vec3(0.62, 0.63, 0.68) * pane * 0.115;
  // The eclipse, mirrored in the glass.
  float ring = abs(length(c - vec2(0.80, -0.62) - shift * 1.6) - 0.56);
  col += vec3(0.95, 0.0, 0.07) * (gauss(ring, 0.011) * 0.34 + gauss(ring - 0.030, 0.006) * 0.16 + exp(-ring * 9.0) * 0.12) * (1.0 + uPulse) * smoothstep(1.25, 0.25, length(c));
  // Rolled edge: a silver hairline with red falling away inside it.
  float lip = gauss(d + 0.020, 0.0065), key = gauss(c.x + c.y * 0.6 + 0.02, 0.42);
  col += vec3(0.92, 0.93, 0.97) * lip * (0.10 + 0.62 * key) + RED * roll * 0.20;
  // Fine seam where glass meets metal.
  col *= smoothstep(0.0, -0.007, d);
  col *= secrecy(1.45) * uLit;
  gl_FragColor = vec4(max(col, vec3(0.0196)), 1.0);
}`
