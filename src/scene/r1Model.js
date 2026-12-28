import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Scale: 0.1 (1 Three.js unit = 10 mm)
// Exact CAD meshes extracted from user's RabbitR1Body.3mf:
//   - body.stl:   78.00 × 78.00 × 13.00 mm (centered at origin)
//   - wheel.stl:  15.00 × 15.00 × 15.00 mm (Knobb.stl, bore along Y -> rotated to X)
//   - button.stl:  6.20 × 22.00 ×  6.20 mm (RabbitR1Button.stl, axis along Y -> rotated to X)
const CAD_SCALE = 0.1;

// Exact measured CAD coordinates (in Three.js units = mm * 0.1)
const SCREEN_X = -0.9125; // X ∈ [-3.650, +1.825] -> width 5.475, corner R = 0.50
const SCREEN_Y = 0.0;     // Y ∈ [-3.675, +3.675] -> height 7.350
const WHEEL_X = 2.728;    // X ∈ [1.810, 3.646]
const WHEEL_Y = 0.763;    // Y ∈ [-0.045, 1.555], coaxial with PTT side button
const CAM_X = 2.891;      // Top-right stepped camera pocket center
const CAM_Y = 2.895;
const PTT_X = 3.90;       // Right edge X = +39.0 mm
const PTT_Y = 0.763;      // Coaxial with scroll wheel

export const SHELL_FINISHES = {
  orange: {
    color: 0xff4900,
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
    transmission: 0.0,
    thickness: 0.0,
    ior: 1.5,
    normalScale: 0.22,
    envMapIntensity: 1.25,
    wheelColor: 0xff4900,
    wheelRoughness: 0.20,
    wheelClearcoat: 0.65,
    showInternals: false,
  },
  black: {
    color: 0x14161a,
    roughness: 0.42,
    metalness: 0.08,
    clearcoat: 0.26,
    clearcoatRoughness: 0.28,
    transmission: 0.0,
    thickness: 0.0,
    ior: 1.5,
    normalScale: 0.26,
    envMapIntensity: 1.45,
    wheelColor: 0x1b1e24,
    wheelRoughness: 0.24,
    wheelClearcoat: 0.52,
    showInternals: false,
  },
  chalk: {
    color: 0xe6e1d6,
    roughness: 0.40,
    metalness: 0.02,
    clearcoat: 0.22,
    clearcoatRoughness: 0.30,
    transmission: 0.0,
    thickness: 0.0,
    ior: 1.5,
    normalScale: 0.22,
    envMapIntensity: 1.10,
    wheelColor: 0xfe4d00, // Teenage Engineering chalk + signal-orange wheel accent
    wheelRoughness: 0.22,
    wheelClearcoat: 0.55,
    showInternals: false,
  },
  clear: {
    // Smoked Polycarbonate Explorer Edition (ATOM63 / Nothing inspired real WebGL transmission!)
    color: 0xe6effa,
    roughness: 0.065,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    transmission: 0.92,
    thickness: 1.45,
    ior: 1.54,
    attenuationColor: 0x324055,
    attenuationDistance: 4.8,
    normalScale: 0.025,
    envMapIntensity: 2.25,
    wheelColor: 0xff4d00, // High-contrast translucent-friendly signal orange scroll wheel!
    wheelRoughness: 0.18,
    wheelClearcoat: 0.72,
    showInternals: true,
  },
};

function createRoundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw, hh);
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

/**
 * Generates clean triplanar box-projected UV coordinates on raw STL geometries
 * so procedural micro-bead normal & roughness maps wrap seamlessly with zero stretching.
 */
function applyBoxUVs(geometry, uvScale = 0.045) {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  if (!pos || !norm) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    let u, v;
    if (nz >= nx && nz >= ny) {
      u = x * uvScale;
      v = y * uvScale;
    } else if (nx >= ny && nx >= nz) {
      u = z * uvScale;
      v = y * uvScale;
    } else {
      u = x * uvScale;
      v = z * uvScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Generates seamless Teenage-Engineering-style micro-bead sandblasted polycarbonate
 * Normal Map + subtle organic Roughness Variation Map (zero external asset downloads).
 */
function createMicroGrainTextures() {
  const size = 256;
  const height = new Float32Array(size * size);

  // Deterministic PRNG for clean, repeatable bead stipple
  let seed = 42193;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Multi-frequency fine injection-mold micro-texture
  for (let i = 0; i < size * size; i++) {
    height[i] = rand();
  }

  // One subtle tileable box blur pass so micro-beads look molded instead of digital pixel static
  const smooth = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = (x + dx + size) % size;
          const yy = (y + dy + size) % size;
          sum += height[yy * size + xx];
        }
      }
      smooth[y * size + x] = height[y * size + x] * 0.45 + (sum / 9) * 0.55;
    }
  }

  // Convert height field -> tangent-space normal map + roughness map
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);

  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const dX = (smooth[y * size + xp] - smooth[y * size + xm]) * strength;
      const dY = (smooth[yp * size + x] - smooth[ym * size + x]) * strength;
      const dZ = 1.0;
      const invLen = 1.0 / Math.hypot(dX, dY, dZ);

      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((dZ * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      // Subtle roughness breakup (210..255) so specular highlights shimmer organically
      const rVal = Math.round(212 + smooth[y * size + x] * 43);
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(3.2, 3.2);
  normalMap.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3.2, 3.2);
  roughnessMap.anisotropy = 8;

  return { normalMap, roughnessMap };
}

function createBackSpeakerTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);

  // Teenage Engineering perforated speaker pattern with subtle inner rim depth
  const cols = 7;
  const rows = 15;
  const padX = 44;
  const padY = 58;
  const stepX = (256 - padX * 2) / (cols - 1);
  const stepY = (512 - padY * 2) / (rows - 1);
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const cx = padX + col * stepX;
      const cy = padY + r * stepY;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.arc(cx, cy + 1.2, 5.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(10, 6, 4, 0.72)';
      ctx.beginPath();
      ctx.arc(cx, cy, 5.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * High-detail PCB silkscreen & copper trace texture for the Smoked Clear Explorer shell.
 */
function createPcbTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Matte obsidian solder mask
  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle dark copper routing bus traces
  ctx.strokeStyle = '#1b2330';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 18; i++) {
    const x = 36 + i * 24;
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x, 180 + (i % 4) * 30);
    ctx.lineTo(x + 28, 220 + (i % 4) * 30);
    ctx.lineTo(x + 28, 488);
    ctx.stroke();
  }

  // Gold test pads & via clusters
  ctx.fillStyle = '#c89b3c';
  for (let i = 0; i < 36; i++) {
    const px = 42 + ((i * 73) % 428);
    const py = 46 + ((i * 119) % 420);
    ctx.beginPath();
    ctx.arc(px, py, i % 3 === 0 ? 4.2 : 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0c0f14';
    ctx.beginPath();
    ctx.arc(px, py, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c89b3c';
  }

  // Technical industrial silkscreen markings
  ctx.fillStyle = 'rgba(226, 232, 240, 0.58)';
  ctx.font = '600 15px "IBM Plex Mono", monospace';
  ctx.fillText('R1-AUDIO // REV 2.4', 32, 46);
  ctx.font = '500 11px "IBM Plex Mono", monospace';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.fillText('MT6765 OCTA-CORE · DAC-BT5.0', 32, 66);
  ctx.fillText('SN 063-R1-2026', 32, 478);

  // Technical alignment chevrons
  ctx.strokeStyle = 'rgba(254, 78, 0, 0.65)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const ox = 370 + i * 14;
    ctx.beginPath();
    ctx.moveTo(ox, 456);
    ctx.lineTo(ox + 7, 464);
    ctx.lineTo(ox, 472);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Technical foil label for internal 1000mAh Li-Po battery pack (Smoked Clear Explorer mode).
 */
function createBatteryLabelTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#181b21';
  ctx.fillRect(0, 0, 256, 384);

  // Subtle foil hairline border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, 236, 364);

  // Orange industrial accent bar
  ctx.fillStyle = '#fe4d00';
  ctx.fillRect(24, 30, 62, 7);

  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillText('1000 mAh', 24, 72);

  ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.font = '500 12px "IBM Plex Mono", monospace';
  ctx.fillText('LI-POLYMER CELL', 24, 98);
  ctx.fillText('3.85V · 3.85Wh', 24, 118);
  ctx.fillText('R1 AUDIO CUSTOM OS', 24, 148);

  // Minimal barcode graphics
  ctx.fillStyle = 'rgba(226, 232, 240, 0.35)';
  for (let i = 0; i < 24; i++) {
    const w = i % 3 === 0 ? 4 : 2;
    ctx.fillRect(24 + i * 8, 312, w, 34);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Builds the internal PCB, RF shield, 1000mAh Li-Po cell, FPC copper ribbon,
 * Torx standoffs & subtle glowing status LED visible inside Smoked Clear shell.
 */
function buildExplorerInternals() {
  const g = new THREE.Group();
  g.visible = false;

  const pcbMat = new THREE.MeshStandardMaterial({
    map: createPcbTexture(),
    roughness: 0.52,
    metalness: 0.25,
  });

  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.26,
    metalness: 0.92,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9a84e,
    roughness: 0.22,
    metalness: 0.95,
  });

  const copperFpcMat = new THREE.MeshStandardMaterial({
    color: 0xc95a18,
    roughness: 0.32,
    metalness: 0.65,
  });

  const screwMat = new THREE.MeshStandardMaterial({
    color: 0xd4dae3,
    roughness: 0.18,
    metalness: 0.96,
  });

  // Main Logic Board behind screen + right control bay
  const pcb = new THREE.Mesh(new THREE.BoxGeometry(6.6, 6.7, 0.12), pcbMat);
  pcb.position.set(0.0, 0.0, -0.08);
  g.add(pcb);

  // Brushed aluminum RF shield can over SoC (back-visible + side-visible)
  const socShield = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 0.18), shieldMat);
  socShield.position.set(-1.1, 1.35, -0.22);
  g.add(socShield);

  // Secondary audio DAC / BT shield can
  const btShield = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 0.15), shieldMat);
  btShield.position.set(2.4, -1.5, -0.21);
  g.add(btShield);

  // 1000mAh Li-Po matte foil battery cell (lower-left behind display)
  const battMat = new THREE.MeshStandardMaterial({
    map: createBatteryLabelTexture(),
    roughness: 0.36,
    metalness: 0.45,
  });
  const batt = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 0.34), battMat);
  batt.position.set(-1.35, -1.55, -0.26);
  g.add(batt);

  // Copper FPC display flex ribbon bridging screen to logic board (visible on front-right!)
  const fpc = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.35, 0.05), copperFpcMat);
  fpc.position.set(2.22, -1.65, 0.18);
  g.add(fpc);

  // Front-facing brushed titanium DAC/amp micro-shield visible under scroll wheel
  const frontDacShield = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.48, 0.14), shieldMat);
  frontDacShield.position.set(2.86, -1.65, 0.16);
  g.add(frontDacShield);

  // Tiny gold SMD connectors & capacitor bank on lower-right front visible through clear shell
  const smdGeo = new THREE.BoxGeometry(0.16, 0.08, 0.08);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const smd = new THREE.Mesh(smdGeo, r === 0 || c === 0 ? goldMat : shieldMat);
      smd.position.set(2.24 + c * 0.34, -2.62 - r * 0.22, 0.22);
      g.add(smd);
    }
  }

  // Subtle internal warm-orange power telemetry SMD LED + soft optical glow halo
  const led = new THREE.Mesh(
    new THREE.BoxGeometry(0.20, 0.10, 0.10),
    new THREE.MeshBasicMaterial({ color: 0xff6b1a })
  );
  led.position.set(2.55, -0.62, 0.24);
  g.add(led);

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 64;
  glowCanvas.height = 64;
  const gctx = glowCanvas.getContext('2d');
  const gg = gctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  gg.addColorStop(0, 'rgba(255, 130, 40, 0.92)');
  gg.addColorStop(0.35, 'rgba(254, 78, 0, 0.42)');
  gg.addColorStop(1, 'rgba(254, 78, 0, 0)');
  gctx.fillStyle = gg;
  gctx.fillRect(0, 0, 64, 64);
  const ledHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(glowCanvas),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
  );
  ledHalo.position.set(2.55, -0.62, 0.27);
  ledHalo.scale.set(0.75, 0.75, 1);
  g.add(ledHalo);

  // Tiny recessed anodized mechanical accent switch tab on lower-right bay
  const orangeTab = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.52, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xff4d00, roughness: 0.26, metalness: 0.08 })
  );
  orangeTab.position.set(3.28, -0.66, 0.20);
  g.add(orangeTab);

  // 4 Precision CNC Stainless Steel Corner Standoffs + Torx Heads
  const standoffGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.88, 20);
  const headGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.94, 6); // hex/torx socket accent
  const corners = [
    [-3.38, 3.38],
    [3.38, -3.38],
    [-3.38, -3.38],
    [2.12, -3.38],
  ];
  corners.forEach(([cx, cy]) => {
    const post = new THREE.Mesh(standoffGeo, screwMat);
    post.rotation.x = Math.PI / 2;
    post.position.set(cx, cy, -0.02);
    g.add(post);

    const head = new THREE.Mesh(headGeo, new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.3, metalness: 0.9 }));
    head.rotation.x = Math.PI / 2;
    head.position.set(cx, cy, -0.02);
    g.add(head);
  });

  return g;
}

export function buildRabbitR1Model(screenCanvas) {
  const root = new THREE.Group();

  // Procedural micro-bead PBR maps for tactile injection-molded finish
  const { normalMap: grainNormal, roughnessMap: grainRough } = createMicroGrainTextures();

  // ---- High-Precision Physical Materials (Studio Look-Dev) ----
  const initFinish = SHELL_FINISHES.orange;
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: initFinish.color,
    roughness: initFinish.roughness,
    metalness: initFinish.metalness,
    clearcoat: initFinish.clearcoat,
    clearcoatRoughness: initFinish.clearcoatRoughness,
    normalMap: grainNormal,
    normalScale: new THREE.Vector2(initFinish.normalScale, initFinish.normalScale),
    roughnessMap: grainRough,
    ior: initFinish.ior,
    reflectivity: 0.85,
    specularIntensity: 0.95,
    envMapIntensity: initFinish.envMapIntensity,
  });

  // Deeper gloss tactile finish for the coaxial scroll wheel & rotating camera barrel
  const wheelMat = new THREE.MeshPhysicalMaterial({
    color: initFinish.wheelColor,
    roughness: initFinish.wheelRoughness,
    metalness: 0.02,
    clearcoat: initFinish.wheelClearcoat,
    clearcoatRoughness: 0.14,
    normalMap: grainNormal,
    normalScale: new THREE.Vector2(0.08, 0.08),
    envMapIntensity: 1.45,
  });

  // Anodized cool-titanium matte PTT side button
  const pttButtonMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4d8df,
    roughness: 0.30,
    metalness: 0.24,
    clearcoat: 0.28,
    clearcoatRoughness: 0.22,
    normalMap: grainNormal,
    normalScale: new THREE.Vector2(0.10, 0.10),
    envMapIntensity: 1.5,
  });

  // Obsidian edge-to-edge cover glass bezel
  const bezelGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x040507,
    roughness: 0.035,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    ior: 1.52,
    reflectivity: 1.0,
    envMapIntensity: 1.85,
  });

  // Machined dark gunmetal titanium (camera barrel, USB-C housing, wheel axle)
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    roughness: 0.22,
    metalness: 0.88,
    envMapIntensity: 1.6,
  });

  // ---- 0. Smoked Clear Explorer Internals (hidden on opaque shells) ----
  const internalsGroup = buildExplorerInternals();
  root.add(internalsGroup);

  // ---- 1. Load Real CAD Meshes from RabbitR1Body.3mf (exported STL parts) ----
  const stlLoader = new STLLoader();

  // 1A. Main Body Shell (body.stl)
  stlLoader.load('/models/body.stl', (rawGeo) => {
    const smoothGeo = toCreasedNormals(rawGeo, Math.PI / 4.5);
    applyBoxUVs(smoothGeo, 0.045);
    const bodyMesh = new THREE.Mesh(smoothGeo, shellMat);
    bodyMesh.scale.setScalar(CAD_SCALE);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    root.add(bodyMesh);
  });

  // 1B. Scroll Wheel Group (wheel.stl = Knobb.stl at exact CAD through-hole)
  const scrollWheelGroup = new THREE.Group();
  scrollWheelGroup.position.set(WHEEL_X, WHEEL_Y, 0);
  root.add(scrollWheelGroup);

  stlLoader.load('/models/wheel.stl', (rawGeo) => {
    const smoothGeo = toCreasedNormals(rawGeo, Math.PI / 4);
    applyBoxUVs(smoothGeo, 0.06);
    const wheelMesh = new THREE.Mesh(smoothGeo, wheelMat);
    wheelMesh.scale.setScalar(CAD_SCALE);
    // Knobb.stl axis is along Y; rotate 90deg around Z so cylinder rolls horizontally along X
    wheelMesh.rotation.z = Math.PI / 2;
    wheelMesh.castShadow = true;
    wheelMesh.receiveShadow = true;
    wheelMesh.name = 'r1_wheel';
    scrollWheelGroup.add(wheelMesh);

    // Precision machined micro-flutes around wheel circumference so spinning catches studio specular light
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x240b02,
      roughness: 0.35,
      metalness: 0.15,
      transparent: true,
      opacity: 0.24,
    });
    const ribGeo = new THREE.BoxGeometry(1.16, 0.011, 0.011);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, ribMat);
      rib.position.set(0, Math.cos(a) * 0.751, Math.sin(a) * 0.751);
      rib.rotation.x = -a;
      scrollWheelGroup.add(rib);
    }
  });

  // Dark anodized mechanical axle & recessed shadow rings inside the scroll wheel window
  const wheelAxle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.47, 0.47, 1.84, 32),
    darkMetalMat
  );
  wheelAxle.rotation.z = Math.PI / 2;
  scrollWheelGroup.add(wheelAxle);

  // Invisible hit target covering the scroll wheel window
  const wheelHitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.82, 1.62, 1.56),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  wheelHitMesh.position.set(WHEEL_X, WHEEL_Y, 0);
  wheelHitMesh.name = 'r1_wheel';
  root.add(wheelHitMesh);

  // 1C. PTT Side Button Group (button.stl = RabbitR1Button.stl coaxial with scroll wheel)
  const pttGroup = new THREE.Group();
  const pttRestX = PTT_X - 0.88;
  pttGroup.position.set(pttRestX, PTT_Y, 0);
  root.add(pttGroup);

  stlLoader.load('/models/button.stl', (rawGeo) => {
    const smoothGeo = toCreasedNormals(rawGeo, Math.PI / 4);
    applyBoxUVs(smoothGeo, 0.06);
    const btnMesh = new THREE.Mesh(smoothGeo, pttButtonMat);
    btnMesh.scale.setScalar(CAD_SCALE);
    btnMesh.rotation.z = Math.PI / 2;
    btnMesh.castShadow = true;
    btnMesh.receiveShadow = true;
    btnMesh.name = 'r1_ptt';
    pttGroup.add(btnMesh);
  });

  // Precision dark bezel collar framing the PTT button opening on right edge
  const pttCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.325, 0.022, 12, 32),
    darkMetalMat
  );
  pttCollar.rotation.y = Math.PI / 2;
  pttCollar.position.set(PTT_X - 0.01, PTT_Y, 0);
  root.add(pttCollar);

  const pttHitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.50, 0.50, 0.65, 20),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  pttHitMesh.rotation.z = Math.PI / 2;
  pttHitMesh.position.set(PTT_X + 0.14, PTT_Y, 0);
  pttHitMesh.name = 'r1_ptt';
  root.add(pttHitMesh);

  // ---- 2. Front-Left Flush Edge-to-Edge Black Glass & Live 480×640 TFT Screen ----
  const bezelW = 5.46;
  const bezelH = 7.34;
  const bezelGeo = new THREE.ExtrudeGeometry(createRoundedRectShape(bezelW, bezelH, 0.50), {
    depth: 0.088,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 4,
    curveSegments: 32,
  });
  bezelGeo.center();
  const bezelMesh = new THREE.Mesh(bezelGeo, bezelGlassMat);
  // Front face sits at 0.594 + 0.120/2 = 0.654 (clean +0.018 gap behind screenMesh at 0.672)
  bezelMesh.position.set(SCREEN_X, SCREEN_Y, 0.594);
  root.add(bezelMesh);

  // Active 480×640 (exact 3:4 portrait) Screen CanvasTexture Plane
  const screenW = 4.92;
  const screenH = 6.56;
  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  screenTexture.minFilter = THREE.LinearFilter;
  screenTexture.magFilter = THREE.LinearFilter;
  screenTexture.anisotropy = 16;

  // Pure backlit emissive display (color=0x000000 prevents diffuse+emissive double-lighting flicker)
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissiveMap: screenTexture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.96,
    roughness: 0.16,
    metalness: 0.0,
    envMapIntensity: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), screenMat);
  screenMesh.name = 'r1_screen';
  screenMesh.position.set(SCREEN_X, SCREEN_Y, 0.672);
  screenMesh.renderOrder = 1;
  root.add(screenMesh);

  // Ultra-clean oleophobic cover glass specular sheen catching studio softbox lines (non-raycastable)
  const glassSheen = new THREE.Mesh(
    new THREE.ShapeGeometry(createRoundedRectShape(bezelW - 0.04, bezelH - 0.04, 0.48), 32),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.032,
      roughness: 0.03,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.52,
      reflectivity: 0.9,
      envMapIntensity: 0.95,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  glassSheen.position.set(SCREEN_X, SCREEN_Y, 0.680);
  glassSheen.renderOrder = 2;
  glassSheen.raycast = () => {};
  root.add(glassSheen);

  // ---- 3. Top-Right Rotating Orange "Rabbit Eye" Camera Turret (Multi-Coated Optics!) ----
  const cameraPivot = new THREE.Group();
  cameraPivot.position.set(CAM_X, CAM_Y, 0);
  root.add(cameraPivot);

  // Glossy rotating barrel
  const camTurret = new THREE.Mesh(
    new THREE.CylinderGeometry(0.445, 0.445, 0.96, 40),
    wheelMat
  );
  camTurret.rotation.z = Math.PI / 2;
  camTurret.name = 'r1_camera';
  cameraPivot.add(camTurret);

  // Machined stepped anodized aluminum lens housing
  const lensBezel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.215, 0.23, 0.072, 40),
    darkMetalMat
  );
  lensBezel.rotation.x = Math.PI / 2;
  lensBezel.position.z = 0.425;
  lensBezel.name = 'r1_camera';
  cameraPivot.add(lensBezel);

  // Chamfered metallic lens inner retaining ring
  const lensRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.182, 0.014, 14, 36),
    new THREE.MeshStandardMaterial({
      color: 0x525a66,
      roughness: 0.16,
      metalness: 0.96,
      envMapIntensity: 1.8,
    })
  );
  lensRing.position.z = 0.464;
  lensRing.name = 'r1_camera';
  cameraPivot.add(lensRing);

  // Multi-coated AR optical glass dome (emerald-violet iridescence catching studio softboxes!)
  const lensGlass = new THREE.Mesh(
    new THREE.SphereGeometry(0.162, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.46),
    new THREE.MeshPhysicalMaterial({
      color: 0x060d1c,
      roughness: 0.02,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.015,
      ior: 1.55,
      reflectivity: 1.0,
      iridescence: 0.92,
      iridescenceIOR: 1.38,
      iridescenceThicknessRange: [180, 420],
      envMapIntensity: 2.4,
    })
  );
  lensGlass.rotation.x = Math.PI / 2;
  lensGlass.position.z = 0.388;
  lensGlass.name = 'r1_camera';
  cameraPivot.add(lensGlass);

  // Deep optical sensor pupil + subtle inner blue-violet element glint
  const lensPupil = new THREE.Mesh(
    new THREE.CircleGeometry(0.072, 24),
    new THREE.MeshStandardMaterial({
      color: 0x03060e,
      roughness: 0.05,
      metalness: 0.65,
      envMapIntensity: 2.2,
    })
  );
  lensPupil.position.z = 0.474;
  lensPupil.name = 'r1_camera';
  cameraPivot.add(lensPupil);

  const camHitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 1.45, 1.35),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  camHitMesh.position.set(CAM_X, CAM_Y, 0);
  camHitMesh.name = 'r1_camera';
  root.add(camHitMesh);

  // ---- 4. Back Face Lower-Right Recessed Speaker Grille Overlay ----
  const spkPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.48, 2.86),
    new THREE.MeshBasicMaterial({
      map: createBackSpeakerTexture(),
      transparent: true,
      depthWrite: false,
    })
  );
  spkPlane.rotation.y = Math.PI;
  spkPlane.position.set(2.89, -2.17, -0.556);
  root.add(spkPlane);

  // ---- 5. Left Edge Precision USB-C Port Assembly (collar + inner tongue + gold contacts) ----
  const usbcGroup = new THREE.Group();
  usbcGroup.position.set(-3.84, 1.206, 0);
  const usbcCollar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.84, 0.25), darkMetalMat);
  usbcGroup.add(usbcCollar);
  const usbcCavity = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.72, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x040507 })
  );
  usbcCavity.position.x = -0.02;
  usbcGroup.add(usbcCavity);
  const usbcTongue = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.56, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xc59a3e, roughness: 0.25, metalness: 0.92 })
  );
  usbcTongue.position.x = -0.025;
  usbcGroup.add(usbcTongue);
  root.add(usbcGroup);

  // ---- Animation State Controller ----
  let wheelAngle = 0;
  let wheelTargetAngle = 0;
  let camAngle = 0;
  let camTargetAngle = 0;
  let pttPressed = false;
  let pttCurrentX = pttRestX;

  return {
    root,
    screenMesh,
    screenTexture,
    screenMat,
    interactiveMeshes: [screenMesh, wheelHitMesh, pttHitMesh, camHitMesh],

    setShellFinish(key) {
      const f = SHELL_FINISHES[key] || SHELL_FINISHES.orange;
      shellMat.color.setHex(f.color);
      shellMat.roughness = f.roughness;
      shellMat.metalness = f.metalness;
      shellMat.clearcoat = f.clearcoat;
      shellMat.clearcoatRoughness = f.clearcoatRoughness;
      shellMat.transmission = f.transmission;
      shellMat.thickness = f.thickness;
      shellMat.ior = f.ior;
      shellMat.normalScale.set(f.normalScale, f.normalScale);
      shellMat.envMapIntensity = f.envMapIntensity;
      if (f.attenuationColor) {
        shellMat.attenuationColor.setHex(f.attenuationColor);
        shellMat.attenuationDistance = f.attenuationDistance;
      } else {
        shellMat.attenuationColor.setHex(0xffffff);
        shellMat.attenuationDistance = Infinity;
      }
      shellMat.needsUpdate = true;

      wheelMat.color.setHex(f.wheelColor);
      wheelMat.roughness = f.wheelRoughness;
      wheelMat.clearcoat = f.wheelClearcoat;

      internalsGroup.visible = Boolean(f.showInternals);
    },

    nudgeWheel(dir) {
      wheelTargetAngle += dir * 0.45;
    },

    setPttPressed(down) {
      pttPressed = down;
    },

    flipCamera() {
      camTargetAngle = camTargetAngle === 0 ? Math.PI : 0;
      return camTargetAngle !== 0;
    },

    setPocketGlow(isPocket, brightness = 0.80) {
      if (isPocket) {
        screenMat.emissiveIntensity = 0.22;
      } else {
        // Real visual brightness feedback on the 3D TFT mesh (0.30..1.12)
        screenMat.emissiveIntensity = 0.22 + brightness * 0.90;
      }
    },

    update(dt) {
      const k = Math.min(1, dt * 16);
      wheelAngle += (wheelTargetAngle - wheelAngle) * k;
      scrollWheelGroup.rotation.x = wheelAngle;

      camAngle += (camTargetAngle - camAngle) * Math.min(1, dt * 8);
      cameraPivot.rotation.x = camAngle;

      const targetPttX = pttPressed ? pttRestX - 0.11 : pttRestX;
      pttCurrentX += (targetPttX - pttCurrentX) * Math.min(1, dt * 24);
      pttGroup.position.x = pttCurrentX;
    },
  };
}
