// Vitrine ao vivo (SIMULADA para a demonstração; em produção vem do backend em tempo real):
//  - atividade por imóvel: visitas acontecendo agora, visitas hoje, corretores disponíveis;
//  - vitrine de corretores e "Chamar corretor" (sessão acompanhada, contato sempre mascarado pela
//    Windoor, como iFood/Uber);
//  - lançamentos: maquete holográfica da torre (blender/kit_lancamento.py → torre.glb) no terreno,
//    com a parte já construída sólida (fase "Em obras") e o restante em holograma.
// Números estáveis por imóvel (semente pelo id) e "agora" muda a cada ~3 min.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ctx, openModal, toast, localHour, haversine, store } from './core.js';
import { FINE } from './world.js';

const semente = id => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const NOMES = ['Ana Ribeiro', 'Bruno Lacerda', 'Carla Menezes', 'Diego Prado', 'Elisa Amaral', 'Felipe Duarte', 'Gabriela Siqueira', 'Henrique Costa', 'Isabela Moura', 'João Pedro Vaz', 'Larissa Teles', 'Marcos Faria'];
const CORES = ['#5b7cfa', '#2fbf71', '#f2994a', '#eb5757', '#9b51e0', '#00a3bf', '#d4a017', '#6c7a89'];

export class Vitrine {
  constructor() {
    this.holos = [];
    const T0 = { value: 0 };
    this.uT = T0;
    new GLTFLoader().loadAsync('assets/kit/torre.glb').then(g => { g.scene.traverse(o => { if (o.isMesh && !this.geo) this.geo = o.geometry; }); (this.pend || []).forEach(im => this.holograma(im)); this.pend = null; }).catch(e => console.warn('torre', e));
  }
  /** Atividade simulada do imóvel agora. */
  stats(im) {
    const s = semente(im.id), h = localHour(), dia = Math.max(0, Math.min(1, (h - 7) / 12));
    const fator = im.lancamento ? 2.2 : 1;
    const hoje = Math.round(((s % 6) + 1 + dia * ((s >> 3) % 7)) * fator);
    const janela = Math.floor(Date.now() / 180000);
    const agora = h > 7 && h < 22 ? ((s + janela) % 5 === 0 ? 2 : (s + janela) % 3 === 0 ? 1 : 0) : 0;
    const corretores = 3 + (s >> 5) % (im.lancamento ? 12 : 8);
    return { hoje, agora, corretores };
  }
  /** Corretores da vitrine para o imóvel (determinístico). */
  lista(im, n = 3) {
    const s = semente(im.id);
    return Array.from({ length: n }, (_, i) => {
      const k = (s + i * 7) % NOMES.length, nome = NOMES[k];
      return { nome, ini: nome.split(' ').map(x => x[0]).slice(0, 2).join(''), cor: CORES[(s + i) % CORES.length], nota: (4.6 + ((s >> (i + 2)) % 4) / 10).toFixed(1), resp: 1 + ((s >> (i + 4)) % 4), online: i < 2 };
    });
  }
  /** Linha "ao vivo" do card (HTML). */
  liveHTML(im) {
    if (ctx.config.whatsapp) return `<div class="live-brokers"><button class="btn btn-dark sm" id="btnCall">Falar com a MAFUZ</button></div>`;
    const st = this.stats(im), cs = ctx.agenda?.lista.length ? ctx.agenda.doImovel(im).slice(0, 3).map(c => ({ ...c, foto: c.foto })) : this.lista(im, 3);
    return `<div class="live-row">
        ${st.agora ? `<span class="pulse"></span><b>${st.agora} visita${st.agora > 1 ? 's' : ''} agora</b><i>·</i>` : ''}
        <span>${st.hoje} visitaram hoje</span><i>·</i><span>${st.corretores} corretores</span>
      </div>
      <div class="live-brokers">${cs.map(c => `<span class="av" style="background:${c.cor || '#ccc'}" title="${c.nome}">${c.foto ? `<img src="${c.foto}" alt="">` : c.ini}${c.online ? '<em></em>' : ''}</span>`).join('')}
        <button class="btn btn-dark sm" id="btnCall">Chamar corretor</button></div>${im.lancamento ? '<div class="lanc-acts"><button class="btn btn-ghost sm" id="btnSoPredio">' + (this.soPredio === im ? 'Voltar ao mapa' : 'Ver só o prédio') + '</button><button class="btn btn-ghost sm" id="btnAjustar">Ajustar posição</button></div>' : ''}`;
  }
  /** Liga os botões do card (chamar corretor; nos lançamentos: só o prédio e ajustar posição). */
  ligar(im) {
    const $ = id => document.getElementById(id);
    if ($('btnCall')) $('btnCall').onclick = () => ctx.config.whatsapp ? window.open(ctx.config.whatsapp(im), '_blank', 'noopener') : ctx.agenda ? ctx.agenda.abrir(im) : this.chamar(im);
    if ($('btnSoPredio')) $('btnSoPredio').onclick = () => { this.soOPredio(this.soPredio === im ? null : im); $('btnSoPredio').textContent = this.soPredio ? 'Voltar ao mapa' : 'Ver só o prédio'; };
    if ($('btnAjustar')) $('btnAjustar').onclick = () => this.ajustar(im);
  }

  // ---------------------------------------------------------------- "ver só o prédio"
  /** Esconde o Google Earth e mostra só a maquete (sólida) sobre uma base limpa, com a câmera orbitando.
   *  Base da próxima fase: prédios 3D próprios com plantas e walkthroughs. */
  soOPredio(im) {
    const T = ctx.world.tiles.group;
    if (!im) {
      T.visible = true; if (this.base) this.base.visible = false;
      for (const H of this.holos) H.m.material.uniforms.uObra.value = H.obra0;
      this.soPredio = null; document.body.classList.remove('so-predio'); ctx.travel.cancel(); return;
    }
    const H = this.holos.find(h => h.im === im); if (!H || H.h == null) return toast('A maquete ainda está carregando.');
    this.soPredio = im; T.visible = false; document.body.classList.add('so-predio');
    for (const h of this.holos) h.m.material.uniforms.uObra.value = h === H ? 1.01 : h.obra0;
    if (!this.base) {
      const g = new THREE.CircleGeometry(220, 72), m = new THREE.MeshBasicMaterial({ color: 0xe9ecf1, transparent: true, opacity: .96 });
      this.base = new THREE.Mesh(g, m); this.base.renderOrder = 1; this.base.frustumCulled = false;
      const grade = new THREE.PolarGridHelper(220, 12, 10, 72, 0xc7ccd4, 0xd5d9df); grade.rotation.x = Math.PI / 2; grade.position.z = .05; this.base.add(grade);
      ctx.scene.add(this.base);
    }
    this.base.visible = true; this.base.position.copy(H.m.position);
    const b = ctx.world.basisAt(im.lat, im.lon); this.base.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(b.E, b.N, b.U));
    ctx.travel.flyTo({ lat: im.lat, lon: im.lon, h: H.h, dist: 120 + im.andares * 7, pitch: -22, heading: null, orbit: true, orbitSpeed: 2, cancellable: true });
  }

  // ---------------------------------------------------------------- ajustar posição do lançamento
  ajustar(im) {
    const H = this.holos.find(h => h.im === im); if (!H) return;
    let bar = document.getElementById('ajBar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'ajBar'; bar.className = 'aj-bar glass-solid'; document.body.appendChild(bar); }
    bar.innerHTML = '<b>Ajustando: ' + im.titulo + '</b><span>Clique no mapa para mover</span>'
      + '<button class="btn btn-ghost sm" data-r="-15">⟲ 15°</button><button class="btn btn-ghost sm" data-r="15">⟳ 15°</button>'
      + '<button class="btn btn-ghost sm" data-c="1">Copiar JSON</button><button class="btn btn-dark sm" data-s="1">Salvar</button><button class="btn btn-ghost sm" data-x="1">Cancelar</button>';
    bar.classList.add('on');
    const orig = { lat: im.lat, lon: im.lon, rot: im.rot || 0 }, el = ctx.renderer.domElement; let down = null;
    const pd = e => { down = { x: e.clientX, y: e.clientY }; };
    const pu = e => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const p = ctx.world.raycastScreen(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)); if (!p) return;
      const ll = ctx.world.sceneToLL(p); im.lat = ll.lat; im.lon = ll.lon; im.real = { lat: ll.lat, lon: ll.lon }; H.ok = false; H.h = null;
      ctx.imoveis.mover(im, ll.lat, ll.lon);
    };
    el.addEventListener('pointerdown', pd); el.addEventListener('pointerup', pu);
    const fim = () => { el.removeEventListener('pointerdown', pd); el.removeEventListener('pointerup', pu); bar.classList.remove('on'); };
    bar.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.r) im.rot = ((im.rot || 0) + Number(b.dataset.r) + 360) % 360;
      if (b.dataset.c) { navigator.clipboard?.writeText(JSON.stringify({ id: im.id, lat: +im.lat.toFixed(6), lng: +im.lon.toFixed(6), rot: im.rot || 0 })); toast('Copiado: cole em data/lancamentos.json'); }
      if (b.dataset.s) { store('we_lanc_' + im.id, { lat: im.lat, lon: im.lon, rot: im.rot || 0 }); toast('Posição salva neste aparelho'); fim(); }
      if (b.dataset.x) { im.lat = orig.lat; im.lon = orig.lon; im.rot = orig.rot; H.ok = false; H.h = null; ctx.imoveis.mover(im, orig.lat, orig.lon); fim(); }
    };
  }
  /** Texto curto para a prévia do pin (hover). */
  hoverText(im) {
    if (ctx.config.whatsapp) return im.lancamento ? `${im.fase}` : `${im.quartos || '—'} qts · ${im.area_m2 || '—'} m²`;
    const st = this.stats(im);
    const base = im.lancamento ? `${im.fase} · entrega ${im.entrega}` : `${im.quartos} qts · ${im.area_m2} m²`;
    return `${base}<br>${st.agora ? '● ' + st.agora + ' visitando agora · ' : ''}${st.hoje} hoje · ${st.corretores} corretores`;
  }
  /** Chamar corretor: sessão acompanhada (demonstração) com contato protegido. */
  chamar(im) {
    const cs = this.lista(im, 3);
    openModal(`<h3>Visita acompanhada</h3>
      <p class="muted">Um corretor conduz você pelo imóvel aqui no MAFUZ Earth, ao vivo. Leva de 5 a 10 minutos.</p>
      <div class="brk-list">${cs.map((c, i) => `<button class="brk" data-i="${i}"><span class="av" style="background:${c.cor}">${c.ini}${c.online ? '<em></em>' : ''}</span>
        <span class="t"><b>${c.nome}</b><small>★ ${c.nota} · responde em ~${c.resp} min ${c.online ? '· online' : ''}</small></span><span class="go">Chamar</span></button>`).join('')}</div>
      <p class="fine">🔒 Contato protegido: ligações e WhatsApp passam pelo número da MAFUZ. Ninguém vê o seu número. <i>(corretores de exemplo)</i></p>
      <div class="mrow"><button class="btn btn-ghost" data-close>Agora não</button></div>`);
    document.querySelectorAll('.brk').forEach(b => b.onclick = () => {
      const c = cs[+b.dataset.i];
      document.getElementById('modal').classList.remove('open');
      toast(`Conectando você com ${c.nome}… (demonstração)`, 3500);
      setTimeout(() => toast(`${c.nome.split(' ')[0]} entrou na sessão · vocês estão vendo o mesmo imóvel`, 4500), 3600);
    });
  }

  // ---------------------------------------------------------------- hologramas de lançamento
  holograma(im) {
    if (!this.geo) { (this.pend || (this.pend = [])).push(im); return; }
    if (this.holos.some(h => h.im === im)) return;
    const obra = im.fase === 'Em obras' ? .55 + (semente(im.id) % 20) / 100 : 0;
    const altura = 8 + 20 * 3.1 + 9, escala = im.andares / 20;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: this.uT, uObra: { value: obra }, uAlt: { value: altura }, uCor: { value: new THREE.Color('#8fe9ff') } },
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        varying float vH; varying vec3 vN, vV;
        void main(){ vH = position.y; vec4 wp = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <logdepthbuf_pars_fragment>
        uniform float uT, uObra, uAlt; uniform vec3 uCor; varying float vH; varying vec3 vN, vV;
        void main(){
          #include <logdepthbuf_fragment>
          float h = vH / uAlt;
          float fres = pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.);
          float andar = 1. - smoothstep(.0, .08, abs(fract(vH / 3.1) - .5) * 2. - .84);
          float scan = smoothstep(.06, 0., abs(h - fract(uT * .12))) * .8;
          if (h < uObra) { gl_FragColor = vec4(vec3(.86, .88, .9) * (.7 + .3 * fres), .92); return; } // parte já construída
          float a = .08 + fres * .55 + andar * .22 + scan;
          gl_FragColor = vec4(uCor * (.6 + andar * .6 + scan), a);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending
    });
    const m = new THREE.Mesh(this.geo, mat); m.frustumCulled = false; m.renderOrder = 6; m.visible = false;
    m.scale.set(1, escala, 1);
    ctx.scene.add(m);
    this.holos.push({ im, m, h: null, obra0: obra });
  }
  update(dt) {
    this.uT.value += dt;
    const s = ctx.state, w = ctx.world;
    for (const H of this.holos) {
      const longe = (haversine(s.camLL, H.im) > 6000 || s.camLL.h > 30000) && this.soPredio !== H.im;
      H.m.visible = !longe && ctx.imoveis?.pins.kindOn.imovel !== false;
      if (longe) continue;
      if (!H.ok && (this._k = (this._k || 0) + 1) % 10 === 0) {
        const g = w.groundSample(H.im.lat, H.im.lon, H.h ?? s.groundH);
        if (g) { H.h = g.h; H.ok = g.r <= FINE; }
      }
      if (H.h == null) { H.m.visible = false; continue; }
      // assenta no terreno (o raio pode bater no telhado do que existe hoje: desce até o chão do DEM)
      const chao = Math.min(H.h, ctx.terrain?.groundEll(H.im.lat, H.im.lon) ?? H.h);
      w.llToScene(H.im.lat, H.im.lon, chao, H.m.position);
      const b = w.basisAt(H.im.lat, H.im.lon);
      H.m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(b.E, b.U, b.N.clone().negate()));
      if (H.im.rot) H.m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -H.im.rot * Math.PI / 180));
    }
  }
}
