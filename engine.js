(function () {
  const params = new URLSearchParams(location.search);
  const pathMatch = location.pathname.match(/\/play\/([^/]+)/);
  const slug = params.get("game") || (pathMatch && pathMatch[1]) || window.ARCADE_GAMES[0].slug;
  const game = window.ARCADE_GAMES.find((g) => g.slug === slug) || window.ARCADE_GAMES[0];
  const nextGame = window.ARCADE_GAMES[game.id % window.ARCADE_GAMES.length];

  document.title = `${game.title} — Free 3D Game | arcade.kashifye`;
  document.getElementById("gTitle").textContent = `#${String(game.id).padStart(3, "0")} ${game.title}`;
  document.getElementById("oGenre").textContent = `${game.genre} · ${game.theme}`;
  document.getElementById("oTitle").textContent = game.title;
  document.getElementById("oDesc").textContent = game.controls;
  document.getElementById("nextBtn").href = `/play/${nextGame.slug}`;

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

  // Subtle Web Audio SFX
  let audioCtx = null;
  function beep(freq = 440, dur = 0.08, type = "sine", vol = 0.05) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.value = vol;
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + dur);
    } catch {}
  }

  // Three.js Scene
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(game.bg);
  scene.fog = new THREE.Fog(game.bg, 14, 52);

  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.getElementById("stage").appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xffffff, game.ground, 0.85);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffffff, 1.0);
  dir.position.set(8, 16, 10);
  scene.add(dir);

  const cAccent = new THREE.Color(game.accent);
  const cDanger = new THREE.Color(game.danger);
  const cGround = new THREE.Color(game.ground);

  const keys = {};
  let tapAction = false;
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (e.code === "Space") tapAction = true;
  });
  window.addEventListener("keyup", (e) => (keys[e.code] = false));
  document.getElementById("touchBar").querySelectorAll("button").forEach((b) => {
    const k = b.dataset.k;
    b.addEventListener("pointerdown", () => {
      keys[k] = true;
      if (k === "Space") tapAction = true;
    });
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

  function gameOver(msg = "Game Over") {
    running = false;
    beep(160, 0.22, "sawtooth", 0.06);
    document.getElementById("oTitle").textContent = msg;
    oScore.style.display = "block";
    oScore.textContent = `Score: ${score} · Best: ${best}`;
    startBtn.textContent = "Play Again";
    overlay.classList.remove("hidden");
  }

  function clearWorld() {
    while (scene.children.length > 2) scene.remove(scene.children[2]);
  }

  function makeBox(w, h, d, color, emissive = 0x000000) {
    return new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color, emissive, roughness: 0.35, metalness: 0.2 })
    );
  }

  // --- ENGINES ---
  function initRunner(isOrb = false, isRoll = false) {
    camera.position.set(0, 5.2, 10.5);
    camera.lookAt(0, 0.5, -6);

    const floor = makeBox(11, 0.4, 90, cGround);
    floor.position.set(0, -0.5, -28);
    scene.add(floor);

    const player = isRoll
      ? new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 20), new THREE.MeshStandardMaterial({ color: cAccent, emissive: cAccent, emissiveIntensity: 0.25 }))
      : makeBox(1.1, 1.1, 1.1, cAccent, cAccent.clone().multiplyScalar(0.25));
    player.position.set(0, 0.35, 3);
    scene.add(player);

    const items = [];
    let spawnT = 0;
    let speed = 13 * game.speed;
    let tScore = 0;

    updateFn = (dt) => {
      const move = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      player.position.x = THREE.MathUtils.clamp(player.position.x + move * 9.5 * dt, -4.4, 4.4);
      if (isRoll) player.rotation.x -= dt * 8;
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.28, (isOrb ? 0.42 : 0.62) / game.speed);
        const laneX = (Math.random() - 0.5) * 8.4;
        const good = isOrb ? Math.random() < 0.6 : Math.random() < 0.22;
        const m = good
          ? new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshStandardMaterial({ color: cAccent, emissive: cAccent, emissiveIntensity: 0.45 }))
          : makeBox(1.25, 1.25, 1.25, cDanger, cDanger.clone().multiplyScalar(0.2));
        m.position.set(laneX, 0.45, -36);
        m.userData.good = good;
        scene.add(m);
        items.push(m);
      }

      speed = Math.min(34, speed + dt * 0.22);
      tScore += dt * (isOrb ? 0 : 1);
      if (!isOrb) setScore(Math.floor(tScore * 5) + Math.floor((player.userData.bonus || 0)));

      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        it.position.z += speed * dt;
        if (it.userData.good) it.rotation.y += dt * 3;
        if (Math.abs(it.position.z - player.position.z) < 0.95 && Math.abs(it.position.x - player.position.x) < 1.05) {
          if (it.userData.good) {
            beep(660, 0.07);
            player.userData.bonus = (player.userData.bonus || 0) + 10;
            setScore(score + 10);
            scene.remove(it);
            items.splice(i, 1);
            continue;
          } else {
            return gameOver("Crashed!");
          }
        }
        if (it.position.z > 9) {
          scene.remove(it);
          items.splice(i, 1);
        }
      }
    };
  }

  function initStack() {
    camera.position.set(9, 10, 9);
    camera.lookAt(0, 1, 0);
    const blocks = [];
    const base = makeBox(4, 1, 4, cGround);
    scene.add(base);
    blocks.push(base);

    let level = 1;
    let dirX = 1;
    let cur = makeBox(4, 1, 4, cAccent);
    cur.position.set(-5, level, 0);
    scene.add(cur);

    updateFn = (dt) => {
      const sp = (4.8 + level * 0.25) * game.speed;
      cur.position.x += dirX * sp * dt;
      if (Math.abs(cur.position.x) > 6) dirX *= -1;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, level + 8, dt * 3);
      camera.lookAt(0, level - 1, 0);

      if (tapAction) {
        tapAction = false;
        const prev = blocks[blocks.length - 1];
        const dx = cur.position.x - prev.position.x;
        const pw = prev.scale.x * 4;
        const overlap = pw - Math.abs(dx);
        if (overlap <= 0.08) return gameOver("Missed the stack!");
        cur.scale.x = overlap / 4;
        cur.position.x = prev.position.x + dx / 2;
        blocks.push(cur);
        beep(320 + level * 30, 0.06);
        setScore(level);
        level++;
        const nextW = overlap;
        cur = makeBox(4, 1, 4, level % 2 ? cAccent : cDanger);
        cur.scale.x = nextW / 4;
        cur.position.set(dirX > 0 ? -5 : 5, level, 0);
        scene.add(cur);
      }
    };
  }

  function initBreaker() {
    camera.position.set(0, 14, 11);
    camera.lookAt(0, 0, -1);
    const paddle = makeBox(3.4, 0.5, 0.9, cAccent);
    paddle.position.set(0, 0, 6);
    scene.add(paddle);

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: cAccent, emissiveIntensity: 0.35 }));
    ball.position.set(0, 0.3, 4);
    scene.add(ball);
    let vx = 4.5 * game.speed, vz = -7.5 * game.speed;

    const bricks = [];
    for (let r = 0; r < 4; r++) {
      for (let c = -3; c <= 3; c++) {
        const b = makeBox(1.5, 0.6, 0.85, r % 2 ? cAccent : cDanger);
        b.position.set(c * 1.75, 0.2, -5 + r * 1.2);
        scene.add(b);
        bricks.push(b);
      }
    }

    updateFn = (dt) => {
      const move = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      paddle.position.x = THREE.MathUtils.clamp(paddle.position.x + move * 12 * dt, -5.5, 5.5);
      ball.position.x += vx * dt;
      ball.position.z += vz * dt;
      if (Math.abs(ball.position.x) > 6.5) { vx *= -1; beep(280, 0.04); }
      if (ball.position.z < -7.5) { vz *= -1; beep(280, 0.04); }
      if (ball.position.z > 5.3 && ball.position.z < 6.5 && Math.abs(ball.position.x - paddle.position.x) < 2.0 && vz > 0) {
        vz = -Math.abs(vz);
        vx = (ball.position.x - paddle.position.x) * 3.2;
        beep(480, 0.05);
      }
      for (let i = bricks.length - 1; i >= 0; i--) {
        const b = bricks[i];
        if (Math.abs(ball.position.x - b.position.x) < 1.0 && Math.abs(ball.position.z - b.position.z) < 0.7) {
          scene.remove(b); bricks.splice(i, 1); vz *= -1;
          beep(600, 0.06); setScore(score + 10);
          if (!bricks.length) return gameOver("Arena Cleared!");
          break;
        }
      }
      if (ball.position.z > 8.5) gameOver("Ball lost!");
    };
  }

  function initShooter() {
    camera.position.set(0, 7, 13);
    camera.lookAt(0, 0, -8);
    const ship = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 4), new THREE.MeshStandardMaterial({ color: cAccent, emissive: cAccent, emissiveIntensity: 0.3 }));
    ship.rotation.x = -Math.PI / 2;
    ship.position.set(0, 0.5, 6);
    scene.add(ship);

    const bullets = [], enemies = [];
    let fireT = 0, spawnT = 0;

    updateFn = (dt) => {
      const move = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      ship.position.x = THREE.MathUtils.clamp(ship.position.x + move * 11 * dt, -6, 6);
      fireT -= dt;
      if (fireT <= 0) {
        fireT = 0.22;
        const bl = makeBox(0.18, 0.18, 0.9, 0xffffff, cAccent);
        bl.position.set(ship.position.x, 0.5, 5);
        scene.add(bl); bullets.push(bl);
      }
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.32, 0.8 / game.speed);
        const en = makeBox(1.2, 1.2, 1.2, cDanger);
        en.position.set((Math.random() - 0.5) * 11, 0.5, -28);
        scene.add(en); enemies.push(en);
      }
      bullets.forEach((b) => (b.position.z -= 28 * dt));
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        e.position.z += 9.5 * game.speed * dt;
        e.rotation.y += dt * 2;
        if (Math.abs(e.position.z - ship.position.z) < 1 && Math.abs(e.position.x - ship.position.x) < 1.1) return gameOver("Ship destroyed!");
        for (let j = bullets.length - 1; j >= 0; j--) {
          const b = bullets[j];
          if (Math.abs(b.position.z - e.position.z) < 1.1 && Math.abs(b.position.x - e.position.x) < 0.9) {
            scene.remove(e); scene.remove(b); enemies.splice(i, 1); bullets.splice(j, 1);
            beep(520, 0.05); setScore(score + 15);
            break;
          }
        }
        if (e && e.position.z > 9) { scene.remove(e); enemies.splice(i, 1); }
      }
      for (let j = bullets.length - 1; j >= 0; j--) {
        if (bullets[j].position.z < -34) { scene.remove(bullets[j]); bullets.splice(j, 1); }
      }
    };
  }

  function initSnake() {
    camera.position.set(0, 18, 12);
    camera.lookAt(0, 0, 0);
    const floor = makeBox(15, 0.4, 15, cGround);
    floor.position.y = -0.5;
    scene.add(floor);
    let dir = [1, 0], snake = [{ x: 0, z: 0 }], meshes = [];
    const food = makeBox(0.9, 0.9, 0.9, cDanger, cDanger.clone().multiplyScalar(0.3));
    const placeFood = () => food.position.set(Math.floor(Math.random() * 11 - 5), 0.3, Math.floor(Math.random() * 11 - 5));
    placeFood(); scene.add(food);
    let tick = 0;

    updateFn = (dt) => {
      if ((keys.ArrowLeft || keys.KeyA) && dir[0] !== 1) dir = [-1, 0];
      if ((keys.ArrowRight || keys.KeyD) && dir[0] !== -1) dir = [1, 0];
      if ((keys.ArrowUp || keys.KeyW) && dir[1] !== 1) dir = [0, -1];
      if ((keys.ArrowDown || keys.KeyS) && dir[1] !== -1) dir = [0, 1];
      tick += dt;
      if (tick < Math.max(0.08, 0.17 / game.speed)) return;
      tick = 0;
      const head = { x: snake[0].x + dir[0], z: snake[0].z + dir[1] };
      if (Math.abs(head.x) > 7 || Math.abs(head.z) > 7 || snake.some((s) => s.x === head.x && s.z === head.z)) return gameOver("Snake crashed!");
      snake.unshift(head);
      if (head.x === food.position.x && head.z === food.position.z) {
        beep(640, 0.06); setScore(score + 10); placeFood();
      } else snake.pop();
      meshes.forEach((m) => scene.remove(m));
      meshes = snake.map((s) => { const m = makeBox(0.9, 0.9, 0.9, cAccent); m.position.set(s.x, 0.3, s.z); scene.add(m); return m; });
    };
  }

  function initTarget() {
    camera.position.set(0, 1.5, 11);
    camera.lookAt(0, 1, 0);
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.9, 20, 20), new THREE.MeshStandardMaterial({ color: cAccent, emissive: cAccent, emissiveIntensity: 0.45 }));
    scene.add(orb);
    let timeLeft = 30;
    const jump = () => orb.position.set((Math.random() - 0.5) * 10, (Math.random() - 0.3) * 5, (Math.random() - 0.5) * 4);
    jump();

    const onClick = (e) => {
      if (!running) return;
      ptr.x = (e.clientX / innerWidth) * 2 - 1;
      ptr.y = -(e.clientY / innerHeight) * 2 + 1;
      ray.setFromCamera(ptr, camera);
      if (ray.intersectObject(orb).length) {
        beep(720, 0.06); setScore(score + 1); jump();
      }
    };
    renderer.domElement.addEventListener("pointerdown", onClick);
    cleanup = () => renderer.domElement.removeEventListener("pointerdown", onClick);

    updateFn = (dt) => {
      timeLeft -= dt;
      orb.rotation.y += dt * 2;
      orb.position.y += Math.sin(performance.now() * 0.004 * game.speed) * dt;
      if (timeLeft <= 0) gameOver("Time up!");
    };
  }

  function initJumper() {
    camera.position.set(0, 6, 13);
    camera.lookAt(0, 2, 0);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 16), new THREE.MeshStandardMaterial({ color: cAccent, emissive: cAccent, emissiveIntensity: 0.3 }));
    ball.position.set(0, 1, 0);
    scene.add(ball);
    let vy = 10, highest = 1;
    const pads = [];
    for (let i = 0; i < 12; i++) {
      const p = makeBox(2.6, 0.35, 1.4, i % 3 === 0 ? cDanger : cGround);
      p.position.set(i === 0 ? 0 : (Math.random() - 0.5) * 8, i * 2.2, 0);
      scene.add(p); pads.push(p);
    }
    updateFn = (dt) => {
      const move = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      ball.position.x = THREE.MathUtils.clamp(ball.position.x + move * 9 * dt, -6, 6);
      vy -= 18 * dt;
      ball.position.y += vy * dt;
      if (vy < 0) {
        for (const p of pads) {
          if (Math.abs(ball.position.y - p.position.y - 0.55) < 0.45 && Math.abs(ball.position.x - p.position.x) < 1.6) {
            vy = 10.5 * Math.min(1.3, 0.9 + game.speed * 0.12);
            beep(420, 0.05);
          }
        }
      }
      if (ball.position.y > highest) { highest = ball.position.y; setScore(Math.floor(highest)); }
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, highest + 3, dt * 4);
      camera.lookAt(0, highest, 0);
      pads.forEach((p) => { if (p.position.y < highest - 9) { p.position.y += 26; p.position.x = (Math.random() - 0.5) * 8; } });
      if (ball.position.y < highest - 8) gameOver("Fell off!");
    };
  }

  function initMemory() {
    camera.position.set(0, 5.5, 9);
    camera.lookAt(0, 0, 0);
    const cubes = [];
    for (let i = 0; i < 4; i++) {
      const c = makeBox(1.8, 1.8, 1.8, cGround);
      c.position.set((i - 1.5) * 2.5, 0, 0);
      c.userData.idx = i;
      scene.add(c); cubes.push(c);
    }
    const seq = [];
    let input = [], showing = false;
    const flash = (idx) => {
      const c = cubes[idx];
      c.material.color.copy(cAccent); c.material.emissive.copy(cAccent); c.material.emissiveIntensity = 0.5;
      beep(330 + idx * 110, 0.14);
      setTimeout(() => { c.material.color.copy(cGround); c.material.emissiveIntensity = 0; }, 280);
    };
    const nextRound = () => {
      input = []; seq.push(Math.floor(Math.random() * 4)); showing = true;
      seq.forEach((s, i) => setTimeout(() => flash(s), 450 * (i + 1)));
      setTimeout(() => (showing = false), 450 * (seq.length + 1));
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
    setTimeout(nextRound, 400);
    updateFn = () => cubes.forEach((c) => (c.rotation.y += 0.008));
  }

  function startGame() {
    cleanup();
    cleanup = () => {};
    clearWorld();
    setScore(0);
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

  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (running) updateFn(dt);
    renderer.render(scene, camera);
  }
  loop(last);
})();
