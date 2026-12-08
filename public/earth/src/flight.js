// Voo livre "jogável": teclado + mouse, toque (joystick + olhar + pinça),
// controle (Gamepad API). Velocidade proporcional à altura sobre o solo.
import * as THREE from 'three';
import { ctx, $, clamp, damp, isTouch } from './core.js';

const fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion();

export class Flight {
  constructor() {
    this.keys = {};
    this.vel = new THREE.Vector3();
    this.look = { dx: 0, dy: 0 };   // deltas acumulados (suavizados)
    this.dolly = 0;                 // empurrão da roda/pinça
    this.joy = { x: 0, y: 0 };      // joystick touch
    this.altBtn = 0;                // botões ▲▼
    this.enabled = false;
    this.bind();
  }
  touched() { ctx.inputHooks.forEach(f => f()); }

  bind() {
    const el = ctx.renderer.domElement;
    addEventListener('keydown', e => {
      if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
      this.keys[e.code] = true;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyC', 'PageUp', 'PageDown'].includes(e.code)) { e.preventDefault(); this.touched(); }
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; });

    // mouse: arrastar = olhar · roda = avançar/recuar · duplo clique = voar até o ponto
    let drag = null;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return;
      drag = { x: e.clientX, y: e.clientY, moved: 0 };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', e => {
      if (!drag || e.pointerType === 'touch') return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      this.look.dx += dx; this.look.dy += dy;
      if (drag.moved > 3) this.touched();
    });
    el.addEventListener('pointerup', e => { if (e.pointerType !== 'touch') drag = null; });
    el.addEventListener('wheel', e => { e.preventDefault(); this.dolly += -Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) / 100; this.touched(); }, { passive: false });
    el.addEventListener('dblclick', e => this.flyToScreen(e.clientX, e.clientY));
    el.addEventListener('contextmenu', e => e.preventDefault());

    // toque: um dedo olha, dois dedos pinçam (avançar) e arrastam em paralelo (altitude)
    const touches = new Map(); let pinch = null, lastTap = 0;
    el.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, t0: performance.now() });
      if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cy: (a.y + b.y) / 2 }; }
      e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        const p = touches.get(t.identifier); if (!p) continue;
        if (touches.size === 1) { this.look.dx += (t.clientX - p.x) * 1.15; this.look.dy += (t.clientY - p.y) * 1.15; }
        p.x = t.clientX; p.y = t.clientY;
      }
      if (touches.size === 2 && pinch) {
        const [a, b] = [...touches.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), cy = (a.y + b.y) / 2;
        this.dolly += (d - pinch.d) / 60;
        this.altImpulse = (this.altImpulse || 0) + (pinch.cy - cy) / 40;
        pinch.d = d; pinch.cy = cy;
      }
      this.touched(); e.preventDefault();
    }, { passive: false });
    const end = e => {
      for (const t of e.changedTouches) {
        const p = touches.get(t.identifier);
        if (p && touches.size === 1 && Math.hypot(p.x - p.x0, p.y - p.y0) < 8 && performance.now() - p.t0 < 250) {
          const n = performance.now();
          if (n - lastTap < 320) this.flyToScreen(p.x, p.y);
          lastTap = n;
        }
        touches.delete(t.identifier);
      }
      if (touches.size < 2) pinch = null;
    };
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);

    // joystick virtual
    const joy = $('joy'), knob = $('joyKnob');
    let jid = null, jc = null;
    joy.addEventListener('pointerdown', e => { jid = e.pointerId; const r = joy.getBoundingClientRect(); jc = { x: r.left + r.width / 2, y: r.top + r.height / 2, R: r.width / 2 }; joy.setPointerCapture(e.pointerId); mv(e); });
    const mv = e => {
      if (e.pointerId !== jid) return;
      let x = (e.clientX - jc.x) / jc.R, y = (e.clientY - jc.y) / jc.R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      this.joy.x = x; this.joy.y = -y; knob.style.transform = `translate(${x * jc.R * .62}px,${y * jc.R * .62}px)`; this.touched();
    };
    joy.addEventListener('pointermove', mv);
    const jend = e => { if (e.pointerId !== jid) return; jid = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; };
    joy.addEventListener('pointerup', jend); joy.addEventListener('pointercancel', jend);
    const hold = (id, v) => { const b = $(id); b.addEventListener('pointerdown', e => { this.altBtn = v; this.touched(); e.preventDefault(); }); ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, () => this.altBtn = 0)); };
    hold('tUp', 1); hold('tDown', -1);
    if (isTouch) $('touchUI').classList.remove('hidden');
  }

  flyToScreen(x, y) {
    const p = ctx.world.raycastScreen(new THREE.Vector2(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1));
    if (!p) return;
    const ll = ctx.world.sceneToLL(p);
    ctx.travel.flyTo({ lat: ll.lat, lon: ll.lon, h: ll.h, dist: clamp(ctx.state.agl * .55, 160, 1500), pitch: -32, dur: null });
  }

  killDown(upv) { const d = this.vel.dot(upv); if (d < 0) this.vel.addScaledVector(upv, -d); }
  killUp(upv) { const d = this.vel.dot(upv); if (d > 0) this.vel.addScaledVector(upv, -d); }

  /** Direção para onde a câmera olha, com o "para cima" geodésico local. */
  update(dt) {
    const { camera, world, state } = ctx;
    world.upAt(camera.position, up);
    camera.up.copy(up);
    if (!this.enabled || state.busy) { this.look.dx = this.look.dy = 0; this.dolly = 0; this.vel.multiplyScalar(.8); return; }
    const k = this.keys;
    // ---- gamepad ----
    let gx = 0, gy = 0, glx = 0, gly = 0, gv = 0, gboost = false;
    const gp = navigator.getGamepads?.()[0];
    if (gp) {
      const dz = v => Math.abs(v) < .12 ? 0 : v;
      gx = dz(gp.axes[0]); gy = -dz(gp.axes[1]); glx = dz(gp.axes[2]) * 14; gly = dz(gp.axes[3]) * 14;
      gv = (gp.buttons[7]?.value || 0) - (gp.buttons[6]?.value || 0); gboost = !!gp.buttons[0]?.pressed;
      if (gx || gy || glx || gly || gv) this.touched();
    }
    // ---- olhar (suavizado) ----
    const sens = .0022;
    const lk = damp(dt, 16);
    const dx = this.look.dx * lk + glx, dy = this.look.dy * lk + gly;
    this.look.dx -= this.look.dx * lk; this.look.dy -= this.look.dy * lk;
    camera.getWorldDirection(fwd);
    fwd.applyAxisAngle(up, -dx * sens);
    right.crossVectors(fwd, up).normalize();
    const pitch = Math.asin(clamp(fwd.dot(up), -1, 1));
    const np = clamp(pitch - dy * sens, -1.53, 1.2);
    fwd.applyAxisAngle(right, np - pitch);
    camera.lookAt(tmp.copy(camera.position).add(fwd));

    // ---- mover ----
    const boost = (k.ShiftLeft || k.ShiftRight || gboost) ? 4 : 1, slow = (k.AltLeft || k.ControlLeft) ? .25 : 1;
    const speed = clamp(Math.max(state.agl, 4) * 1.1, 25, 900) * boost * slow;
    const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + this.joy.y + gy;
    const s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.joy.x + gx;
    const v = (k.KeyE || k.Space || k.PageUp ? 1 : 0) - (k.KeyQ || k.KeyC || k.PageDown ? 1 : 0) + this.altBtn + gv;
    const target = tmp.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, s).addScaledVector(up, v);
    if (target.lengthSq() > 1) target.normalize();
    target.multiplyScalar(speed);
    // roda/pinça: empurrão ao longo do olhar; arrasto de dois dedos: altitude
    if (Math.abs(this.dolly) > .001) { const d = this.dolly * damp(dt, 7); target.addScaledVector(fwd, d / dt * speed * .09); this.dolly -= d; }
    if (this.altImpulse) { const d = this.altImpulse * damp(dt, 7); target.addScaledVector(up, d / dt * speed * .06); this.altImpulse -= d; if (Math.abs(this.altImpulse) < .001) this.altImpulse = 0; }
    this.vel.lerp(target, damp(dt, target.lengthSq() > 0 ? 5 : 3.2));
    camera.position.addScaledVector(this.vel, dt);
    state.speed = this.vel.length();
  }
}
