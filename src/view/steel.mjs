/** Lighting and tube materials. */

import {
  BackSide, Color, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PMREMGenerator, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Vector4,
} from 'three';

/** Long softboxes parallel to the tube, so it reads as a cylinder at a glance. */
export function studioLight(renderer) {
  const scene = new Scene();
  const room = new Mesh(new SphereGeometry(60, 32, 16), new ShaderMaterial({
    side: BackSide,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vDir; void main(){
      float h = vDir.y * 0.5 + 0.5;
      vec3 c = mix(vec3(0.17,0.18,0.175), vec3(0.54,0.57,0.56), smoothstep(0.1,0.6,h));
      c = mix(c, vec3(0.95,0.98,1.0), smoothstep(0.62,1.0,h));
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  scene.add(room);

  const box = (dir, width, height, power, tint = 0xffffff) => {
    const lamp = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({
      color: new Color(tint).multiplyScalar(power), side: DoubleSide,
    }));
    lamp.position.set(...dir).normalize().multiplyScalar(30);
    lamp.lookAt(0, 0, 0);
    scene.add(lamp);
  };
  box([0, 0.9, 0.62], 70, 7, 6.5);
  box([0, 0.42, -1], 70, 5, 5, 0xe8f1ff);
  box([0, -0.62, 0.8], 70, 9, 1.35, 0xfff0dd);
  box([1, 0.25, 0.35], 14, 18, 2.6);
  box([-1, 0.25, 0.35], 14, 18, 2.6);

  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.015, 1, 100);
  generator.dispose();
  scene.traverse(o => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return target.texture;
}

const FINISH = {
  mild: { color: 0x8a9294, roughness: 0.42, grain: 1 },
  stainless: { color: 0xb9bdbb, roughness: 0.27, grain: 0.7 },
  aluminium: { color: 0xd2d6d8, roughness: 0.36, grain: 0.45 },
};

const NOISE = `
  float tcHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float tcNoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(tcHash(i), tcHash(i+vec2(1,0)), f.x), mix(tcHash(i+vec2(0,1)), tcHash(i+vec2(1,1)), f.x), f.y);
  }`;

export const MAX_DYE = 16;

/**
 * Drawn steel with a scribed zero line, plus brushed-on layout dye around the
 * marked cuts, each a box of (centre, half size) around and along. The surface shader works in mm around (uv.x) and along (uv.y).
 */
export function outerMaterial() {
  const material = new MeshStandardMaterial({ metalness: 0.92, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const uniforms = {
    uDyeBoxes: { value: Array.from({ length: MAX_DYE }, () => new Vector4()) },
    uDyeCount: { value: 0 },
    uDyeColor: { value: new Color(0x16269a) },
    uPerimeter: { value: 100 },
    uGrain: { value: 1 },
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTube;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTube = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vTube;
        uniform vec4 uDyeBoxes[${MAX_DYE}]; uniform int uDyeCount; uniform vec3 uDyeColor;
        uniform float uPerimeter; uniform float uGrain;
        ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float tcStreak = tcNoise(vec2(vTube.x * 1.7, vTube.y * 0.018)) * 0.6
                       + tcNoise(vec2(vTube.x * 6.0, vTube.y * 0.05)) * 0.4;
        diffuseColor.rgb *= 1.0 + (tcStreak - 0.5) * 0.22 * uGrain;
        float tcLine = 1.0 - smoothstep(0.22, 0.22 + fwidth(vTube.x) * 1.4, abs(vTube.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.94), tcLine * 0.75);
        vec2 tcRagged = vec2((tcNoise(vec2(vTube.y * 0.42, 9.0)) - 0.5) * 4.0, (tcNoise(vec2(vTube.x * 0.34, 3.0)) - 0.5) * 2.6);
        float tcDye = 0.0;
        for (int i = 0; i < ${MAX_DYE}; i++) {
          if (i >= uDyeCount) break;
          vec4 box = uDyeBoxes[i];
          float around = abs(mod(vTube.x - box.x + 0.5 * uPerimeter, uPerimeter) - 0.5 * uPerimeter) - box.z;
          vec2 past = vec2(around, abs(vTube.y - box.y) - box.w) + tcRagged;
          tcDye = max(tcDye, 0.94 * (1.0 - smoothstep(-0.7, 0.7, max(past.x, past.y))));
        }
        float tcCoat = 0.72 + 0.28 * tcNoise(vec2(vTube.x * 0.10, vTube.y * 1.3));
        diffuseColor.rgb = mix(diffuseColor.rgb, uDyeColor * (0.75 + 0.5 * tcCoat), tcDye * tcCoat);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (tcStreak - 0.5) * 0.16 * uGrain, 0.05, 1.0);
        roughnessFactor = mix(roughnessFactor, 0.42, tcDye);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.3, tcDye);`);
  };
  return { material, uniforms };
}

export const innerMaterial = () => new MeshStandardMaterial({ color: 0x565c5c, metalness: 0.75, roughness: 0.62 });

/** Freshly cut faces: bright, with the warm tint heat leaves on steel. */
export const cutMaterial = () => new MeshStandardMaterial({
  color: 0xd9c9ae, metalness: 0.85, roughness: 0.4, side: DoubleSide, flatShading: true,
});

export function applyFinish(name, outer, uniforms, inner) {
  const finish = FINISH[name] ?? FINISH.mild;
  outer.color.setHex(finish.color);
  outer.roughness = finish.roughness;
  uniforms.uGrain.value = finish.grain;
  inner.color.setHex(finish.color).multiplyScalar(0.62);
}
