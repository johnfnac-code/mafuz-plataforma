// Publicidade nativa do mundo (primeiro formato): zeppelin com telão Windoor.
// Voa em círculo lento sobre a região (~450 m do chão), inclina de leve nas curvas, telão de LED dos
// dois lados com a marca (assets/marca/windoor-logo.png) — aceso à noite. Clique: "Anuncie aqui".
// Outros formatos (outdoors em lote, pins patrocinados, fachadas, céu de lançamento) estão na
// estratégia: docs/ESTRATEGIA-PLAYGROUND.md.
import * as THREE from 'three';
import { ctx, haversine, openModal, destination, D2R } from './core.js';

const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Publicidade {
  constructor() {
    this.on = true; this.ang = Math.random() * 360; this.centro = null;
    const g = this.zep = new THREE.Group();
    // envelope (perfil em gota, 76 m × 22 m), eixo ao longo de +X
    const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24, x = (t - .5) * 76; const r = 11 * Math.pow(Math.sin(Math.PI * Math.pow(t, .82)), .72); pts.push(new THREE.Vector2(Math.max(.01, r), x)); }
    const env = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), new THREE.MeshStandardMaterial({ color: 0xeef1f5, roughness: .55, metalness: .15 }));
    env.rotation.z = Math.PI / 2; g.add(env); // ponta afilada (t=1) vai para a cauda (−X); nariz rombudo à frente
    // empenagem (4 lemes) e gôndola
    const finMat = new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: .5 });
    for (let k = 0; k < 4; k++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(12, .5, 9), finMat); fin.position.set(-31, 0, 0); fin.rotation.x = k * Math.PI / 2; fin.translateY(0); fin.geometry.translate(0, 0, 7); g.add(fin); }
    const gon = new THREE.Mesh(new THREE.CapsuleGeometry(1.8, 9, 4, 12), new THREE.MeshStandardMaterial({ color: 0x15181a, roughness: .35, metalness: .4 }));
    gon.rotation.z = Math.PI / 2; gon.position.set(4, -11.6, 0); g.add(gon);
    // telões laterais (LED): logo Windoor + chamada
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; const c2 = cv.getContext('2d');
    c2.fillStyle = '#050607'; c2.fillRect(0, 0, 1024, 256);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    // telão com a marca MAFUZ escrita (sem arquivo de logo)
    c2.fillStyle = "#ffffff"; c2.font = "300 120px Jost, Futura, Arial"; c2.fillText("MAFUZ", 50, 170);
    c2.fillStyle = "#c9b48a"; c2.fillRect(630, 70, 4, 116);
    c2.fillStyle = "#ffffff"; c2.font = "500 44px Jost, Arial"; c2.fillText("imóveis de luxo", 660, 118); c2.fillStyle = "#c9b48a"; c2.fillText("demo", 660, 170);
    tex.needsUpdate = true;
    const telaMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const tela = new THREE.Mesh(new THREE.PlaneGeometry(40, 10), telaMat);
      tela.position.set(2, 0, s * 11.3); if (s < 0) tela.rotation.y = Math.PI; g.add(tela);
    }
    this.tela = telaMat;
    g.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    g.visible = false; ctx.scene.add(g);
    this.luzes = new THREE.PointLight(0xffffff, 0); g.add(this.luzes);
    // clique no zeppelin → "Anuncie aqui"
    const el = ctx.renderer.domElement, rc = new THREE.Raycaster(); let down = null;
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', e => {
      if (!g.visible || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      rc.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), ctx.camera);
      if (rc.intersectObject(g, true).length) this.anuncie();
    });
  }
  anuncie() {
    openModal(`<h3>Anuncie no MAFUZ Earth</h3>
      <p>Seu empreendimento no céu e nas ruas do mundo real em 3D, para quem está decidindo onde morar.</p>
      <ul style="margin:8px 0 14px 18px;line-height:1.7;font-size:13.5px">
        <li><b>Zeppelin e céu de lançamento</b> · sua marca sobrevoando a região do empreendimento</li>
        <li><b>Outdoors no lote</b> · painel 3D no terreno real, com contagem de visualizações</li>
        <li><b>Pin patrocinado</b> · pin destacado, maquete holográfica e prioridade na busca</li>
        <li><b>Rota patrocinada</b> · "passe pelo decorado" nas rotas e na Minha rotina</li>
      </ul>
      <p class="fine">Formatos de exemplo. Métricas: impressões no mundo, cliques, visitas digitais e agendamentos gerados.</p>
      <div class="mrow"><button class="btn btn-dark" data-close>Quero anunciar</button></div>`);
  }
  update(dt) {
    const s = ctx.state, w = ctx.world, g = this.zep;
    const vis = this.on && s.ready && s.camLL.h < 25000 && !s.busy;
    if (!vis && !g.visible) return;
    // centro da órbita: a região onde o usuário está (troca quando ele vai para longe)
    if (!this.centro || haversine(this.centro, s.camLL) > 6000) { this.centro = { lat: s.camLL.lat, lon: s.camLL.lon }; this.h0 = null; }
    this.ang = (this.ang + dt * .55) % 360;                       // ~11 min por volta
    const R = 1100, p = destination(this.centro, this.ang, R);
    const g0 = ctx.terrain?.groundEll(p.lat, p.lon) ?? s.groundH;
    this.h0 = this.h0 == null ? g0 : this.h0 + (g0 - this.h0) * Math.min(1, dt * .2);
    w.llToScene(p.lat, p.lon, this.h0 + 450, _p);
    const b = w.basisAt(p.lat, p.lon), rumo = (this.ang + 90) * D2R;
    _f.copy(b.N).multiplyScalar(Math.cos(rumo)).addScaledVector(b.E, Math.sin(rumo)).normalize();
    _u.copy(b.U); _r.crossVectors(_f, _u).normalize();
    _u.applyAxisAngle(_f, -.06);                                   // inclina de leve para dentro da curva
    _r.crossVectors(_f, _u).normalize();
    _m.makeBasis(_f, _u, _r).setPosition(_p);
    g.matrixAutoUpdate = false; g.matrix.copy(_m); g.matrixWorldNeedsUpdate = true;
    // telão: discreto de dia, aceso (com bloom) à noite
    const noite = ctx.look?.night || 0;
    this.tela.color.setScalar(.85 + noite * 1.1);
    g.visible = vis;
  }
}
