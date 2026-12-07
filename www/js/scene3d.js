function BotchaScene(canvas, onPick, opts) {
  opts = opts || {};
  var T = window.THREE;
  var CY = 0x3df5ff, MG = 0xff2e88;
  var SIGS = [
    { t: "office chai machine makes 3 flavours: hot water, warm water, sadness", ai: false },
    { t: "my mom's chai at 5pm can fix anything except my bank balance", ai: false },
    { t: "A warm cup of chai is more than just a beverage — it's a moment of comfort and connection.", ai: true },
    { t: "chai is not a drink it's a reason to take a break", ai: false }
  ];
  var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x05080f, 1);
  var scene = new T.Scene();
  scene.fog = new T.Fog(0x05080f, 12, 34);
  var camera = new T.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0, 11);

  scene.add(new T.AmbientLight(0x6fa8b8, 0.55));
  var lc = new T.PointLight(CY, 2.2, 30); lc.position.set(-4, 3, 6); scene.add(lc);
  var lm = new T.PointLight(MG, 1.6, 30); lm.position.set(5, -2, 5); scene.add(lm);

  // glow sprite texture
  function glowTex(rgb) {
    var c = document.createElement("canvas"); c.width = c.height = 128;
    var x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(" + rgb + ",1)"); g.addColorStop(0.25, "rgba(" + rgb + ",.45)"); g.addColorStop(1, "rgba(" + rgb + ",0)");
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }
  var gCy = glowTex("61,245,255"), gMg = glowTex("255,46,136");
  function glow(tex, s, o) {
    var m = new T.SpriteMaterial({ map: tex, transparent: true, opacity: o, depthWrite: false, blending: T.AdditiveBlending });
    var sp = new T.Sprite(m); sp.scale.set(s, s, 1); return sp;
  }

  // ---- floor grid that scrolls toward the camera
  var gridMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uC: { value: new T.Color(CY) } },
    vertexShader: "varying vec2 vU; void main(){ vU = (modelMatrix*vec4(position,1.)).xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "uniform float uT; uniform vec3 uC; varying vec2 vU; void main(){ vec2 p = vU; p.y += uT; vec2 g = abs(fract(p*0.5-0.5)-0.5)/fwidth(p*0.5); float l = 1.0-min(min(g.x,g.y),1.0); float fade = smoothstep(-34.0,-6.0,vU.y)*(1.0-smoothstep(4.0,10.0,vU.y)); gl_FragColor = vec4(uC, l*0.38*fade); }",
    extensions: { derivatives: true }
  });
  var floor = new T.Mesh(new T.PlaneGeometry(90, 60), gridMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -3.4, -14); scene.add(floor);

  // ---- particles
  var pg = new T.BufferGeometry(), N = 420, pos = new Float32Array(N * 3);
  for (var i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 34; pos[i * 3 + 1] = (Math.random() - 0.5) * 20; pos[i * 3 + 2] = -Math.random() * 26 + 4; }
  pg.setAttribute("position", new T.BufferAttribute(pos, 3));
  var dots = new T.Points(pg, new T.PointsMaterial({ color: 0xa5fbff, size: 0.045, transparent: true, opacity: 0.7, depthWrite: false }));
  scene.add(dots);

  // ---- the stage group (robot + cards), moved per layout
  var stage = new T.Group(); scene.add(stage);
  var bot = new T.Group(); stage.add(bot);

  function rrect(w, h, r) {
    var s = new T.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
  }
  var headGeo = new T.ExtrudeGeometry(rrect(2.0, 1.75, 0.5), { depth: 0.9, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.14, bevelSegments: 6, curveSegments: 14 });
  headGeo.center();
  var head = new T.Mesh(headGeo, new T.MeshStandardMaterial({ color: 0x0f2633, metalness: 0.55, roughness: 0.32, emissive: 0x06202a, emissiveIntensity: 0.6 }));
  bot.add(head);
  var rim = new T.Mesh(headGeo, new T.MeshBasicMaterial({ color: CY, side: T.BackSide, transparent: true, opacity: 0.9 }));
  rim.scale.setScalar(1.045); bot.add(rim);
  // face screen
  var face = new T.Mesh(new T.ShapeGeometry(rrect(1.62, 1.2, 0.34), 12), new T.MeshBasicMaterial({ color: 0x041018 }));
  face.position.z = 0.64; bot.add(face);
  var eyeMat = new T.MeshBasicMaterial({ color: MG });
  [-0.38, 0.38].forEach(function (ex) {
    [1, -1].forEach(function (d) {
      var b = new T.Mesh(new T.BoxGeometry(0.42, 0.09, 0.05), eyeMat);
      b.position.set(ex, 0.14, 0.67); b.rotation.z = d * Math.PI / 4; bot.add(b);
    });
    var eg = glow(gMg, 0.9, 0.55); eg.position.set(ex, 0.14, 0.72); bot.add(eg);
  });
  var mouth = new T.Mesh(new T.BoxGeometry(0.42, 0.08, 0.05), new T.MeshBasicMaterial({ color: CY, transparent: true, opacity: 0.8 }));
  mouth.position.set(0, -0.3, 0.67); bot.add(mouth);
  var ant = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 0.5, 10), new T.MeshStandardMaterial({ color: CY, emissive: CY, emissiveIntensity: 0.6 }));
  ant.position.set(0, 1.25, 0); bot.add(ant);
  var bulb = new T.Mesh(new T.SphereGeometry(0.14, 20, 16), new T.MeshBasicMaterial({ color: MG }));
  bulb.position.set(0, 1.55, 0); bot.add(bulb);
  var bg = glow(gMg, 1.3, 0.8); bg.position.copy(bulb.position); bot.add(bg);
  var headGlow = glow(gCy, 6.5, 0.22); headGlow.position.z = -0.6; bot.add(headGlow);

  // targeting brackets + reticle ring
  var brk = new T.Group(); stage.add(brk);
  var bm = new T.MeshBasicMaterial({ color: CY });
  [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(function (c) {
    var g = new T.Group();
    var a = new T.Mesh(new T.BoxGeometry(0.62, 0.08, 0.08), bm); a.position.x = -c[0] * 0.27;
    var b = new T.Mesh(new T.BoxGeometry(0.08, 0.62, 0.08), bm); b.position.y = -c[1] * 0.27;
    g.add(a); g.add(b); g.position.set(c[0] * 1.75, c[1] * 1.75, 0.2); brk.add(g);
  });
  var ring = new T.Mesh(new T.TorusGeometry(2.55, 0.018, 8, 140), new T.MeshBasicMaterial({ color: CY, transparent: true, opacity: 0.45 }));
  stage.add(ring);
  var ring2 = new T.Mesh(new T.TorusGeometry(2.85, 0.01, 6, 140, Math.PI * 1.3), new T.MeshBasicMaterial({ color: MG, transparent: true, opacity: 0.55 }));
  stage.add(ring2);

  // ---- signal cards with canvas textures
  function wrap(x, text, maxW) {
    var words = text.split(" "), lines = [], cur = "";
    words.forEach(function (w) { var t = cur ? cur + " " + w : w; if (x.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur); return lines;
  }
  function drawCard(c, i, state) {
    var x = c.getContext("2d"), W = c.width, H = c.height, s = SIGS[i];
    x.clearRect(0, 0, W, H);
    var bot = state === "bot", hum = state === "human", sel = state === "hover";
    x.fillStyle = bot ? "rgba(52,10,32,.94)" : "rgba(10,22,32,.92)";
    x.beginPath(); x.moveTo(0, 0); x.lineTo(W, 0); x.lineTo(W, H - 40); x.lineTo(W - 40, H); x.lineTo(0, H); x.closePath(); x.fill();
    x.lineWidth = bot || sel ? 10 : 4; x.strokeStyle = bot || sel ? "#ff2e88" : "rgba(61,245,255,.45)"; x.stroke();
    x.font = "700 30px 'Chakra Petch', sans-serif"; x.fillStyle = bot ? "#ff2e88" : "#3df5ff"; x.fillText("SIG-0" + (i + 1), 44, 66);
    x.font = "600 50px 'Manrope', sans-serif"; x.fillStyle = bot ? "#ffd6e8" : "#eefcff";
    var lines = wrap(x, s.t, W - 88);
    lines.slice(0, 3).forEach(function (l, k) { x.fillText(l, 44, 140 + k * 62); });
    if (bot || hum) {
      var tag = bot ? "SYNTHETIC · AI" : "HUMAN";
      x.font = "700 28px 'Chakra Petch', sans-serif"; var tw = x.measureText(tag).width + 28;
      x.fillStyle = bot ? "#ff2e88" : "#3df5ff"; x.fillRect(44, H - 74, tw, 44);
      x.fillStyle = bot ? "#ffffff" : "#05080f"; x.fillText(tag, 58, H - 42);
    }
  }
  var cards = SIGS.map(function (s, i) {
    var c = document.createElement("canvas"); c.width = 1024; c.height = 400;
    drawCard(c, i, "idle");
    var tex = new T.CanvasTexture(c); tex.anisotropy = 4;
    if ("colorSpace" in tex) tex.colorSpace = "srgb"; else tex.encoding = T.sRGBEncoding;
    var m = new T.Mesh(new T.PlaneGeometry(3.0, 1.17), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.userData = { i: i, c: c, tex: tex, state: "idle", base: new T.Vector3(), rot: 0, hover: 0 };
    stage.add(m); return m;
  });
  renderer.outputEncoding = T.sRGBEncoding;

  var revealed = -1, hovered = -1, flash = 0;
  function setState(m, st) { if (m.userData.state === st) return; m.userData.state = st; drawCard(m.userData.c, m.userData.i, st); m.userData.tex.needsUpdate = true; }
  function reveal(i) {
    if (i < 0) { revealed = -1; cards.forEach(function (m) { setState(m, "idle"); }); return; }
    revealed = i; flash = 1;
    cards.forEach(function (m, k) { setState(m, SIGS[k].ai ? "bot" : "human"); });
  }

  // ---- layout
  var mobile = false, w = 1, h = 1;
  function layout() {
    w = canvas.clientWidth || window.innerWidth; h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    mobile = w / h < 0.9;
    if (mobile) {
      camera.position.z = 15.5;
      stage.position.set(0, 0, 0); stage.scale.setScalar(0.85);
      cards.forEach(function (m) { m.visible = false; });
      bot.position.set(0, 1.35, 0); brk.position.copy(bot.position); ring.position.copy(bot.position); ring2.position.copy(bot.position);
      bot.scale.setScalar(1);
    } else {
      camera.position.z = 11.5;
      var half = Math.tan(20 * Math.PI / 180) * 11.5 * camera.aspect;
      var k0 = Math.min(0.8, half / 8.6);
      stage.position.set(half * 0.57, 0.2, 0); stage.scale.setScalar(k0);
      var Q = [[-1.68, -0.95, 0.2, 0.06], [1.68, -0.95, 0.2, -0.06], [-1.68, -2.32, 0.4, 0.08], [1.68, -2.32, 0.4, -0.08]];
      cards.forEach(function (m, k) { m.visible = true; m.userData.base.set(Q[k][0], Q[k][1], Q[k][2]); m.userData.rot = Q[k][3]; });
      bot.position.set(0, 1.75, 0); brk.position.copy(bot.position); ring.position.copy(bot.position); ring2.position.copy(bot.position);
      bot.scale.setScalar(1);
    }
  }
  layout();

  // ---- pointer
  var mouse = new T.Vector2(), aim = new T.Vector2(), ray = new T.Raycaster(), has = false;
  function hit(e) {
    var r = canvas.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    var hits = ray.intersectObjects(cards, false);
    return hits.length ? hits[0].object.userData.i : -1;
  }
  function onMove(e) {
    has = true;
    var r = canvas.getBoundingClientRect();
    aim.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    if (e.target && e.target.closest && e.target.closest("a,button,input,label")) { hovered = -1; return; }
    hovered = hit(e);
    canvas.style.cursor = hovered >= 0 && revealed < 0 ? "crosshair" : "";
  }
  function onClick(e) {
    if (e.target && e.target.closest && e.target.closest("a,button,input,label")) return;
    var i = hit(e); if (i >= 0 && revealed < 0 && onPick) onPick(i);
  }
  if (!opts.manual) {
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("click", onClick);
    window.addEventListener("resize", layout);
  }

  // ---- loop
  var clock = new T.Clock(), raf = 0, scrollP = 0, sm = 0;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function frame() {
    raf = requestAnimationFrame(frame);
    var t = reduce ? 2 : clock.getElapsedTime(), dt = 1 / 60;
    var se = document.scrollingElement || document.documentElement;
    var max = Math.max(1, se.scrollHeight - window.innerHeight);
    scrollP = Math.min(1, Math.max(0, (window.scrollY || se.scrollTop || 0) / max));
    sm += (scrollP - sm) * 0.08;
    var heroOut = Math.min(1, sm * 4);  // 0 in hero, 1 once you scroll a screen
    gridMat.uniforms.uT.value = t * 0.8;
    // camera parallax + scroll dolly
    var ax = has ? aim.x : Math.sin(t * 0.3) * 0.3, ay = has ? aim.y : Math.cos(t * 0.25) * 0.2;
    camera.position.x += (ax * 0.7 - camera.position.x) * 0.05;
    camera.position.y += (ay * 0.45 - sm * 3.2 - camera.position.y) * 0.05;
    camera.lookAt(stage.position.x * (1 - heroOut) * 0.25, -sm * 3.6, 0);
    // robot
    bot.rotation.y = Math.sin(t * 0.6) * 0.28 + ax * 0.35 + sm * Math.PI * 2.2;
    bot.rotation.x = -ay * 0.18 + Math.sin(t * 0.8) * 0.04;
    bot.position.y = (mobile ? 1.35 : 1.75) + Math.sin(t * 1.3) * 0.12;
    bulb.scale.setScalar(1 + Math.sin(t * 4) * 0.12);
    brk.rotation.z = Math.sin(t * 0.5) * 0.08 + sm * 2.5;
    var lock = revealed >= 0 ? 1 : 0;
    brk.scale.setScalar(0.82 + Math.sin(t * 2.2) * 0.03 - lock * 0.06);
    ring.scale.setScalar(0.8); ring2.scale.setScalar(0.8); ring.rotation.set(1.15 + Math.sin(t * 0.4) * 0.1, t * 0.25, 0);
    ring2.rotation.set(-1.0, t * -0.4, t * 0.3);
    // cards float; spread out as you scroll past the hero
    cards.forEach(function (m, k) {
      var u = m.userData, b = u.base;
      u.hover += ((hovered === k && revealed < 0 ? 1 : 0) - u.hover) * 0.15;
      var spread = 1 + heroOut * 1.6;
      m.position.set(b.x * spread, b.y * spread + Math.sin(t * 1.1 + k * 1.7) * 0.08 - heroOut * 1.5, b.z + u.hover * 0.6 - heroOut * 4);
      m.rotation.y = u.rot + Math.sin(t * 0.7 + k) * 0.04 - ax * 0.08;
      m.rotation.x = Math.cos(t * 0.6 + k) * 0.03;
      var sc = 1.08 * (1 + u.hover * 0.05 + (revealed === k ? 0.05 : 0));
      m.scale.setScalar(sc);
      m.material.opacity = 1 - heroOut * 0.85;
      if (hovered === k && revealed < 0) setState(m, "hover"); else if (revealed < 0) setState(m, "idle");
    });
    // reveal flash
    if (flash > 0) { flash = Math.max(0, flash - dt * 1.6); }
    lm.intensity = 1.6 + flash * 6; renderer.setClearColor(new T.Color(0x05080f).lerp(new T.Color(0x2a0b1d), flash * 0.6), 1);
    dots.rotation.y = t * 0.02; dots.position.y = -sm * 4;
    renderer.render(scene, camera);
  }
  if (!opts.manual) frame();

  return {
    parts: { T: T, scene: scene, camera: camera, renderer: renderer, stage: stage, bot: bot, brk: brk, ring: ring, ring2: ring2, cards: cards, gridMat: gridMat, dots: dots, lm: lm, bulb: bulb, setState: setState, layout: layout },
    reveal: reveal,
    destroy: function () {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove); window.removeEventListener("click", onClick); window.removeEventListener("resize", layout);
      renderer.dispose();
    },
    redraw: function () { cards.forEach(function (m) { drawCard(m.userData.c, m.userData.i, m.userData.state); m.userData.tex.needsUpdate = true; }); }
  };
}
