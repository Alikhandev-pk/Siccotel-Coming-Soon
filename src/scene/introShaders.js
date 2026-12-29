import { COMMON } from './shaders.js'

/** Light that runs along the outline of a logo nobody can see yet. */
export const traceVert = /* glsl */ `
attribute vec2 across;
attribute vec4 path;   // side, distance along the contour, start time, duration
varying vec4 vPath;
uniform float uWidth;
void main() {
  vPath = path;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy + across * path.x * uWidth, position.z, 1.0);
}`
export const traceFrag = /* glsl */ `
varying vec4 vPath;
uniform float uTrace, uFade;
${COMMON}
void main() {
  float head = (uTrace - vPath.z) / vPath.w * 1.12;
  float d = head - vPath.y;
  if (d < 0.0) discard;
  float hot = exp(-d * 26.0), tail = exp(-d * 4.2);
  float core = gauss(vPath.x, 0.13), halo = exp(-abs(vPath.x) * 4.5) * (1.0 - abs(vPath.x));
  vec3 c = vec3(1.0, 0.0, 0.08) * (core * (0.22 + 0.95 * tail) + halo * (0.03 + 0.30 * tail));
  c += vec3(1.0, 0.80, 0.78) * core * hot * 1.3 + vec3(1.0, 0.15, 0.18) * halo * hot * 0.6;
  gl_FragColor = vec4(c * uFade, 1.0);
}`

/** Turns a physical glass material into crystal that fills with red light and sets solid. */
export const crystalPatch = {
  vertexHead: 'varying vec3 vLp, vLn;\n',
  vertexBody: 'vLp = position; vLn = normal;\n',
  fragmentHead: /* glsl */ `
varying vec3 vLp, vLn;
uniform mat3 normalMatrix;
uniform sampler2D uLogoField;
uniform vec2 uLogoExtent;
uniform float uGlass, uLiquid, uShine, uMelt, uFlow, uTrace;
float bevel = 0.0, pillow = 0.0;
float sdLogo(vec2 q) { return texture2D(uLogoField, q / uLogoExtent * 0.5 + 0.5).r; }
vec3 heat(float h) {
  vec3 c = mix(vec3(0.004, 0.0, 0.0), vec3(0.20, 0.0, 0.004), smoothstep(0.0, 0.35, h));
  c = mix(c, vec3(1.0, 0.0, 0.008), smoothstep(0.25, 0.75, h));
  return mix(c, vec3(1.0, 0.36, 0.30), smoothstep(0.90, 1.45, h));
}
`,
  // The faces are flat; the distance field rounds them over like a poured lens.
  normal: /* glsl */ `
if (abs(vLn.z) > 0.5) {
  const float e = 0.0080; // wide enough to iron out the texels when the camera is close
  float sd = sdLogo(vLp.xy);
  vec2 g = vec2(sdLogo(vLp.xy + vec2(e, 0.0)) - sdLogo(vLp.xy - vec2(e, 0.0)), sdLogo(vLp.xy + vec2(0.0, e)) - sdLogo(vLp.xy - vec2(0.0, e))) / (2.0 * e);
  bevel = 1.0 - clamp(-sd / 0.012, 0.0, 1.0);
  pillow = 1.0 - clamp(-sd / 0.036, 0.0, 1.0);
  vec2 ripple = vec2(sin(vLp.y * 38.0 + uFlow * 5.0 + vLp.x * 9.0), cos(vLp.x * 30.0 - uFlow * 4.0)) * 0.07;
  normal = normalize(normalMatrix * vec3(g * (pillow * 0.55 + bevel * bevel * 1.5) + ripple, sign(vLn.z)));
}`,
  output: /* glsl */ `
{
  float face = step(0.5, abs(vLn.z));
  vec3 eye = normalize(vViewPosition);
  // Clear crystal: what it reflects, plus the room seen through it.
  vec3 through = refract(-eye, normal, 0.66);
  vec3 seen = textureLod(envMap, envMapRotation * transformDirectionByInverseViewMatrix(through, viewMatrix), 0.8).rgb;
  float fres = pow(1.0 - clamp(dot(eye, normal), 0.0, 1.0), 3.0);
  vec3 crystal = outgoingLight * mix(0.9, 1.5, face) + seen * vec3(0.30, 0.24, 0.25) + vec3(0.55, 0.50, 0.52) * (fres * 0.50 + bevel * bevel * 0.10) * face;
  crystal += vec3(0.16, 0.0, 0.003) * fres * (1.0 - face);
  crystal += vec3(0.30, 0.0, 0.004) * (0.10 + 0.55 * pillow * pillow);

  // Red light pours in from the left behind a curved, uneven front.
  float x = vLp.x + 0.5 + 0.030 * sin(vLp.y * 21.0 + uFlow * 9.0) + 0.014 * sin(vLp.y * 47.0 - uFlow * 13.0);
  float behind = uLiquid * 1.45 - x;
  float inside = smoothstep(0.0, 0.022, behind);
  float swirl = 0.5 + 0.5 * sin(vLp.x * 19.0 - uFlow * 11.0 + 2.2 * sin(vLp.y * 17.0 + uFlow * 5.0));
  float h = 0.30 + 0.42 * swirl + 0.40 * pillow + 0.62 * exp(-behind * 20.0);
  // Close up, the letter turns back into deep glass with light moving in its core.
  float vein = 0.5 + 0.5 * sin(atan(vLp.y - 0.025, vLp.x - 0.3745) * 2.0 + uFlow * 7.0 + pillow * 2.4);
  h = mix(h, (0.04 + 0.52 * vein * vein + 0.34 * pillow * pillow + 0.22 * bevel) * mix(0.55, 1.0, face), uMelt);
  vec3 liquid = heat(h) + outgoingLight * 0.9 + vec3(1.0, 0.45, 0.42) * exp(-behind * 75.0) * 0.7;

  // It settles into the flat official red. Only the walls keep some depth.
  float set = smoothstep(0.10, 0.40, behind) * (1.0 - uMelt);
  vec3 red = vec3(1.0, 0.0, 0.0075);
  vec3 solid = mix(red * (0.035 + 0.10 * abs(vLn.x)) + outgoingLight * 0.45, red, face);
  liquid = mix(liquid, solid, set);

  liquid += crystal * uMelt * 0.40;
  // The walls glow from the far side, where the tunnel begins.
  float into = clamp(-vLp.z / 0.075, 0.0, 1.0);
  float ring = atan(vLp.y - 0.025, vLp.x - 0.3745);
  liquid += (vec3(0.90, 0.0, 0.010) * pow(into, 1.6) * (0.35 + 0.65 * vein) + vec3(1.0, 0.55, 0.52) * pow(0.5 + 0.5 * cos(ring - 0.8 + into * 0.6 + uFlow * 2.0), 40.0) * 0.7) * uMelt * (1.0 - face);
  float s = vLp.x + vLp.y * 0.42 - (uShine * 1.7 - 0.85);
  liquid += vec3(1.0, 0.90, 0.88) * (exp(-s * s / 0.0011) * 0.85 + exp(-s * s / 0.010) * 0.18) * step(0.001, uShine) * step(uShine, 0.999);

  // Lit first where the tracing light has already passed.
  float lit = smoothstep(0.0, 0.35, uGlass * 1.5 - (vLp.x + 0.5));
  outgoingLight = max(mix(crystal * lit, liquid, inside), vec3(0.00091)); // never darker than the page
}
#include <opaque_fragment>`,
}

/** The inside of the letter O: a tunnel of red glass with light streaming past. */
export const tunnelFrag = /* glsl */ `
varying vec2 vUv;
uniform float uAspect, uPx, uTravel, uLight, uHole, uInside, uAlpha;
uniform vec3 uLetter;   // centre of the O on screen, width of the logo
${COMMON}
void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) - uLetter.xy;
  float len = max(length(p), 1e-4), ang = atan(p.x, p.y);

  // Until the camera is inside, the tunnel only shows through the counter of the O.
  vec2 q = p / uLetter.z;
  q = vec2(q.x - q.y * 0.20, q.y) / vec2(0.080, 0.096);
  float mask = max(smoothstep(1.0, 0.96, length(q)), uInside);
  // Rounder the deeper it goes: from the shape of the letter to the circle at its end.
  float shape = mix(length(q) * uLetter.z * 0.088, len, smoothstep(0.0, 0.6, uInside));
  float z = 0.42 / max(shape, 0.004);

  float a = ang + 0.35 * sin(z * 0.55 - uTravel * 5.0) + uTravel * 0.9;
  float w = 0.6 * sin(a * 3.0 + z * 1.3 - uTravel * 17.0) + 0.4 * sin(a * 5.0 - z * 0.9 + uTravel * 12.0);
  float silk = pow(0.5 + 0.5 * cos(a * 2.0 - 0.8 + w * 0.8), 5.0);
  float gloss = pow(0.5 + 0.5 * cos(a - 0.9 + w * 0.34), 60.0) + 0.6 * pow(0.5 + 0.5 * cos(a + 2.1 - w * 0.28), 80.0);
  float hoop = pow(0.5 + 0.5 * cos(z * 1.5 + 0.5 * w - uTravel * 34.0), 9.0);
  float deep = exp(-z * 0.055);
  float h = 0.12 + 0.52 * silk + 0.20 * w * w + 0.42 * hoop;
  vec3 col = ramp(h) * (0.25 + 0.75 * deep) + vec3(1.0, 0.74, 0.72) * gloss * (0.20 + 0.45 * hoop) * deep;

  // The far end: first a point of light, then a glowing rim.
  float gap = max(len - uHole, 0.0) / (max(uHole, 0.0) + 0.03);
  col += vec3(1.0, 0.10, 0.12) * exp(-gap * 5.0) * 0.55 + vec3(1.0, 0.70, 0.68) * exp(-gap * 26.0) * 0.45 * step(0.0, uHole);
  float edge = max(uPx * 1.5, uHole * 0.02);
  float open = smoothstep(uHole - edge, uHole + edge, len);
  gl_FragColor = vec4(col * uLight * mask, open * uAlpha);
}`
