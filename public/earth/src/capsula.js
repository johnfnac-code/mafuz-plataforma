// Nave alienígena (modelo do Blender: blender/kit_nave.py → nave.glb: "Nave" e "Cockpit").
// Modos: guardada → 3ª pessoa → 1ª pessoa (botão "◉ Nave" ou tecla C).
// O voo continua sendo o da câmera (o "piloto"): chão, nuvens, áudio e pins usam essa posição.
//  - 3ª pessoa: só na hora de desenhar, a câmera vai para trás/acima da nave (perseguição suave com
//    atraso) e volta ao piloto depois. A nave inclina nas curvas; propulsores e anel de luz pulsam
//    com a velocidade.
//  - 1ª pessoa: o cockpit (painel de carbono, display holográfico, telas, manche, consoles e a moldura
//    da cúpula) é desenhado numa camada própria por cima do mundo (nunca é cortado pelo plano próximo
//    da câmera), com luz interna e leve balanço nas curvas. HUD holográfico com velocidade/altitude/rumo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, $, toast, isTouch } from './core.js';

const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _cam = new THREE.Vector3(), _alvo = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), _qr = new THREE.Quaternion();
const NOMES = ['◉ Nave', '◉ Nave · 3ª pessoa', '◉ Nave · cockpit'];

export class Capsula {
  constructor() {
    this.modo = 0; this.bank = 0; this.arf = 0; this.yaw0 = null; this.salvo = { p: new THREE.Vector3(), q: new THREE.Quaternion(), up: new THREE.Vector3() };
    this.chase = null; this.jato = [];
    // camada do cockpit: cena e câmera próprias (perto = 2 cm), desenhada depois do mundo
    this.cena = new THREE.Scene();
    this.camCk = new THREE.PerspectiveCamera(60, 1, .02, 20);
    this.cena.add(new THREE.AmbientLight(0xbfc8ff, .35));
    const luz = new THREE.PointLight(0x8fe9ff, .22, 3, 2); luz.position.set(0, -.15, -.45); this.cena.add(luz);
    const luz2 = new THREE.PointLight(0xb08cff, .14, 3, 2); luz2.position.set(0, .4, .2); this.cena.add(luz2);
    new GLTFLoader().loadAsync('assets/kit/nave.glb').then(g => {
      const nave = g.scene.getObjectByName('Nave'), ck = g.scene.getObjectByName('Cockpit');
      if (nave) {
        this.obj = new THREE.Group(); nave.position.set(0, 0, 0); this.obj.add(nave); this.obj.visible = false; ctx.scene.add(this.obj);
        this.obj.traverse(o => {
          if (!o.isMesh) return; o.frustumCulled = false; const m = o.material, n = m.name || '';
          if (/Propulsor|Luz/.test(n)) { m.toneMapped = false; this.jato.push(m); }
          // casco perolado iridescente: metal menos "espelho" (não há mapa de reflexo do mundo) e brilho próprio suave
          if (/Casco/.test(n)) { m.metalness = .45; m.roughness = .2; m.color.set(0xdfe6ff); m.emissive = new THREE.Color(0x2a2350); m.emissiveIntensity = .55; if ('iridescence' in m) { m.iridescence = 1; m.iridescenceIOR = 1.6; } }
          if (/Detalhe/.test(n)) { m.metalness = .5; m.emissive = new THREE.Color(0x0c0a1c); }
        });
      }
      if (ck) {
        this.ck = new THREE.Group(); ck.position.set(0, .2, .06); this.ck.add(ck); this.cena.add(this.ck); // painel dentro do campo de visão (parte de baixo da tela)
        this.ck.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (/Tela|Comando/.test(o.material.name || '')) { o.material.toneMapped = false; (this.telas = this.telas || []).push(o.material); } } });
      }
    }).catch(e => console.warn('nave', e));
    const b = $('btnCapsula'); if (b) { b.textContent = NOMES[0]; b.addEventListener('click', () => this.alternar()); }
    addEventListener('keydown', e => { if (!/INPUT|TEXTAREA/.test(e.target.tagName) && e.code === 'KeyC') this.alternar(); });
  }
  alternar(m = (this.modo + 1) % 3) {
    this.modo = m; this.chase = null;
    $('hudCapsula')?.classList.toggle('on', m === 2);
    document.body.classList.toggle('cockpit', m === 2);
    if ($('btnCapsula')) $('btnCapsula').textContent = NOMES[m];
    if (this.obj) this.obj.visible = m === 1;
    toast(['Nave guardada', 'Nave · 3ª pessoa (C alterna)', 'Nave · cockpit'][m], 1800);
  }
  /** Antes de desenhar: posiciona a nave no piloto e leva a câmera para a perseguição (3ª pessoa). */
  antes(dt) {
    if (!this.modo) return false;
    const cam = ctx.camera, s = ctx.state;
    cam.getWorldDirection(_fwd); _up.copy(cam.up);
    // inclinação pela taxa de giro (yaw) e arfagem pela subida/descida
    const yaw = Math.atan2(_fwd.x, _fwd.z);
    if (this.yaw0 != null) { let dy = yaw - this.yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.bank += (Math.max(-.6, Math.min(.6, -dy / Math.max(dt, 1e-3) * .35)) - this.bank) * Math.min(1, dt * 3); }
    this.yaw0 = yaw;
    const vel = Math.min(1, (s.speed || 0) * 3.6 / 600), t = performance.now() / 1000;
    for (const m of this.jato) m.emissiveIntensity = (/Luz/.test(m.name) ? 3 : 2) + vel * 14 + Math.sin(t * 16) * .6;
    for (const m of this.telas || []) m.emissiveIntensity = 1.3 + Math.sin(t * 2.4) * .25;
    if (this.modo === 2) {
      $('hcV').textContent = Math.round((s.speed || 0) * 3.6); $('hcA').textContent = Math.round(s.agl || 0); $('hcR').textContent = Math.round(s.heading || 0) + '°';
      return false;
    }
    if (!this.obj) return false;
    // nave no piloto (um pouco abaixo e à frente do olho); frente da nave (+X) = olhar da câmera (−Z)
    this.obj.position.copy(cam.position).addScaledVector(_up, -1.6).addScaledVector(_fwd, 3);
    _q.copy(cam.quaternion).multiply(_qy);
    _qr.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(_q), this.bank);
    this.obj.quaternion.copy(_qr.multiply(_q));
    this.obj.position.addScaledVector(_up, Math.sin(t * 1.3) * .12);       // flutuação sutil
    this.obj.updateMatrixWorld(true);
    // câmera de perseguição: atrás e acima, com atraso suave
    _cam.copy(cam.position).addScaledVector(_fwd, -20).addScaledVector(_up, 5);
    if (!this.chase) this.chase = _cam.clone(); else this.chase.lerp(_cam, 1 - Math.exp(-dt * (isTouch ? 4.5 : 6)));
    this.salvo.p.copy(cam.position); this.salvo.q.copy(cam.quaternion); this.salvo.up.copy(cam.up);
    _alvo.copy(cam.position).addScaledVector(_fwd, 10);
    cam.position.copy(this.chase); cam.lookAt(_alvo); cam.updateMatrixWorld();
    return true;
  }
  /** Depois de desenhar: devolve a câmera ao piloto (o voo e o chão continuam nele). */
  depois(trocou) {
    if (!trocou) return;
    const cam = ctx.camera;
    cam.position.copy(this.salvo.p); cam.quaternion.copy(this.salvo.q); cam.up.copy(this.salvo.up); cam.updateMatrixWorld();
  }
  /** 1ª pessoa: desenha o cockpit por cima do mundo (chamado pelo post.js depois do quadro). */
  desenharCockpit() {
    if (this.modo !== 2 || !this.ck) return;
    const r = ctx.renderer, c = this.camCk;
    c.fov = ctx.camera.fov; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix();
    // balanço do cockpit nas curvas (o mundo gira de verdade; o painel só acompanha um pouco)
    this.ck.rotation.set(0, 0, -this.bank * .25);
    this.ck.position.set(0, -.02 + Math.sin(performance.now() / 900) * .004, 0);
    const ac = r.autoClear; r.autoClear = false; r.clearDepth(); r.render(this.cena, c); r.autoClear = ac;
  }
}
