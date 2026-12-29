import { memo, useEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';

/**
 * Single-pass 2.5D WebGL2 PBR Showroom Stage for GaragePage.
 *
 * Performance & battery contract:
 *  - 1 fullscreen triangle draw call, 0 offscreen FBOs, 0 ctx.filter, 0 mix-blend-mode.
 *  - DPR backing store capped at 2x (~0.25ms GPU fragment cost -> locked 120fps on ProMotion).
 *  - Demand-driven RAF: renders 1 crisp frame on load / theme / resize, then HALTS RAF (0% idle GPU).
 *    Animates ONLY while pointer light-sweep settles or during the 5s triple-tap light show.
 *  - Automatically pauses when tab is hidden or scrolled offscreen (IntersectionObserver).
 *  - Falls back seamlessly to the underlying <img> cutout if WebGL2 or textures fail.
 */

const VS_SOURCE = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FS_SOURCE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uAlbedo;
uniform sampler2D uLit;
uniform sampler2D uBrake;
uniform sampler2D uNormalDepth;
uniform sampler2D uMaterial;

uniform vec2 uResolution;
uniform vec4 uCarRect; // (x0, y0, w, h) normalized to stage canvas
uniform vec2 uHl1;
uniform vec2 uHl2;
uniform vec2 uFog1;
uniform vec2 uFog2;
uniform vec2 uBrakePos;
uniform vec2 uGroundFL;
uniform vec2 uGroundRL;
uniform vec2 uGroundFR;
uniform float uCarAspect;
uniform float uHasLit;
uniform float uHasFogs;
uniform float uHasBrake;
uniform float uPrebaked;

uniform float uTime;
uniform float uDarkMode;
uniform float uHeadMix;
uniform float uBrakeMix;
uniform float uLensMix;
uniform float uLightYaw;
uniform float uLightPitch;

vec2 toCarUv(vec2 stageUv) {
  return (stageUv - uCarRect.xy) / max(uCarRect.zw, vec2(0.0001));
}

vec2 toStageUv(vec2 carUv) {
  return uCarRect.xy + carUv * uCarRect.zw;
}

bool inUnit(vec2 p) {
  return p.x >= 0.0 && p.x <= 1.0 && p.y >= 0.0 && p.y <= 1.0;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  return vnoise(p) * 0.65 + vnoise(p * 2.07 + 13.4) * 0.35;
}

float carGroundY(float cx) {
  float sideSlope = (uGroundRL.y - uGroundFL.y) / max(uGroundRL.x - uGroundFL.x, 0.05);
  float noseSlope = (uGroundFR.y - uGroundFL.y) / max(uGroundFL.x - uGroundFR.x, 0.05);
  float sideLine = uGroundFL.y + (cx - uGroundFL.x) * sideSlope;
  float noseLine = uGroundFL.y + (uGroundFL.x - cx) * noseSlope;
  float k = smoothstep(uGroundFL.x - 0.075, uGroundFL.x + 0.075, cx);
  return mix(noseLine, sideLine, k);
}

vec3 evalHDRISpec(vec3 R, float yaw, float pitch, float darkMode, float roughness) {
  float a = yaw * 0.42;
  float ca = cos(a);
  float sa = sin(a);
  vec3 Rr = vec3(R.x * ca + R.z * sa, R.y + pitch * 0.10, -R.x * sa + R.z * ca);

  // Neutral crisp studio-white architectural sky-bar (zero hue shift across red paint!)
  float barW = mix(0.068, 0.19, roughness);
  float barMain = exp(-pow((Rr.y - 0.56) / barW, 2.0)) * exp(-pow((Rr.x - 0.02) / 0.86, 2.0));
  float barSub = exp(-pow((Rr.y - 0.84) / (barW * 1.05), 2.0)) * 0.45;

  float darkAmt = barMain * 1.18 + barSub;
  float lightAmt = barMain * 0.98 + barSub * 0.78;
  return mix(vec3(0.98, 0.99, 1.00) * lightAmt, vec3(0.95, 0.97, 1.00) * darkAmt, darkMode);
}

vec4 shadeCar(vec2 cuv, float darkMode, float yaw, float pitch, float headMix, float brakeMix, float lensMix, bool forReflection) {
  if (!inUnit(cuv)) return vec4(0.0);
  vec4 base = texture(uAlbedo, cuv);
  if (base.a < 0.01) return vec4(0.0);

  vec4 nd = texture(uNormalDepth, cuv);
  vec3 mat = texture(uMaterial, cuv).rgb;
  float mPaint = mat.r;
  float mGlass = mat.g;
  float mChrome = mat.b;

  vec2 nxy = nd.rg * 2.0 - 1.0;
  vec3 N = normalize(vec3(nxy, sqrt(max(0.18, 1.0 - dot(nxy, nxy)))));
  float ao = nd.a;

  vec3 V = vec3(0.0, 0.0, 1.0);
  float NdotV = clamp(N.z, 0.0, 1.0);
  vec3 R = reflect(-V, N);
  float fresnelDielectric = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

  vec3 col = base.rgb;

  if (uPrebaked < 0.5) {
    // Full real-time PBR shading for unbaked base cutouts
    float horizonDark = exp(-pow((R.y + 0.28) / 0.34, 2.0));
    float darkDepth = mix(0.22, 0.44, darkMode);
    col *= 1.0 - mPaint * horizonDark * darkDepth;
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(luma), col, 1.0 + mPaint * horizonDark * 0.26);

    float aoWeight = mix(0.32, 0.50, darkMode);
    col *= (1.0 - aoWeight) + aoWeight * ao;

    if (mGlass > 0.01) {
      vec3 smokedDark = col * vec3(0.31, 0.35, 0.44);
      vec3 smokedLight = col * vec3(0.58, 0.62, 0.69);
      col = mix(col, mix(smokedLight, smokedDark, darkMode), mGlass);
    }

    vec3 hdriSharp = evalHDRISpec(R, yaw, pitch, darkMode, 0.08);
    vec3 hdriMid = evalHDRISpec(R, yaw, pitch, darkMode, 0.26);
    vec3 paintSpec = (hdriSharp * 0.68 + hdriMid * 0.32) * (0.26 + 0.74 * fresnelDielectric) * mix(0.25, 0.36, darkMode);
    vec3 glassSpec = hdriSharp * (0.22 + 0.78 * fresnelDielectric) * mix(0.40, 0.54, darkMode);
    vec3 chromeSpec = hdriSharp * mix(0.34, 0.54, darkMode);
    col += paintSpec * mPaint + glassSpec * mGlass + chromeSpec * mChrome;

    float rimMask = pow(1.0 - NdotV, 3.6) * smoothstep(0.24, 0.65, N.y) * smoothstep(0.35, 0.72, 1.0 - cuv.y);
    vec3 rimCol = mix(vec3(0.80, 0.88, 0.98), vec3(0.64, 0.80, 1.00), darkMode);
    col += rimCol * rimMask * (mPaint * 0.28 + mGlass * 0.22) * mix(0.24, 0.80, darkMode);
  } else if (!forReflection && (abs(yaw) > 0.004 || abs(pitch) > 0.004)) {
    // Prebaked PBR cutout: apply ONLY a subtle, neutral-white specular sky-bar delta on hover!
    // Keeps base crimson hue 100% locked while gliding a realistic clearcoat & glass reflection.
    vec3 specNow = evalHDRISpec(R, yaw, pitch, darkMode, 0.06);
    vec3 specRest = evalHDRISpec(R, 0.0, 0.0, darkMode, 0.06);
    vec3 delta = (specNow - specRest);
    float deltaWeight = mix(0.22, 0.32, darkMode);
    col += delta * (mPaint * (0.18 + 0.52 * fresnelDielectric) * 0.65 + mGlass * (0.25 + 0.75 * fresnelDielectric) * 0.95 + mChrome * 0.85) * deltaWeight;
  }

  // Tight normal-guided clearcoat/chrome optical scatter when lamps fire (for unbaked overlays; prebaked overlays already carry scatter!)
  if (!forReflection && uPrebaked < 0.5 && (headMix > 0.005 || brakeMix > 0.005)) {
    vec2 d1 = (cuv - uHl1) * vec2(uCarAspect, 1.0);
    vec2 d2 = (cuv - uHl2) * vec2(uCarAspect, 1.0);
    float att1 = exp(-dot(d1, d1) * 28.0);
    float att2 = exp(-dot(d2, d2) * 22.0);
    float lowerGraze = smoothstep(0.36, 0.54, cuv.y);

    vec3 L1 = normalize(vec3(-(cuv.x - uHl1.x), (cuv.y - uHl1.y), 0.24));
    vec3 L2 = normalize(vec3(-(cuv.x - uHl2.x), (cuv.y - uHl2.y), 0.26));
    float ndl1 = clamp(dot(N, L1), 0.0, 1.0);
    float ndl2 = clamp(dot(N, L2), 0.0, 1.0);
    float spec1 = pow(clamp(dot(N, normalize(L1 + V)), 0.0, 1.0), 26.0);
    float spec2 = pow(clamp(dot(N, normalize(L2 + V)), 0.0, 1.0), 28.0);

    float paintCatch = mPaint * (lowerGraze * 0.38 + 0.12);
    float chromeCatch = mChrome * 1.15;
    float headScatter = (att1 * (ndl1 * 0.16 + spec1 * 0.55) + att2 * (ndl2 * 0.18 + spec2 * 0.62)) * (paintCatch + chromeCatch);
    col += vec3(0.86, 0.92, 1.00) * headScatter * headMix * mix(0.24, 0.56, darkMode);

    if (uHasBrake > 0.5) {
      vec2 db = (cuv - uBrakePos) * vec2(uCarAspect, 1.0);
      float attB = exp(-dot(db, db) * 34.0);
      vec3 Lb = normalize(vec3(-(cuv.x - uBrakePos.x), (cuv.y - uBrakePos.y), 0.24));
      float specB = pow(clamp(dot(N, normalize(Lb + V)), 0.0, 1.0), 20.0);
      float ndlb = clamp(dot(N, Lb), 0.0, 1.0);
      col += vec3(0.98, 0.07, 0.18) * attB * (ndlb * 0.22 + specB * 0.65) * mPaint * brakeMix * mix(0.28, 0.68, darkMode);
    }
  }

  // Pixel-locked emissive lenses (source brighter than air)
  if (uHasLit > 0.5 && lensMix > 0.005) {
    vec4 litPx = texture(uLit, cuv);
    col = mix(col, max(col, litPx.rgb * 1.08), litPx.a * lensMix);
  }
  if (uHasBrake > 0.5 && brakeMix > 0.005) {
    vec4 brkPx = texture(uBrake, cuv);
    col = mix(col, max(col, brkPx.rgb * 1.08), brkPx.a * brakeMix);
  }

  return vec4(clamp(col, 0.0, 1.35), base.a);
}

float computeFloorShadow(vec2 cuv, float darkMode) {
  vec2 fl = (cuv - (uGroundFL + vec2(0.001, -0.004))) / vec2(0.088, 0.032);
  vec2 rl = (cuv - (uGroundRL + vec2(0.0, -0.001))) / vec2(0.072, 0.028);
  vec2 fr = (cuv - (uGroundFR + vec2(0.005, -0.003))) / vec2(0.095, 0.034);
  float tireAO = max(max(exp(-dot(fl, fl) * 1.8), exp(-dot(rl, rl) * 1.9)), exp(-dot(fr, fr) * 1.4) * 0.65);

  vec2 e1 = uGroundRL - uGroundFL;
  vec2 e2 = uGroundFR - uGroundFL;
  mat2 invB = inverse(mat2(e1.x, e1.y, e2.x, e2.y));
  vec2 ch = invB * (cuv - uGroundFL);

  vec2 q = abs(ch - vec2(0.49, 0.48)) - vec2(0.54, 0.52);
  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);

  float underCore = smoothstep(0.14, -0.18, sd) * 0.72;
  float penumbra = smoothstep(0.42, -0.10, sd) * 0.34;
  float shadow = clamp(tireAO * 0.92 + underCore * 0.78 + penumbra * 0.55, 0.0, 1.0);
  // Smooth radial falloff in car space so shadow never hits any rectangle edge
  float carPadFade = smoothstep(-0.32, -0.04, cuv.x) * smoothstep(1.32, 1.04, cuv.x)
                   * smoothstep(1.42, 1.08, cuv.y);
  return shadow * carPadFade * mix(0.36, 0.84, darkMode);
}

vec4 computeFloorReflection(vec2 cuv, float darkMode, float yaw, float pitch, float headMix, float brakeMix, float lensMix) {
  float gy = carGroundY(cuv.x);
  float distBelow = cuv.y - gy;
  if (distBelow < -0.02 || distBelow > 0.36) return vec4(0.0);

  vec2 muv = vec2(cuv.x, gy - distBelow * 1.08);
  float blur = 0.004 + distBelow * 0.048;

  vec4 acc = vec4(0.0);
  acc += shadeCar(muv, darkMode, yaw, pitch, headMix, brakeMix, lensMix, true) * 0.32;
  acc += shadeCar(muv + vec2(0.0, blur * 0.9), darkMode, yaw, pitch, headMix, brakeMix, lensMix, true) * 0.22;
  acc += shadeCar(muv + vec2(0.0, -blur * 0.9), darkMode, yaw, pitch, headMix, brakeMix, lensMix, true) * 0.22;
  acc += shadeCar(muv + vec2(blur * 0.7, 0.0), darkMode, yaw, pitch, headMix, brakeMix, lensMix, true) * 0.12;
  acc += shadeCar(muv + vec2(-blur * 0.7, 0.0), darkMode, yaw, pitch, headMix, brakeMix, lensMix, true) * 0.12;

  float fadeY = smoothstep(-0.015, 0.018, distBelow) * exp(-max(distBelow, 0.0) * 8.4);
  float cardBottomFade = smoothstep(0.99, 0.89, vUv.y);
  return vec4(acc.rgb, acc.a * fadeY * cardBottomFade * mix(0.22, 0.42, darkMode));
}

vec4 computeVolumetricFog(vec2 stageUv, float darkMode, float headMix, float brakeMix, float t) {
  if (headMix < 0.005 && brakeMix < 0.005) return vec4(0.0);

  vec2 hl1 = toStageUv(uHl1);
  vec2 hl2 = toStageUv(uHl2);
  vec2 brk = toStageUv(uBrakePos);
  // Normalize metric to car height (uCarRect.w) so beam geometry is identical on mobile & wide desktop cards!
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float carUnit = max(uCarRect.w * 1.45, 0.25);
  vec2 sc = vec2(aspect, 1.0) / carUnit;

  vec2 dirHead = normalize(vec2(-0.93, 0.28));
  vec2 perpHead = vec2(-dirHead.y, dirHead.x);

  vec2 v1 = (stageUv - hl1) * sc;
  float along1 = dot(v1, dirHead);
  float across1 = dot(v1, perpHead);
  float cone1 = smoothstep(-0.03, 0.06, along1) * exp(-max(along1, 0.0) * 1.45)
              * exp(-pow(across1 / (0.065 + max(along1, 0.0) * 0.44), 2.0));

  vec2 v2 = (stageUv - hl2) * sc;
  float along2 = dot(v2, dirHead);
  float across2 = dot(v2, perpHead);
  float cone2 = smoothstep(-0.02, 0.065, along2) * exp(-max(along2, 0.0) * 1.35)
              * exp(-pow(across2 / (0.075 + max(along2, 0.0) * 0.48), 2.0));

  vec2 roadCenter = toStageUv(vec2(-0.08, 0.88));
  vec2 vr = (stageUv - roadCenter) * sc;
  float roadAlong = dot(vr, normalize(vec2(-0.90, 0.30)));
  float roadAcross = dot(vr, normalize(vec2(-0.30, -0.90)));
  float roadPool = exp(-pow(roadAlong / 0.72, 2.0) - pow(roadAcross / 0.20, 2.0))
                 * smoothstep(toStageUv(vec2(0.0, 0.56)).y, toStageUv(vec2(0.0, 0.84)).y, stageUv.y);

  // Strictly one-way outward flow along beam axis
  vec2 mistUv1 = (stageUv * sc) * vec2(2.6, 2.0) - dirHead * t * 0.28;
  vec2 mistUv2 = (stageUv * sc) * vec2(4.4, 3.4) - dirHead * t * 0.42;
  float mist = 0.72 + 0.38 * (fbm2(mistUv1) * 0.65 + fbm2(mistUv2) * 0.35);

  float bA = 0.0;
  if (uHasBrake > 0.5 && brakeMix > 0.005) {
    vec2 dirBrake = normalize(vec2(0.92, -0.18));
    vec2 perpBrake = vec2(-dirBrake.y, dirBrake.x);
    vec2 vb = (stageUv - brk) * sc;
    float alongB = dot(vb, dirBrake);
    float acrossB = dot(vb, perpBrake);
    float brakeAir = smoothstep(-0.03, 0.03, alongB) * exp(-max(alongB, 0.0) * 3.15)
                   * exp(-pow(acrossB / (0.058 + max(alongB, 0.0) * 0.36), 2.0));
    float brakeHalo = exp(-dot(vb, vb) * 26.0) * 0.13;
    vec2 rearFloor = (stageUv - toStageUv(vec2(1.01, 0.83))) * sc;
    float brakeFloor = exp(-dot(rearFloor * vec2(0.95, 2.5), rearFloor * vec2(0.95, 2.5)) * 12.0) * 0.11;
    bA = ((brakeAir * 0.19 + brakeHalo) * mist + brakeFloor) * brakeMix;
  }

  // Only soften vertical top/bottom edges; allow horizontal beams to connect seamlessly into CardLampFront card walls!
  float vertFade = smoothstep(0.0, 0.08, stageUv.y) * smoothstep(1.0, 0.88, stageUv.y);

  vec3 headCol = mix(vec3(0.24, 0.52, 0.96), vec3(0.82, 0.91, 1.00), darkMode);
  vec3 brakeCol = mix(vec3(0.76, 0.07, 0.10), vec3(0.84, 0.06, 0.09), darkMode);

  float hA = ((cone1 * 0.36 + cone2 * 0.26) * mist + roadPool * 0.24) * headMix * vertFade * mix(0.42, 0.84, darkMode);
  bA *= vertFade * mix(0.28, 0.46, darkMode);

  return vec4(headCol * hA + brakeCol * bA, clamp(hA + bA, 0.0, 0.85));
}

void main() {
  vec2 cuv = toCarUv(vUv);

  // Subtle architectural showroom floor spotlight anchored cleanly to car center (zero box seam!)
  vec2 floorPt = (cuv - vec2(0.50, 0.92)) * vec2(0.72, 1.85);
  float stagePool = exp(-dot(floorPt, floorPt) * 3.4);
  float poolBottomFade = smoothstep(0.99, 0.88, vUv.y);
  vec3 poolCol = mix(vec3(0.58, 0.65, 0.78), vec3(0.32, 0.44, 0.68), uDarkMode);
  float poolA = stagePool * poolBottomFade * mix(0.045, 0.11, uDarkMode);

  vec3 accumRgb = poolCol * poolA;
  float accumA = poolA;

  // Satin showroom floor reflection
  vec4 refl = computeFloorReflection(cuv, uDarkMode, uLightYaw, uLightPitch, uHeadMix, uBrakeMix, uLensMix);
  accumRgb = refl.rgb * refl.a + accumRgb * (1.0 - refl.a);
  accumA = refl.a + accumA * (1.0 - refl.a);

  // Grounded 3D perspective chassis shadow & tight tire contact AO
  float shA = computeFloorShadow(cuv, uDarkMode);
  vec3 shCol = mix(vec3(0.08, 0.11, 0.18), vec3(0.01, 0.015, 0.03), uDarkMode);
  accumRgb = shCol * shA + accumRgb * (1.0 - shA);
  accumA = shA + accumA * (1.0 - shA);

  // Back volumetric lamp fog & road light pool
  vec4 fog = computeVolumetricFog(vUv, uDarkMode, uHeadMix, uBrakeMix, uTime);
  accumRgb += fog.rgb;
  accumA = clamp(accumA + fog.a * (1.0 - accumA), 0.0, 1.0);

  // Primary 2.5D PBR hero vehicle
  vec4 car = shadeCar(cuv, uDarkMode, uLightYaw, uLightPitch, uHeadMix, uBrakeMix, uLensMix, false);
  accumRgb = car.rgb * car.a + accumRgb * (1.0 - car.a);
  accumA = car.a + accumA * (1.0 - car.a);

  // Foreground inverse-square point-light glare & rear-section ruby atmospheric wrap
  // Drawn OVER the car cutout so lights read as intense point sources in the dark decaying smoothly with distance!
  if (uHeadMix > 0.005 || uBrakeMix > 0.005) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    float carUnit = max(uCarRect.w * 1.45, 0.25);
    vec2 sc = vec2(aspect, 1.0) / carUnit;

    if (uHeadMix > 0.005) {
      vec2 dHl1 = (vUv - toStageUv(uHl1)) * sc;
      vec2 dHl2 = (vUv - toStageUv(uHl2)) * sc;

      // Inverse-square point cores + progressive outer bloom + subtle horizontal lens streak
      float r1 = dot(dHl1, dHl1);
      float r2 = dot(dHl2, dHl2);
      float core1 = (1.0 / (1.0 + r1 / 0.00055)) * exp(-r1 * 48.0);
      float core2 = (1.0 / (1.0 + r2 / 0.00085)) * exp(-r2 * 34.0);
      float halo1 = (1.0 / (1.0 + r1 / 0.0048)) * exp(-r1 * 12.0);
      float halo2 = (1.0 / (1.0 + r2 / 0.0068)) * exp(-r2 * 9.5);
      float streak1 = exp(-dHl1.x * dHl1.x / 0.0085 - dHl1.y * dHl1.y / 0.00018);
      float streak2 = exp(-dHl2.x * dHl2.x / 0.0155 - dHl2.y * dHl2.y / 0.00024);

      float fCore = 0.0;
      float fHalo = 0.0;
      if (uHasFogs > 0.5) {
        vec2 dFg1 = (vUv - toStageUv(uFog1)) * sc;
        vec2 dFg2 = (vUv - toStageUv(uFog2)) * sc;
        float rf1 = dot(dFg1, dFg1);
        float rf2 = dot(dFg2, dFg2);
        fCore = (1.0 / (1.0 + rf1 / 0.00028)) * exp(-rf1 * 72.0) * 0.72
              + (1.0 / (1.0 + rf2 / 0.00042)) * exp(-rf2 * 52.0) * 0.85;
        fHalo = (1.0 / (1.0 + rf1 / 0.0022)) * exp(-rf1 * 20.0) * 0.42
              + (1.0 / (1.0 + rf2 / 0.0032)) * exp(-rf2 * 16.0) * 0.52;
      }

      float headCoreAmt = clamp((core1 * 0.62 + core2 * 0.72 + fCore * 0.58 + streak1 * 0.24 + streak2 * 0.30) * uHeadMix * mix(0.28, 1.0, uDarkMode), 0.0, 0.92);
      float headHaloAmt = clamp((halo1 * 0.24 + halo2 * 0.28 + fHalo * 0.22) * uHeadMix * mix(0.30, 1.0, uDarkMode), 0.0, 0.55);

      vec3 coreCol = vec3(1.0, 1.0, 1.0);
      vec3 haloCol = mix(vec3(0.32, 0.58, 0.98), vec3(0.84, 0.92, 1.0), uDarkMode);
      accumRgb += coreCol * headCoreAmt + haloCol * headHaloAmt;
      accumA = clamp(accumA + (headCoreAmt + headHaloAmt) * (1.0 - accumA), 0.0, 1.0);
    }

    if (uHasBrake > 0.5 && uBrakeMix > 0.005) {
      // Crisp automotive ruby point-light source at the tail lamp + steep inverse-square rear-quarter kiss
      vec2 dBrk = (vUv - toStageUv(uBrakePos)) * sc;
      float rb = dot(dBrk, dBrk);
      float brkCore = (1.0 / (1.0 + rb / 0.00028)) * exp(-rb * 68.0);
      float brkHalo = (1.0 / (1.0 + rb / 0.0024)) * exp(-rb * 18.0);
      // Subtle rear-section atmospheric wrap grazing the rear quarter edge & C-pillar without fogging crimson paint
      vec2 dWrap = (vUv - toStageUv(uBrakePos + vec2(-0.032, 0.022))) * sc;
      float rw = dot(dWrap * vec2(0.92, 1.18), dWrap * vec2(0.92, 1.18));
      float brkWrap = (1.0 / (1.0 + rw / 0.0052)) * exp(-rw * 12.5) * 0.20;

      float darkScale = mix(0.32, 1.0, uDarkMode);
      float bCoreAmt = clamp(brkCore * 0.62 * uBrakeMix * darkScale, 0.0, 0.74);
      float bWrapAmt = clamp((brkHalo * 0.20 + brkWrap) * uBrakeMix * darkScale, 0.0, 0.30);

      vec3 brkCoreCol = vec3(1.0, 0.30, 0.20);
      vec3 brkWrapCol = mix(vec3(0.74, 0.06, 0.09), vec3(0.82, 0.06, 0.09), uDarkMode);
      accumRgb += brkCoreCol * bCoreAmt + brkWrapCol * bWrapAmt;
      accumA = clamp(accumA + (bCoreAmt + bWrapAmt) * (1.0 - accumA), 0.0, 1.0);
    }
  }

  fragColor = vec4(clamp(accumRgb, 0.0, 1.0), clamp(accumA, 0.0, 1.0));
}
`;

// Exact 5s Garage light-show envelopes matching LampFog.jsx keyframes
const LENS_KEYS = [
  [0, 0],
  [0.026, 0.94],
  [0.054, 0.06],
  [0.088, 1],
  [0.114, 0.52],
  [0.142, 1],
  [0.27, 0.95],
  [0.292, 0.8],
  [0.315, 1],
  [0.82, 0.96],
  [1, 0],
];
const HEAD_KEYS = [
  [0, 0],
  [0.03, 0.42],
  [0.056, 0.04],
  [0.125, 0.92],
  [0.24, 1],
  [0.8, 0.94],
  [1, 0],
];
const BRAKE_KEYS = [
  [0, 0],
  [0.035, 0.88],
  [0.064, 0.14],
  [0.115, 1],
  [0.78, 0.92],
  [1, 0],
];
const REDUCED_KEYS = [
  [0, 0],
  [0.14, 0.92],
  [0.84, 0.92],
  [1, 0],
];

const evalKeyframes = (tNorm, keys) => {
  if (tNorm <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i += 1) {
    if (tNorm <= keys[i][0]) {
      const f = (tNorm - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
      return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * f;
    }
  }
  return keys[keys.length - 1][1];
};

const loadDecodedImage = (src) =>
  new Promise((resolve, reject) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new window.Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => resolve(img))
          .catch(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = reject;
    img.src = src;
  });

const createTextureFromImage = (gl, img) => {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (img) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  } else {
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 0]),
    );
  }
  return tex;
};

const GaragePbrStage = memo(
  ({
    albedoSrc,
    litSrc,
    brakeSrc,
    pbr,
    optics,
    darkMode,
    lightShowActive,
    lightShowRunId,
    carImgRef,
    pointerTargetRef,
    onReadyChange,
  }) => {
    const canvasRef = useRef(null);
    const glStateRef = useRef(null);
    const animRef = useRef({
      rafId: 0,
      inView: true,
      pointerActive: false,
      targetYaw: 0,
      curYaw: 0,
      targetPitch: 0,
      curPitch: 0,
      showStartMs: -1,
      darkMode,
      lightShowActive,
      reducedMotion: false,
    });
    const [ready, setReady] = useState(false);

    useEffect(() => {
      animRef.current.darkMode = darkMode;
      animRef.current.lightShowActive = lightShowActive;
      if (lightShowActive) {
        animRef.current.showStartMs = performance.now();
      } else {
        animRef.current.showStartMs = -1;
      }
      glStateRef.current?.requestFrame();
    }, [darkMode, lightShowActive, lightShowRunId]);

    useEffect(() => {
      onReadyChange?.(ready);
    }, [ready, onReadyChange]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || !albedoSrc || !pbr?.normalDepthSrc || !pbr?.materialSrc) {
        setReady(false);
        return undefined;
      }

      const gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
        powerPreference: 'default',
      });
      if (!gl) {
        setReady(false);
        return undefined;
      }

      let disposed = false;
      const anim = animRef.current;
      anim.reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const compileShader = (type, src) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      };

      const vs = compileShader(gl.VERTEX_SHADER, VS_SOURCE);
      const fs = compileShader(gl.FRAGMENT_SHADER, FS_SOURCE);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        setReady(false);
        return undefined;
      }

      const program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        setReady(false);
        return undefined;
      }

      gl.useProgram(program);
      const loc = {
        uAlbedo: gl.getUniformLocation(program, 'uAlbedo'),
        uLit: gl.getUniformLocation(program, 'uLit'),
        uBrake: gl.getUniformLocation(program, 'uBrake'),
        uNormalDepth: gl.getUniformLocation(program, 'uNormalDepth'),
        uMaterial: gl.getUniformLocation(program, 'uMaterial'),
        uResolution: gl.getUniformLocation(program, 'uResolution'),
        uCarRect: gl.getUniformLocation(program, 'uCarRect'),
        uHl1: gl.getUniformLocation(program, 'uHl1'),
        uHl2: gl.getUniformLocation(program, 'uHl2'),
        uFog1: gl.getUniformLocation(program, 'uFog1'),
        uFog2: gl.getUniformLocation(program, 'uFog2'),
        uBrakePos: gl.getUniformLocation(program, 'uBrakePos'),
        uGroundFL: gl.getUniformLocation(program, 'uGroundFL'),
        uGroundRL: gl.getUniformLocation(program, 'uGroundRL'),
        uGroundFR: gl.getUniformLocation(program, 'uGroundFR'),
        uCarAspect: gl.getUniformLocation(program, 'uCarAspect'),
        uHasLit: gl.getUniformLocation(program, 'uHasLit'),
        uHasFogs: gl.getUniformLocation(program, 'uHasFogs'),
        uHasBrake: gl.getUniformLocation(program, 'uHasBrake'),
        uPrebaked: gl.getUniformLocation(program, 'uPrebaked'),
        uTime: gl.getUniformLocation(program, 'uTime'),
        uDarkMode: gl.getUniformLocation(program, 'uDarkMode'),
        uHeadMix: gl.getUniformLocation(program, 'uHeadMix'),
        uBrakeMix: gl.getUniformLocation(program, 'uBrakeMix'),
        uLensMix: gl.getUniformLocation(program, 'uLensMix'),
        uLightYaw: gl.getUniformLocation(program, 'uLightYaw'),
        uLightPitch: gl.getUniformLocation(program, 'uLightPitch'),
      };

      gl.uniform1i(loc.uAlbedo, 0);
      gl.uniform1i(loc.uLit, 1);
      gl.uniform1i(loc.uBrake, 2);
      gl.uniform1i(loc.uNormalDepth, 3);
      gl.uniform1i(loc.uMaterial, 4);

      const hl1 = optics?.hl1 || [0.0714, 0.4681];
      const hl2 = optics?.hl2 || [0.3752, 0.5032];
      const fog1 = optics?.fog1 || null;
      const fog2 = optics?.fog2 || null;
      const brk = optics?.brake || [0.9554, 0.3288];
      const gnd = pbr.ground || {};
      const gFL = gnd.fl || [0.4845, 0.9642];
      const gRL = gnd.rl || [0.9088, 0.7789];
      const gFR = gnd.fr || [0.145, 0.825];

      gl.uniform2f(loc.uHl1, hl1[0], hl1[1]);
      gl.uniform2f(loc.uHl2, hl2[0], hl2[1]);
      gl.uniform2f(loc.uFog1, fog1 ? fog1[0] : 0, fog1 ? fog1[1] : 0);
      gl.uniform2f(loc.uFog2, fog2 ? fog2[0] : 0, fog2 ? fog2[1] : 0);
      gl.uniform1f(loc.uHasFogs, fog1 && fog2 ? 1.0 : 0.0);
      gl.uniform2f(loc.uBrakePos, brk[0], brk[1]);
      gl.uniform2f(loc.uGroundFL, gFL[0], gFL[1]);
      gl.uniform2f(loc.uGroundRL, gRL[0], gRL[1]);
      gl.uniform2f(loc.uGroundFR, gFR[0], gFR[1]);

      const textures = [];
      let carAspect = 840 / 475;
      let texturesUploaded = false;

      const computeCarRect = () => {
        const cRect = canvas.getBoundingClientRect();
        const imgEl = carImgRef?.current;
        if (!cRect.width || !cRect.height) return [0.135, 0.13, 0.73, 0.659];
        if (imgEl) {
          const iRect = imgEl.getBoundingClientRect();
          if (iRect.width > 10 && iRect.height > 10) {
            // Exact object-fit: contain box of carImgRef inside canvas CSS bounds
            const boxAspect = iRect.width / iRect.height;
            let drawW = iRect.width;
            let drawH = iRect.height;
            if (boxAspect > carAspect) {
              drawW = iRect.height * carAspect;
            } else {
              drawH = iRect.width / carAspect;
            }
            const drawX = iRect.left + (iRect.width - drawW) * 0.5 - cRect.left;
            const drawY = iRect.top + (iRect.height - drawH) * 0.5 - cRect.top;
            return [
              drawX / cRect.width,
              drawY / cRect.height,
              drawW / cRect.width,
              drawH / cRect.height,
            ];
          }
        }
        const stageAspect = cRect.width / cRect.height;
        const w = 0.73;
        const h = w * (stageAspect / carAspect);
        return [(1 - w) * 0.5, (1 - h) * 0.44, w, h];
      };

      const syncSize = () => {
        const r = canvas.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        const maxDpr = r.width > 480 ? 1.75 : 2;
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        const w = Math.max(1, Math.round(r.width * dpr));
        const h = Math.max(1, Math.round(r.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          gl.viewport(0, 0, w, h);
        }
        return true;
      };

      const draw = (now) => {
        if (disposed || !texturesUploaded) return;
        anim.rafId = 0;
        if (!anim.inView || document.hidden) return;
        if (!syncSize()) return;

        const lerpRate = anim.reducedMotion ? 1.0 : 0.12;
        anim.curYaw += (anim.targetYaw - anim.curYaw) * lerpRate;
        anim.curPitch += (anim.targetPitch - anim.curPitch) * lerpRate;

        let headMix = 0;
        let brakeMix = 0;
        let lensMix = 0;
        let showRunning = false;

        if (anim.lightShowActive && anim.showStartMs >= 0) {
          const elapsed = now - anim.showStartMs;
          if (elapsed < 5050) {
            const tn = Math.min(1, Math.max(0, elapsed / 5000));
            if (anim.reducedMotion) {
              const rEnv = evalKeyframes(tn, REDUCED_KEYS);
              lensMix = rEnv;
              headMix = rEnv;
              brakeMix = rEnv;
            } else {
              lensMix = evalKeyframes(tn, LENS_KEYS);
              headMix = evalKeyframes(tn, HEAD_KEYS);
              brakeMix = evalKeyframes(tn, BRAKE_KEYS);
            }
            showRunning = true;
          }
        }

        const [rx, ry, rw, rh] = computeCarRect();

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(program);
        gl.uniform2f(loc.uResolution, canvas.width, canvas.height);
        gl.uniform4f(loc.uCarRect, rx, ry, rw, rh);
        gl.uniform1f(loc.uCarAspect, carAspect);
        gl.uniform1f(loc.uTime, now * 0.001);
        gl.uniform1f(loc.uDarkMode, anim.darkMode ? 1.0 : 0.0);
        gl.uniform1f(loc.uHeadMix, headMix);
        gl.uniform1f(loc.uBrakeMix, brakeMix);
        gl.uniform1f(loc.uLensMix, lensMix);
        gl.uniform1f(loc.uLightYaw, anim.curYaw);
        gl.uniform1f(loc.uLightPitch, anim.curPitch);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // Demand-driven loop: keep animating ONLY during active show or pointer spring settle
        const yawSettling =
          Math.abs(anim.targetYaw - anim.curYaw) > 0.002 ||
          Math.abs(anim.targetPitch - anim.curPitch) > 0.002;
        if (showRunning || (!anim.reducedMotion && (anim.pointerActive || yawSettling))) {
          anim.rafId = window.requestAnimationFrame(draw);
        }
      };

      const requestFrame = () => {
        if (disposed || !texturesUploaded || !anim.inView || document.hidden) return;
        if (!anim.rafId) {
          anim.rafId = window.requestAnimationFrame(draw);
        }
      };

      glStateRef.current = { requestFrame };

      const handleContextLost = (e) => {
        e.preventDefault();
        if (anim.rafId) {
          window.cancelAnimationFrame(anim.rafId);
          anim.rafId = 0;
        }
        setReady(false);
      };
      canvas.addEventListener('webglcontextlost', handleContextLost, false);

      const handleVisibility = () => {
        if (document.hidden && anim.rafId) {
          window.cancelAnimationFrame(anim.rafId);
          anim.rafId = 0;
        } else if (!document.hidden) {
          requestFrame();
        }
      };
      document.addEventListener('visibilitychange', handleVisibility);

      let resizeObserver;
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(requestFrame);
        resizeObserver.observe(canvas);
        if (carImgRef?.current) resizeObserver.observe(carImgRef.current);
      }

      let intersectionObserver;
      if (typeof IntersectionObserver !== 'undefined') {
        intersectionObserver = new IntersectionObserver(
          (entries) => {
            anim.inView = entries[0]?.isIntersecting !== false;
            if (!anim.inView && anim.rafId) {
              window.cancelAnimationFrame(anim.rafId);
              anim.rafId = 0;
            } else if (anim.inView) {
              requestFrame();
            }
          },
          { threshold: 0.01 },
        );
        intersectionObserver.observe(canvas);
      }

      // Pointer-driven overhead HDRI light-tunnel sweep scoped to the car rig target
      const pointerEl = pointerTargetRef?.current || canvas.parentElement;
      const onPointerMove = (e) => {
        if (anim.reducedMotion || !pointerEl) return;
        const r = pointerEl.getBoundingClientRect();
        if (!r.width || !r.height) return;
        anim.pointerActive = true;
        anim.targetYaw = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
        anim.targetPitch = Math.max(
          -0.6,
          Math.min(0.6, -(((e.clientY - r.top) / r.height) * 2 - 1) * 0.55),
        );
        requestFrame();
      };
      const onPointerLeave = () => {
        anim.pointerActive = false;
        anim.targetYaw = 0;
        anim.targetPitch = 0;
        requestFrame();
      };
      if (pointerEl) {
        pointerEl.addEventListener('pointermove', onPointerMove, { passive: true });
        pointerEl.addEventListener('pointerleave', onPointerLeave, { passive: true });
      }

      Promise.all([
        loadDecodedImage(albedoSrc),
        loadDecodedImage(litSrc),
        loadDecodedImage(brakeSrc),
        loadDecodedImage(pbr.normalDepthSrc),
        loadDecodedImage(pbr.materialSrc),
      ])
        .then(([imgAlbedo, imgLit, imgBrake, imgND, imgMat]) => {
          if (disposed || !imgAlbedo || !imgND || !imgMat) return;
          if (imgAlbedo.naturalWidth && imgAlbedo.naturalHeight) {
            carAspect = imgAlbedo.naturalWidth / imgAlbedo.naturalHeight;
          }

          const tAlbedo = createTextureFromImage(gl, imgAlbedo);
          const tLit = createTextureFromImage(gl, imgLit);
          const tBrake = createTextureFromImage(gl, imgBrake);
          const tND = createTextureFromImage(gl, imgND);
          const tMat = createTextureFromImage(gl, imgMat);
          textures.push(tAlbedo, tLit, tBrake, tND, tMat);

          gl.useProgram(program);
          gl.uniform1f(loc.uHasLit, imgLit ? 1.0 : 0.0);
          gl.uniform1f(loc.uHasBrake, imgBrake ? 1.0 : 0.0);
          gl.uniform1f(loc.uPrebaked, pbr.prebaked ? 1.0 : 0.0);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tAlbedo);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, tLit);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, tBrake);
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, tND);
          gl.activeTexture(gl.TEXTURE4);
          gl.bindTexture(gl.TEXTURE_2D, tMat);

          texturesUploaded = true;
          setReady(true);
          requestFrame();
        })
        .catch(() => {
          if (!disposed) setReady(false);
        });

      return () => {
        disposed = true;
        glStateRef.current = null;
        if (anim.rafId) {
          window.cancelAnimationFrame(anim.rafId);
          anim.rafId = 0;
        }
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        document.removeEventListener('visibilitychange', handleVisibility);
        resizeObserver?.disconnect();
        intersectionObserver?.disconnect();
        if (pointerEl) {
          pointerEl.removeEventListener('pointermove', onPointerMove);
          pointerEl.removeEventListener('pointerleave', onPointerLeave);
        }
        textures.forEach((tex) => gl.deleteTexture(tex));
        gl.deleteProgram(program);
      };
    }, [albedoSrc, litSrc, brakeSrc, pbr, optics, carImgRef, pointerTargetRef]);

    return (
      <Box
        component="canvas"
        ref={canvasRef}
        aria-hidden="true"
        data-testid="garage-pbr-canvas"
        data-pbr-ready={ready ? 'true' : 'false'}
        sx={{
          position: 'absolute',
          inset: 0,
          zIndex: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          pointerEvents: 'none',
          opacity: ready ? 1 : 0,
          transition: 'opacity 180ms ease',
        }}
      />
    );
  },
);

export default GaragePbrStage;
