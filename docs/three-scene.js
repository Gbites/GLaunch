(function initGLaunchThree() {
  const THREE = window.THREE;
  if (!THREE) return;

  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const getRgb = () => window.__glaunchRgb || [227, 2, 0];
  const getAccentColor = (target) => {
    const [r, g, b] = getRgb();
    return target.setRGB(r / 255, g / 255, b / 255);
  };

  function createPixelTexture(drawFn) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext('2d');
    drawFn(ctx);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildBlockTextures() {
    const grassTop = createPixelTexture((ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = ((x * 37 + y * 17) % 11) - 5;
          ctx.fillStyle = `rgb(${56 + n},${148 + n * 2},${52 + n})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });

    const dirt = createPixelTexture((ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = ((x * 29 + y * 43) % 9) - 4;
          ctx.fillStyle = `rgb(${114 + n * 2},${80 + n * 2},${54 + n})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });

    const grassSide = createPixelTexture((ctx) => {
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

    const obsidian = createPixelTexture((ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const h = (x * 19 + y * 31) % 13;
          ctx.fillStyle = h < 2 ? '#34244a' : h < 6 ? '#1c1528' : '#120f1a';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    });

    const diamondOre = createPixelTexture((ctx) => {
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

    return { grassTop, dirt, grassSide, obsidian, diamondOre };
  }

  let textures = null;
  function getTextures() {
    if (!textures) textures = buildBlockTextures();
    return textures;
  }

  const state = {
    pointerX: 0,
    pointerY: 0,
    targetPointerX: 0,
    targetPointerY: 0,
    scrollNorm: 0,
    impulse: 0
  };

  window.addEventListener(
    'pointermove',
    (e) => {
      state.targetPointerX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      state.targetPointerY = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    },
    { passive: true }
  );

  window.addEventListener(
    'scroll',
    () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      state.scrollNorm = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    },
    { passive: true }
  );

  window.glaunchTrigger3DPulse = (strength = 1) => {
    state.impulse = Math.min(2.4, state.impulse + strength);
  };

  window.addEventListener('pointerdown', (e) => {
    if (e.button === 0) window.glaunchTrigger3DPulse(0.75);
  });

  // =========================================================================
  // SCENE A: Full-Viewport 3D Spatial World Backdrop (#bg-canvas)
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

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x09090b, 0.036);

    const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 120);
    camera.position.set(0, 1.8, 18);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
    keyLight.position.set(8, 16, 12);
    scene.add(keyLight);

    const cursorLight = new THREE.PointLight(0xe30200, 18, 34, 1.4);
    cursorLight.position.set(0, 2, 10);
    scene.add(cursorLight);

    // 3D Perspective Grid Floor + Ceiling
    const floorGrid = new THREE.GridHelper(90, 45, 0x27272a, 0x16161a);
    floorGrid.position.set(0, -8.5, -12);
    scene.add(floorGrid);

    const accentGridMat = new THREE.LineBasicMaterial({
      color: 0xe30200,
      transparent: true,
      opacity: 0.14
    });
    const farGrid = new THREE.GridHelper(90, 18, 0xe30200, 0x18181b);
    farGrid.material = accentGridMat;
    farGrid.position.set(0, 10.5, -18);
    scene.add(farGrid);

    // Instanced Floating Voxel Cubes (single GPU draw call)
    const BLOCK_COUNT = 54;
    const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
    const { obsidian } = getTextures();
    const blockMat = new THREE.MeshStandardMaterial({
      map: obsidian,
      roughness: 0.45,
      metalness: 0.35
    });
    const blocksMesh = new THREE.InstancedMesh(cubeGeo, blockMat, BLOCK_COUNT);
    scene.add(blocksMesh);

    const edgeWireMat = new THREE.LineBasicMaterial({
      color: 0xe30200,
      transparent: true,
      opacity: 0.35
    });
    const heroRing = new THREE.Mesh(
      new THREE.TorusGeometry(13.5, 0.035, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.22 })
    );
    heroRing.position.set(0, 0, -14);
    scene.add(heroRing);

    const dummy = new THREE.Object3D();
    const blocksData = Array.from({ length: BLOCK_COUNT }, (_, i) => {
      const spreadX = ((i % 9) - 4) * 4.4 + (Math.random() - 0.5) * 2.2;
      const spreadY = (Math.random() - 0.5) * 16;
      const spreadZ = -4 - Math.random() * 28;
      return {
        x: spreadX,
        y: spreadY,
        z: spreadZ,
        scale: 0.45 + (i % 4) * 0.28,
        phase: Math.random() * Math.PI * 2,
        rotSpeedX: (Math.random() - 0.5) * 0.45,
        rotSpeedY: (Math.random() - 0.5) * 0.55
      };
    });

    // Dual-Layer 3D Depth Particle Cloud
    const PARTICLE_COUNT = 420;
    const pPos = new Float32Array(PARTICLE_COUNT * 3);
    const pPhase = new Float32Array(PARTICLE_COUNT);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 44;
      pPos[i * 3 + 1] = (Math.random() - 0.5) * 26;
      pPos[i * 3 + 2] = -Math.random() * 36 + 6;
      pPhase[i] = Math.random() * Math.PI * 2;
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

    // Expanding 3D Shockwave Ring on clicks
    const shockMat = new THREE.MeshBasicMaterial({
      color: 0xe30200,
      transparent: true,
      opacity: 0,
      side: 2
    });
    const shockwave = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 48), shockMat);
    shockwave.position.set(0, 0, 2);
    scene.add(shockwave);

    const accentColor = new THREE.Color();
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', onResize, { passive: true });

    let raf = 0;
    let prevShock = 0;
    let t0 = performance.now();

    const renderFrame = (now) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      const elapsed = (now - t0) * 0.001;
      state.pointerX = THREE.MathUtils.lerp(state.pointerX, state.targetPointerX, 0.06);
      state.pointerY = THREE.MathUtils.lerp(state.pointerY, state.targetPointerY, 0.06);
      state.impulse = THREE.MathUtils.lerp(state.impulse, 0, 0.06);

      getAccentColor(accentColor);
      cursorLight.color.copy(accentColor);
      cursorLight.position.set(state.pointerX * 10, state.pointerY * 6 + 1, 8);
      accentGridMat.color.copy(accentColor);
      heroRing.material.color.copy(accentColor);
      particleMat.color.copy(accentColor);
      edgeWireMat.color.copy(accentColor);

      // Smooth 3D Scroll Flight + Mouse Parallax
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, state.pointerX * 2.2, 0.05);
      camera.position.y = THREE.MathUtils.lerp(
        camera.position.y,
        1.8 - state.scrollNorm * 4.2 + state.pointerY * 1.4,
        0.05
      );
      camera.position.z = THREE.MathUtils.lerp(camera.position.z, 18 - state.scrollNorm * 11, 0.05);
      camera.lookAt(state.pointerX * 0.8, -state.scrollNorm * 3.0 + state.pointerY * 0.6, -10);

      // Update Instanced Floating Blocks
      const speedMul = 1 + state.impulse * 1.8;
      for (let i = 0; i < BLOCK_COUNT; i++) {
        const b = blocksData[i];
        dummy.position.set(
          b.x + Math.sin(elapsed * 0.4 + b.phase) * 0.45,
          b.y + Math.cos(elapsed * 0.55 + b.phase) * 0.65,
          b.z + ((elapsed * 0.35 + i) % 4) * 0.2
        );
        dummy.rotation.set(elapsed * b.rotSpeedX * speedMul, elapsed * b.rotSpeedY * speedMul, b.phase);
        const s = b.scale * (1 + state.impulse * 0.08);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        blocksMesh.setMatrixAt(i, dummy.matrix);
      }
      blocksMesh.instanceMatrix.needsUpdate = true;

      // Grid endless scroll motion + Gyro halo
      floorGrid.position.z = -12 + ((elapsed * 1.4 + state.scrollNorm * 18) % 2);
      heroRing.rotation.x = Math.sin(elapsed * 0.35) * 0.35 + state.scrollNorm * 1.2;
      heroRing.rotation.y = elapsed * 0.22 + state.pointerX * 0.5;
      const ringScale = 1 + state.impulse * 0.14;
      heroRing.scale.set(ringScale, ringScale, ringScale);

      // Particle upward drift
      const posAttr = particleGeo.attributes.position;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        let py = posAttr.getY(i) + 0.014 * speedMul;
        if (py > 13) py = -13;
        posAttr.setY(i, py);
      }
      posAttr.needsUpdate = true;
      particles.rotation.y = elapsed * 0.03 + state.pointerX * 0.15;

      // Shockwave pulse when clicked
      if (state.impulse > 0.2 && prevShock <= 0.05) {
        prevShock = 1.0;
        shockwave.position.set(state.pointerX * 6, state.pointerY * 4, 4);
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
        t0 = performance.now();
        raf = requestAnimationFrame(renderFrame);
      }
    });

    if (prefersReduced) {
      renderFrame(performance.now());
    } else {
      raf = requestAnimationFrame(renderFrame);
    }
    window.__glaunchWebGLReady = true;
    return true;
  }

  // =========================================================================
  // SCENE B: Interactive 3D Floating Island + Voxel Hero Core (#hero-3d-canvas)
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
      const w = Math.max(280, parent?.clientWidth || 440);
      const h = Math.max(300, parent?.clientHeight || 390);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
      return { w, h };
    };
    const initDims = sizeCanvas();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initDims.w / initDims.h, 0.1, 60);
    camera.position.set(0, 2.3, 8.6);
    camera.lookAt(0, 0.45, 0);

    const amb = new THREE.AmbientLight(0xffffff, 0.72);
    scene.add(amb);

    const sun = new THREE.DirectionalLight(0xffffff, 1.35);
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

    const tex = getTextures();
    const grassMats = [
      new THREE.MeshStandardMaterial({ map: tex.grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: tex.grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: tex.grassTop, roughness: 0.75 }),
      new THREE.MeshStandardMaterial({ map: tex.dirt, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ map: tex.grassSide, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ map: tex.grassSide, roughness: 0.8 })
    ];
    const obsidianMat = new THREE.MeshStandardMaterial({
      map: tex.obsidian,
      roughness: 0.45,
      metalness: 0.35
    });
    const oreMat = new THREE.MeshStandardMaterial({
      map: tex.diamondOre,
      roughness: 0.4,
      metalness: 0.25
    });
    const accentGlowMat = new THREE.MeshStandardMaterial({
      color: 0xe30200,
      emissive: 0xe30200,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.45
    });

    // Build Explodable 3x3 Floating Island Chunks
    const blockGeo = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    const islandBlocks = [];
    const addIslandBlock = (x, y, z, mat) => {
      const m = new THREE.Mesh(blockGeo, mat);
      m.position.set(x, y, z);
      m.userData.basePos = new THREE.Vector3(x, y, z);
      m.userData.burstDir = new THREE.Vector3(x * 1.4, y * 0.9 - 0.3, z * 1.4).normalize();
      worldRoot.add(m);
      islandBlocks.push(m);
      return m;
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

    // Stylized 3D Voxel Launcher Knight on top of the Island
    const charGroup = new THREE.Group();
    charGroup.position.set(0, 0, 0);
    worldRoot.add(charGroup);

    const armorDark = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35, metalness: 0.55 });
    const armorBody = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.4, metalness: 0.45 });
    const visorMat = accentGlowMat;

    const addPart = (parent, w, h, d, mat, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.userData.basePos = new THREE.Vector3(x, y, z);
      parent.add(mesh);
      return mesh;
    };

    const legL = addPart(charGroup, 0.28, 0.72, 0.28, armorDark, -0.16, 0.36, 0);
    const legR = addPart(charGroup, 0.28, 0.72, 0.28, armorDark, 0.16, 0.36, 0);
    const torso = addPart(charGroup, 0.62, 0.78, 0.34, armorBody, 0, 1.12, 0);
    // Glowing core badge on chest
    addPart(torso, 0.24, 0.24, 0.06, visorMat, 0, 0.08, 0.18);
    const armL = addPart(charGroup, 0.24, 0.74, 0.26, armorDark, -0.46, 1.12, 0);
    const armR = addPart(charGroup, 0.24, 0.74, 0.26, armorDark, 0.46, 1.12, 0);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.82, 0);
    charGroup.add(headGroup);
    addPart(headGroup, 0.58, 0.58, 0.58, armorDark, 0, 0, 0);
    addPart(headGroup, 0.44, 0.14, 0.06, visorMat, 0, 0.02, 0.29);

    // 3D Cape synced to Accent Glow
    const capeMat = new THREE.MeshStandardMaterial({
      color: 0xe30200,
      emissive: 0xe30200,
      emissiveIntensity: 0.3,
      roughness: 0.5
    });
    const capePivot = new THREE.Group();
    capePivot.position.set(0, 1.48, -0.2);
    charGroup.add(capePivot);
    const capeMesh = addPart(capePivot, 0.56, 0.92, 0.06, capeMat, 0, -0.46, -0.03);
    capePivot.rotation.x = 0.22;

    // Dual Counter-Rotating Gyroscopic Accent Wire Rings & Orbiting Shards
    const ringMat1 = new THREE.MeshBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.6 });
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

    // Wireframe Icosphere Halo
    const haloWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.45, 0)),
      new THREE.LineBasicMaterial({ color: 0xe30200, transparent: true, opacity: 0.16 })
    );
    worldRoot.add(haloWire);

    // Interactive Drag-to-Orbit + Burst State
    let dragActive = false;
    let prevX = 0;
    let prevY = 0;
    let rotY = -0.52;
    let rotX = 0.14;
    let velY = 0;
    let velX = 0;
    let explodeAmount = 0;
    let explodeTarget = 0;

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

    const triggerBurst = () => {
      explodeTarget = explodeTarget > 0.4 ? 0 : 1;
      window.glaunchTrigger3DPulse?.(1.4);
    };
    canvas.addEventListener('dblclick', triggerBurst);
    const burstBtn = document.getElementById('burst-3d-btn');
    if (burstBtn) {
      burstBtn.addEventListener('click', () => {
        triggerBurst();
        burstBtn.textContent = explodeTarget > 0.4 ? 'Reassemble Core' : 'Explode 3D Core';
      });
    }

    const onHeroResize = () => {
      const dims = sizeCanvas();
      camera.aspect = dims.w / dims.h;
      camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', onHeroResize, { passive: true });

    const accentCol = new THREE.Color();
    let raf = 0;
    const tStart = performance.now();

    const animateHero = (now) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      const t = (now - tStart) * 0.001;

      getAccentColor(accentCol);
      accentPoint.color.copy(accentCol);
      accentGlowMat.color.copy(accentCol);
      accentGlowMat.emissive.copy(accentCol);
      capeMat.color.copy(accentCol);
      capeMat.emissive.copy(accentCol);
      ringMat1.color.copy(accentCol);
      haloWire.material.color.copy(accentCol);

      if (!dragActive) {
        rotY += 0.0055 + velY;
        rotX = THREE.MathUtils.lerp(rotX, 0.14 + state.pointerY * 0.14, 0.04) + velX * 0.2;
        velY *= 0.92;
        velX *= 0.92;
      }

      explodeAmount = THREE.MathUtils.lerp(explodeAmount, explodeTarget, 0.09);

      worldRoot.rotation.y = rotY;
      worldRoot.rotation.x = rotX;
      worldRoot.position.y = Math.sin(t * 1.6) * 0.14;

      // Explode / spring reassemble island voxels
      for (const blk of islandBlocks) {
        const bp = blk.userData.basePos;
        const dir = blk.userData.burstDir;
        blk.position.set(
          bp.x + dir.x * explodeAmount * 1.55,
          bp.y + dir.y * explodeAmount * 1.15,
          bp.z + dir.z * explodeAmount * 1.55
        );
        blk.rotation.set(explodeAmount * dir.z * 0.8, explodeAmount * dir.x * 0.8, 0);
      }

      // Character dynamic idle animation + burst float
      charGroup.position.y = explodeAmount * 0.95;
      armL.rotation.x = Math.sin(t * 2.8) * 0.25 - explodeAmount * 0.6;
      armR.rotation.x = -Math.sin(t * 2.8) * 0.25 - explodeAmount * 0.6;
      legL.rotation.x = -Math.sin(t * 2.8) * 0.16;
      legR.rotation.x = Math.sin(t * 2.8) * 0.16;
      headGroup.rotation.y = Math.sin(t * 1.3) * 0.2 + state.pointerX * 0.25;
      capePivot.rotation.x = 0.24 + Math.sin(t * 4.2) * 0.1 + explodeAmount * 0.35;
      capeMesh.scale.y = 1;

      // Counter-rotating Gyroscope Rings + Shards
      ring1.rotation.z = t * 0.85;
      ring1.rotation.x = Math.PI / 2.4 + Math.sin(t * 0.9) * 0.2;
      const ringExpand = 1 + explodeAmount * 0.38;
      ring1.scale.setScalar(ringExpand);

      ring2.rotation.z = -t * 0.6;
      ring2.rotation.y = Math.PI / 4 + t * 0.35;
      ring2.scale.setScalar(ringExpand);

      haloWire.rotation.y = -t * 0.25;
      haloWire.rotation.x = t * 0.18;
      haloWire.scale.setScalar(1 + explodeAmount * 0.3);

      for (const s of shards) {
        const a = s.userData.angle + t * 1.35;
        const r = 2.45 + explodeAmount * 1.1;
        s.position.set(Math.cos(a) * r, 0.8 + Math.sin(t * 2.4 + a) * 0.65, Math.sin(a) * r);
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

    if (prefersReduced) {
      animateHero(performance.now());
    } else {
      raf = requestAnimationFrame(animateHero);
    }
  }

  initBackgroundWorld();
  initHeroDiorama();
})();
