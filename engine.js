(function () {
  const params = new URLSearchParams(location.search);
  const pathMatch = location.pathname.match(/\/play\/([^/]+)/);
  const slug = params.get("game") || (pathMatch && pathMatch[1]) || window.ARCADE_GAMES[0].slug;
  const game = window.ARCADE_GAMES.find((g) => g.slug === slug) || window.ARCADE_GAMES[0];
  const nextGame = window.ARCADE_GAMES[game.id % window.ARCADE_GAMES.length];

  const THEME_KEY = `arcade_theme_${game.slug}`;
  const themeId = params.get("theme") || localStorage.getItem(THEME_KEY) || game.defaultTheme || "neon";
  const activeTheme = window.ARCADE_THEMES.find((t) => t.id === themeId) || window.ARCADE_THEMES[0];
  const themeObj = { ...game, bg: activeTheme.bg, accent: activeTheme.accent, danger: activeTheme.danger, ground: activeTheme.ground, theme: activeTheme.name };

  document.title = `${game.title} — 3D Game (${activeTheme.name}) | arcade.kashifye`;
  document.getElementById("gTitle").textContent = `${game.title} · ${activeTheme.name}`;
  document.getElementById("oGenre").textContent = `${game.genre} · ${activeTheme.name}`;
  document.getElementById("oTitle").textContent = game.title;
  document.getElementById("oDesc").textContent = game.tagline || game.controls;
  const oCtrl = document.getElementById("oCtrl");
  if (oCtrl) oCtrl.textContent = `Controls: ${game.controls} · Press R to restart`;
  document.getElementById("nextBtn").href = `/play/${nextGame.slug}`;

  // Build live in-game theme switcher dots + mute toggle
  const themeBar = document.getElementById("themeBar");
  let muted = localStorage.getItem("arcade_muted") === "1";
  if (themeBar) {
    window.ARCADE_THEMES.forEach((t) => {
      const btn = document.createElement("button");
      btn.className = "th-dot" + (t.id === activeTheme.id ? " active" : "");
      btn.style.background = `linear-gradient(135deg, ${t.bg}, ${t.accent})`;
      btn.title = t.name;
      btn.onclick = () => {
        localStorage.setItem(THEME_KEY, t.id);
        location.href = `/play/${game.slug}?theme=${t.id}`;
      };
      themeBar.appendChild(btn);
    });
    const mBtn = document.createElement("button");
    mBtn.className = "mute-btn";
    mBtn.textContent = muted ? "Muted" : "SFX";
    mBtn.onclick = () => {
      muted = !muted;
      localStorage.setItem("arcade_muted", muted ? "1" : "0");
      mBtn.textContent = muted ? "Muted" : "SFX";
    };
    themeBar.appendChild(mBtn);
  }
  // Use active theme colors everywhere below
  Object.assign(game, themeObj);

  window.addEventListener("keydown", (e) => {
    if (e.key === "r" || e.key === "R") startGame();
  });

  const BEST_KEY = "arcade_best_v1";
  const allBest = JSON.parse(localStorage.getItem(BEST_KEY) || "{}");
  let best = allBest[game.slug] || 0;
  let score = 0;

  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const overlay = document.getElementById("overlay");
  const oScore = document.getElementById("oScore");
  const startBtn = document.getElementById("startBtn");

  function setScore(v) {
    score = v;
    scoreEl.textContent = score;
    if (score > best) {
      best = score;
      allBest[game.slug] = best;
      localStorage.setItem(BEST_KEY, JSON.stringify(allBest));
    }
    bestEl.textContent = `Best: ${best}`;
  }
  setScore(0);

  // --- Rich Web Audio SFX ---
  let audioCtx = null;
  function beep(freq = 440, dur = 0.09, type = "triangle", vol = 0.06, slideTo = null) {
    if (muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, audioCtx.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + dur);
      g.gain.setValueAtTime(vol, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + dur);
    } catch {}
  }

  // --- High-Craft Three.js Renderer ---
  const scene = new THREE.Scene();
  const cBg = new THREE.Color(game.bg);
  const cAccent = new THREE.Color(game.accent);
  const cDanger = new THREE.Color(game.danger);
  const cGround = new THREE.Color(game.ground);
  const cHorizon = cAccent.clone().lerp(cBg, 0.58);

  scene.background = cBg;
  scene.fog = new THREE.FogExp2(cHorizon.getHex(), 0.0175);

  const camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.1, 180);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById("stage").appendChild(renderer.domElement);

  // --- Procedural PBR Canvas Textures ---
  function makeTrackTexture(baseHex, lineHex) {
    const cv = document.createElement("canvas");
    cv.width = 512; cv.height = 512;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);
    // Subtle brushed grain
    for (let i = 0; i < 1600; i++) {
      const a = Math.random() * 0.045;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 24, 2);
    }
    // Lane grid & neon edge strips
    ctx.strokeStyle = lineHex;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 3;
    for (let x = 0; x <= 512; x += 128) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); }
    for (let y = 0; y <= 512; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke(); }
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = lineHex;
    ctx.fillRect(8, 0, 10, 512);
    ctx.fillRect(494, 0, 10, 512);
    // Center dashed stripe
    ctx.globalAlpha = 0.45;
    for (let y = 16; y < 512; y += 96) ctx.fillRect(252, y, 8, 48);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 7);
    tex.anisotropy = 4;
    return tex;
  }

  function makeMetalTexture(baseHex, accentHex) {
    const cv = document.createElement("canvas");
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, 200, 200);
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.stroke();
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    return tex;
  }

  function makeGlowTexture(hexColor) {
    const cv = document.createElement("canvas");
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.25, hexColor);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }

  const trackTex = makeTrackTexture(game.ground, game.accent);
  const blockTex = makeMetalTexture(game.accent, "#ffffff");
  const dangerTex = makeMetalTexture(game.danger, "#000000");
  const glowTexAccent = makeGlowTexture(game.accent);
  const glowTexDanger = makeGlowTexture(game.danger);

  // --- Atmospheric Gradient Sky Dome + Sun Disc + Starfield ---
  function buildSkyEnvironment() {
    const skyGeo = new THREE.SphereGeometry(120, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: cBg.clone().multiplyScalar(0.75) },
        midColor: { value: cHorizon },
        botColor: { value: cBg.clone().multiplyScalar(0.5) },
        sunDir: { value: new THREE.Vector3(0, 0.22, -1).normalize() },
        sunColor: { value: cAccent.clone().lerp(new THREE.Color(0xffffff), 0.45) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform vec3 topColor; uniform vec3 midColor; uniform vec3 botColor;
        uniform vec3 sunDir; uniform vec3 sunColor;
        varying vec3 vWorldPos;
        void main() {
          vec3 d = normalize(vWorldPos);
          float h = clamp(d.y, -1.0, 1.0);
          vec3 col = h >= 0.0 ? mix(midColor, topColor, pow(h, 0.55)) : mix(midColor, botColor, pow(-h, 0.7));
          float s = max(dot(d, sunDir), 0.0);
          col += sunColor * (pow(s, 14.0) * 0.45 + pow(s, 160.0) * 1.1);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    scene.add(sky);

    // Starfield
    const starCount = 450;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 70 + Math.random() * 40;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.random() * Math.PI * 0.48;
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph) + 6;
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.45, transparent: true, opacity: 0.72 }));
    scene.add(stars);

    // Stylized glowing horizon sun
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(11, 48),
      new THREE.MeshBasicMaterial({ color: cAccent.clone().lerp(new THREE.Color(0xffffff), 0.35), transparent: true, opacity: 0.82 })
    );
    sunDisc.position.set(0, 14, -85);
    scene.add(sunDisc);

    // Three-point dramatic lighting
    const hemi = new THREE.HemisphereLight(cAccent.clone().lerp(new THREE.Color(0xffffff), 0.5), cGround, 0.9);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(12, 22, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(cAccent, 0.95);
    rimLight.position.set(-14, 10, -18);
    scene.add(rimLight);
    const playerGlow = new THREE.PointLight(cAccent, 1.8, 16);
    playerGlow.position.set(0, 2.5, 4);
    scene.add(playerGlow);
  }

  // --- Sculpted Multi-Part Craft / Hero Models ---
  function createHeroCraft() {
    const group = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: cAccent, metalness: 0.72, roughness: 0.22, emissive: cAccent, emissiveIntensity: 0.14 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.85, roughness: 0.15 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const body = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.1, 6), hullMat);
    body.rotation.x = -Math.PI / 2;
    body.scale.set(1.0, 1.0, 0.55);
    body.castShadow = true;
    group.add(body);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), darkMat);
    canopy.scale.set(0.95, 0.65, 1.7);
    canopy.position.set(0, 0.24, -0.05);
    group.add(canopy);

    const wingGeo = new THREE.BoxGeometry(2.35, 0.08, 0.75);
    const wings = new THREE.Mesh(wingGeo, hullMat);
    wings.position.set(0, -0.04, 0.35);
    wings.castShadow = true;
    group.add(wings);

    const finL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.65), darkMat);
    finL.position.set(-1.12, 0.16, 0.42);
    const finR = finL.clone();
    finR.position.x = 1.12;
    group.add(finL, finR);

    // Dual thruster flames
    const flameGeo = new THREE.ConeGeometry(0.18, 0.9, 10);
    const flameMat = new THREE.MeshBasicMaterial({ color: cAccent.clone().lerp(new THREE.Color(0xffffff), 0.5), transparent: true, opacity: 0.88 });
    const fL = new THREE.Mesh(flameGeo, flameMat);
    fL.rotation.x = Math.PI / 2;
    fL.position.set(-0.34, 0, 1.25);
    const fR = fL.clone();
    fR.position.x = 0.34;
    group.add(fL, fR);
    group.userData.flames = [fL, fR];

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexAccent, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.55 }));
    halo.scale.set(2.8, 2.8, 1);
    halo.position.set(0, 0, 1.0);
    group.add(halo);

    return group;
  }

  function createEnergyOrb(color, glowMap, scale = 0.58) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(scale, 1),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.8 })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(scale * 1.35, 0.055, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })
    );
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.8 }));
    sp.scale.set(scale * 4.2, scale * 4.2, 1);
    g.add(core, ring, sp);
    return g;
  }

  function createObstacleMesh() {
    const g = new THREE.Group();
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 1.45, 1.3),
      new THREE.MeshStandardMaterial({ map: dangerTex, color: cDanger, emissive: cDanger, emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.55 })
    );
    m.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 1.42), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    cap.position.y = 0.74;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexDanger, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.45 }));
    glow.scale.set(3.2, 3.2, 1);
    g.add(m, cap, glow);
    return g;
  }

  // --- Parallax World Scenery (pillars, crystals, arches) ---
  function addSceneryCorridor() {
    const scenery = [];
    const pillarMat = new THREE.MeshStandardMaterial({ color: cGround.clone().multiplyScalar(0.85), roughness: 0.45, metalness: 0.65 });
    const stripMat = new THREE.MeshBasicMaterial({ color: cAccent });
    for (let i = 0; i < 18; i++) {
      const z = -i * 5.2 + 6;
      const side = i % 2 === 0 ? -1 : 1;
      const h = 4 + Math.random() * 11;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(1.6 + Math.random() * 1.4, h, 1.6 + Math.random() * 1.4), pillarMat);
      tower.position.set(side * (8.5 + Math.random() * 6), h / 2 - 1, z);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(0.16, h * 0.9, 0.16), stripMat);
      neon.position.set(-side * 0.85, 0, 0.85);
      tower.add(neon);
      scene.add(tower);
      scenery.push(tower);

      if (i % 4 === 0) {
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(7.2, 0.12, 8, 32, Math.PI),
          new THREE.MeshBasicMaterial({ color: cAccent, transparent: true, opacity: 0.35 })
        );
        arch.position.set(0, -0.2, z);
        scene.add(arch);
        scenery.push(arch);
      }
    }
    return scenery;
  }

  // --- Particle Burst System ---
  const particles = [];
  const pGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  function spawnBurst(pos, color, count = 16, power = 9) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }));
      m.position.copy(pos);
      m.userData.vel = new THREE.Vector3((Math.random() - 0.5) * power, Math.random() * power * 0.75 + 1.5, (Math.random() - 0.5) * power);
      m.userData.life = 0.45 + Math.random() * 0.35;
      scene.add(m);
      particles.push(m);
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.userData.life -= dt;
      p.userData.vel.y -= 18 * dt;
      p.position.addScaledVector(p.userData.vel, dt);
      p.rotation.x += dt * 7;
      p.rotation.y += dt * 6;
      p.material.opacity = Math.max(0, p.userData.life * 2);
      p.scale.setScalar(Math.max(0.01, p.userData.life * 1.8));
      if (p.userData.life <= 0) {
        scene.remove(p);
        particles.splice(i, 1);
      }
    }
  }

  // Input + Juice State
  const keys = {};
  let tapAction = false;
  let shake = 0;
  window.addEventListener("keydown", (e) => { keys[e.code] = true; if (e.code === "Space") tapAction = true; });
  window.addEventListener("keyup", (e) => (keys[e.code] = false));
  document.getElementById("touchBar").querySelectorAll("button").forEach((b) => {
    const k = b.dataset.k;
    b.addEventListener("pointerdown", () => { keys[k] = true; if (k === "Space") tapAction = true; });
    b.addEventListener("pointerup", () => (keys[k] = false));
    b.addEventListener("pointerleave", () => (keys[k] = false));
  });
  window.addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  let running = false;
  let cleanup = () => {};
  let updateFn = () => {};
  let attractFn = () => {};

  function clearWorld() {
    particles.length = 0;
    while (scene.children.length > 0) scene.remove(scene.children[0]);
    buildSkyEnvironment();
  }

  function gameOver(msg = "Game Over") {
    running = false;
    shake = 0.55;
    beep(180, 0.28, "sawtooth", 0.08, 60);
    document.getElementById("oTitle").textContent = msg;
    oScore.style.display = "block";
    oScore.textContent = `Score: ${score} · Best: ${best}`;
    startBtn.textContent = "Play Again";
    overlay.classList.remove("hidden");
  }

  // --- ENGINES ---
  function initRunner(isOrb = false, isRoll = false) {
    camera.position.set(0, 5.2, 10.6);
    camera.lookAt(0, 0.6, -8);

    const floorMat = new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.42, metalness: 0.55 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.5, 110), floorMat);
    floor.position.set(0, -0.5, -36);
    floor.receiveShadow = true;
    scene.add(floor);

    const scenery = addSceneryCorridor();

    const player = isRoll
      ? createEnergyOrb(cAccent, glowTexAccent, 0.62)
      : createHeroCraft();
    player.position.set(0, 0.55, 3);
    scene.add(player);

    const items = [];
    let spawnT = 0;
    let speed = 15 * game.speed;
    let tScore = 0;

    updateFn = (dt) => {
      const move = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      player.position.x = THREE.MathUtils.clamp(player.position.x + move * 10.5 * dt, -4.5, 4.5);
      player.rotation.z = THREE.MathUtils.lerp(player.rotation.z, -move * 0.42, dt * 10);
      if (player.userData.flames) {
        const flick = 0.85 + Math.random() * 0.45;
        player.userData.flames.forEach((f) => f.scale.set(1, flick, 1));
      }
      if (isRoll) player.rotation.x -= dt * 9;

      // Dynamic track UV & parallax scenery scroll
      trackTex.offset.y -= dt * speed * 0.085;
      scenery.forEach((s) => {
        s.position.z += speed * dt;
        if (s.position.z > 14) s.position.z -= 94;
      });

      // Dynamic speed FOV warp
      camera.fov = THREE.MathUtils.lerp(camera.fov, 64 + Math.min(14, (speed - 14) * 0.7), dt * 3);
      camera.updateProjectionMatrix();
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, player.position.x * 0.28, dt * 5);

      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.24, (isOrb ? 0.4 : 0.56) / game.speed);
        const good = isOrb ? Math.random() < 0.62 : Math.random() < 0.26;
        const m = good ? createEnergyOrb(cAccent, glowTexAccent, 0.55) : createObstacleMesh();
        m.position.set((Math.random() - 0.5) * 8.6, 0.55, -42);
        m.userData.good = good;
        scene.add(m);
        items.push(m);
      }

      speed = Math.min(36, speed + dt * 0.28);
      tScore += dt * (isOrb ? 0 : 1);
      if (!isOrb) setScore(Math.floor(tScore * 6) + (player.userData.bonus || 0));

      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        it.position.z += speed * dt;
        if (it.userData.good) it.rotation.y += dt * 3.5;
        if (Math.abs(it.position.z - player.position.z) < 1.0 && Math.abs(it.position.x - player.position.x) < 1.15) {
          if (it.userData.good) {
            beep(660, 0.09, "triangle", 0.07, 980);
            spawnBurst(it.position, cAccent, 18, 10);
            player.userData.bonus = (player.userData.bonus || 0) + 15;
            setScore(score + 15);
            scene.remove(it);
            items.splice(i, 1);
            continue;
          } else {
            spawnBurst(player.position, cDanger, 28, 13);
            return gameOver("Crashed!");
          }
        }
        if (it.position.z > 10) { scene.remove(it); items.splice(i, 1); }
      }
    };
  }

  function initStack() {
    camera.position.set(10, 11, 10);
    camera.lookAt(0, 1, 0);
    addSceneryCorridor();
    const matA = new THREE.MeshStandardMaterial({ map: blockTex, color: cAccent, metalness: 0.4, roughness: 0.25 });
    const matB = new THREE.MeshStandardMaterial({ map: dangerTex, color: cDanger, metalness: 0.4, roughness: 0.25 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1, 4.2), new THREE.MeshStandardMaterial({ color: cGround, metalness: 0.6, roughness: 0.35 }));
    base.receiveShadow = true; base.castShadow = true;
    scene.add(base);
    const blocks = [base];
    let level = 1, dirX = 1;
    let cur = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1, 4.2), matA);
    cur.position.set(-5.5, level, 0); cur.castShadow = true;
    scene.add(cur);

    updateFn = (dt) => {
      cur.position.x += dirX * (5.2 + level * 0.28) * game.speed * dt;
      if (Math.abs(cur.position.x) > 6.2) dirX *= -1;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, level + 8.5, dt * 3);
      camera.lookAt(0, level - 1, 0);
      if (tapAction) {
        tapAction = false;
        const prev = blocks[blocks.length - 1];
        const dx = cur.position.x - prev.position.x;
        const pw = prev.scale.x * 4.2;
        const overlap = pw - Math.abs(dx);
        if (overlap <= 0.08) return gameOver("Missed the stack!");
        cur.scale.x = overlap / 4.2;
        cur.position.x = prev.position.x + dx / 2;
        blocks.push(cur);
        shake = 0.14;
        spawnBurst(cur.position.clone().setY(level + 0.4), level % 2 ? cAccent : cDanger, 14, 7);
        beep(320 + level * 32, 0.08, "triangle", 0.06, 480 + level * 32);
        setScore(level);
        level++;
        cur = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1, 4.2), level % 2 ? matA : matB);
        cur.scale.x = overlap / 4.2;
        cur.position.set(dirX > 0 ? -5.5 : 5.5, level, 0);
        cur.castShadow = true;
        scene.add(cur);
      }
    };
  }

  function initBreaker() {
    camera.position.set(0, 14.5, 11.5);
    camera.lookAt(0, 0, -1);
    addSceneryCorridor();
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.5, 0.9), new THREE.MeshStandardMaterial({ color: cAccent, emissive: cAccent, emissiveIntensity: 0.35, metalness: 0.7, roughness: 0.2 }));
    paddle.position.set(0, 0.1, 6.2); scene.add(paddle);
    const ball = createEnergyOrb(0xffffff, glowTexAccent, 0.42);
    ball.position.set(0, 0.35, 4); scene.add(ball);
    let vx = 4.8 * game.speed, vz = -8.2 * game.speed;
    const bricks = [];
    for (let r = 0; r < 4; r++) {
      for (let c = -3; c <= 3; c++) {
        const col = r % 2 ? cAccent : cDanger;
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.65, 0.85), new THREE.MeshStandardMaterial({ map: r % 2 ? blockTex : dangerTex, color: col, emissive: col, emissiveIntensity: 0.18, metalness: 0.5, roughness: 0.28 }));
        b.position.set(c * 1.78, 0.25, -5.2 + r * 1.25); scene.add(b); bricks.push(b);
      }
    }
    updateFn = (dt) => {
      const move = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      paddle.position.x = THREE.MathUtils.clamp(paddle.position.x + move * 13 * dt, -5.5, 5.5);
      ball.position.x += vx * dt; ball.position.z += vz * dt;
      ball.rotation.y += dt * 6;
      if (Math.abs(ball.position.x) > 6.6) { vx *= -1; beep(290, 0.04); }
      if (ball.position.z < -7.5) { vz *= -1; beep(290, 0.04); }
      if (ball.position.z > 5.4 && ball.position.z < 6.6 && Math.abs(ball.position.x - paddle.position.x) < 2.1 && vz > 0) {
        vz = -Math.abs(vz); vx = (ball.position.x - paddle.position.x) * 3.4; beep(520, 0.06);
      }
      for (let i = bricks.length - 1; i >= 0; i--) {
        const b = bricks[i];
        if (Math.abs(ball.position.x - b.position.x) < 1.05 && Math.abs(ball.position.z - b.position.z) < 0.72) {
          spawnBurst(b.position, b.material.color, 18, 9);
          scene.remove(b); bricks.splice(i, 1); vz *= -1; shake = 0.12;
          beep(640, 0.07, "triangle", 0.07, 920); setScore(score + 15);
          if (!bricks.length) return gameOver("Arena Cleared!");
          break;
        }
      }
      if (ball.position.z > 8.8) gameOver("Ball lost!");
    };
  }

  function initShooter() {
    camera.position.set(0, 6.8, 13.5);
    camera.lookAt(0, 0, -10);
    const scenery = addSceneryCorridor();
    const ship = createHeroCraft();
    ship.position.set(0, 0.6, 6);
    scene.add(ship);
    const bullets = [], enemies = [];
    let fireT = 0, spawnT = 0;

    updateFn = (dt) => {
      const move = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      ship.position.x = THREE.MathUtils.clamp(ship.position.x + move * 12 * dt, -6, 6);
      ship.rotation.z = THREE.MathUtils.lerp(ship.rotation.z, -move * 0.45, dt * 10);
      scenery.forEach((s) => { s.position.z += 16 * dt; if (s.position.z > 14) s.position.z -= 94; });

      fireT -= dt;
      if (fireT <= 0) {
        fireT = 0.19;
        const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.3, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        bl.rotation.x = Math.PI / 2;
        bl.position.set(ship.position.x, 0.6, 4.8);
        scene.add(bl); bullets.push(bl);
      }
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.28, 0.72 / game.speed);
        const en = createObstacleMesh();
        en.position.set((Math.random() - 0.5) * 11.5, 0.6, -34);
        scene.add(en); enemies.push(en);
      }
      bullets.forEach((b) => (b.position.z -= 34 * dt));
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        e.position.z += 10.5 * game.speed * dt;
        e.rotation.y += dt * 2.2;
        if (Math.abs(e.position.z - ship.position.z) < 1.1 && Math.abs(e.position.x - ship.position.x) < 1.15) {
          spawnBurst(ship.position, cDanger, 28, 12);
          return gameOver("Ship destroyed!");
        }
        for (let j = bullets.length - 1; j >= 0; j--) {
          const b = bullets[j];
          if (Math.abs(b.position.z - e.position.z) < 1.2 && Math.abs(b.position.x - e.position.x) < 0.95) {
            spawnBurst(e.position, cAccent, 18, 10);
            scene.remove(e); scene.remove(b); enemies.splice(i, 1); bullets.splice(j, 1);
            shake = 0.09; beep(520, 0.06, "triangle", 0.06, 220); setScore(score + 20);
            break;
          }
        }
        if (e && e.position.z > 9) { scene.remove(e); enemies.splice(i, 1); }
      }
      for (let j = bullets.length - 1; j >= 0; j--) {
        if (bullets[j].position.z < -40) { scene.remove(bullets[j]); bullets.splice(j, 1); }
      }
    };
  }

  function initSnake() {
    camera.position.set(0, 18.5, 12.5);
    camera.lookAt(0, 0, 0);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.5, 15.4), new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.4, metalness: 0.5 }));
    floor.position.y = -0.5; scene.add(floor);
    let dir = [1, 0], snake = [{ x: 0, z: 0 }], meshes = [];
    const food = createEnergyOrb(cDanger, glowTexDanger, 0.52);
    const placeFood = () => food.position.set(Math.floor(Math.random() * 11 - 5), 0.35, Math.floor(Math.random() * 11 - 5));
    placeFood(); scene.add(food);
    let tick = 0;

    updateFn = (dt) => {
      food.rotation.y += dt * 3;
      if ((keys.ArrowLeft || keys.KeyA) && dir[0] !== 1) dir = [-1, 0];
      if ((keys.ArrowRight || keys.KeyD) && dir[0] !== -1) dir = [1, 0];
      if ((keys.ArrowUp || keys.KeyW) && dir[1] !== 1) dir = [0, -1];
      if ((keys.ArrowDown || keys.KeyS) && dir[1] !== -1) dir = [0, 1];
      tick += dt;
      if (tick < Math.max(0.08, 0.16 / game.speed)) return;
      tick = 0;
      const head = { x: snake[0].x + dir[0], z: snake[0].z + dir[1] };
      if (Math.abs(head.x) > 7 || Math.abs(head.z) > 7 || snake.some((s) => s.x === head.x && s.z === head.z)) return gameOver("Snake crashed!");
      snake.unshift(head);
      if (head.x === food.position.x && head.z === food.position.z) {
        spawnBurst(food.position, cAccent, 14, 7);
        beep(640, 0.06, "triangle", 0.06, 940); setScore(score + 10); placeFood();
      } else snake.pop();
      meshes.forEach((m) => scene.remove(m));
      meshes = snake.map((s, i) => {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(0.88, 0.72, 0.88),
          new THREE.MeshStandardMaterial({ color: i === 0 ? 0xffffff : cAccent, emissive: cAccent, emissiveIntensity: i === 0 ? 0.5 : 0.18, roughness: 0.25, metalness: 0.6 })
        );
        m.position.set(s.x, 0.3, s.z); scene.add(m); return m;
      });
    };
  }

  function initTarget() {
    camera.position.set(0, 1.8, 11.5);
    camera.lookAt(0, 1.2, 0);
    addSceneryCorridor();
    const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
    const orb = createEnergyOrb(cAccent, glowTexAccent, 0.92);
    scene.add(orb);
    let timeLeft = 30;
    const jump = () => orb.position.set((Math.random() - 0.5) * 10, (Math.random() - 0.15) * 5, (Math.random() - 0.5) * 4);
    jump();
    const onClick = (e) => {
      if (!running) return;
      ptr.x = (e.clientX / innerWidth) * 2 - 1;
      ptr.y = -(e.clientY / innerHeight) * 2 + 1;
      ray.setFromCamera(ptr, camera);
      if (ray.intersectObject(orb, true).length) {
        spawnBurst(orb.position, cAccent, 20, 10);
        beep(740, 0.07, "triangle", 0.07, 1100); shake = 0.08;
        setScore(score + 1); jump();
      }
    };
    renderer.domElement.addEventListener("pointerdown", onClick);
    cleanup = () => renderer.domElement.removeEventListener("pointerdown", onClick);
    updateFn = (dt) => {
      timeLeft -= dt;
      orb.rotation.y += dt * 2.5;
      orb.position.y += Math.sin(performance.now() * 0.004 * game.speed) * dt * 1.2;
      if (timeLeft <= 0) gameOver("Time up!");
    };
  }

  function initJumper() {
    camera.position.set(0, 6, 13.5);
    camera.lookAt(0, 2, 0);
    const ball = createEnergyOrb(cAccent, glowTexAccent, 0.58);
    ball.position.set(0, 1, 0); scene.add(ball);
    let vy = 10.5, highest = 1;
    const pads = [];
    for (let i = 0; i < 12; i++) {
      const col = i % 3 === 0 ? cDanger : cAccent;
      const p = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.35, 1.45), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.2, roughness: 0.3, metalness: 0.6 }));
      p.position.set(i === 0 ? 0 : (Math.random() - 0.5) * 8.2, i * 2.2, 0);
      scene.add(p); pads.push(p);
    }
    updateFn = (dt) => {
      const move = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      ball.position.x = THREE.MathUtils.clamp(ball.position.x + move * 9.5 * dt, -6, 6);
      ball.rotation.y += dt * 4;
      vy -= 18 * dt; ball.position.y += vy * dt;
      if (vy < 0) {
        for (const p of pads) {
          if (Math.abs(ball.position.y - p.position.y - 0.55) < 0.5 && Math.abs(ball.position.x - p.position.x) < 1.65) {
            vy = 11 * Math.min(1.3, 0.9 + game.speed * 0.12);
            spawnBurst(p.position, cAccent, 10, 6); beep(420, 0.06);
          }
        }
      }
      if (ball.position.y > highest) { highest = ball.position.y; setScore(Math.floor(highest)); }
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, highest + 3, dt * 4);
      camera.lookAt(0, highest, 0);
      pads.forEach((p) => { if (p.position.y < highest - 9) { p.position.y += 26; p.position.x = (Math.random() - 0.5) * 8.2; } });
      if (ball.position.y < highest - 8) gameOver("Fell off!");
    };
  }

  function initMemory() {
    camera.position.set(0, 5.5, 9.5);
    camera.lookAt(0, 0, 0);
    const cubes = [];
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.15, 0),
        new THREE.MeshStandardMaterial({ color: cGround, roughness: 0.2, metalness: 0.75 })
      );
      c.position.set((i - 1.5) * 2.6, 0.2, 0);
      c.userData.idx = i;
      scene.add(c); cubes.push(c);
    }
    const seq = []; let input = [], showing = false;
    const flash = (idx) => {
      const c = cubes[idx];
      c.material.color.copy(cAccent); c.material.emissive.copy(cAccent); c.material.emissiveIntensity = 0.8;
      spawnBurst(c.position, cAccent, 10, 5);
      beep(330 + idx * 120, 0.14, "triangle", 0.07);
      setTimeout(() => { c.material.color.copy(cGround); c.material.emissiveIntensity = 0; }, 290);
    };
    const nextRound = () => {
      input = []; seq.push(Math.floor(Math.random() * 4)); showing = true;
      seq.forEach((s, i) => setTimeout(() => flash(s), 470 * (i + 1)));
      setTimeout(() => (showing = false), 470 * (seq.length + 1));
    };
    const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
    const onClick = (e) => {
      if (!running || showing) return;
      ptr.x = (e.clientX / innerWidth) * 2 - 1;
      ptr.y = -(e.clientY / innerHeight) * 2 + 1;
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(cubes)[0];
      if (!hit) return;
      const idx = hit.object.userData.idx;
      flash(idx);
      if (idx !== seq[input.length]) return gameOver("Wrong sequence!");
      input.push(idx);
      if (input.length === seq.length) { setScore(seq.length); setTimeout(nextRound, 500); }
    };
    renderer.domElement.addEventListener("pointerdown", onClick);
    cleanup = () => renderer.domElement.removeEventListener("pointerdown", onClick);
    setTimeout(nextRound, 420);
    updateFn = (dt) => cubes.forEach((c) => { c.rotation.y += dt * 1.1; c.rotation.x += dt * 0.4; });
  }

  // Live animated background before Play is clicked!
  function initAttractScene() {
    clearWorld();
    const scenery = addSceneryCorridor();
    const hero = createHeroCraft();
    hero.position.set(0, 1.4, 2);
    scene.add(hero);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.5, 110), new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.42, metalness: 0.55 }));
    floor.position.set(0, -0.5, -36);
    scene.add(floor);
    camera.position.set(0, 5.2, 11);
    camera.lookAt(0, 1.2, -10);
    attractFn = (dt, t) => {
      trackTex.offset.y -= dt * 1.1;
      scenery.forEach((s) => { s.position.z += 12 * dt; if (s.position.z > 14) s.position.z -= 94; });
      hero.position.x = Math.sin(t * 0.0012) * 2.2;
      hero.rotation.z = -Math.cos(t * 0.0012) * 0.3;
      camera.position.x = Math.sin(t * 0.0005) * 2.6;
      camera.lookAt(0, 1.0, -10);
    };
  }

  function startGame() {
    cleanup();
    cleanup = () => {};
    clearWorld();
    setScore(0);
    shake = 0;
    oScore.style.display = "none";
    overlay.classList.add("hidden");
    running = true;

    const m = game.mode;
    if (m === "runner") initRunner(false, false);
    else if (m === "orb") initRunner(true, false);
    else if (m === "roll") initRunner(false, true);
    else if (m === "stack") initStack();
    else if (m === "breaker") initBreaker();
    else if (m === "shooter") initShooter();
    else if (m === "snake") initSnake();
    else if (m === "target") initTarget();
    else if (m === "jumper") initJumper();
    else initMemory();
  }

  startBtn.addEventListener("click", startGame);
  initAttractScene();

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (running) {
      updateFn(dt);
    } else {
      attractFn(dt, now);
    }
    updateParticles(dt);
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt * 2.4);
    }
    renderer.render(scene, camera);
  }
  loop(last);
})();
