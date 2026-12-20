(function () {
  "use strict";

  const LANES = [-2.8, 0, 2.8];
  const BEST_KEY = "arcade_best_v1";
  const THEME_KEY = "arcade_theme_hyper-sprint";

  const params = new URLSearchParams(location.search);
  const initialThemeId = params.get("theme") || localStorage.getItem(THEME_KEY) || "neon";
  const theme = (window.ARCADE_THEMES || []).find((t) => t.id === initialThemeId) || {
    id: "neon", name: "Neon Cyber", bg: "#090b1a", accent: "#22d3ee", danger: "#f43f5e", ground: "#1e293b",
  };

  document.documentElement.style.setProperty("--accent", theme.accent);
  document.documentElement.style.setProperty("--bg", theme.bg);
  document.title = `Hyper Sprint (${theme.name}) — 3D Runner | arcade.kashifye`;

  // --- Theme switcher + mute button ---
  const themeBar = document.getElementById("themeBar");
  let muted = localStorage.getItem("arcade_muted") === "1";
  (window.ARCADE_THEMES || []).forEach((t) => {
    const b = document.createElement("button");
    b.className = "t-dot" + (t.id === theme.id ? " active" : "");
    b.title = t.name;
    b.style.background = `linear-gradient(135deg, ${t.bg}, ${t.accent})`;
    b.onclick = () => {
      localStorage.setItem(THEME_KEY, t.id);
      location.href = `/play/hyper-sprint?theme=${t.id}`;
    };
    themeBar.appendChild(b);
  });
  const muteBtn = document.createElement("button");
  muteBtn.className = "mute";
  muteBtn.textContent = muted ? "Muted" : "SFX";
  muteBtn.onclick = () => {
    muted = !muted;
    localStorage.setItem("arcade_muted", muted ? "1" : "0");
    muteBtn.textContent = muted ? "Muted" : "SFX";
  };
  themeBar.appendChild(muteBtn);

  // --- Lightweight Web Audio SFX ---
  let audioCtx = null;
  function sfx(freq, dur = 0.08, type = "triangle", vol = 0.06, slideTo = null) {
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

  // --- Colors & Renderer ---
  const cBg = new THREE.Color(theme.bg);
  const cAccent = new THREE.Color(theme.accent);
  const cDanger = new THREE.Color(theme.danger);
  const cGround = new THREE.Color(theme.ground);
  const cHorizon = cAccent.clone().lerp(cBg, 0.56);

  const scene = new THREE.Scene();
  scene.background = cBg;
  scene.fog = new THREE.FogExp2(cHorizon.getHex(), 0.0155);

  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 200);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById("stage").appendChild(renderer.domElement);

  window.addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  // --- Procedural Track Texture (3 rail beds + sleepers + emissive strips) ---
  function makeRailTexture() {
    const cv = document.createElement("canvas");
    cv.width = 512; cv.height = 512;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = theme.ground;
    ctx.fillRect(0, 0, 512, 512);
    // Gravel grain
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.08)";
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
    }
    // Draw 3 distinct rail tracks
    [85, 256, 427].forEach((cx) => {
      // Dark ballast
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(cx - 56, 0, 112, 512);
      // Wooden/metal sleepers
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      for (let y = 0; y < 512; y += 36) ctx.fillRect(cx - 46, y, 92, 9);
      // Twin metallic rails
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.72;
      ctx.fillRect(cx - 32, 0, 5, 512);
      ctx.fillRect(cx + 27, 0, 5, 512);
      ctx.globalAlpha = 1;
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 9);
    tex.anisotropy = 4;
    return tex;
  }

  function makeGlowTexture(hex) {
    const cv = document.createElement("canvas");
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.28, hex);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }

  const railTex = makeRailTexture();
  const glowAccent = makeGlowTexture(theme.accent);
  const glowGold = makeGlowTexture("#fde047");
  const glowDanger = makeGlowTexture(theme.danger);

  // --- Sky Dome Shader + Sun + Lights ---
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: cBg.clone().multiplyScalar(0.75) },
      midColor: { value: cHorizon },
      botColor: { value: cBg.clone().multiplyScalar(0.4) },
      sunDir: { value: new THREE.Vector3(0, 0.22, -1).normalize() },
      sunCol: { value: cAccent.clone().lerp(new THREE.Color(0xffffff), 0.5) },
    },
    vertexShader: `varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 topColor,midColor,botColor,sunDir,sunCol; varying vec3 vP;
      void main(){ vec3 d=normalize(vP); float h=clamp(d.y,-1.0,1.0);
      vec3 c=h>=0.0?mix(midColor,topColor,pow(h,0.52)):mix(midColor,botColor,pow(-h,0.7));
      float s=max(dot(d,sunDir),0.0); c+=sunCol*(pow(s,14.0)*0.42+pow(s,140.0)*1.15); gl_FragColor=vec4(c,1.0); }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(140, 28, 18), skyMat));

  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(12, 48),
    new THREE.MeshBasicMaterial({ color: cAccent.clone().lerp(new THREE.Color(0xffffff), 0.4), transparent: true, opacity: 0.8 })
  );
  sunDisc.position.set(0, 16, -98);
  scene.add(sunDisc);

  scene.add(new THREE.HemisphereLight(cAccent.clone().lerp(new THREE.Color(0xffffff), 0.55), cGround, 0.95));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(12, 24, 14);
  keyLight.castShadow = true;
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(cAccent, 0.9);
  rimLight.position.set(-14, 12, -20);
  scene.add(rimLight);

  // Track floor + side curbs + scenery
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(10.8, 0.6, 150),
    new THREE.MeshStandardMaterial({ map: railTex, roughness: 0.48, metalness: 0.45 })
  );
  floor.position.set(0, -0.3, -55);
  floor.receiveShadow = true;
  scene.add(floor);

  const curbMat = new THREE.MeshStandardMaterial({ color: cGround.clone().multiplyScalar(0.8), metalness: 0.65, roughness: 0.35 });
  const curbL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 150), curbMat);
  curbL.position.set(-5.6, 0.15, -55);
  const curbR = curbL.clone(); curbR.position.x = 5.6;
  scene.add(curbL, curbR);

  const scenery = [];
  const winMat = new THREE.MeshBasicMaterial({ color: cAccent, transparent: true, opacity: 0.65 });
  for (let i = 0; i < 20; i++) {
    const z = -i * 6.5 + 8;
    const side = i % 2 === 0 ? -1 : 1;
    const h = 6 + Math.random() * 14;
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.6 + Math.random() * 1.6, h, 3.2), curbMat);
    b.position.set(side * (9.2 + Math.random() * 5), h / 2 - 0.5, z);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, h * 0.85, 0.3), winMat);
    strip.position.set(-side * 1.35, 0, 1.1);
    b.add(strip);
    scene.add(b);
    scenery.push(b);

    if (i % 5 === 0) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.14, 8, 32, Math.PI), new THREE.MeshBasicMaterial({ color: cAccent, transparent: true, opacity: 0.32 }));
      arch.position.set(0, 0, z);
      scene.add(arch);
      scenery.push(arch);
    }
  }

  // --- Articulated Runner Character ---
  function createRunner() {
    const g = new THREE.Group();
    const suit = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.5 });
    const jacket = new THREE.MeshStandardMaterial({ color: cAccent, emissive: cAccent, emissiveIntensity: 0.22, roughness: 0.3, metalness: 0.45 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
    const visor = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const body = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.86, 0.44), jacket);
    torso.position.y = 1.25; torso.castShadow = true;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.24), suit);
    pack.position.set(0, 1.28, 0.3);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), suit);
    head.position.set(0, 1.94, 0); head.castShadow = true;
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.18), visor);
    v.position.set(0, 1.95, -0.22);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.58), skin);
    band.position.set(0, 2.08, 0);
    body.add(torso, pack, head, v, band);

    const makeLimb = (x, y, w, h, mat) => {
      const p = new THREE.Group();
      p.position.set(x, y, 0);
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
      m.position.y = -h / 2; m.castShadow = true;
      p.add(m);
      return p;
    };
    const armL = makeLimb(-0.48, 1.56, 0.2, 0.68, jacket);
    const armR = makeLimb(0.48, 1.56, 0.2, 0.68, jacket);
    const legL = makeLimb(-0.2, 0.84, 0.24, 0.82, suit);
    const legR = makeLimb(0.2, 0.84, 0.24, 0.82, suit);
    body.add(armL, armR, legL, legR);
    g.add(body);

    const shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.38, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, wireframe: true, transparent: true, opacity: 0.5 })
    );
    shieldMesh.position.y = 1.1; shieldMesh.visible = false;
    g.add(shieldMesh);

    g.userData = { body, armL, armR, legL, legR, shieldMesh };
    return g;
  }

  // --- Pursuit Drone ("The Enforcer" chasing behind you) ---
  function createChaserDrone() {
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.8, roughness: 0.2 })
    );
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: cDanger }));
    eye.position.set(0, 0, -0.42);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 24), new THREE.MeshBasicMaterial({ color: cDanger }));
    ring.rotation.x = Math.PI / 2;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowDanger, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.65 }));
    sp.scale.set(2.4, 2.4, 1);
    g.add(core, eye, ring, sp);
    return g;
  }

  // --- Sculpted Obstacles: Express Train, Low Barrier, Overhead Gate ---
  function createTrain(len = 13.5, moving = false) {
    const g = new THREE.Group();
    const bodyCol = moving ? cDanger : new THREE.Color(0x1e293b);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 2.75, len),
      new THREE.MeshStandardMaterial({ color: bodyCol, metalness: 0.65, roughness: 0.28 })
    );
    body.position.y = 1.48; body.castShadow = true;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.28, len - 0.1),
      new THREE.MeshBasicMaterial({ color: moving ? 0xfef08a : cAccent })
    );
    stripe.position.y = 1.25;
    // Roof AC pods
    for (let z = -len / 3; z <= len / 3; z += len / 3) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.26, 2.2), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }));
      pod.position.set(0, 2.95, z);
      g.add(pod);
    }
    // Bright front headlights
    [-0.65, 0.65].forEach((x) => {
      const hl = new THREE.Mesh(new THREE.CircleGeometry(0.24, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      hl.position.set(x, 0.85, len / 2 + 0.02);
      g.add(hl);
    });
    // Glowing side windows
    const winGeo = new THREE.BoxGeometry(2.19, 0.55, 1.35);
    const wMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.72 });
    for (let z = -len / 2 + 2; z < len / 2 - 1.5; z += 2.3) {
      const w = new THREE.Mesh(winGeo, wMat);
      w.position.set(0, 2.02, z);
      g.add(w);
    }
    g.add(body, stripe);
    return g;
  }

  function createLowBarrier() {
    const g = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
    [-0.92, 0.92].forEach((x) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.12, 0.16), postMat);
      p.position.set(x, 0.56, 0);
      g.add(p);
    });
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.46, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 0.3, roughness: 0.35 })
    );
    beam.position.y = 0.88;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    beacon.position.set(0, 1.24, 0);
    g.add(beam, beacon);
    return g;
  }

  function createHighGate() {
    const g = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
    [-1.08, 1.08].forEach((x) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.0, 0.2), postMat);
      p.position.set(x, 1.5, 0);
      g.add(p);
    });
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 0.78, 0.32),
      new THREE.MeshStandardMaterial({ color: cDanger, emissive: cDanger, emissiveIntensity: 0.38, roughness: 0.25 })
    );
    bar.position.y = 1.65; // slide UNDER this!
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.22, 0.38), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    top.position.y = 2.98;
    g.add(bar, top);
    return g;
  }

  function createCoin() {
    const g = new THREE.Group();
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.1, 18),
      new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.45, metalness: 0.9, roughness: 0.15 })
    );
    m.rotation.z = Math.PI / 2;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowGold, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.55 }));
    sp.scale.set(1.25, 1.25, 1);
    g.add(m, sp);
    return g;
  }

  function createPowerup(kind) {
    const col = kind === "magnet" ? 0xfde047 : 0x7dd3fc;
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.48, 0),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.75, metalness: 0.8, roughness: 0.15 })
    );
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 8, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: kind === "magnet" ? glowGold : glowAccent, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.85 }));
    sp.scale.set(2.2, 2.2, 1);
    g.add(core, ring, sp);
    return g;
  }

  // --- Particle Bursts ---
  const particles = [];
  const pGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  function burst(pos, color, n = 14, power = 8) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }));
      m.position.copy(pos);
      m.userData.v = new THREE.Vector3((Math.random() - 0.5) * power, Math.random() * power * 0.7 + 1.5, (Math.random() - 0.5) * power);
      m.userData.life = 0.4 + Math.random() * 0.3;
      scene.add(m);
      particles.push(m);
    }
  }

  // --- Runner State & Objectives ---
  const runner = createRunner();
  scene.add(runner);
  const drone = createChaserDrone();
  drone.position.set(0, 2.6, 5.2);
  scene.add(drone);

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const scoreEl = document.getElementById("scoreEl");
  const distEl = document.getElementById("distEl");
  const coinEl = document.getElementById("coinEl");
  const multEl = document.getElementById("multEl");
  const bestEl = document.getElementById("bestEl");
  const missionsHud = document.getElementById("missionsHud");
  const oGoals = document.getElementById("oGoals");
  const toastEl = document.getElementById("toast");
  const overlay = document.getElementById("overlay");
  const startBtn = document.getElementById("startBtn");
  const chipMagnet = document.getElementById("chipMagnet");
  const chipShield = document.getElementById("chipShield");
  const tMagnet = document.getElementById("tMagnet");

  let best = (JSON.parse(localStorage.getItem(BEST_KEY) || "{}")["hyper-sprint"]) || 0;
  bestEl.textContent = `Best: ${best}`;

  let running = false;
  let lane = 1;
  let vy = 0, py = 0;
  let slideT = 0;
  let speed = 22;
  let distance = 0, coins = 0, score = 0, nearMisses = 0, mult = 1;
  let magnetT = 0, shield = false, chaserDist = 5.4;
  let shake = 0, runPhase = 0;
  let spawnT = 0;
  let obstacles = [], collectibles = [];
  let missions = [];

  function initMissions() {
    missions = [
      { id: "c", label: "Collect 25 coins", target: 25, val: 0, done: false },
      { id: "n", label: "Near-miss 3 hazards", target: 3, val: 0, done: false },
      { id: "d", label: "Reach 400m", target: 400, val: 0, done: false },
    ];
    oGoals.innerHTML = missions.map((m) => `<div>◎ ${m.label} <span style="color:#86efac">(+250)</span></div>`).join("");
    renderMissions();
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove("show"), 1800);
  }

  function renderMissions() {
    missionsHud.innerHTML = missions
      .map((m) => {
        const pct = Math.min(100, (m.val / m.target) * 100);
        return `<div><div class="m-item ${m.done ? "done" : ""}"><span>${m.done ? "✓" : "○"} ${m.label}</span><span>${Math.min(m.target, Math.floor(m.val))}/${m.target}</span></div><div class="m-bar"><i style="width:${pct}%"></i></div></div>`;
      })
      .join("");
  }

  function checkMission(id, val) {
    const m = missions.find((x) => x.id === id);
    if (!m || m.done) return;
    m.val = val;
    if (m.val >= m.target) {
      m.done = true;
      score += 250;
      mult = Math.min(5, mult + 1);
      sfx(660, 0.14, "triangle", 0.08, 1100);
      showToast(`Mission Clear: ${m.label} · +250 · x${mult}`);
    }
    renderMissions();
  }

  function clearDynamic() {
    while (worldGroup.children.length) worldGroup.remove(worldGroup.children[0]);
    obstacles = []; collectibles = [];
  }

  function spawnRow() {
    const baseZ = -68;
    const lanePick = Math.floor(Math.random() * 3);
    const roll = Math.random();

    if (roll < 0.38) {
      // Express train in 1 lane + coin arc in another
      const len = 12 + Math.random() * 5;
      const moving = Math.random() < 0.42;
      const tr = createTrain(len, moving);
      tr.position.set(LANES[lanePick], 0, baseZ);
      worldGroup.add(tr);
      obstacles.push({ mesh: tr, lane: lanePick, kind: "train", len, extraSpd: moving ? 10 : 0, missed: false });

      const free = (lanePick + 1 + Math.floor(Math.random() * 2)) % 3;
      for (let i = 0; i < 5; i++) {
        const c = createCoin();
        c.position.set(LANES[free], 1.15, baseZ + 6 - i * 2.4);
        worldGroup.add(c);
        collectibles.push({ mesh: c, kind: "coin" });
      }
    } else if (roll < 0.68) {
      // Low jump barrier + curved coin arc over it
      const br = createLowBarrier();
      br.position.set(LANES[lanePick], 0, baseZ);
      worldGroup.add(br);
      obstacles.push({ mesh: br, lane: lanePick, kind: "low", len: 0.9, extraSpd: 0, missed: false });
      for (let i = 0; i < 5; i++) {
        const arc = Math.sin((i / 4) * Math.PI) * 1.65;
        const c = createCoin();
        c.position.set(LANES[lanePick], 1.1 + arc, baseZ + 4.8 - i * 2.4);
        worldGroup.add(c);
        collectibles.push({ mesh: c, kind: "coin" });
      }
    } else if (roll < 0.92) {
      // High overhead gate — slide underneath!
      const gt = createHighGate();
      gt.position.set(LANES[lanePick], 0, baseZ);
      worldGroup.add(gt);
      obstacles.push({ mesh: gt, lane: lanePick, kind: "high", len: 0.9, extraSpd: 0, missed: false });
      for (let i = 0; i < 3; i++) {
        const c = createCoin();
        c.position.set(LANES[lanePick], 0.55, baseZ + 2 - i * 2.2);
        worldGroup.add(c);
        collectibles.push({ mesh: c, kind: "coin" });
      }
    } else {
      // Power-up spawn
      const pKind = Math.random() < 0.5 ? "magnet" : "shield";
      const p = createPowerup(pKind);
      p.position.set(LANES[lanePick], 1.25, baseZ);
      worldGroup.add(p);
      collectibles.push({ mesh: p, kind: pKind });
    }
  }

  // --- Controls (Keyboard + Touch Swipe) ---
  function moveLane(dir) {
    if (!running) return;
    const next = Math.max(0, Math.min(2, lane + dir));
    if (next !== lane) { lane = next; sfx(360, 0.045, "sine", 0.04); }
  }
  function doJump() {
    if (!running) return;
    if (py <= 0.02) { vy = 13.6; slideT = 0; sfx(280, 0.09, "triangle", 0.06, 560); }
  }
  function doSlide() {
    if (!running) return;
    if (py > 0.25) vy = -18;
    slideT = 0.65;
    sfx(260, 0.08, "sine", 0.05, 140);
  }

  window.addEventListener("keydown", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") moveLane(-1);
    else if (e.code === "ArrowRight" || e.code === "KeyD") moveLane(1);
    else if (e.code === "ArrowUp" || e.code === "KeyW" || e.code === "Space") doJump();
    else if (e.code === "ArrowDown" || e.code === "KeyS") doSlide();
    else if (e.code === "KeyR" && !running) startRun();
  });

  let sx = 0, sy = 0;
  window.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  window.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 28) moveLane(dx > 0 ? 1 : -1);
    else if (Math.abs(dy) > 28) dy < 0 ? doJump() : doSlide();
  }, { passive: true });

  function startRun() {
    clearDynamic();
    lane = 1; py = 0; vy = 0; slideT = 0;
    speed = 23; distance = 0; coins = 0; score = 0; nearMisses = 0; mult = 1;
    magnetT = 0; shield = false; chaserDist = 5.4; shake = 0; spawnT = 0.25;
    runner.position.set(0, 0, 0);
    runner.userData.shieldMesh.visible = false;
    initMissions();
    overlay.classList.add("hidden");
    document.getElementById("oStats").style.display = "none";
    running = true;
    sfx(440, 0.1, "triangle", 0.06, 660);
  }

  function crash() {
    if (shield) {
      shield = false;
      runner.userData.shieldMesh.visible = false;
      shake = 0.35;
      chaserDist = 3.2;
      burst(runner.position.clone().setY(1.2), 0x7dd3fc, 24, 12);
      sfx(520, 0.16, "sawtooth", 0.07, 180);
      showToast("Shield absorbed impact!");
      return;
    }
    running = false;
    shake = 0.55;
    burst(runner.position.clone().setY(1.2), cDanger, 32, 14);
    sfx(190, 0.32, "sawtooth", 0.09, 55);
    const all = JSON.parse(localStorage.getItem(BEST_KEY) || "{}");
    if (score > best) {
      best = score;
      all["hyper-sprint"] = best;
      localStorage.setItem(BEST_KEY, JSON.stringify(all));
    }
    bestEl.textContent = `Best: ${best}`;
    document.getElementById("oTitle").textContent = "Run Over";
    document.getElementById("oDesc").textContent = "The pursuit drone caught up. Beat your best or clear all 3 missions.";
    const os = document.getElementById("oStats");
    os.style.display = "block";
    os.textContent = `Score: ${Math.floor(score)} · ${Math.floor(distance)}m · ${coins} coins · Best: ${best}`;
    startBtn.textContent = "Run Again";
    overlay.classList.remove("hidden");
  }

  initMissions();
  startBtn.addEventListener("click", startRun);

  // Camera setup
  camera.position.set(0, 5.2, 9.2);
  camera.lookAt(0, 1.8, -10);

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    // Animated world scroll even on start screen
    const effSpeed = running ? speed : 12;
    railTex.offset.y -= dt * effSpeed * 0.058;
    scenery.forEach((s) => { s.position.z += effSpeed * dt; if (s.position.z > 14) s.position.z -= 130; });

    if (running) {
      speed = Math.min(44, speed + dt * 0.38);
      distance += effSpeed * dt * 0.5;
      score += effSpeed * dt * 0.5 * mult;

      // Lane smoothing & tilt
      const tx = LANES[lane];
      const dx = tx - runner.position.x;
      runner.position.x += dx * Math.min(1, dt * 15);
      runner.rotation.z = THREE.MathUtils.lerp(runner.rotation.z, -dx * 0.14, dt * 12);

      // Jump physics
      vy -= 36 * dt;
      py = Math.max(0, py + vy * dt);
      if (py === 0 && vy < 0) vy = 0;
      runner.position.y = py;

      // Slide & articulated limb animation
      slideT = Math.max(0, slideT - dt);
      const { body, armL, armR, legL, legR } = runner.userData;
      runPhase += dt * (speed * 0.55);
      if (slideT > 0) {
        body.scale.y = THREE.MathUtils.lerp(body.scale.y, 0.48, dt * 16);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.35, dt * 12);
      } else {
        body.scale.y = THREE.MathUtils.lerp(body.scale.y, 1.0, dt * 14);
        body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0.08, dt * 10);
      }
      const swing = py > 0.1 ? 0.65 : Math.sin(runPhase) * 0.95;
      armL.rotation.x = swing; armR.rotation.x = -swing;
      legL.rotation.x = -swing; legR.rotation.x = swing;

      // Pursuit drone glides behind
      chaserDist = THREE.MathUtils.lerp(chaserDist, 5.4, dt * 0.6);
      drone.position.x = THREE.MathUtils.lerp(drone.position.x, runner.position.x * 0.85, dt * 5);
      drone.position.y = 2.4 + Math.sin(now * 0.005) * 0.35;
      drone.position.z = chaserDist;

      // Power-ups HUD
      if (magnetT > 0) {
        magnetT = Math.max(0, magnetT - dt);
        chipMagnet.classList.add("show");
        tMagnet.textContent = `${magnetT.toFixed(1)}s`;
      } else chipMagnet.classList.remove("show");
      chipShield.classList.toggle("show", shield);

      // Spawner
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.68, 1.25 - (speed - 22) * 0.025);
        spawnRow();
      }

      // Update collectibles
      for (let i = collectibles.length - 1; i >= 0; i--) {
        const it = collectibles[i];
        it.mesh.position.z += speed * dt;
        it.mesh.rotation.y += dt * 3.8;
        if (it.kind === "coin" && magnetT > 0 && it.mesh.position.z > -16 && it.mesh.position.z < 3) {
          it.mesh.position.x = THREE.MathUtils.lerp(it.mesh.position.x, runner.position.x, dt * 10);
          it.mesh.position.y = THREE.MathUtils.lerp(it.mesh.position.y, py + 1.1, dt * 10);
        }
        const dist = it.mesh.position.distanceTo(runner.position.clone().setY(py + 1.1));
        if (dist < 1.35) {
          if (it.kind === "coin") {
            coins += 1; score += 10 * mult;
            sfx(820 + (coins % 6) * 45, 0.055, "triangle", 0.045);
            burst(it.mesh.position, 0xfde047, 6, 5);
            checkMission("c", coins);
          } else if (it.kind === "magnet") {
            magnetT = 8.0; sfx(520, 0.14, "triangle", 0.07, 980);
            showToast("Magnet active (8s)!");
          } else {
            shield = true; runner.userData.shieldMesh.visible = true;
            sfx(420, 0.14, "triangle", 0.07, 860);
            showToast("Shield activated!");
          }
          worldGroup.remove(it.mesh); collectibles.splice(i, 1); continue;
        }
        if (it.mesh.position.z > 10) { worldGroup.remove(it.mesh); collectibles.splice(i, 1); }
      }

      // Update obstacles & collision
      for (let i = obstacles.length - 1; i >= 0; i--) {
        const o = obstacles[i];
        o.mesh.position.z += (speed + o.extraSpd) * dt;
        const z = o.mesh.position.z;
        const halfL = o.len / 2 + 0.35;
        const sameLane = Math.abs(o.mesh.position.x - runner.position.x) < 1.15;

        if (Math.abs(z) < halfL && sameLane) {
          const hit =
            o.kind === "train" ? true :
            o.kind === "low" ? py < 0.92 :
            o.kind === "high" ? slideT <= 0 && py < 1.85 : false;
          if (hit) {
            worldGroup.remove(o.mesh); obstacles.splice(i, 1);
            crash();
            continue;
          }
        }
        // Near-miss bonus!
        if (!o.missed && z > 1.8 && Math.abs(o.mesh.position.x - runner.position.x) < 3.1) {
          o.missed = true;
          nearMisses += 1; score += 35 * mult;
          checkMission("n", nearMisses);
        }
        if (z > 20) { worldGroup.remove(o.mesh); obstacles.splice(i, 1); }
      }

      checkMission("d", distance);

      // Update HUD
      scoreEl.textContent = Math.floor(score).toLocaleString();
      distEl.textContent = `${Math.floor(distance)}m`;
      coinEl.textContent = `● ${coins}`;
      multEl.textContent = `x${mult}`;

      // Dynamic camera follow & FOV warp
      camera.fov = THREE.MathUtils.lerp(camera.fov, 62 + (speed - 22) * 0.65, dt * 3);
      camera.updateProjectionMatrix();
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, runner.position.x * 0.42, dt * 6);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, 5.2 + py * 0.35, dt * 5);
    } else {
      // Live attract pose
      runner.position.x = Math.sin(now * 0.001) * 1.4;
      runPhase += dt * 11;
      runner.userData.armL.rotation.x = Math.sin(runPhase) * 0.7;
      runner.userData.armR.rotation.x = -Math.sin(runPhase) * 0.7;
      runner.userData.legL.rotation.x = -Math.sin(runPhase) * 0.7;
      runner.userData.legR.rotation.x = Math.sin(runPhase) * 0.7;
      camera.position.x = Math.sin(now * 0.0005) * 1.8;
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.userData.life -= dt;
      p.userData.v.y -= 18 * dt;
      p.position.addScaledVector(p.userData.v, dt);
      p.material.opacity = Math.max(0, p.userData.life * 2);
      if (p.userData.life <= 0) { scene.remove(p); particles.splice(i, 1); }
    }

    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt * 2.5);
    }
    camera.lookAt(runner.position.x * 0.25, 1.8, -12);
    renderer.render(scene, camera);
  }
  loop(last);
})();
