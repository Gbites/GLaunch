(function initGLaunch3DWorld() {
  const THREE = window.THREE;
  if (!THREE) return;

  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const getRgb = () => window.__glaunchRgb || [227, 2, 0];
  const getAccentColor = (target) => {
    const [r, g, b] = getRgb();
    return target.setRGB(r / 255, g / 255, b / 255);
  };

  // -------------------------------------------------------------------------
  // Procedural 16x16 Block Textures + 64x64 Default Pixel Skin Generator
  // -------------------------------------------------------------------------
  function createPixelCanvasTex(size, drawFn) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    drawFn(ctx);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function cropSkinFaceTexture(img, sx, sy, sw, sh, overlayCoords = null) {
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    if (overlayCoords && img.height >= 64) {
      ctx.drawImage(img, ...overlayCoords, 0, 0, sw, sh);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createDefaultSkinCanvas() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const px = (x, y, w, h, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
    };
    // Head base (#18181b hood) + face (#e4c2a3 skin, dark hair, crimson cyber visor)
    px(0, 0, 64, 64, 'rgba(0,0,0,0)');
    // Head block sides & top
    px(0, 0, 32, 16, '#1c1c22');
    px(8, 8, 8, 8, '#23232b');
    // Glowing cyber eyes + cheek shading
    px(9, 11, 2, 1, '#ef4444');
    px(13, 11, 2, 1, '#ef4444');
    px(10, 12, 4, 1, '#f87171');
    px(11, 14, 2, 1, '#3f3f46');
    // Hood trim on overlay (hat layer at +32)
    px(40, 8, 8, 2, '#27272f');
    px(40, 10, 1, 6, '#27272f');
    px(47, 10, 1, 6, '#27272f');

    // Torso (16..40 x 16..32)
    px(16, 16, 24, 16, '#18181c');
    px(20, 20, 8, 12, '#222229');
    // Chest GLaunch core stripe
    px(23, 22, 2, 2, '#ef4444');
    px(22, 24, 4, 1, '#dc2626');
    px(20, 28, 8, 1, '#3f3f46');
    // Jacket accent overlay
    px(20, 36, 8, 12, 'rgba(255,255,255,0.03)');
    px(21, 36, 1, 11, '#2d2d36');
    px(26, 36, 1, 11, '#2d2d36');

    // Arms (Right 40..56 x 16..32, Left 32..48 x 48..64)
    px(40, 16, 16, 16, '#1f1f27');
    px(44, 28, 4, 2, '#ef4444');
    px(32, 48, 16, 16, '#1f1f27');
    px(36, 60, 4, 2, '#ef4444');

    // Legs (Right 0..16 x 16..32, Left 16..32 x 48..64)
    px(0, 16, 16, 16, '#141418');
    px(4, 29, 4, 3, '#27272a');
    px(16, 48, 16, 16, '#141418');
    px(20, 61, 4, 3, '#27272a');
    return c;
  }

  let sharedTextures = null;
  function getWorldTextures() {
    if (sharedTextures) return sharedTextures;
    const grassTop = createPixelCanvasTex(16, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = ((x * 37 + y * 17) % 11) - 5;
          ctx.fillStyle = `rgb(${56 + n},${150 + n * 2},${54 + n})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });
    const dirt = createPixelCanvasTex(16, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = ((x * 29 + y * 43) % 9) - 4;
          ctx.fillStyle = `rgb(${114 + n * 2},${80 + n * 2},${54 + n})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });
    const grassSide = createPixelCanvasTex(16, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const lip = y < 3 || (y === 3 && (x * 7 + y) % 3 !== 0);
          const n = ((x * 31 + y * 13) % 9) - 4;
          ctx.fillStyle = lip
            ? `rgb(${56 + n},${152 + n * 2},${54 + n})`
            : `rgb(${114 + n * 2},${80 + n * 2},${54 + n})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });
    const obsidian = createPixelCanvasTex(16, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const h = (x * 19 + y * 31) % 13;
          ctx.fillStyle = h < 2 ? '#3b2854' : h < 6 ? '#1f172d' : '#120f1b';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });
    const diamondOre = createPixelCanvasTex(16, (ctx) => {
      ctx.fillStyle = '#52525b';
      ctx.fillRect(0, 0, 16, 16);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if ((x * 17 + y * 23) % 5 === 0) {
            ctx.fillStyle = '#3f3f46';
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
      ctx.fillStyle = '#22d3ee';
      for (const [cx, cy] of [[3, 3], [4, 4], [10, 4], [11, 5], [5, 11], [6, 11], [12, 12]]) {
        ctx.fillRect(cx, cy, 2, 2);
      }
    });
    sharedTextures = { grassTop, dirt, grassSide, obsidian, diamondOre };
    return sharedTextures;
  }

  // -------------------------------------------------------------------------
  // Articulated 3D Minecraft Character Factory (with real 64x64 UV skin mapping)
  // Box face order in Three.js: [+X(Left in MC view), -X(Right), +Y(Top), -Y(Bottom), +Z(Front), -Z(Back)]
  // -------------------------------------------------------------------------
  function buildSkinFaceSpecs(has64, aw = 4) {
    return {
      head: [
        [16, 8, 8, 8, [48, 8, 8, 8]],  // +X
        [0, 8, 8, 8, [32, 8, 8, 8]],   // -X
        [8, 0, 8, 8, [40, 0, 8, 8]],   // +Y
        [16, 0, 8, 8, [48, 0, 8, 8]],  // -Y
        [8, 8, 8, 8, [40, 8, 8, 8]],   // +Z (Front)
        [24, 8, 8, 8, [56, 8, 8, 8]]   // -Z (Back)
      ],
      torso: [
        [28, 20, 4, 12, has64 ? [28, 36, 4, 12] : null],
        [16, 20, 4, 12, has64 ? [16, 36, 4, 12] : null],
        [20, 16, 8, 4, has64 ? [20, 32, 8, 4] : null],
        [28, 16, 8, 4, has64 ? [28, 32, 8, 4] : null],
        [20, 20, 8, 12, has64 ? [20, 36, 8, 12] : null],
        [32, 20, 8, 12, has64 ? [32, 36, 8, 12] : null]
      ],
      armR: [
        [44 + aw, 20, 4, 12, has64 ? [44 + aw, 36, 4, 12] : null],
        [40, 20, 4, 12, has64 ? [40, 36, 4, 12] : null],
        [44, 16, aw, 4, has64 ? [44, 32, aw, 4] : null],
        [44 + aw, 16, aw, 4, has64 ? [44 + aw, 32, aw, 4] : null],
        [44, 20, aw, 12, has64 ? [44, 36, aw, 12] : null],
        [48 + aw, 20, aw, 12, has64 ? [48 + aw, 36, aw, 12] : null]
      ],
      armL: has64
        ? [
            [36 + aw, 52, 4, 12, [52 + aw, 52, 4, 12]],
            [32, 52, 4, 12, [48, 52, 4, 12]],
            [36, 48, aw, 4, [52, 48, aw, 4]],
            [36 + aw, 48, aw, 4, [52 + aw, 48, aw, 4]],
            [36, 52, aw, 12, [52, 52, aw, 12]],
            [40 + aw, 52, aw, 12, [56 + aw, 52, aw, 12]]
          ]
        : null,
      legR: [
        [8, 20, 4, 12, has64 ? [8, 36, 4, 12] : null],
        [0, 20, 4, 12, has64 ? [0, 36, 4, 12] : null],
        [4, 16, 4, 4, has64 ? [4, 32, 4, 4] : null],
        [8, 16, 4, 4, has64 ? [8, 32, 4, 4] : null],
        [4, 20, 4, 12, has64 ? [4, 36, 4, 12] : null],
        [12, 20, 4, 12, has64 ? [12, 36, 4, 12] : null]
      ],
      legL: has64
        ? [
            [24, 52, 4, 12, [8, 52, 4, 12]],
            [16, 52, 4, 12, [0, 52, 4, 12]],
            [20, 48, 4, 4, [4, 48, 4, 4]],
            [24, 48, 4, 4, [8, 48, 4, 4]],
            [20, 52, 4, 12, [4, 52, 4, 12]],
            [28, 52, 4, 12, [12, 52, 4, 12]]
          ]
        : null
    };
  }

  function createSkinMaterialsForPart(img, faceList) {
    return faceList.map(([sx, sy, sw, sh, overlay]) => {
      const tex = cropSkinFaceTexture(img, sx, sy, sw, sh, overlay);
      return new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.65,
        metalness: 0.08
      });
    });
  }

  function createArticulatedCharacter(unitScale = 0.068) {
    const root = new THREE.Group();
    const s = unitScale; // 1 Minecraft pixel in 3D units (character ~ 32px = 2.18 units tall)

    const placeholderMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.6 });

    const makeLimb = (w, h, d, pivotTopOffset) => {
      const pivot = new THREE.Group();
      const geo = new THREE.BoxGeometry(w * s, h * s, d * s);
      if (pivotTopOffset !== 0) {
        geo.translate(0, pivotTopOffset * s, 0);
      }
      const mesh = new THREE.Mesh(geo, placeholderMat);
      pivot.add(mesh);
      return { pivot, mesh };
    };

    const legR = makeLimb(4, 12, 4, -6);
    legR.pivot.position.set(-2 * s, 12 * s, 0);
    root.add(legR.pivot);

    const legL = makeLimb(4, 12, 4, -6);
    legL.pivot.position.set(2 * s, 12 * s, 0);
    root.add(legL.pivot);

    const torso = makeLimb(8, 12, 4, 0);
    torso.pivot.position.set(0, 18 * s, 0);
    root.add(torso.pivot);

    const armR = makeLimb(4, 12, 4, -4);
    armR.pivot.position.set(-6 * s, 22 * s, 0);
    root.add(armR.pivot);

    const armL = makeLimb(4, 12, 4, -4);
    armL.pivot.position.set(6 * s, 22 * s, 0);
    root.add(armL.pivot);

    const head = makeLimb(8, 8, 8, 4);
    head.pivot.position.set(0, 24 * s, 0);
    root.add(head.pivot);

    const capeMat = new THREE.MeshStandardMaterial({
      color: 0xe30200,
      emissive: 0xe30200,
      emissiveIntensity: 0.32,
      roughness: 0.45
    });
    const capePivot = new THREE.Group();
    capePivot.position.set(0, 23 * s, -2.3 * s);
    const capeGeo = new THREE.BoxGeometry(9.5 * s, 15 * s, 0.8 * s);
    capeGeo.translate(0, -7.5 * s, -0.4 * s);
    const capeMesh = new THREE.Mesh(capeGeo, capeMat);
    capePivot.add(capeMesh);
    capePivot.rotation.x = 0.2;
    root.add(capePivot);

    const rig = {
      root,
      head: head.pivot,
      torso: torso.pivot,
      armL: armL.pivot,
      armR: armR.pivot,
      legL: legL.pivot,
      legR: legR.pivot,
      capePivot,
      capeMat,
      parts: {
        head: head.mesh,
        torso: torso.mesh,
        armR: armR.mesh,
        armL: armL.mesh,
        legR: legR.mesh,
        legL: legL.mesh
      },
      allocatedMaterials: []
    };

    return rig;
  }

  function detectSlimSkinArmWidth(img) {
    if (img.height < 64) return 4;
    try {
      const probe = document.createElement('canvas');
      probe.width = 64;
      probe.height = 64;
      const pctx = probe.getContext('2d');
      pctx.drawImage(img, 0, 0, 64, 64);
      const a1 = pctx.getImageData(54, 20, 1, 1).data[3];
      const a2 = pctx.getImageData(55, 20, 1, 1).data[3];
      return a1 === 0 && a2 === 0 ? 3 : 4;
    } catch {
      return 4;
    }
  }

  function applySkinImageToRig(rig, img) {
    // Cleanly dispose previous dynamically carved textures/materials
    for (const mat of rig.allocatedMaterials) {
      if (mat.map) mat.map.dispose();
      mat.dispose();
    }
    rig.allocatedMaterials = [];

    const has64 = img.height >= 64;
    const armW = detectSlimSkinArmWidth(img);
    const specs = buildSkinFaceSpecs(has64, armW);

    rig.parts.armR.scale.x = armW / 4;
    rig.parts.armL.scale.x = armW / 4;

    const assign = (partMesh, spec) => {
      const mats = createSkinMaterialsForPart(img, spec);
      rig.allocatedMaterials.push(...mats);
      partMesh.material = mats;
    };

    assign(rig.parts.head, specs.head);
    assign(rig.parts.torso, specs.torso);
    assign(rig.parts.armR, specs.armR);
    assign(rig.parts.armL, specs.armL || specs.armR);
    assign(rig.parts.legR, specs.legR);
    assign(rig.parts.legL, specs.legL || specs.legR);
  }

  // -------------------------------------------------------------------------
  // Global State & Skin Loader Bus (Hero + Full-Page Walker stay synced!)
  // -------------------------------------------------------------------------
  const defaultSkinCanvas = createDefaultSkinCanvas();
  let activeSkinSource = defaultSkinCanvas;
  let activeUsername = '';
  const skinListeners = new Set();

  const pointerState = {
    pointerX: 0,
    pointerY: 0,
    targetPointerX: 0,
    targetPointerY: 0,
    scrollNorm: 0,
    scrollVelocity: 0,
    lastScrollY: window.scrollY || 0,
    impulse: 0
  };

  window.addEventListener(
    'pointermove',
    (e) => {
      pointerState.targetPointerX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      pointerState.targetPointerY = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    },
    { passive: true }
  );

  window.addEventListener(
    'scroll',
    () => {
      const curY = window.scrollY || 0;
      const dy = curY - pointerState.lastScrollY;
      pointerState.lastScrollY = curY;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      pointerState.scrollNorm = Math.min(1, Math.max(0, curY / maxScroll));
      pointerState.scrollVelocity = Math.max(-1.6, Math.min(1.6, pointerState.scrollVelocity + dy * 0.008));
    },
    { passive: true }
  );

  window.glaunchTrigger3DPulse = (strength = 1) => {
    pointerState.impulse = Math.min(2.6, pointerState.impulse + strength);
  };

  window.addEventListener('pointerdown', (e) => {
    if (e.button === 0) window.glaunchTrigger3DPulse(0.75);
  });

  function loadImageUrlCors(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        if (img.naturalWidth >= 64 && img.naturalHeight >= 32) resolve(img);
        else reject(new Error('Invalid skin image size'));
      };
      img.onerror = () => reject(new Error('Failed loading skin texture'));
      img.src = url;
    });
  }

  window.glaunchLoadUserSkin = async (rawName, customImageSrc = '') => {
    const clean = String(rawName || '').trim();
    if (!clean) return { ok: false, error: 'Enter a Minecraft username first.' };
    if (!/^[a-zA-Z0-9_]{1,16}$/.test(clean) && !customImageSrc) {
      return { ok: false, error: 'Username must be 1-16 letters, numbers, or _.' };
    }

    const candidates = customImageSrc
      ? [customImageSrc]
      : [
          `https://mc-heads.net/skin/${encodeURIComponent(clean)}`,
          `https://minotar.net/skin/${encodeURIComponent(clean)}`
        ];

    for (const url of candidates) {
      try {
        const img = await loadImageUrlCors(url);
        activeSkinSource = img;
        activeUsername = clean;
        for (const cb of skinListeners) cb(img, clean);
        window.glaunchTrigger3DPulse?.(1.6);
        return { ok: true, username: clean };
      } catch {
        // Try fallback provider
      }
    }
    return { ok: false, error: `Could not load skin for "${clean}".` };
  };

  // =========================================================================
  // SCENE A: Full-Viewport 3D World Backdrop (#bg-canvas)
  // =========================================================================
  function initBackgroundWorld() {
    const canvas = document.getElementById('bg-canvas');
    if (!canvas) return false;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance'
      });
    } catch {
      return false;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x09090b, 0.036);

    const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 120);
    camera.position.set(0, 1.8, 18);

    scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
    keyLight.position.set(8, 16, 12);
    scene.add(keyLight);

    const cursorLight = new THREE.PointLight(0xe30200, 18, 34, 1.4);
    cursorLight.position.set(0, 2, 10);
    scene.add(cursorLight);

    const floorGrid = new THREE.GridHelper(90, 45, 0x27272a, 0x16161a);
    floorGrid.position.set(0, -8.5, -12);
    scene.add(floorGrid);

    const accentGridMat = new THREE.LineBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.08 });
    const farGrid = new THREE.GridHelper(90, 18, 0xe30200, 0x18181b);
    farGrid.material = accentGridMat;
    farGrid.position.set(0, 10.5, -18);
    scene.add(farGrid);

    const BLOCK_COUNT = 54;
    const { obsidian } = getWorldTextures();
    const blocksMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ map: obsidian, roughness: 0.45, metalness: 0.35 }),
      BLOCK_COUNT
    );
    scene.add(blocksMesh);

    const heroRing = new THREE.Mesh(
      new THREE.TorusGeometry(13.5, 0.025, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.075 })
    );
    heroRing.position.set(0, 0, -14);
    scene.add(heroRing);

    const dummy = new THREE.Object3D();
    const blocksData = Array.from({ length: BLOCK_COUNT }, (_, i) => ({
      x: ((i % 9) - 4) * 4.4 + (Math.random() - 0.5) * 2.2,
      y: (Math.random() - 0.5) * 16,
      z: -4 - Math.random() * 28,
      scale: 0.45 + (i % 4) * 0.28,
      phase: Math.random() * Math.PI * 2,
      rotSpeedX: (Math.random() - 0.5) * 0.45,
      rotSpeedY: (Math.random() - 0.5) * 0.55
    }));

    const PARTICLE_COUNT = 420;
    const pPos = new Float32Array(PARTICLE_COUNT * 3);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 44;
      pPos[i * 3 + 1] = (Math.random() - 0.5) * 26;
      pPos[i * 3 + 2] = -Math.random() * 36 + 6;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
    const particleMat = new THREE.PointsMaterial({
      color: 0xe30200,
      size: 0.14,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    const shockMat = new THREE.MeshBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0, side: 2 });
    const shockwave = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 48), shockMat);
    shockwave.position.set(0, 0, 2);
    scene.add(shockwave);

    const accentColor = new THREE.Color();
    window.addEventListener(
      'resize',
      () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(w, h, false);
      },
      { passive: true }
    );

    let raf = 0;
    let prevShock = 0;
    const t0 = performance.now();

    const renderFrame = (now) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      const elapsed = (now - t0) * 0.001;
      pointerState.pointerX = THREE.MathUtils.lerp(pointerState.pointerX, pointerState.targetPointerX, 0.06);
      pointerState.pointerY = THREE.MathUtils.lerp(pointerState.pointerY, pointerState.targetPointerY, 0.06);
      pointerState.impulse = THREE.MathUtils.lerp(pointerState.impulse, 0, 0.06);
      pointerState.scrollVelocity = THREE.MathUtils.lerp(pointerState.scrollVelocity, 0, 0.07);

      getAccentColor(accentColor);
      cursorLight.color.copy(accentColor);
      cursorLight.position.set(pointerState.pointerX * 10, pointerState.pointerY * 6 + 1, 8);
      accentGridMat.color.copy(accentColor);
      heroRing.material.color.copy(accentColor);
      particleMat.color.copy(accentColor);

      camera.position.x = THREE.MathUtils.lerp(camera.position.x, pointerState.pointerX * 2.2, 0.05);
      camera.position.y = THREE.MathUtils.lerp(
        camera.position.y,
        1.8 - pointerState.scrollNorm * 4.2 + pointerState.pointerY * 1.4,
        0.05
      );
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, 18 - pointerState.scrollNorm * 11, 0.05);
      camera.lookAt(pointerState.pointerX * 0.8, -pointerState.scrollNorm * 3.0 + pointerState.pointerY * 0.6, -10);

      const speedMul = 1 + pointerState.impulse * 1.8 + Math.abs(pointerState.scrollVelocity) * 1.2;
      for (let i = 0; i < BLOCK_COUNT; i++) {
        const b = blocksData[i];
        dummy.position.set(
          b.x + Math.sin(elapsed * 0.4 + b.phase) * 0.45,
          b.y + Math.cos(elapsed * 0.55 + b.phase) * 0.65,
          b.z + ((elapsed * 0.35 + i) % 4) * 0.2
        );
        dummy.rotation.set(elapsed * b.rotSpeedX * speedMul, elapsed * b.rotSpeedY * speedMul, b.phase);
        const s = b.scale * (1 + pointerState.impulse * 0.08);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        blocksMesh.setMatrixAt(i, dummy.matrix);
      }
      blocksMesh.instanceMatrix.needsUpdate = true;

      floorGrid.position.z = -12 + ((elapsed * 1.4 + pointerState.scrollNorm * 18) % 2);
      heroRing.rotation.x = Math.sin(elapsed * 0.35) * 0.35 + pointerState.scrollNorm * 1.2;
      heroRing.rotation.y = elapsed * 0.22 + pointerState.pointerX * 0.5;
      heroRing.scale.setScalar(1 + pointerState.impulse * 0.14);

      const posAttr = particleGeo.attributes.position;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        let py = posAttr.getY(i) + 0.015 * speedMul;
        if (py > 13) py = -13;
        posAttr.setY(i, py);
      }
      posAttr.needsUpdate = true;
      particles.rotation.y = elapsed * 0.03 + pointerState.pointerX * 0.15;

      if (pointerState.impulse > 0.2 && prevShock <= 0.05) {
        prevShock = 1.0;
        shockwave.position.set(pointerState.pointerX * 6, pointerState.pointerY * 4, 4);
      }
      if (prevShock > 0.01) {
        prevShock *= 0.91;
        const sc = (1 - prevShock) * 14 + 0.5;
        shockwave.scale.set(sc, sc, 1);
        shockMat.color.copy(accentColor);
        shockMat.opacity = prevShock * 0.45;
      } else {
        shockMat.opacity = 0;
      }

      renderer.render(scene, camera);
      if (!prefersReduced) raf = requestAnimationFrame(renderFrame);
    };

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !prefersReduced && !raf) {
        raf = requestAnimationFrame(renderFrame);
      }
    });
    if (prefersReduced) renderFrame(performance.now());
    else raf = requestAnimationFrame(renderFrame);

    window.__glaunchWebGLReady = true;
    return true;
  }

  // =========================================================================
  // SCENE B: Auto-Morphing Hero 3D Stage & Character (#hero-3d-canvas)
  // =========================================================================
  function initHeroDiorama() {
    const canvas = document.getElementById('hero-3d-canvas');
    if (!canvas) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance'
      });
    } catch {
      return;
    }

    const sizeCanvas = () => {
      const parent = canvas.parentElement;
      const w = Math.max(260, parent?.clientWidth || 440);
      const h = Math.max(280, parent?.clientHeight || 340);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
      return { w, h };
    };
    const initDims = sizeCanvas();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initDims.w / initDims.h, 0.1, 60);
    camera.position.set(0, 2.5, 8.8);
    camera.lookAt(0, 0.65, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 1.3);
    sun.position.set(5, 9, 7);
    scene.add(sun);

    const accentPoint = new THREE.PointLight(0xe30200, 14, 18, 1.4);
    accentPoint.position.set(-3, 3.2, 3.5);
    scene.add(accentPoint);

    const backPoint = new THREE.PointLight(0x22d3ee, 6, 16, 1.6);
    backPoint.position.set(3.5, -1.5, -3);
    scene.add(backPoint);

    const worldRoot = new THREE.Group();
    scene.add(worldRoot);

    const tex = getWorldTextures();
    const grassMats = [
      new THREE.MeshStandardMaterial({ map: tex.grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: tex.grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: tex.grassTop, roughness: 0.75 }),
      new THREE.MeshStandardMaterial({ map: tex.dirt, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ map: tex.grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: tex.grassSide, roughness: 0.8 })
    ];
    const obsidianMat = new THREE.MeshStandardMaterial({ map: tex.obsidian, roughness: 0.45, metalness: 0.35 });
    const oreMat = new THREE.MeshStandardMaterial({ map: tex.diamondOre, roughness: 0.4, metalness: 0.25 });
    const accentGlowMat = new THREE.MeshStandardMaterial({
      color: 0xe30200,
      emissive: 0xe30200,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.45
    });

    const blockGeo = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    const islandBlocks = [];
    const addIslandBlock = (x, y, z, mat) => {
      const m = new THREE.Mesh(blockGeo, mat);
      m.position.set(x, y, z);
      m.userData.basePos = new THREE.Vector3(x, y, z);
      m.userData.burstDir = new THREE.Vector3(x * 1.4, y * 0.9 - 0.3, z * 1.4).normalize();
      m.userData.phase = x * 0.8 + z * 0.6;
      worldRoot.add(m);
      islandBlocks.push(m);
    };

    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        addIslandBlock(gx, -0.5, gz, grassMats);
        if (Math.abs(gx) + Math.abs(gz) <= 1) {
          addIslandBlock(gx, -1.5, gz, gx === 0 && gz === 0 ? obsidianMat : oreMat);
        }
      }
    }
    addIslandBlock(0, -2.5, 0, accentGlowMat);

    // Real UV-mapped Hero Minecraft Character walking/flipping atop island!
    const heroChar = createArticulatedCharacter(0.068);
    applySkinImageToRig(heroChar, activeSkinSource);
    worldRoot.add(heroChar.root);

    let popBounce = 0;
    let heroFlip = 0;
    skinListeners.add((img) => {
      applySkinImageToRig(heroChar, img);
      popBounce = 0.72;
      jumpVel = 0.16;
      heroFlip = 0;
    });

    const ringMat1 = new THREE.MeshBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.62 });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.022, 8, 72), ringMat1);
    ring1.rotation.x = Math.PI / 2.4;
    worldRoot.add(ring1);

    const ringMat2 = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.24 });
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.016, 8, 72), ringMat2);
    ring2.rotation.y = Math.PI / 4;
    ring2.rotation.x = Math.PI / 3;
    worldRoot.add(ring2);

    const crystalGeo = new THREE.OctahedronGeometry(0.24, 0);
    const shards = [0, 1, 2].map((idx) => {
      const m = new THREE.Mesh(crystalGeo, accentGlowMat);
      m.userData.angle = (idx / 3) * Math.PI * 2;
      worldRoot.add(m);
      return m;
    });

    const haloWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.45, 0)),
      new THREE.LineBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.16 })
    );
    worldRoot.add(haloWire);

    let dragActive = false;
    let prevX = 0;
    let prevY = 0;
    let rotY = -0.45;
    let rotX = 0.14;
    let velY = 0;
    let velX = 0;
    let explodeAmount = 0;
    let explodeTarget = 0;
    let jumpVel = 0;
    let jumpY = 0;

    canvas.addEventListener('pointerdown', (e) => {
      dragActive = true;
      prevX = e.clientX;
      prevY = e.clientY;
      canvas.setPointerCapture?.(e.pointerId);
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragActive) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      velY = dx * 0.012;
      velX = dy * 0.008;
      rotY += velY;
      rotX = Math.max(-0.55, Math.min(0.65, rotX + velX));
    });
    window.addEventListener('pointerup', () => {
      dragActive = false;
    });

    const triggerJump = () => {
      jumpVel = 0.24;
      heroFlip = 0.01;
      window.glaunchTrigger3DPulse?.(1.1);
    };
    const triggerBurst = () => {
      explodeTarget = explodeTarget > 0.4 ? 0 : 1;
      window.glaunchTrigger3DPulse?.(1.4);
    };
    canvas.addEventListener('dblclick', triggerBurst);

    const burstBtn = document.getElementById('burst-3d-btn');
    if (burstBtn) {
      burstBtn.addEventListener('click', () => {
        triggerBurst();
        burstBtn.textContent = explodeTarget > 0.4 ? 'Reassemble Core' : 'Explode Core';
      });
    }
    const jumpBtn = document.getElementById('jump-3d-btn');
    if (jumpBtn) jumpBtn.addEventListener('click', triggerJump);

    window.addEventListener(
      'resize',
      () => {
        const dims = sizeCanvas();
        camera.aspect = dims.w / dims.h;
        camera.updateProjectionMatrix();
      },
      { passive: true }
    );

    const BIOME_MODES = ['OVERWORLD CORE', 'PULSE MATRIX', 'ZERO-G ORBIT'];
    const biomeEl = document.getElementById('hero-biome-badge');
    let lastModeIdx = -1;
    let autoJumpTimer = 0;

    const accentCol = new THREE.Color();
    let raf = 0;
    const tStart = performance.now();

    const animateHero = (now) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      const t = (now - tStart) * 0.001;

      // Auto-cycle visual world state cleanly every 6 seconds
      const modeIdx = Math.floor(t / 6) % BIOME_MODES.length;
      if (modeIdx !== lastModeIdx) {
        lastModeIdx = modeIdx;
        if (biomeEl) biomeEl.textContent = BIOME_MODES[modeIdx];
      }

      // Autonomous occasional flip-jump
      if (t - autoJumpTimer > 7.5 && jumpY <= 0.01) {
        autoJumpTimer = t;
        jumpVel = 0.2;
        heroFlip = 0.01;
      }

      getAccentColor(accentCol);
      accentPoint.color.copy(accentCol);
      accentGlowMat.color.copy(accentCol);
      accentGlowMat.emissive.copy(accentCol);
      heroChar.capeMat.color.copy(accentCol);
      heroChar.capeMat.emissive.copy(accentCol);
      ringMat1.color.copy(accentCol);
      haloWire.material.color.copy(accentCol);

      if (!dragActive) {
        rotY += (modeIdx === 2 ? 0.0085 : 0.0045) + velY;
        rotX = THREE.MathUtils.lerp(rotX, 0.16 + Math.sin(t * 0.5) * 0.08 + pointerState.pointerY * 0.14, 0.04) + velX * 0.2;
        velY *= 0.92;
        velX *= 0.92;
      }

      explodeAmount = THREE.MathUtils.lerp(explodeAmount, explodeTarget, 0.09);
      worldRoot.rotation.y = rotY;
      worldRoot.rotation.x = rotX;
      worldRoot.position.y = Math.sin(t * 1.5) * 0.12;

      // Island animated wave / zero-G hover + explode state
      const waveAmp = modeIdx === 1 ? 0.22 : modeIdx === 2 ? 0.14 : 0.05;
      const waveFreq = modeIdx === 1 ? 3.4 : 1.9;
      for (const blk of islandBlocks) {
        const bp = blk.userData.basePos;
        const dir = blk.userData.burstDir;
        const wOff = Math.sin(t * waveFreq + blk.userData.phase) * waveAmp;
        blk.position.set(
          bp.x + dir.x * explodeAmount * 1.55,
          bp.y + wOff + dir.y * explodeAmount * 1.15,
          bp.z + dir.z * explodeAmount * 1.55
        );
        blk.rotation.set(explodeAmount * dir.z * 0.8, explodeAmount * dir.x * 0.8, 0);
      }

      // Hero Character patrols in a figure-8 atop the 3x3 island + jumps/flips
      const patrolT = t * 1.15;
      const walkX = Math.sin(patrolT) * 0.72;
      const walkZ = Math.sin(patrolT * 2) * 0.42;
      const dx = Math.cos(patrolT) * 0.72;
      const dz = Math.cos(patrolT * 2) * 0.84;

      if (jumpVel !== 0 || jumpY > 0) {
        jumpY += jumpVel;
        jumpVel -= 0.015;
        if (jumpY <= 0) {
          jumpY = 0;
          jumpVel = 0;
        }
      }
      if (heroFlip > 0) {
        heroFlip += 0.36;
        if (heroFlip >= Math.PI * 2) heroFlip = 0;
      }
      popBounce = THREE.MathUtils.lerp(popBounce, 0, 0.1);

      const flipLift = heroFlip > 0 ? Math.sin((heroFlip / (Math.PI * 2)) * Math.PI) * 1.15 : 0;
      const heroBaseScale = 1 + popBounce * 0.42;
      heroChar.root.scale.setScalar(heroBaseScale);
      heroChar.root.position.set(walkX, explodeAmount * 0.9 + jumpY + flipLift, walkZ);
      heroChar.root.rotation.y = Math.atan2(dx, dz);
      heroChar.root.rotation.x = heroFlip;

      // Stride + cape flutter
      const stride = Math.sin(t * 7.2);
      heroChar.legL.rotation.x = stride * 0.55;
      heroChar.legR.rotation.x = -stride * 0.55;
      heroChar.armL.rotation.x = -stride * 0.52;
      heroChar.armR.rotation.x = stride * 0.52;
      heroChar.head.rotation.y = Math.sin(t * 1.8) * 0.25 + pointerState.pointerX * 0.2;
      heroChar.capePivot.rotation.x = 0.28 + Math.sin(t * 5.0) * 0.14 + jumpY * 0.35;

      // Gyro rings & crystal orbits
      const ringMul = modeIdx === 2 ? 1.6 : 1.0;
      ring1.rotation.z = t * 0.85 * ringMul;
      ring1.rotation.x = Math.PI / 2.4 + Math.sin(t * 0.9) * 0.22;
      ring1.scale.setScalar(1 + explodeAmount * 0.38);

      ring2.rotation.z = -t * 0.65 * ringMul;
      ring2.rotation.y = Math.PI / 4 + t * 0.38;
      ring2.scale.setScalar(1 + explodeAmount * 0.38);

      haloWire.rotation.y = -t * 0.28 * ringMul;
      haloWire.rotation.x = t * 0.2;
      haloWire.scale.setScalar(1 + explodeAmount * 0.3);

      for (const s of shards) {
        const a = s.userData.angle + t * 1.45 * ringMul;
        const r = 2.45 + explodeAmount * 1.1;
        s.position.set(Math.cos(a) * r, 0.85 + Math.sin(t * 2.5 + a) * 0.68, Math.sin(a) * r);
        s.rotation.set(t * 1.8, t * 2.2, 0);
      }

      renderer.render(scene, camera);
      if (!prefersReduced) raf = requestAnimationFrame(animateHero);
    };

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !prefersReduced && !raf) {
        raf = requestAnimationFrame(animateHero);
      }
    });
    if (prefersReduced) animateHero(performance.now());
    else raf = requestAnimationFrame(animateHero);
  }

  // =========================================================================
  // SCENE C: Full-Page 3D Roaming & Scroll-Parkour Character (#walker-canvas)
  // =========================================================================
  function initPageWalker() {
    const canvas = document.getElementById('walker-canvas');
    if (!canvas) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance'
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const scene = new THREE.Scene();
    const camZ = 20;
    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 60);
    camera.position.set(0, 0, camZ);

    scene.add(new THREE.AmbientLight(0xffffff, 0.88));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(6, 10, 10);
    scene.add(keyLight);
    const accentLight = new THREE.PointLight(0xe30200, 12, 24, 1.5);
    scene.add(accentLight);

    const walkerGroup = new THREE.Group();
    scene.add(walkerGroup);

    const charRig = createArticulatedCharacter(0.062);
    applySkinImageToRig(charRig, activeSkinSource);
    walkerGroup.add(charRig.root);

    // Floating 3D Hover Stepping-Stone Block under walker's feet
    const { grassTop, grassSide, dirt } = getWorldTextures();
    const padMats = [
      new THREE.MeshStandardMaterial({ map: grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: grassTop, roughness: 0.75 }),
      new THREE.MeshStandardMaterial({ map: dirt, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ map: grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: grassSide, roughness: 0.8 })
    ];
    const stepBlock = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.36, 1.15), padMats);
    stepBlock.position.set(0, -0.22, 0);
    walkerGroup.add(stepBlock);

    const padHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.025, 6, 36),
      new THREE.MeshBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.55 })
    );
    padHalo.rotation.x = Math.PI / 2;
    padHalo.position.set(0, -0.05, 0);
    walkerGroup.add(padHalo);

    // Subtle trail cubes dropped while walking/scrolling
    const TRAIL_MAX = 14;
    const trailGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const trailMat = new THREE.MeshBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.7 });
    const trailCubes = Array.from({ length: TRAIL_MAX }, () => {
      const m = new THREE.Mesh(trailGeo, trailMat);
      m.visible = false;
      m.userData.life = 0;
      m.userData.vy = 0;
      scene.add(m);
      return m;
    });
    let trailIdx = 0;
    const dropSpark = (x, y) => {
      const c = trailCubes[trailIdx];
      trailIdx = (trailIdx + 1) % TRAIL_MAX;
      c.position.set(x + (Math.random() - 0.5) * 0.25, y + 0.05, (Math.random() - 0.5) * 0.25);
      c.scale.setScalar(1);
      c.visible = true;
      c.userData.life = 1;
      c.userData.vy = 0.02 + Math.random() * 0.025;
    };

    const getViewportBounds = () => {
      const halfH = Math.tan(THREE.MathUtils.degToRad(45 / 2)) * camZ;
      const halfW = halfH * (window.innerWidth / Math.max(1, window.innerHeight));
      return { halfW, halfH };
    };

    let visible = true;
    const initBounds = getViewportBounds();
    let curX = initBounds.halfW * 0.84;
    let curY = -initBounds.halfH * 0.78;
    let targetX = initBounds.halfW * 0.45;
    let targetY = -initBounds.halfH * 0.78;
    let facingYaw = -0.35;
    let hopHeight = 0;
    let hopVel = 0;
    let flipAngle = 0;
    let popBounce = 0;
    let nextWaypointAt = 0;
    let lastScrollBucket = -1;
    let isDragging = false;
    let dragPauseUntil = 0;
    let dragOffsetX = 0;
    let dragOffsetY = 0;
    const t0 = performance.now();
    walkerGroup.scale.setScalar(0.84);

    // World <-> screen coordinate helpers (perspective cam at z=20, fov=45)
    const worldToScreen = (wx, wy) => {
      const { halfW, halfH } = getViewportBounds();
      const sx = (wx / halfW + 1) / 2 * window.innerWidth;
      const sy = (-wy / halfH + 1) / 2 * window.innerHeight;
      return { sx, sy };
    };
    const screenToWorld = (sx, sy) => {
      const { halfW, halfH } = getViewportBounds();
      const wx = (sx / window.innerWidth * 2 - 1) * halfW;
      const wy = -(sy / window.innerHeight * 2 - 1) * halfH;
      return { wx, wy };
    };

    // Invisible drag handle div centered on the character's torso/head
    const dragZone = document.createElement('div');
    dragZone.id = 'walker-drag-zone';
    dragZone.title = 'Drag me anywhere!';
    document.body.appendChild(dragZone);

    const onDragMove = (e) => {
      if (!isDragging) return;
      const { wx, wy } = screenToWorld(e.clientX - dragOffsetX, e.clientY - dragOffsetY);
      const { halfW, halfH } = getViewportBounds();
      curX = THREE.MathUtils.clamp(wx, -halfW * 0.93, halfW * 0.93);
      curY = THREE.MathUtils.clamp(wy, -halfH * 0.86, halfH * 0.72);
      targetX = curX;
      targetY = curY;
      dragPauseUntil = (performance.now() - t0) * 0.001 + 4.5;
      walkerGroup.position.set(curX, curY, 0);
      accentLight.position.set(curX, curY + 2.2, 3);
      const { sx: dsx, sy: dsy } = worldToScreen(curX, curY + 0.65);
      dragZone.style.transform = `translate(${dsx}px, ${dsy}px)`;
    };

    const onDragEnd = () => {
      if (!isDragging) return;
      isDragging = false;
      dragZone.classList.remove('dragging');
      document.body.style.cursor = '';
      popBounce = 0.55;
      hopVel = 0.14;
      dragPauseUntil = (performance.now() - t0) * 0.001 + 4.5;
    };

    dragZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      isDragging = true;
      try { dragZone.setPointerCapture?.(e.pointerId); } catch {}
      dragZone.classList.add('dragging');
      document.body.style.cursor = 'grabbing';
      const { sx, sy } = worldToScreen(curX, curY);
      dragOffsetX = e.clientX - sx;
      dragOffsetY = e.clientY - sy;
      hopVel = 0.12;
    });

    dragZone.addEventListener('pointermove', onDragMove);
    dragZone.addEventListener('pointerup', onDragEnd);
    window.addEventListener('pointermove', onDragMove, true);
    window.addEventListener('pointerup', onDragEnd, true);
    window.addEventListener('pointercancel', onDragEnd, true);

    const triggerWalkerHop = (flip = true) => {
      hopVel = 0.24;
      if (flip) flipAngle = 0.01;
    };

    window.glaunchTriggerWalkerJump = () => triggerWalkerHop(true);
    window.glaunchSetWalkerVisible = (nextVis) => {
      visible = Boolean(nextVis);
      canvas.style.opacity = visible ? '1' : '0';
      dragZone.style.pointerEvents = visible ? 'auto' : 'none';
    };

    skinListeners.add((img) => {
      applySkinImageToRig(charRig, img);
      popBounce = 0.72;
      hopVel = 0.16;
      flipAngle = 0;
    });

    const walkerJumpBtn = document.getElementById('walker-jump-btn');
    if (walkerJumpBtn) walkerJumpBtn.addEventListener('click', () => triggerWalkerHop(true));
    const walkerToggleBtn = document.getElementById('walker-toggle-btn');
    if (walkerToggleBtn) {
      walkerToggleBtn.addEventListener('click', () => {
        window.glaunchSetWalkerVisible(!visible);
        walkerToggleBtn.textContent = visible ? 'Hide' : 'Show';
      });
    }

    window.addEventListener(
      'resize',
      () => {
        camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(window.innerWidth, window.innerHeight, false);
      },
      { passive: true }
    );

    const accentCol = new THREE.Color();
    let raf = 0;
    let sparkClock = 0;

    const tickWalker = (now) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      const t = (now - t0) * 0.001;
      const { halfW, halfH } = getViewportBounds();

      getAccentColor(accentCol);
      accentLight.color.copy(accentCol);
      charRig.capeMat.color.copy(accentCol);
      charRig.capeMat.emissive.copy(accentCol);
      padHalo.material.color.copy(accentCol);
      trailMat.color.copy(accentCol);

      // Skip all patrol logic while actively dragging — position is set directly
      if (isDragging) {
        walkerGroup.position.set(curX, curY, 0);
        accentLight.position.set(curX, curY + 2.2, 3);
        const { sx: dsx, sy: dsy } = worldToScreen(curX, curY + 0.65);
        dragZone.style.transform = `translate(${dsx}px, ${dsy}px)`;
        charRig.root.position.set(0, 0, 0);
        charRig.root.rotation.y = facingYaw;
        charRig.root.scale.setScalar(1 + popBounce * 0.4);
        padHalo.rotation.z = t * 1.4;
        stepBlock.rotation.y = Math.sin(t * 0.7) * 0.15;
        if (visible) renderer.render(scene, camera);
        if (!prefersReduced) raf = requestAnimationFrame(tickWalker);
        return;
      }

      // Scroll-reactive parkour hops along the safe bottom stage & outer viewport margins!
      const scrollBucket = Math.floor(pointerState.scrollNorm * 7);
      if (!isDragging && t > dragPauseUntil && scrollBucket !== lastScrollBucket && t > 0.6) {
        lastScrollBucket = scrollBucket;
        const side = scrollBucket % 2 === 0 ? 1 : -1;
        targetX = side * Math.max(2.2, halfW * 0.89);
        targetY = -halfH * (0.48 + (scrollBucket % 3) * 0.14);
        triggerWalkerHop(true);
      }

      // Periodic autonomous patrol waypoints along webpage bottom floor & outer side margins
      if (!isDragging && t > dragPauseUntil && t > nextWaypointAt) {
        nextWaypointAt = t + 3.0 + Math.random() * 2.0;
        const lane = Math.floor(Math.random() * 4);
        if (lane === 0) {
          targetX = halfW * 0.89;
          targetY = -halfH * (0.42 + Math.random() * 0.36);
        } else if (lane === 1) {
          targetX = -halfW * 0.89;
          targetY = -halfH * (0.42 + Math.random() * 0.36);
        } else {
          // Patrol freely across the open bottom stage strip
          targetX = (Math.random() * 1.68 - 0.84) * halfW;
          targetY = -halfH * 0.78;
        }
        if (Math.random() > 0.5) triggerWalkerHop(false);
      }

      targetX = THREE.MathUtils.clamp(targetX, -halfW * 0.92, halfW * 0.92);
      targetY = THREE.MathUtils.clamp(targetY, -halfH * 0.90, halfH * 0.90);

      const dx = targetX - curX;
      const dy = targetY - curY;
      const dist = Math.hypot(dx, dy);
      const isMoving = dist > 0.16;

      if (isMoving) {
        const stepSpeed = Math.min(dist, 0.065 + Math.abs(pointerState.scrollVelocity) * 0.08);
        curX += (dx / dist) * stepSpeed;
        curY += (dy / dist) * stepSpeed;
        const desiredYaw = Math.atan2(dx, 2.2);
        facingYaw = THREE.MathUtils.lerp(facingYaw, desiredYaw, 0.12);
        if (t - sparkClock > 0.12) {
          sparkClock = t;
          dropSpark(curX, curY);
        }
      } else {
        // Wave / look toward mouse cursor when parked on its stepping stone
        const lookYaw = pointerState.pointerX * 0.65;
        facingYaw = THREE.MathUtils.lerp(facingYaw, lookYaw, 0.08);
      }

      if (hopVel !== 0 || hopHeight > 0) {
        hopHeight += hopVel;
        hopVel -= 0.014;
        if (hopHeight <= 0) {
          hopHeight = 0;
          hopVel = 0;
          dropSpark(curX, curY);
        }
      }
      if (flipAngle > 0) {
        flipAngle += 0.36;
        if (flipAngle >= Math.PI * 2) flipAngle = 0;
      }
      popBounce = THREE.MathUtils.lerp(popBounce, 0, 0.1);

      const bob = isDragging ? 0 : Math.sin(t * 2.2) * 0.08;
      walkerGroup.position.set(curX, curY + bob, 0);
      accentLight.position.set(curX, curY + 2.2, 3);

      // Keep drag zone div centered on the character's torso/head screen position
      const { sx: dsx, sy: dsy } = worldToScreen(curX, curY + bob + 0.65);
      dragZone.style.transform = `translate(${dsx}px, ${dsy}px)`;

      const walkerFlipLift = flipAngle > 0 ? Math.sin((flipAngle / (Math.PI * 2)) * Math.PI) * 1.05 : 0;
      charRig.root.position.set(0, hopHeight + walkerFlipLift, 0);
      charRig.root.rotation.y = facingYaw;
      charRig.root.rotation.x = flipAngle;
      charRig.root.scale.setScalar(1 + popBounce * 0.4);

      if (isMoving) {
        const stride = Math.sin(t * 10.5);
        charRig.legL.rotation.x = stride * 0.62;
        charRig.legR.rotation.x = -stride * 0.62;
        charRig.armL.rotation.x = -stride * 0.58;
        charRig.armR.rotation.x = stride * 0.58;
        charRig.armR.rotation.z = 0.06;
      } else {
        // Friendly idle wave + breathing
        charRig.legL.rotation.x = THREE.MathUtils.lerp(charRig.legL.rotation.x, 0, 0.15);
        charRig.legR.rotation.x = THREE.MathUtils.lerp(charRig.legR.rotation.x, 0, 0.15);
        charRig.armL.rotation.x = Math.sin(t * 2) * 0.08;
        charRig.armR.rotation.x = -0.35 + Math.sin(t * 4.5) * 0.25;
        charRig.armR.rotation.z = -0.25 + Math.sin(t * 4.5) * 0.22;
      }

      charRig.head.rotation.y = pointerState.pointerX * 0.35;
      charRig.head.rotation.x = -pointerState.pointerY * 0.2;
      charRig.capePivot.rotation.x = 0.22 + (isMoving ? 0.38 : 0.08) + Math.sin(t * 6) * 0.1 + hopHeight * 0.25;

      padHalo.rotation.z = t * 1.4;
      stepBlock.rotation.y = Math.sin(t * 0.7) * 0.15;

      for (const sp of trailCubes) {
        if (!sp.visible) continue;
        sp.position.y += sp.userData.vy;
        sp.rotation.x += 0.08;
        sp.rotation.y += 0.1;
        sp.userData.life -= 0.025;
        if (sp.userData.life <= 0) {
          sp.visible = false;
        } else {
          sp.scale.setScalar(sp.userData.life);
        }
      }

      if (visible) {
        renderer.render(scene, camera);
      }
      if (!prefersReduced) raf = requestAnimationFrame(tickWalker);
    };

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !prefersReduced && !raf) {
        raf = requestAnimationFrame(tickWalker);
      }
    });
    if (prefersReduced) tickWalker(performance.now());
    else raf = requestAnimationFrame(tickWalker);
  }

  initBackgroundWorld();
  initHeroDiorama();
  initPageWalker();
})();
