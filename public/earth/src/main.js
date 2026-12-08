// MAFUZ Earth (base: Windoor Earth) · inicialização, laço de quadro e intro cinematográfica
// (do espaço até a sua rua, com o céu e o clima de agora).
import * as THREE from 'three';
import { ctx, $, isTouch, toast, fatal, haversine, store, R2D } from './core.js';
import { World } from './world.js';
import { updateGround } from './ground.js';
import { SkySystem } from './sky.js';
import { Weather } from './weather.js';
import { Post } from './post.js';
import { Flight } from './flight.js';
import { Travel } from './travel.js';
import { Pins } from './pins.js';
import { Places } from './places.js';
import { Imoveis } from './imoveis.js';
import { Route } from './route.js';
import { Premium } from './premium.js';
import { Panel } from './panel.js';
import { Audio } from './audio.js';
import { CityLights } from './citylights.js';
import { Terrain } from './terrain.js';
import { Ocean } from './ocean.js';
import { Pedestres } from './pedestres.js';
import { Trilha } from './trilha.js';
import { Avioes } from './avioes.js';
import { Onibus } from './onibus.js';
import { Barcos } from './barcos.js';
import { Rotina } from './rotina.js';
import { Estudio } from './estudio.js';
import { Navbar } from './navbar.js';
import { Agenda } from './agenda.js';
import { Publicidade } from './publicidade.js';
import { vistaBonita } from './travel.js';
import { Vitrine } from './vitrine.js';
import { Capsula } from './capsula.js';
import { Apresentacao } from './apresentacao.js';
import { LiveTraffic } from './livetraffic.js';
import { Measure } from './measure.js';
import { Trees } from './trees.js';
import { Tours } from './tours.js';
import { Diag } from './diag.js';
import { Traffic } from './traffic.js';
import { readHash } from './auth.js';
import { rotaLocal } from './api-local.js';

const VILA_DA_SERRA = { lat: -19.9794, lon: -43.9420, nome: 'Vila da Serra · Nova Lima' };

/**
 * MAFUZ Earth (demo): a configuração vem da página /earth da plataforma, que só
 * abre para quem está logado: chave do Google, catálogo real da MAFUZ e o
 * endereço da API (função earth-api, que também exige login).
 * Aberto direto, sem a plataforma em volta, o Earth não inicia.
 */
async function loadConfig() {
  let cfg = null;
  try { cfg = window.parent !== window ? window.parent.__MAFUZ_EARTH__ : null; } catch (e) { cfg = null; }
  if (!cfg) return {};
  // As chamadas "api/..." do Earth vão para a função earth-api, com a sessão de quem está vendo.
  const nativo = window.fetch.bind(window);
  window.fetch = (u, init = {}) => {
    if (typeof u === 'string' && u.startsWith('api/')) {
      const [rota, qs] = u.slice(4).split('?');
      if (['lugar', 'vias', 'onibus'].includes(rota)) return rotaLocal(rota, qs);
      const tok = cfg.token?.() || '';
      return nativo(`${cfg.api}?rota=${encodeURIComponent(rota)}${qs ? '&' + qs : ''}`, { ...init, headers: { ...(init.headers || {}), apikey: cfg.anon, Authorization: 'Bearer ' + tok } });
    }
    return nativo(u, init);
  };
  return cfg;
}

async function boot() {
  ctx.config = await loadConfig();
  const key = String(ctx.config.googleMapsApiKey || '').trim();
  if (!key) { fatal('Acesso restrito: o MAFUZ Earth abre pela plataforma da MAFUZ, com login.'); return; }

  // ---- renderer / cena / câmera ----
  const renderer = ctx.renderer = new THREE.WebGLRenderer({ antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setSize(innerWidth, innerHeight);
  $('app').appendChild(renderer.domElement);
  const scene = ctx.scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xbcc8d6, 2e-5);
  const camera = ctx.camera = new THREE.PerspectiveCamera(isTouch ? 62 : 55, innerWidth / innerHeight, .5, 4e8);

  const world = ctx.world = new World(key);
  const start = VILA_DA_SERRA;
  world.setOrigin(start.lat, start.lon);
  // começa no espaço, a ~12 mil km, olhando para o Brasil
  world.llToScene(start.lat - 6, start.lon + 4, 1.25e7, camera.position);
  camera.up.copy(world.upAt(camera.position));
  camera.lookAt(world.llToScene(start.lat, start.lon, 0));

  const sky = ctx.sky = new SkySystem(); sky.updateAtmoCenter();
  const weather = ctx.weather = new Weather(sky);
  const post = ctx.post = new Post();
  post.setLevel(ctx.state.level, true);
  const flight = ctx.flight = new Flight();
  const travel = ctx.travel = new Travel();
  const pins = new Pins();
  const places = ctx.places = new Places(pins);
  const imoveis = ctx.imoveis = new Imoveis(pins);
  const route = ctx.route = new Route();
  ctx.measure = new Measure(pins);
  const premium = ctx.premium = new Premium(pins);
  const terrain = ctx.terrain = new Terrain();
  const city = ctx.city = new CityLights();
  const ocean = ctx.ocean = new Ocean(); ocean.init();
  city.load().catch(e => console.warn('luzes da cidade', e));
  const pedestres = ctx.pedestres = new Pedestres();
  ctx.trilha = new Trilha();
  ctx.rotina = new Rotina();
  const vitrine = ctx.vitrine = new Vitrine();
  const capsula = ctx.capsula = new Capsula();
  ctx.apresentacao = new Apresentacao();
  ctx.navbar = new Navbar();
  ctx.agenda = new Agenda();
  const publicidade = ctx.publicidade = new Publicidade();
  const avioes = ctx.avioes = new Avioes(), onibus = ctx.onibus = new Onibus(), barcos = ctx.barcos = new Barcos();
  const traffic = ctx.traffic = new Traffic(); // carrega só depois do clique (não disputa banda com a intro)
  const live = ctx.live = new LiveTraffic();
  const trees = ctx.trees = new Trees();
  const tours = ctx.tours = new Tours();
  const diag = ctx.diag = new Diag();
  renderer.info.autoReset = false; // o composer faz vários passes: soma o quadro inteiro
  const audio = ctx.audio = new Audio();
  const panel = ctx.panel = new Panel({ weather, places, post, imoveis, premium, pins, audio, sky });
  // modo estúdio: toda entrada às 15h, céu limpo, sem pins na descida; dados reais só com o botão "sincronizar"
  const estudio = ctx.estudio = new Estudio(panel, weather); estudio.iniciar();
  addEventListener('resize', () => post.resize());
  if (store('we_quality') && store('we_quality') !== 'auto') post.setLevel(store('we_quality'), true);
  // modo de teste (?teste=1): qualidade fixa "alta", sem som e sem ajuste automático (resultados comparáveis)
  ctx.state.teste = new URLSearchParams(location.search).has('teste');
  if (ctx.state.teste) { post.setLevel('alta', true); ctx.state.quality = 'alta'; }

  // clima e fuso de onde a intro começa (gratuito, rápido)
  weather.fetchReal(true);

  // ---- laço ----
  const clock = new THREE.Clock();
  const fwd = new THREE.Vector3(), up = new THREE.Vector3();
  let frame = 0;
  // cada sistema roda isolado: um erro num módulo (trânsito, mar, rota…) é registrado uma vez e
  // NÃO derruba o laço (o setAnimationLoop só agenda o próximo quadro se o callback terminar)
  const falhas = new Map();
  const seguro = (nome, fn) => {
    try { fn(); } catch (e) {
      const n = (falhas.get(nome) || 0) + 1; falhas.set(nome, n);
      if (n === 1) console.error('[' + nome + '] falhou e foi isolado:', e);
    }
  };
  ctx.falhas = falhas;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), .1);
    if (ctx.pausado) return;   // dentro do imóvel (walkthrough): o mundo não desenha
    frame++;
    renderer.info.reset(); diag.begin();
    seguro('voo', () => flight.update(dt));
    seguro('viagem', () => travel.update(dt));
    seguro('tours', () => tours.update(dt));
    seguro('relevo', () => terrain.update());
    seguro('chão', () => updateGround(flight, dt));
    diag.mark('câmera e chão');
    // rumo da câmera (para bússola e buscas à frente)
    camera.getWorldDirection(fwd); world.upAt(camera.position, up);
    const b = world.basis;
    if (frame % 10 === 0) world.basisAt(ctx.state.camLL.lat, ctx.state.camLL.lon, b);
    ctx.state.heading = (Math.atan2(fwd.dot(b.E), fwd.dot(b.N)) * R2D + 360) % 360;
    // recentra a origem quando a câmera se afasta (precisão de float), fora de cinemáticas
    if (!ctx.state.busy && ctx.state.camLL.h < 50000 && frame % 30 === 0 && haversine(world.origin, ctx.state.camLL) > 12000) world.setOrigin(ctx.state.camLL.lat, ctx.state.camLL.lon);
    camera.near = Math.min(Math.max(ctx.state.agl * .002, .3), 2000);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    diag.mark('câmera e chão');
    seguro('tiles', () => world.update(dt)); diag.mark('tiles + BVH');
    seguro('céu', () => sky.update(dt)); seguro('clima', () => weather.update(dt)); diag.mark('céu e clima');
    seguro('pins', () => pins.update()); seguro('lugares', () => places.update(dt)); seguro('imóveis', () => imoveis.update()); seguro('vitrine', () => vitrine.update(dt)); seguro('rota', () => route.update(dt)); diag.mark('pins e rotas');
    seguro('premium', () => premium.update(dt)); seguro('luzes', () => city.update(dt)); seguro('mar', () => ocean.update(dt)); seguro('árvores', () => trees.update(dt)); diag.mark('camada premium');
    seguro('trânsito', () => traffic.update(dt)); // no celular, pedestres/ônibus/barcos animam a 30 Hz (quadros alternados): metade do custo, imperceptível
    const meio = isTouch && frame % 2 === 1;
    if (!meio) seguro('pedestres', () => pedestres.update(isTouch ? dt * 2 : dt)); seguro('trânsito ao vivo', () => live.update(dt)); seguro('aviões', () => avioes.update(dt)); if (!(isTouch && frame % 2 === 0)) { seguro('ônibus', () => onibus.update(isTouch ? dt * 2 : dt)); seguro('barcos', () => barcos.update(isTouch ? dt * 2 : dt)); } diag.mark('trânsito');
    seguro('painel', () => panel.update(dt)); seguro('estúdio', () => estudio.update()); seguro('publicidade', () => publicidade.update(dt)); seguro('trilha', () => ctx.trilha.update()); seguro('áudio', () => audio.update(dt)); seguro('intro', () => intro.tick(dt)); diag.mark('painel e áudio');
    seguro('qualidade', () => post.adapt(dt));
    seguro('render', () => { const trocou = capsula.antes(dt); try { post.render(dt); } finally { capsula.depois(trocou); } }); diag.mark('render (GPU submit)');
    diag.frame(dt);
  });

  // ---- intro ----
  const intro = {
    t: 0, ready: false, started: false, flying: false,
    tick(dt) {
      this.t += dt;
      if (this.flying) return;
      // só a Terra, centralizada, girando devagar em torno do próprio eixo
      if (!this.axis) {
        this.center = new THREE.Vector3().applyMatrix4(world.tiles.group.matrixWorld);
        this.axis = new THREE.Vector3().subVectors(world.llToScene(89.9, 0, 0), world.llToScene(-89.9, 0, 0)).normalize();
      }
      camera.position.sub(this.center).applyAxisAngle(this.axis, -dt * .012).add(this.center);
      camera.up.copy(this.axis);
      camera.lookAt(this.center);
      // anel de carregamento em volta do botão
      const pct = Math.min(1, world.models / 18);
      $('introBar').style.strokeDashoffset = String(301.6 * (1 - pct));
      if (!this.ready && (pct >= 1 || this.t > 9)) {
        this.ready = true; $('intro').classList.add('ready');
        if (readHash().imovel) setTimeout(() => this.go(true), 400); // volta da criação de conta: entra direto
      }
    },
    async go(fromHash) {
      if (this.started) return; this.started = true;
      audio.start();
      $('intro').classList.add('go');
      // pede a localização já no clique (o navegador mostra a permissão na hora)
      const apres = ctx.state.apresentacao;
      const posP = readHash().imovel || apres ? Promise.resolve(null) : new Promise(res => {
        if (!navigator.geolocation) return res(null);
        // o prazo do navegador só conta depois da permissão: sem resposta da pessoa, segue em 8 s
        setTimeout(() => res(null), 8000);
        navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lon: p.coords.longitude }), () => res(null), { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
      });
      const finish = () => {
        estudio.pousou();
        ctx.state.ready = true; flight.enabled = true;
        $('intro').classList.add('out');
        ['rail', 'hud', 'compass', 'btnMeasure', 'buscaLocal'].forEach(id => $(id).classList.remove('hidden'));
        if (apres) { ctx.apresentacao.rodar(); return; }
        if (!fromHash) setTimeout(() => toast(isTouch ? 'Joystick para voar · arraste para olhar · toque nos imóveis' : 'W A S D para voar · arraste para olhar · H mostra os controles', 5200), 600);
      };
      await imoveis.load();
      premium.load().catch(e => console.warn('premium', e));
      traffic.load().catch(e => console.warn('trânsito', e));
      live.load().catch(e => console.warn('trânsito ao vivo', e));
      trees.load().catch(e => console.warn('árvores', e));
      tours.init().catch(e => console.warn('tours', e));
      // link de imóvel (compartilhado ou volta da criação de conta): vai direto a ele
      if (readHash().imovel && await imoveis.resumeFromHash(finish)) { this.flying = true; $('intro').classList.add('out'); return; }
      // localização do usuário (com prazo) → voo do espaço até ela
      const pos = await posP;
      let dest = VILA_DA_SERRA;
      if (pos) { ctx.state.userLL = pos; dest = { ...pos, nome: 'Você está aqui' }; }
      else if (!apres) toast('Sem acesso à localização: começando pela Vila da Serra.', 4000);
      ctx.state.placeName = dest.nome;
      const probe = await Weather.probe(dest.lat, dest.lon);
      if (probe) { ctx.state.utcOffset = probe.utcOffset; ctx.state.tz = probe.tz; ctx.state.demH = probe.elev; }
      if (haversine(world.origin, dest) > 50000) world.setOrigin(dest.lat, dest.lon);
      this.flying = true;
      $('intro').classList.add('out');
      // vista de abertura: na Vila da Serra é a "assinatura" escolhida pelo João (sobre o BH Shopping,
      // olhando as torres do Vila da Serra: 233 m do solo, rumo 152°, −25°); em outras cidades, vista bonita automática
      const assinatura = haversine(dest, VILA_DA_SERRA) < 4000;
      const vista = assinatura ? { lat: -19.9767, lon: -43.943684, dist: 551, pitch: -25, heading: 152.3 } : { lat: dest.lat, lon: dest.lon, ...(await vistaBonita(dest.lat, dest.lon)) };
      travel.flyTo({ lat: vista.lat, lon: vista.lon, h: null, guessH: probe ? probe.elev : 800, dist: vista.dist, pitch: vista.pitch, heading: vista.heading, dur: 11, cancellable: false, respiro: !assinatura,
        onArrive: () => { weather.fetchReal(true); finish(); } });
      // durante a descida: mostra o painel ao passar de 30 km
      const t0 = setInterval(() => { if (ctx.state.camLL.h < 30000) { ['rail', 'hud', 'compass', 'btnMeasure', 'buscaLocal'].forEach(id => $(id).classList.remove('hidden')); clearInterval(t0); } }, 300);
    }
  };
  $('btnEntrar').onclick = () => { ctx.trilha.inicio(); intro.go(false); };
  // apresentação guiada: o sistema assume o voo e mostra tudo (Nova Lima → Rio → Alpes suíços)
  $('btnApres').onclick = () => { ctx.trilha.inicio(); ctx.state.apresentacao = true; ctx.apresentacao.preparar(); intro.go(false); };
  addEventListener('hashchange', () => { const h = readHash(); if (h.imovel && ctx.state.ready) { const im = imoveis.byId(h.imovel); if (im) imoveis.open(im); } });
  window.WindoorEarth = { ctx, abrirImovel: id => { const im = imoveis.byId(id); if (im) imoveis.open(im); }, voarPara: (lat, lon) => travel.flyTo({ lat, lon, dist: 700, pitch: -30 }) };
}

boot().catch(e => { console.error(e); fatal('Erro ao iniciar: ' + e.message); });
