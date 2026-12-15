// Scripted camera shots for the trailer and covers. Runs inside the game page (see rec.cjs).
(() => {
  const g = window.__game(), H = window.__height, I = window.__input;
  const V = g.player.pos.constructor;
  const ground = (x, z) => Math.max(H(x, z), 0);
  const cam = g.camera;
  const setCam = (p, look, fov = 55) => { g.viewGun.visible = false; cam.position.copy(p); cam.lookAt(look); if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } g.fx.camPos.copy(p); };
  const lerp = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);
  const W = (dt = 1 / 30) => g.update(dt);
  const hideUI = () => { const s = document.createElement('style'); s.textContent = '#ui,#overlay,.tut,.chip,.hud,.toast,#help{visibility:hidden!important} body.thermal *{}'; document.head.appendChild(s); const u = document.querySelector('#ui'); if (u) u.style.visibility = 'hidden'; };
  const warm = (n) => { g.autopilot = true; for (let i = 0; i < n; i++) { g.player.protectT = 9; W(); } };
  const enemies = () => g.units.filter((u) => u.team === 1 && u.alive && !u.vehicle);
  const friends = () => g.units.filter((u) => u.team === 0 && u.alive && !u.vehicle && !u.isPlayer);
  const place = (u, x, z, yaw) => { u.pos.set(x, ground(x, z), z); u.vel?.set(0, 0, 0); if (yaw !== undefined) u.yaw = yaw; u.model.root.position.copy(u.pos); };
  const cluster = (list, x, z, r, n) => { const out = list.slice(0, n); out.forEach((u, i) => { const a = i * 2.399, rr = r * Math.sqrt((i + 0.5) / n); place(u, x + Math.cos(a) * rr, z + Math.sin(a) * rr); }); return out; };
  const veh = (kind, team) => g.vehicles.find((v) => v.spec.kind === kind && v.team === team && v.alive);

  const E = (a, b, c) => new V(a, b, c);
  // take a vehicle out of the simulation so the shot can move it by hand (nobody drives or shoots it)
  const detach = (v) => { if (v.driver) g.exitVehicle(v.driver); const i = g.vehicles.indexOf(v); if (i >= 0) g.vehicles.splice(i, 1); v.driverFig.visible = true; v.speed = 0; return v; };
  const pose = (v, x, y, z, yaw, pitch = 0, roll = 0) => { v.pos.set(x, y, z); v.yaw = yaw; v.root.position.copy(v.pos); v.root.rotation.set(0, 0, 0); v.root.quaternion.setFromEuler(new v.root.rotation.constructor(pitch, yaw, roll, 'YXZ')); v.quat?.copy(v.root.quaternion); };
  const hidePlayer = (x, z) => { const P = g.player; P.protectT = 999; place(P, x, z); P.model.root.visible = false; g.autopilot = false; };
  const keepPlayer = () => { const P = g.player; P.protectT = 999; P.model.root.visible = false; };
  const centroid = (list) => { const a = list.filter((u) => u.alive); if (!a.length) return null; const c = E(0, 0, 0); a.forEach((u) => c.add(u.pos)); return c.multiplyScalar(1 / a.length); };
  const spot = (x, z) => E(x, ground(x, z), z);
  // nearest open, fairly flat dry spot to (x, z): no trees or rocks within r metres
  const clearSpot = (x, z, r = 16) => { const obs = window.__T.foliage.concat(window.__obstacles()); let best = null, bs = 1e9;
    for (let dx = -40; dx <= 40; dx += 4) for (let dz = -40; dz <= 40; dz += 4) { const px = x + dx, pz = z + dz; if (H(px, pz) < 0.6) continue;
      let n = 0; for (const o of obs) { const d = Math.hypot(o.x - px, o.z - pz); if (d < r + (o.r || 1)) n += (r + 3 - d); }
      const sl = Math.abs(H(px + 6, pz) - H(px - 6, pz)) + Math.abs(H(px, pz + 6) - H(px, pz - 6));
      const sc = n * 3 + sl * 4 + Math.hypot(dx, dz) * 0.15; if (sc < bs) { bs = sc; best = [px, pz]; } }
    return best; };
  const S = {};
  let cur = null;
  window.__setupShot = (name) => { window.__goManual(); hideUI(); g.updateCamera = g.updateCamera.bind(g); g._camOrig = g.updateCamera; cur = S[name]; return cur.setup() || {}; };
  window.__frameShot = (i) => cur.frame(i);


  // ---------- tank: low angle, the turret swings and blows up an enemy tank ----------
  S.tank = {
    setup() {
      warm(300); const T = detach(veh('tank', 0)), X = veh('tank', 1); X.driver && g.exitVehicle(X.driver); X.speed = 0;
      const [cx, cz] = clearSpot(-40, -20, 18); this.T = T; this.X = X; this.x0 = cx; this.z0 = cz - 6; this.ex = cx + 5; this.ez = cz + 24;
      pose(X, this.ex, ground(this.ex, this.ez), this.ez, Math.PI * 0.85); X.hp = 1;
      this.lst = cluster(enemies(), cx - 5, cz + 22, 4, 5);
      hidePlayer(cx, cz); g.updateCamera = () => this.cam(); return {};
    },
    frame(i) {
      keepPlayer(); this.i = i; const T = this.T, x = this.x0, z = this.z0 + i * 0.09;
      pose(T, x, ground(x, z), z, 0.15); T.track.value += 0.09; for (const w of T.wheels) w.rotation.x += 0.2;
      const tgt = this.X.alive && this.i < 50 ? this.X.pos : spot(this.x0 - 5, this.z0 + 28); const ya = Math.atan2(tgt.x - x, tgt.z - z);
      let d = ya - T.tYaw; T.tYaw += d * 0.12; T.tPitch = 0.04; T.turret.rotation.y = T.tYaw - T.yaw;
      if (i === 26 || i === 62) { const dir = E(Math.sin(T.tYaw), 0.03, Math.cos(T.tYaw)); g.vehicleFire(T, g.player, dir); }
      if (i === 36 && this.X.alive) g.damageVehicle(this.X, 9999, g.player, true);
      if (i === 70) { const c = spot(this.x0 - 5, this.z0 + 28); g.explode(c.setY(c.y + 0.5), g.player, { id: 'x', name: '', desc: '', count: 0, speed: 0, grav: 0, radius: 7, dmg: 300, vMul: 2.2 }); }
    },
    cam() { const i = this.i, T = this.T; const a = Math.PI - 0.45 + i * 0.003; const p = E(T.pos.x + Math.sin(T.yaw + a) * 8.5, 0, T.pos.z + Math.cos(T.yaw + a) * 8.5); p.y = Math.max(T.pos.y + 3.4, ground(p.x, p.z) + 2.6);
      setCam(p, E(T.pos.x + 1, T.pos.y + 1.5, T.pos.z + 20), 54); },
  };

  // ---------- airstrike: low angle on the ground, the jet screams over, bombs walk toward the camera ----------
  S.air = {
    setup() {
      warm(300); hidePlayer(20, 40); this.c = spot(20, 40); this.lst = cluster(enemies(), 20, 52, 9, 8);
      g.streaks.airstrike(g.player, 20, 54); for (let k = 0; k < 70; k++) { keepPlayer(); W(); } g.updateCamera = () => this.cam(); return {};
    },
    frame(i) { keepPlayer(); this.i = i; },
    cam() { const i = this.i, c = this.c; const p = E(c.x - 10 + i * 0.03, c.y + 2.8, c.z - 18 + i * 0.05); setCam(p, E(c.x + 2, c.y + 7 - Math.min(i, 60) * 0.05, c.z + 20), 58); },
  };

  // ---------- helicopter: strafes past the camera and rips a rocket salvo into a squad ----------
  S.heli = {
    setup() {
      warm(300); const Hh = detach(veh('heli', 0)); this.H = Hh; hidePlayer(-10, 40);
      this.lst = cluster(enemies(), 9, 70, 6, 8); this.b = veh('buggy', 1); if (this.b) { this.b.driver && g.exitVehicle(this.b.driver); pose(this.b, 4, ground(4, 70), 70, 1.2); }
      g.updateCamera = () => this.cam(); return {};
    },
    frame(i) {
      keepPlayer(); this.i = i; const Hh = this.H; const x = -16 + i * 0.22, z = 48 + i * 0.08; const y = Math.max(ground(x, z), ground(8, 72)) + 11;
      const aim = spot(8, 72); const ya = Math.atan2(aim.x - x, aim.z - z);
      pose(Hh, x, y, z, ya, 0.22, -0.12); g.helis.rotorSpin(Hh, 1 / 30, 1);
      if (i % 14 === 6 && i < 64) { Hh.hrocketT = 0; g.helis.rockets(g.player, Hh, aim.clone().add(E((i % 3) * 2 - 2, 0.5, 0))); }
      if (i === 30 && this.b?.alive) g.damageVehicle(this.b, 9999, g.player, true);
    },
    cam() { const i = this.i, Hh = this.H; const p = E(Hh.pos.x - 7, Hh.pos.y + 2.5, Hh.pos.z - 7); setCam(p, E(Hh.pos.x + 6, Hh.pos.y - 5, Hh.pos.z + 16), 56); },
  };

  // ---------- drone swarm: enemy kamikaze drones scream in at a friendly tank ----------
  S.swarm = {
    setup() {
      warm(300); const T = detach(veh('tank', 0)); const [cx, cz] = clearSpot(25, -20, 14); this.T = T; pose(T, cx, ground(cx, cz), cz, 2.6); hidePlayer(cx, cz - 6);
      const en = enemies().slice(0, 6); en.forEach((u, k) => place(u, cx + 30 + k * 3, cz + 22 - k * 4));
      this.en = en; g.updateCamera = () => this.cam(); return {};
    },
    frame(i) {
      keepPlayer(); this.i = i; const T = this.T; T.hp = 9999;
      // a fake target that sits on the tank roof so the drones dive onto it
      if (!this.dummy) { this.dummy = g.units.find((u) => u.team === 0 && !u.isPlayer && u.alive); }
      const d = this.dummy; d.pos.set(T.pos.x, T.pos.y + 1.2, T.pos.z); d.protectT = 999; d.model.root.visible = false;
      if (i % 7 === 0 && i < 36) { const u = this.en[(i / 7) % this.en.length]; if (u.alive) { g.fpv.launchBot(u, d); if (!this.lead) this.lead = g.fpv.kamis.find((k) => k.alive); } }
      if (this.lead && !this.lead.alive && !this.boomI) this.boomI = i; if (i === 66) { T.hp = 1; this.T.alive && (g.vehicles.push(T), g.damageVehicle(T, 9999, this.en[0], true)); }
    },
    cam() { const i = this.i, T = this.T; const k = this.lead; if (k && (k.alive || !this.lp)) { const dx = T.pos.x - k.pos.x, dz = T.pos.z - k.pos.z, L = Math.hypot(dx, dz) || 1; this.lp = E(k.pos.x - dx / L * 3.2 + dz / L * 0.8, k.pos.y + 1.0, k.pos.z - dz / L * 3.2 - dx / L * 0.8); this.lk = k.pos.clone(); }
      if (this.lp) { this.lp.y = Math.max(this.lp.y, ground(this.lp.x, this.lp.z) + 1.5); setCam(this.lp, this.lk.clone().lerp(E(T.pos.x, T.pos.y + 1.5, T.pos.z), 0.25), 62); }
      else { const p = E(T.pos.x + 26, T.pos.y + 4, T.pos.z + 18); setCam(p, T.pos, 60); } },
  };

  // ---------- squad charge: over the shoulder, sprinting and firing with the squad ----------
  S.squad = {
    setup() {
      warm(300); g.autopilot = false; const P = g.player; P.protectT = 999; const [cx, cz] = clearSpot(-20, -55, 10); place(P, cx, cz);
      friends().slice(0, 4).forEach((u, k) => place(u, cx + (k < 2 ? -4 - k * 3 : 4 + (k - 2) * 3), cz + 5 + k));
      this.lst = cluster(enemies(), cx + 4, cz + 30, 8, 6); g.camYaw = Math.atan2(4, 30); g.camPitch = 0.0;
      I.keys.add('KeyW'); return {};
    },
    frame(i) { const P = g.player; P.protectT = 999; P.model.root.visible = true; const c = centroid(this.lst) || P.pos;
      const ya = Math.atan2(c.x - P.pos.x, c.z - P.pos.z); g.camYaw += (ya - g.camYaw) * 0.15; g.camPitch += (Math.atan2(c.y + 1 - P.pos.y - 1.8, Math.hypot(c.x - P.pos.x, c.z - P.pos.z)) - g.camPitch) * 0.15;
      I.fire = i > 15; if (i === 50) g.streaks.artillery(g.player, c.x, c.z + 6); },
  };

  // ---------- wide: the whole battle, jets and helis over the island ----------
  S.laser = {
    setup() { warm(300); const [cx, cz] = clearSpot(30, 60, 12); hidePlayer(cx - 20, cz - 20); this.c = spot(cx, cz); this.lst = cluster(enemies(), cx, cz, 9, 9);
      g.streaks.laser(g.player, cx, cz); for (let k = 0; k < 20; k++) { keepPlayer(); W(); } g.updateCamera = () => this.cam(); return { cx, cz }; },
    frame(i) { keepPlayer(); this.i = i; },
    cam() { const i = this.i, c = this.c; const a = 2.2 + i * 0.006; const p = E(c.x + Math.sin(a) * 26, c.y + 7, c.z + Math.cos(a) * 26); setCam(p, E(c.x, c.y + 6, c.z), 56); },
  };
  S.wide = {
    setup() { warm(700); hidePlayer(0, 0); g.updateCamera = () => this.cam(); g.streaks.airstrike(g.units.find((u) => u.team === 1), 0, -10); return {}; },
    frame(i) { keepPlayer(); this.i = i; },
    cam() { const i = this.i; const a = -0.6 + i * 0.002; const p = E(Math.sin(a) * 95, 42, Math.cos(a) * 95); setCam(p, E(0, 4, 0), 50); },
  };


  // ---------- cover plate: the hero charges at the camera, the whole battle behind them ----------
  S.cover = {
    setup() {
      warm(300); g.autopilot = false; const P = g.player; P.protectT = 999;
      const [ax, az] = clearSpot(-30, -40, 20); this.A = spot(ax, az); const A = this.A;
      place(P, ax, az); g.updateCamera = () => this.cam(); g.camYaw = 0; g.camPitch = 0.05; I.keys.add('KeyW'); I.keys.add('ShiftLeft');
      const T = detach(veh('tank', 0)); this.T = T; const Hh = detach(veh('heli', 0)); this.Hh = Hh; const J = detach(veh('jet', 0)); this.J = J;
      friends().slice(0, 4).forEach((u, k) => place(u, ax + (k < 2 ? -5 - k * 4 : 5 + (k - 2) * 4), az - 5 - k * 2));
      g.fpv.launchBot(friends()[0], enemies()[0]); const k0 = g.fpv.kamis.find((k) => k.alive); this.dr = [0, 1, 2].map(() => { const m = k0.g.clone(true); g.scene.add(m); return m; }); k0.alive = false; g.scene.remove(k0.g);
      return { A: [ax, az] };
    },
    frame(i) {
      const P = g.player; P.protectT = 999; P.model.root.visible = true; this.i = i; I.fire = i > 3;
      if (i === 2 || i === 9) { this.Hh.hrocketT = 0; g.helis.rockets(P, this.Hh, P.pos.clone().add(E(3, 0, 30))); }
      if (i === 5) g.vehicleFire(this.T, P, E(Math.sin(this.T.tYaw), 0.05, Math.cos(this.T.tYaw)));
      if (i % 5 === 0 && this.F) { const f = this.F, r = this.R, k = (i / 5) % 4; const q = this.C.clone().addScaledVector(f, 24 + k * 3).addScaledVector(r, [3, 8, -1, 11][k]); q.y = ground(q.x, q.z) + 0.6; g.fx.explosion(q, 5, 'shell'); }
    },
    cam() { const P = g.player, asp = window.__asp || 1.78, land = asp > 1.2;
      const C = land ? E(P.pos.x + 2.3, P.pos.y + 1.9, P.pos.z + 4.3) : E(P.pos.x + 0.9, P.pos.y + 1.5, P.pos.z + (asp > 0.8 ? 4.5 : 5.6));
      const tgt = P.pos.clone().add(E(0, land ? 1.3 : 2.3, 0)); let f = tgt.clone().sub(C).normalize();
      const yaw = land ? -0.32 : 0.05; const cy = Math.cos(yaw), sy = Math.sin(yaw); f = E(f.x * cy + f.z * sy, f.y, -f.x * sy + f.z * cy).normalize();
      const r = E(-f.z, 0, f.x).normalize(); this.C = C; this.F = E(f.x, 0, f.z).normalize(); this.R = r;
      const at = (d, x) => C.clone().addScaledVector(this.F, d).addScaledVector(r, x);
      const tp = at(land ? 16 : 17, land ? 5.5 : 3.2); const T = this.T; pose(T, tp.x, ground(tp.x, tp.z), tp.z, Math.atan2(-this.F.x, -this.F.z) + 0.5); T.tYaw = T.yaw - 0.5; T.turret.rotation.y = -0.5;
      const hp = at(land ? 26 : 28, land ? 4 : -5.5); pose(this.Hh, hp.x, Math.max(ground(hp.x, hp.z), 0) + (land ? 9 : (asp > 0.8 ? 9.5 : 16)), hp.z, Math.atan2(-this.F.x, -this.F.z) - 0.7, 0.2, 0.15); g.helis.rotorSpin(this.Hh, 1 / 30, 1);
      const jp = at(land ? 45 : 50, land ? 2 : 9); pose(this.J, jp.x, P.pos.y + (land ? 10 : (asp > 0.8 ? 14 : 27)), jp.z, Math.atan2(this.R.x, this.R.z), -0.15, -0.6);
      this.dr.forEach((m, n) => { const q = at(land ? [3.4, 7, 11][n] : [5.5, 8.5, 60][n], land ? [1.25, 3.4, 5.8][n] : [-1.7, 2.4, 40][n]); q.y = C.y + (land ? [1.05, 2.3, 1.6][n] : (asp > 0.8 ? [1.5, 2.0, -9][n] : [2.0, 2.8, -9][n])); m.position.copy(q); m.rotation.set(0.25, Math.atan2(-this.F.x, -this.F.z) + [0.6, -0.4, 0.9][n], [0.2, -0.3, 0.1][n]); });
      setCam(C, C.clone().add(f), land ? 44 : 56); },
  };

  // ---------- FPV drone: thermal dive onto an enemy squad, guns blazing, then the blast ----------
  S.fpv = {
    setup() {
      warm(450); g.autopilot = false; const P = g.player; P.protectT = 999;
      const tx = 30, tz = 20; this.t = new V(tx, ground(tx, tz) + 1, tz);
      cluster(enemies(), tx, tz, 7, 8); place(P, tx - 70, tz - 40);
      g.fpv.launch(P); const d = g.fpv.drone; d.pos.set(tx - 62, ground(tx, tz) + 30, tz - 36); d.t = 99;
      const dx = tx - d.pos.x, dy = this.t.y - d.pos.y, dz = tz - d.pos.z; g.camYaw = Math.atan2(dx, dz); g.camPitch = Math.atan2(dy, Math.hypot(dx, dz)) + 0.12;
      I.keys.add('KeyW');
      return { d: d.pos.toArray().map(Math.round) };
    },
    frame(i) {
      const d = g.fpv.drone; g.player.protectT = 999;
      if (d.on) { const dx = this.t.x - d.pos.x, dy = this.t.y - d.pos.y, dz = this.t.z - d.pos.z; const p = Math.atan2(dy, Math.hypot(dx, dz)); g.camPitch += (p - g.camPitch) * 0.08; g.camYaw += (Math.atan2(dx, dz) - g.camYaw) * 0.1; I.fire = i > 8 && i % 30 < 22; I.moveX = Math.sin(i * 0.07) * 0.6; }
      else { I.fire = false; I.moveX = 0; }
    },
  };
})();
