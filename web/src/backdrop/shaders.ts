export const flatVert = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const flatFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
void main() {
  gl_FragColor = vec4(uColor, uOpacity);
}`;

export const uvVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const starVert = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aSpeed;
uniform float uTime;
uniform float uScale;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.x = mod(p.x - uTime * aSpeed + 70.0, 140.0) - 70.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.55 + 0.45 * sin(uTime * (0.7 + aSpeed * 3.0) + aPhase);
  vAlpha = tw * smoothstep(4.0, 16.0, -mv.z);
  gl_PointSize = clamp(aSize * uScale * 0.22 / -mv.z, 1.5, 10.0);
}`;

export const starFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(uColor, a * a * vAlpha * uOpacity);
}`;

export const floorVert = /* glsl */ `
varying vec2 vWorld;
varying float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

export const floorFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uColor2;
uniform float uOpacity;
varying vec2 vWorld;
varying float vDepth;
void main() {
  vec2 uv = vWorld / 5.0;
  uv.y += uTime * 0.42;
  vec2 gw = max(fwidth(uv), vec2(0.0001));
  vec2 g = abs(fract(uv - 0.5) - 0.5) / gw;
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  float fade = smoothstep(130.0, 28.0, vDepth) * smoothstep(9.0, 24.0, vDepth);
  float band = smoothstep(0.0, 0.5, fract(uv.y * 0.05 - uTime * 0.1)) * 0.7;
  gl_FragColor = vec4(mix(uColor, uColor2, band), line * fade * uOpacity);
}`;

export const auroraFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uVivid;
uniform vec3 uVivid2;
uniform vec3 uVivid3;
uniform float uOpacity;
varying vec2 vUv;
float blob(vec2 p, vec2 c, float r) {
  return smoothstep(1.0, 0.0, length((p - c) / r));
}
void main() {
  float t = uTime * 0.05;
  float a = blob(vUv, vec2(0.22 + sin(t) * 0.04, 0.8 + cos(t * 1.3) * 0.03), 0.42);
  float b = blob(vUv, vec2(0.82 + cos(t * 0.8) * 0.04, 0.72 + sin(t * 1.1) * 0.04), 0.38);
  float c = blob(vUv, vec2(0.58 + sin(t * 0.7) * 0.05, 0.1), 0.5);
  float sum = a + b + c;
  vec3 col = (uVivid * a + uVivid2 * b + uVivid3 * c) / max(sum, 0.001);
  gl_FragColor = vec4(col, min(sum, 1.0) * uOpacity);
}`;

export const coreFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uVivid;
uniform vec3 uVivid2;
uniform vec3 uVivid3;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  float disc = smoothstep(0.6, 0.55, d);
  float glow = smoothstep(1.0, 0.0, d);
  vec3 col = mix(uVivid3, mix(uVivid2, uVivid, smoothstep(0.8, 0.1, d)), smoothstep(1.0, 0.25, d));
  float slice = step(0.4, fract(p.y * 8.0 + uTime * 0.04));
  float breathe = 0.86 + 0.14 * sin(uTime * 1.4);
  gl_FragColor = vec4(col, (disc * slice * 0.5 + glow * glow * 0.55) * breathe * uOpacity);
}`;

export const circuitVert = /* glsl */ `
attribute float aDist;
attribute float aLen;
attribute float aSeed;
uniform float uTime;
varying float vGlow;
varying float vAlong;
void main() {
  float head = fract(uTime * (0.16 + aSeed * 0.07) + aSeed * 7.0) * (aLen + 16.0);
  float d = head - aDist;
  vGlow = smoothstep(16.0, 0.0, d) * step(0.0, d);
  vAlong = aDist / aLen;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const circuitFrag = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uColor2;
uniform float uOpacity;
varying float vGlow;
varying float vAlong;
void main() {
  vec3 col = mix(uColor, uColor2, smoothstep(0.35, 0.65, vAlong));
  gl_FragColor = vec4(col, (0.32 + vGlow * 0.9) * uOpacity);
}`;

export const streamVert = /* glsl */ `
attribute float aSeed;
attribute float aEnd;
uniform float uTime;
varying float vEnd;
void main() {
  vec3 p = position;
  float h = 36.0;
  p.y = mod(p.y - uTime * (2.2 + aSeed * 2.6) + h * 0.5, h) - h * 0.5 + aEnd * 5.5;
  vEnd = aEnd;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const streamFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vEnd;
void main() {
  gl_FragColor = vec4(uColor, (0.12 + 0.88 * vEnd) * uOpacity);
}`;

export const radarFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  float ang = atan(p.y, p.x) / 6.2831853 + 0.5;
  float trail = pow(fract(ang - fract(uTime * 0.18)), 3.0);
  float ring = smoothstep(0.14, 0.3, d) * smoothstep(1.0, 0.92, d);
  float ticks = step(0.95, fract(d * 6.0)) * 0.22;
  gl_FragColor = vec4(uColor, (trail + ticks) * ring * uOpacity);
}`;

export const haloFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float d = length(vUv * 2.0 - 1.0);
  float a = smoothstep(1.0, 0.0, d);
  gl_FragColor = vec4(uColor, a * a * uOpacity);
}`;

