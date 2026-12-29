/**
 * 5-axis fiber-laser cutting head with capacitive ceramic ring, copper nozzle,
 * B-axis bevel pivot, molten spark/dross particle spray, and collision collar.
 */

/* global document */

import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry,
  Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, Points,
  PointsMaterial, Sprite, SpriteMaterial, Vector2,
} from 'three';

const RAD = Math.PI / 180;
const SPARK_COUNT = 48;

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new CanvasTexture(canvas);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,235,175,0.92)');
  g.addColorStop(0.45, 'rgba(255,130,45,0.32)');
  g.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

const lathe = (points, material) => new Mesh(new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), 40), material);

export function createTorch() {
  const group = new Group();
  const copper = new MeshStandardMaterial({ color: 0xcf8242, metalness: 0.95, roughness: 0.25 });
  const ceramic = new MeshStandardMaterial({ color: 0xe6e4dc, metalness: 0.05, roughness: 0.4 });
  const shell = new MeshStandardMaterial({ color: 0x1e2428, metalness: 0.35, roughness: 0.48 });
  const collar = new MeshStandardMaterial({ color: 0x2f7d4f, metalness: 0.2, roughness: 0.42 });

  const head = new Group();
  // Slim conical fiber-laser nozzle
  head.add(lathe([[0.6, 0], [1.8, 0], [4.2, 5], [5.8, 11], [5.8, 13]], copper));
  // Ceramic capacitive ring
  head.add(lathe([[5.8, 13], [6.6, 13.5], [6.6, 18.5], [5.8, 19]], ceramic));
  // Collimator & focus barrel
  head.add(lathe([[5.8, 19], [9.5, 22], [9.8, 66], [8.5, 68], [0, 68]], shell));
  const band = new Mesh(new CylinderGeometry(10.0, 10.0, 2.8, 40), collar);
  band.position.y = 26;
  head.add(band);
  const block = new Mesh(new BoxGeometry(18, 28, 14), shell);
  block.position.set(0, 50, -10);
  head.add(block);

  // Laser beam + pierce/cut glow + light
  const beam = new Mesh(new CylinderGeometry(0.42, 0.28, 1, 12), new MeshBasicMaterial({ color: 0xfff8dc }));
  const glow = new Sprite(new SpriteMaterial({ map: glowTexture(), blending: AdditiveBlending, depthWrite: false, transparent: true }));
  glow.scale.setScalar(26);
  const light = new PointLight(0xffb566, 0, 140, 1.6);
  light.position.y = 2.5;

  // High-speed spark/molten dross spray along assist-gas vector
  const sparkPos = new Float32Array(SPARK_COUNT * 3);
  const sparkCol = new Float32Array(SPARK_COUNT * 3);
  const sparkVel = new Float32Array(SPARK_COUNT * 3);
  const sparkAge = new Float32Array(SPARK_COUNT);
  const sparkGeo = new BufferGeometry();
  sparkGeo.setAttribute('position', new BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('color', new BufferAttribute(sparkCol, 3));
  const sparks = new Points(sparkGeo, new PointsMaterial({
    size: 2.8,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: AdditiveBlending,
  }));
  sparks.frustumCulled = false;
  sparks.visible = false;

  const resetSpark = (i, bRad, seed) => {
    const spread = 0.48;
    const vx = Math.sin(bRad) * 65 + Math.sin(seed * 12.9898) * 32 * spread;
    const vy = -Math.cos(bRad) * (55 + Math.abs(Math.sin(seed * 78.233)) * 55);
    const vz = Math.cos(seed * 43.123) * 38 * spread;
    sparkVel[i * 3] = vx;
    sparkVel[i * 3 + 1] = vy;
    sparkVel[i * 3 + 2] = vz;
    sparkPos[i * 3] = 0;
    sparkPos[i * 3 + 1] = 0.5;
    sparkPos[i * 3 + 2] = 0;
    sparkAge[i] = Math.abs(Math.sin(seed * 19.31)) * 0.25;
  };
  for (let i = 0; i < SPARK_COUNT; i++) resetSpark(i, 0, i + 1);

  group.add(head, beam, glow, light, sparks);

  let active = false;
  let tiltRad = 0;
  let tick = 0;

  /** h: nozzle tip standoff above surface; b: B-axis bevel tilt in degrees. */
  group.setState = ({ h, laser, torch, b = 0, flicker = 1, collision = false }) => {
    const on = Boolean(laser ?? torch);
    active = on;
    tiltRad = b * RAD;
    const tip = Math.max(0, h);
    head.position.y = tip;
    head.rotation.z = -tiltRad;
    collar.color.setHex(collision ? 0xd93829 : 0x2f7d4f);
    collar.emissive?.setHex?.(collision ? 0x661108 : 0x000000);

    beam.visible = on;
    glow.visible = on;
    sparks.visible = on;
    light.intensity = on ? 8500 * flicker : 0;

    const beamLen = Math.max(0.5, tip + 2.5);
    beam.scale.y = beamLen;
    beam.position.set(
      Math.sin(tiltRad) * (beamLen * 0.5),
      tip - Math.cos(tiltRad) * (beamLen * 0.5),
      0,
    );
    beam.rotation.z = -tiltRad;
    glow.material.opacity = 0.78 + 0.22 * flicker;
    glow.scale.setScalar(24 + 5 * flicker);

    if (on) {
      tick += 0.016;
      const dt = 0.016;
      for (let i = 0; i < SPARK_COUNT; i++) {
        sparkAge[i] += dt;
        if (sparkAge[i] > 0.32) {
          resetSpark(i, tiltRad, i * 1.37 + tick * 61.7);
        }
        const a = sparkAge[i];
        sparkPos[i * 3] = sparkVel[i * 3] * a;
        sparkPos[i * 3 + 1] = 0.5 + sparkVel[i * 3 + 1] * a - 120 * a * a;
        sparkPos[i * 3 + 2] = sparkVel[i * 3 + 2] * a;
        const heat = Math.max(0, 1 - a / 0.32);
        sparkCol[i * 3] = 1.0;
        sparkCol[i * 3 + 1] = 0.35 + 0.65 * heat;
        sparkCol[i * 3 + 2] = 0.1 + 0.75 * heat * heat;
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;
    }
  };
  group.isActive = () => active;
  group.setState({ h: 20, laser: false, b: 0 });
  return group;
}
