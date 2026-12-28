import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildRabbitR1Model } from './r1Model.js';

const CAMERA_PRESETS = {
  hero: { pos: [-4.4, 2.3, 15.2], target: [0, -0.25, 0] },
  front: { pos: [0.0, -0.05, 15.8], target: [0.0, -0.05, 0] },
  hand: { pos: [-1.8, -1.9, 13.8], target: [0.1, -0.3, 0] },
  side: { pos: [12.0, 1.2, 7.2], target: [0.4, -0.1, 0] },
  back: { pos: [3.8, 2.1, -15.2], target: [0, -0.25, 0] },
};

/**
 * Builds a high-contrast commercial Black-Studio Softbox HDR environment map.
 * Negative fill between crisp HDR light strips creates razor-sharp rim highlights
 * along curved polycarbonate chamfers, cover glass, and camera optics.
 */
function buildBlackStudioEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x020305);

  const addSoftbox = (w, h, pos, lookAt, colorHex, intensity) => {
    const col = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
  };

  // 1. Overhead linear softbox — traces top edge bevel & glossy wheel highlight
  addSoftbox(14, 2.4, [0, 9.5, 2.5], [0, 0, 0], 0xfffaf2, 4.8);

  // 2. Left tall vertical key strip — crisp specular line down glass bezel & left shell curve
  addSoftbox(2.2, 14, [-10.5, 1.5, 3.5], [0, 0, 0], 0xf8fbff, 5.6);

  // 3. Right-rear icy rim kicker — illuminates titanium PTT button, wheel flutes & right chamfer
  addSoftbox(2.4, 13, [9.5, 2.0, -5.5], [0, 0, 0], 0xcce2ff, 5.2);

  // 4. Front-right soft diagonal fill card — subtle sheen across curved screen glass & lens AR coat
  addSoftbox(4.5, 3.2, [6.5, 5.0, 8.5], [0, 0, 0], 0xfff5e8, 2.2);

  // 5. Rear-top rim strip for dramatic back-view speaker & clear-shell internal highlights
  addSoftbox(11, 2.0, [0, 7.5, -9.5], [0, 0, 0], 0xe2eeff, 3.6);

  // 6. Subtle low floor bounce card so underside never crushes to flat zero
  addSoftbox(14, 14, [0, -9.5, 0], [0, 0, 0], 0x262b36, 0.75);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTex = pmrem.fromScene(envScene, 0.025).texture;
  pmrem.dispose();
  return envTex;
}

/**
 * Soft radial dark-studio floor spotlight glow beneath the floating R1.
 */
function createStudioFloorGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 12, 256, 256, 250);
  g.addColorStop(0, 'rgba(90, 108, 138, 0.16)');
  g.addColorStop(0.45, 'rgba(34, 40, 52, 0.08)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class StudioScene {
  constructor(canvas, screenRenderer, os, audioEngine) {
    this.canvas = canvas;
    this.screenRenderer = screenRenderer;
    this.os = os;
    this.audio = audioEngine;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040507);

    // Renderer (ACES Filmic + high-precision soft shadows)
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Commercial Black-Studio HDR Softbox IBL reflections
    this.scene.environment = buildBlackStudioEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.88;

    // Camera (tight near/far = 0.5..60 gives 5× higher depth-buffer precision -> zero Z-flicker!)
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 60);
    this.camera.position.set(...CAMERA_PRESETS.hero.pos);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 6.2;
    this.controls.maxDistance = 24;
    this.controls.enablePan = false;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.85;
    this.controls.target.set(...CAMERA_PRESETS.hero.target);

    // High-Contrast Commercial Studio Direct Lights (strong key + crisp rim + deep negative fill)
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(6.5, 11, 8.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.0003;
    keyLight.shadow.radius = 4;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9bc4ff, 1.15);
    rimLight.position.set(-9.5, 5.5, -6.5);
    this.scene.add(rimLight);

    const sideKicker = new THREE.DirectionalLight(0xffdfc4, 0.55);
    sideKicker.position.set(9.0, -1.5, 5.5);
    this.scene.add(sideKicker);

    // Restrained dark hemisphere fill so shadows remain sculpted and deep
    const fillLight = new THREE.HemisphereLight(0xdbeafe, 0x07090d, 0.24);
    this.scene.add(fillLight);

    // Subtle dark-studio spotlight pool + soft shadow receiver + whisper-thin plinth ring
    const floorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({
        map: createStudioFloorGlowTexture(),
        transparent: true,
        depthWrite: false,
      })
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.y = -4.66;
    this.scene.add(floorGlow);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.52 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -4.65;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const plinthRing = new THREE.Mesh(
      new THREE.RingGeometry(4.4, 4.43, 96),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.055,
        side: THREE.DoubleSide,
      })
    );
    plinthRing.rotation.x = -Math.PI / 2;
    plinthRing.position.y = -4.64;
    this.scene.add(plinthRing);

    // Build Rabbit R1 3D Model
    this.r1 = buildRabbitR1Model(screenRenderer.canvas);
    this.scene.add(this.r1.root);

    // Camera transition state
    this._camAnim = null;

    // Raycasting & Direct 3D Interaction
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._setupPointerInteractions();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  setTurntable(enabled) {
    this.controls.autoRotate = Boolean(enabled);
    if (enabled) this._camAnim = null;
  }

  capturePng() {
    this.screenRenderer.render();
    this.r1.screenTexture.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }

  setCameraPreset(name) {
    const p = CAMERA_PRESETS[name];
    if (!p) return;
    this._camAnim = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...p.pos),
      startTarget: this.controls.target.clone(),
      endTarget: new THREE.Vector3(...p.target),
      t: 0,
    };
  }

  _updatePointer(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  _hitTest(e) {
    this._updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.r1.interactiveMeshes, false);
    return hits.length ? hits[0] : null;
  }

  _setupPointerInteractions() {
    let activeDrag = null; // 'wheel' | 'screen' | 'volume' | 'brightness' | 'ptt' | null
    let dragStartX = 0;
    let dragStartY = 0;
    let wheelAccum = 0;
    let screenSwipeAccum = 0;
    let screenDragged = false;
    let lastVolTickBucket = -1;
    let lastBrightTickBucket = -1;
    let pttDownAt = 0;
    let pttIsDown = false;
    let pttUsedWheel = false;
    let pttWokeScreen = false;
    let lastSkipMs = 0;
    let pttShortTimer = null;
    let pendingShort = false;
    const PTT_LONG_MS = 600;
    const PTT_DOUBLE_MS = 300;

    // Hover cursor feedback
    this.canvas.addEventListener('pointermove', (e) => {
      if (activeDrag === 'wheel') {
        const dy = e.clientY - dragStartY;
        dragStartY = e.clientY;
        wheelAccum += dy;
        while (Math.abs(wheelAccum) >= 18) {
          const dir = wheelAccum > 0 ? 1 : -1;
          wheelAccum -= dir * 18;
          this.r1.nudgeWheel(dir);
          this.os.handleScroll(dir);
        }
        return;
      }

      if (activeDrag === 'volume') {
        const hit = this._hitTest(e);
        if (hit && hit.object.name === 'r1_screen' && hit.uv) {
          this.screenRenderer.setVolumeFromUV(hit.uv.y, 2000);
          const bucket = Math.round(this.os.audio.volume * 20);
          if (bucket !== lastVolTickBucket) {
            const dir = bucket > lastVolTickBucket ? -1 : 1;
            lastVolTickBucket = bucket;
            this.audio.playWheelTick(dir);
          }
        }
        return;
      }

      if (activeDrag === 'brightness') {
        const hit = this._hitTest(e);
        if (hit && hit.object.name === 'r1_screen' && hit.uv) {
          this.screenRenderer.setBrightnessFromUV(hit.uv.x, 2200);
          const bucket = Math.round(this.os.brightness * 20);
          if (bucket !== lastBrightTickBucket) {
            const dir = bucket > lastBrightTickBucket ? -1 : 1;
            lastBrightTickBucket = bucket;
            this.audio.playWheelTick(dir);
          }
        }
        return;
      }

      if (activeDrag === 'eq_triangle' || activeDrag === 'eq_graph') {
        const hit = this._hitTest(e);
        if (hit && hit.object.name === 'r1_screen' && hit.uv) {
          this.screenRenderer.handleEqDragUV(activeDrag, hit.uv.x, hit.uv.y, false);
        }
        return;
      }

      if (activeDrag === 'screen') {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (Math.hypot(dx, dy) > 8) screenDragged = true;

        // Top-edge pull-down gesture -> reveal horizontal Brightness Bar!
        if (
          screenDragged &&
          this._screenDownHit?.uv &&
          this._screenDownHit.uv.y >= 0.80 &&
          dy > 10 &&
          dy >= Math.abs(dx)
        ) {
          activeDrag = 'brightness';
          lastBrightTickBucket = Math.round(this.os.brightness * 20);
          this.os.openBrightnessOverlay(2400);
          return;
        }

        // Proposal 5: Hidden right-edge vertical swipe immediately promotes into Volume Light Bar drag!
        if (
          screenDragged &&
          this._screenDownHit?.uv &&
          this._screenDownHit.uv.x >= 0.80 &&
          this._screenDownHit.uv.y <= 0.90 &&
          Math.abs(dy) >= Math.abs(dx)
        ) {
          activeDrag = 'volume';
          lastVolTickBucket = Math.round(this.os.audio.volume * 20);
          const hit = this._hitTest(e);
          if (hit && hit.object.name === 'r1_screen' && hit.uv) {
            this.screenRenderer.setVolumeFromUV(hit.uv.y, 2000);
          }
          return;
        }

        screenSwipeAccum += dy;
        dragStartY = e.clientY;
        while (Math.abs(screenSwipeAccum) >= 34) {
          const dir = screenSwipeAccum > 0 ? -1 : 1; // natural touch scroll
          screenSwipeAccum -= (screenSwipeAccum > 0 ? 1 : -1) * 34;
          this.os.handleScroll(dir);
        }
        return;
      }

      const hit = this._hitTest(e);
      if (hit) {
        if (
          hit.object.name === 'r1_wheel' ||
          (hit.object.name === 'r1_screen' &&
            hit.uv &&
            hit.uv.x >= 0.82 &&
            hit.uv.y <= 0.88 &&
            hit.uv.y >= 0.14 &&
            this.os.isVolumeOverlayActive())
        ) {
          this.canvas.style.cursor = 'ns-resize';
        } else if (
          hit.object.name === 'r1_screen' &&
          hit.uv &&
          hit.uv.y >= 0.78 &&
          hit.uv.y <= 0.91 &&
          this.os.isBrightnessOverlayActive()
        ) {
          this.canvas.style.cursor = 'ew-resize';
        } else {
          this.canvas.style.cursor = 'pointer';
        }
      } else {
        this.canvas.style.cursor = 'grab';
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this._camAnim = null; // cancel preset glide on user grab

      const hit = this._hitTest(e);
      if (!hit) return;

      const name = hit.object.name;
      if (name === 'r1_wheel') {
        activeDrag = 'wheel';
        dragStartY = e.clientY;
        wheelAccum = 0;
        this.controls.enabled = false;
        this.canvas.setPointerCapture(e.pointerId);
      } else if (name === 'r1_ptt') {
        activeDrag = 'ptt';
        pttIsDown = true;
        pttUsedWheel = false;
        pttWokeScreen = false;
        pttDownAt = performance.now();
        this.controls.enabled = false;
        this.r1.setPttPressed(true);
        this.canvas.setPointerCapture(e.pointerId);
        // Real R1 behavior: pressing side key while screen is off wakes only (no play/pause)
        if (this.os.pocketMode) {
          pttWokeScreen = true;
          this.os.togglePocketMode();
        }
      } else if (name === 'r1_screen') {
        // If brightness bar is open and user grabs along its horizontal track, drag brightness immediately
        if (
          this.os.isBrightnessOverlayActive() &&
          hit.uv &&
          hit.uv.y >= 0.78 &&
          hit.uv.y <= 0.91 &&
          hit.uv.x >= 0.04 &&
          hit.uv.x <= 0.96
        ) {
          activeDrag = 'brightness';
          lastBrightTickBucket = Math.round(this.os.brightness * 20);
          this.screenRenderer.setBrightnessFromUV(hit.uv.x, 2200);
          this.controls.enabled = false;
          this.canvas.setPointerCapture(e.pointerId);
        } else if (
          this.os.isVolumeOverlayActive() &&
          hit.uv &&
          hit.uv.x >= 0.82 &&
          hit.uv.y <= 0.82 &&
          hit.uv.y >= 0.22
        ) {
          activeDrag = 'volume';
          lastVolTickBucket = Math.round(this.os.audio.volume * 20);
          this.screenRenderer.setVolumeFromUV(hit.uv.y, 2000);
          this.controls.enabled = false;
          this.canvas.setPointerCapture(e.pointerId);
        } else {
          const eqRegion = hit.uv ? this.screenRenderer.isEqDragRegionUV(hit.uv.x, hit.uv.y) : null;
          if (eqRegion) {
            activeDrag = eqRegion;
            this.screenRenderer.handleEqDragUV(eqRegion, hit.uv.x, hit.uv.y, true);
            this.controls.enabled = false;
            this.canvas.setPointerCapture(e.pointerId);
          } else {
            activeDrag = 'screen';
            dragStartX = e.clientX;
            dragStartY = e.clientY;
            screenSwipeAccum = 0;
            screenDragged = false;
            this._screenDownHit = hit;
            this.controls.enabled = false;
            this.canvas.setPointerCapture(e.pointerId);
          }
        }
      } else if (name === 'r1_camera') {
        const flipped = this.r1.flipCamera();
        this.audio.playCameraServo();
        this.os.log('SYS', flipped ? 'Rabbit Eye camera rotated → REAR / PRIVACY' : 'Rabbit Eye camera rotated → FRONT');
        this.os.showToast(flipped ? '鏡頭已翻轉至背面（隱私遮蔽）' : '鏡頭已翻轉至正面');
      }
    });

    const endDrag = (e) => {
      if (!activeDrag) return;
      if (activeDrag === 'ptt') {
        this.r1.setPttPressed(false);
        pttIsDown = false;
        if (!pttWokeScreen && !pttUsedWheel) {
          if (this.os.powerState === 'OFF') {
            this.os.powerOn();
          } else {
            const held = performance.now() - pttDownAt;
            if (held >= PTT_LONG_MS) {
              // Real R1: hold >= 0.6s (no wheel) -> screen off (pocket mode)
              pendingShort = false;
              clearTimeout(pttShortTimer);
              this.os.togglePocketMode();
            } else if (pendingShort) {
              // Real R1: double press within 300ms -> Back
              pendingShort = false;
              clearTimeout(pttShortTimer);
              this.os.handlePttLong();
            } else {
              // Real R1: single press -> confirm / play-pause
              pendingShort = true;
              pttShortTimer = setTimeout(() => {
                pendingShort = false;
                this.os.handlePttShort();
              }, PTT_DOUBLE_MS);
            }
          }
        }
      } else if (activeDrag === 'screen') {
        const dx = e.clientX - dragStartX;
        if (!screenDragged && this._screenDownHit?.uv) {
          this.screenRenderer.handleTapUV(this._screenDownHit.uv.x, this._screenDownHit.uv.y);
        } else if (dx > 72) {
          // Swipe right on screen → Back
          this.os.popView();
        }
      }

      activeDrag = null;
      this.controls.enabled = true;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);

    // Mouse wheel over the 3D device → drives R1 physical scroll wheel!
    // Hold PTT + wheel = Next / Previous track (matching real R1 entry.js)
    // Hold Alt/Meta + wheel (or scroll outside device) to zoom 3D camera
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (pttIsDown) {
          e.preventDefault();
          e.stopPropagation();
          pttUsedWheel = true;
          pendingShort = false;
          clearTimeout(pttShortTimer);
          const dir = e.deltaY > 0 ? 1 : -1;
          this.r1.nudgeWheel(dir);
          const now = performance.now();
          if (now - lastSkipMs > 350) {
            lastSkipMs = now;
            if (dir > 0) {
              this.os.nextTrack();
              this.os.showToast('下一首', 900);
            } else {
              this.os.prevTrack();
              this.os.showToast('上一首', 900);
            }
          }
          return;
        }
        const hit = this._hitTest(e);
        if (hit && !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          e.stopPropagation();
          const dir = e.deltaY > 0 ? 1 : -1;
          this.r1.nudgeWheel(dir);
          this.os.handleScroll(dir);
        }
      },
      { passive: false, capture: true }
    );
  }

  update(dt, elapsedSec) {
    // Subtle floating breath when idle
    this.r1.root.position.y = Math.sin(elapsedSec * 1.4) * 0.055;

    // Smooth camera preset interpolation
    if (this._camAnim) {
      this._camAnim.t = Math.min(1, this._camAnim.t + dt * 3.2);
      const ease = 1 - Math.pow(1 - this._camAnim.t, 3);
      this.camera.position.lerpVectors(this._camAnim.startPos, this._camAnim.endPos, ease);
      this.controls.target.lerpVectors(this._camAnim.startTarget, this._camAnim.endTarget, ease);
      if (this._camAnim.t >= 1) this._camAnim = null;
    }

    this.controls.update();
    this.r1.setPocketGlow(this.os.pocketMode || this.os.powerState === 'OFF', this.os.brightness);
    this.r1.update(dt);

    // Update live 480×640 screen texture
    this.screenRenderer.render();
    this.r1.screenTexture.needsUpdate = true;

    this.renderer.render(this.scene, this.camera);
  }
}
