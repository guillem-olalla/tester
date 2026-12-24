// El servicio del tester: guarda abiertos los navegadores de cada agente y es lo único que ellos pueden tocar.
// Los agentes hablan con él por t.mjs (un socket o, en Windows, una tubería; nunca un puerto: el navegador que manejan no
// puede llegar aquí).
// Reparte los papeles con código: el validador no ve cómo se encontró un fallo, y el redactor no toca la aplicación.
//   node sistema/pasada.mjs servicio     lo arranca con los permisos de permisos.mjs
import http from 'node:http';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pedirCopia } from './copia.mjs';
import { HERRAMIENTA, socketDe } from './enlace.mjs';
import { lanzarNavegador, Sesion, Imposible } from './motor/navegador.mjs';
import { ejecutar, renglon, validarGuion } from './motor/guion.mjs';
import { avisoPuertos, exigirLocal, Tope, Limite } from './motor/limites.mjs';
import { SelectorMalo } from './motor/selector.mjs';
import { medirMapa } from './medidas.mjs';

const AQUI = new URL('.', import.meta.url);
export const CATEGORIAS = ['acciones', 'datos', 'estado', 'concurrencia', 'red', 'bloqueos', 'movil', 'accesibilidad', 'rendimiento'];
export const GRAVEDADES = ['grave', 'media', 'leve'];
// Qué puede pedir cada papel. `solo` es la referencia: el mismo modelo con el mismo navegador y sin el sistema.
export const ORDENES = {
  explorador: ['papel', 'ayuda', 'actuar', 'mapa', 'seguridad'],
  rompedor: ['papel', 'ayuda', 'actuar', 'medir', 'probar', 'anotar', 'devueltos', 'corregir', 'visto', 'seguridad'],
  validador: ['papel', 'ayuda', 'pendientes', 'probar_hallazgo', 'veredicto'],
  redactor: ['papel', 'confirmados', 'informe'],
  medidor: ['medir_mapa'],
  solo: ['papel', 'ayuda', 'actuar', 'probar', 'anotar', 'corregir', 'visto', 'seguridad'],
};
const papelDe = (agente) => agente.replace(/-.*$/, '');
export class Pedido extends Error {}                          // el agente ha pedido algo mal: se le explica y no gasta

export class Pasada {
  constructor(dir, navegador) {
    this.dir = dir; this.navegador = navegador; this.sesiones = new Map();
    this.conf = JSON.parse(readFileSync(`${dir}/config.json`, 'utf8'));
    exigirLocal(this.conf.fabrica);
    this.estado = existsSync(`${dir}/estado.json`) ? JSON.parse(readFileSync(`${dir}/estado.json`, 'utf8')) : { gastadas: {}, hallazgos: [], mapa: null, seguridad: [], n: 0, inicio: Date.now() };
    const total = Object.values(this.estado.gastadas).reduce((a, b) => a + b, 0);
    this.tope = new Tope({ acciones: this.conf.acciones, ms: this.conf.minutos * 60000, gastadas: total, inicio: this.estado.inicio });
    // Lo que puede abrir el navegador además de la copia, y qué puertos locales se le han negado: sale en el informe.
    this.valla = { puertos: this.conf.puertos, alBloquear: (puerto) => { const l = this.estado.puertos_bloqueados ??= []; if (!l.includes(puerto)) { l.push(puerto); this.guardar(); } } };
    for (const d of ['capturas', 'pantallas']) mkdirSync(`${dir}/${d}`, { recursive: true });
  }

  guardar() { writeFileSync(`${this.dir}/estado.json`, JSON.stringify(this.estado)); }
  apuntar(linea) { appendFileSync(`${this.dir}/registro.jsonl`, `${JSON.stringify(linea)}\n`); }

  // El tope de un agente: su parte del reparto y, por encima, lo que quede de la pasada.
  topeDe(agente) {
    const yo = this, parte = this.conf.reparto?.[agente] ?? Infinity;
    return { gastar(n = 1) {
      const van = yo.estado.gastadas[agente] ?? 0;
      if (van + n > parte) throw new Limite(`has gastado tus ${parte} acciones`);
      yo.tope.gastar(n); yo.estado.gastadas[agente] = van + n;
    }, quedan: () => Math.min(parte - (yo.estado.gastadas[agente] ?? 0), yo.tope.quedan()) };
  }

  async copia() {
    try { return await pedirCopia(this.conf.fabrica); } catch (e) { if (e instanceof Limite) throw e; throw new Pedido('no se ha podido arrancar una copia de la aplicación'); }
  }

  async sesion(agente, nueva) {
    let s = this.sesiones.get(agente);
    if (s && !nueva) return s;
    await s?.cerrar(); await s?.copia?.soltar();
    const copia = await this.copia();
    s = await new Sesion({ navegador: this.navegador, url: copia.url, tope: this.topeDe(agente), ...this.valla }).abrir(); s.copia = copia;
    s.numero = (this.sesiones.get(agente)?.numero ?? 0) + 1; this.sesiones.set(agente, s);
    await this.registrar(agente, `${agente}/${s.numero}`)({ a: 'ir', url: s.base }, s, await s.hacer({ a: 'ir', url: s.base }));
    return s;
  }

  // Devuelve una función que apunta cada acción con lo que se vio después: de aquí sale la cobertura.
  registrar(agente, sesion) {
    return async (accion, s, r) => {
      const { linea, vista } = await renglon(accion, s, r), huella = createHash('sha1').update(vista.arbol).digest('hex').slice(0, 16), archivo = `${this.dir}/pantallas/${huella}.txt`;
      if (!existsSync(archivo)) writeFileSync(archivo, vista.arbol);
      this.apuntar({ n: ++this.estado.n, t: Date.now() - this.estado.inicio, agente, sesion, ...linea, pantalla: huella });
      return vista;
    };
  }

  async actuar(agente, { espero, acciones, ver = 'cambios' }) {
    if (!Array.isArray(acciones) || !acciones.length || acciones.length > 25) throw new Pedido('manda «acciones»: una lista de 1 a 25 pasos');
    if (papelDe(agente) === 'rompedor' && !String(espero ?? '').trim()) throw new Pedido('di en «espero» qué debería pasar, antes de verlo');
    this.apuntar({ intencion: true, agente, espero, acciones });          // se apunta antes de ver el resultado
    let s = await this.sesion(agente);
    const previa = s.ultimaVista, lineas = [];
    for (const [i, p] of acciones.entries()) {
      const etiqueta = `${i + 1}. ${p.a ?? p.c} ${p.en ?? p.url ?? p.modo ?? p.hay ?? p.no_hay ?? p.tecla ?? ''}`.trim(), desde = s.sucesos.length;
      try {
        if (p.a === 'copia_nueva') { s = await this.sesion(agente, true); lineas.push(`${i + 1}. copia nueva, desde cero`); continue; }
        if (p.a === 'captura') { const f = `${this.dir}/capturas/${agente}-${this.estado.n}-${i}.png`; await s.captura(f); lineas.push(`${i + 1}. captura en ${f}`); continue; }
        if (p.c) { const m = await s.comprobar(p); lineas.push(`${etiqueta}: ${m ? `NO se cumple: ${m}` : 'se cumple'}`); continue; }
        let r;
        try { r = await s.hacer(p); } catch (e) { if (e instanceof Imposible) await this.registrar(agente, `${agente}/${s.numero}`)(p, s, { imposible: e.message }); throw e; }
        await this.registrar(agente, `${agente}/${s.numero}`)(p, s, r);
        lineas.push(`${etiqueta} · ${r.ms} ms${r.cargando ? ' (sigue cargando)' : ''}`);
      } catch (e) {
        lineas.push(`${etiqueta}: NO se ha podido: ${e.message}`);
        if (e instanceof Limite || i < acciones.length - 1) lineas.push('(el resto no se ha hecho)');
        break;
      } finally { for (const x of s.sucesos.slice(desde)) lineas.push(`   ! ${x.tipo}: ${x.texto}`); }
    }
    this.guardar();
    const v = await s.instantanea(60000);
    s.ultimaVista = v;
    lineas.push(`--- ${v.url} · «${v.titulo}» · ancho ${s.pagina.viewportSize()?.width}${s.pestanas.length > 1 ? ` · pestaña ${s.actual + 1} de ${s.pestanas.length}` : ''}${s.puerta.red.modo !== 'normal' ? ` · red ${s.puerta.red.modo}` : ''}${v.foco ? ` · foco: ${v.foco}` : ''} · te quedan ${this.topeDe(agente).quedan()} acciones`);
    if (ver !== 'nada') lineas.push(recortar(ver === 'cambios' ? diferencia(previa, v) : compactar(v.arbol), ver === 'todo' ? 12000 : 4500));
    return lineas.join('\n');
  }

  async probarGuion(agente, guion, veces, captura) {
    const mal = validarGuion(guion);
    if (mal) throw new Pedido(`guion mal escrito: ${mal}`);
    const salidas = [];
    for (let i = 0; i < veces; i++) {
      const sesion = `${agente}/guion-${++this.estado.n}`, copia = await this.copia();
      try { salidas.push(await ejecutar({ navegador: this.navegador, url: copia.url, guion, tope: this.topeDe(agente), ...this.valla, alActuar: this.registrar(agente, sesion), captura: i === 0 ? captura : undefined })); } finally { await copia.soltar(); }
    }
    this.guardar();
    return salidas;
  }

  async cerrar() { for (const s of this.sesiones.values()) { await s.cerrar(); await s.copia?.soltar(); } this.sesiones.clear(); }
}

const recortar = (t, max) => (t.length > max ? `${t.slice(0, max)}\n… (recortado: ${t.length} letras; pide ver «todo» o busca algo concreto)` : t);
function diferencia(antes, ahora) {
  const entera = compactar(ahora.arbol);
  if (!antes || antes.url.split('?')[0] !== ahora.url.split('?')[0]) return entera;
  const a = compactar(antes.arbol).split('\n'), b = entera.split('\n'), en = (l) => l.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
  const ma = en(a), mb = en(b);
  const nuevas = b.filter((x) => { const k = ma.get(x) ?? 0; if (k) ma.set(x, k - 1); return !k; }), idas = a.filter((x) => { const k = mb.get(x) ?? 0; if (k) mb.set(x, k - 1); return !k; });
  if (!nuevas.length && !idas.length) return '(la pantalla no ha cambiado)';
  if (nuevas.length > b.length * 0.6) return entera;
  return ['(solo lo que ha cambiado; pide ver «todo» para la pantalla entera)', ...idas.slice(0, 25).map((x) => `- ${x}`), ...nuevas.map((x) => `+ ${x}`)].join('\n');
}

// La misma pantalla con menos letras: las filas no repiten sus celdas y cada enlace lleva su dirección al lado.
export function compactar(arbol) {
  const l = arbol.split('\n'), sal = [], sangria = (x) => (x ?? '').length - (x ?? '').trimStart().length;
  for (let i = 0; i < l.length; i++) {
    let x = l[i]; const hijo = l[i + 1], conHijos = sangria(hijo) > sangria(x);
    if (/^\s*- (row|cell|gridcell|listitem) ".*":$/.test(x) && conHijos) x = x.replace(/ ".*":$/, ':');
    const url = conHijos && /^\s*- \/url: (.*)$/.exec(hijo);
    if (url) {
      const s = sangria(hijo); i++;
      if (/^\s*- text: /.test(l[i + 1] ?? '') && sangria(l[i + 1]) === s && sangria(l[i + 2]) < s) i++;
      x = `${x.replace(/:$/, '')} → ${url[1]}${sangria(l[i + 1]) >= s ? ':' : ''}`;
    }
    const celda = /^(\s*)- cell ("(?:[^"\\]|\\.)*")$/.exec(x), previa = sal.at(-1);
    if (celda && previa?.startsWith(`${celda[1]}- celdas `)) { sal[sal.length - 1] += ` | ${celda[2]}`; continue; }
    sal.push(celda ? `${celda[1]}- celdas ${celda[2]}` : x);
  }
  return sal.join('\n');
}

// Lo que ya han anotado los demás, para que nadie gaste en repetirlo. El validador no lo ve: a él no le dicen quién ni cómo.
const anotadosPorOtros = (p, agente, desde = 0) => p.estado.hallazgos.slice(desde).filter((h) => h.agente !== agente && h.estado !== 'retirado').map((h) => `- ${h.id}: ${h.titulo}`).join('\n');
const contarSalidas = (salidas) => salidas.map((r, i) => `${i + 1}.ª: ${r.resultado}${r.paso ? ` en el paso ${r.paso}: ${r.motivo}` : ''}${r.malEscrito ? ' (el guion está mal escrito)' : ''}`).join('\n');
const pantallaDe = (r) => (r.pantalla ? `\nAsí estaba la pantalla (${r.pantalla.url}):\n${recortar(compactar(r.pantalla.arbol), 2500)}` : '');
const pista = (agente) => `node ${HERRAMIENTA} <orden> <pasada> ${agente}`;

const OBRAS = {
  papel(p, agente) {
    const archivo = new URL(`papeles/${papelDe(agente)}.md`, AQUI), parte = p.conf.partes?.[agente];
    let t = readFileSync(archivo, 'utf8').replaceAll('{{descripcion}}', p.conf.descripcion).replaceAll('{{acciones}}', String(p.topeDe(agente).quedan())).replaceAll('{{orden}}', pista(agente).replace('<pasada>', p.conf.id));
    if (parte) t = t.replaceAll('{{parte}}', readFileSync(new URL(`papeles/partes/${parte}.md`, AQUI), 'utf8'));
    t = t.replaceAll('{{anotados}}', anotadosPorOtros(p, agente) || '(nada todavía)');
    return t.replaceAll('{{mapa}}', p.estado.mapa ? JSON.stringify(p.estado.mapa, null, 1) : '(todavía no hay mapa)');
  },
  ayuda: () => readFileSync(new URL('papeles/ayuda.md', AQUI), 'utf8'),
  actuar: (p, agente, d) => p.actuar(agente, d),
  async medir(p, agente, { anchos = [320, 375, 768, 1280] } = {}) {
    const s = await p.sesion(agente), suyo = s.pagina.viewportSize(), lineas = [];
    for (const v of await s.axe()) lineas.push(`accesibilidad · ${v.regla} (${v.impacto}): ${v.ayuda}. ${v.nodos.length} sitios, por ejemplo ${v.nodos[0].html}`);
    for (const ancho of anchos.slice(0, 6)) {
      await p.registrar(agente, `${agente}/${s.numero}`)({ a: 'pantalla', ancho }, s, await s.hacer({ a: 'pantalla', ancho, alto: ancho < 500 ? 667 : 800 }));
      const e = await s.encaje();
      lineas.push(`ancho ${ancho}: ${e.length ? e.slice(0, 6).map((x) => x.texto).join(' | ') : 'todo cabe y se alcanza'}`);
    }
    await s.pagina.setViewportSize(suyo); p.guardar();
    return lineas.join('\n');
  },
  async probar(p, agente, { guion, veces = 1 }) {
    const r = await p.probarGuion(agente, guion, Math.min(Math.max(1, veces), 3));
    return `${contarSalidas(r)}${pantallaDe(r.at(-1))}\nTe quedan ${p.topeDe(agente).quedan()} acciones.`;
  },
  async anotar(p, agente, h) {
    for (const c of ['titulo', 'esperado', 'ocurrido']) if (!String(h?.[c] ?? '').trim()) throw new Pedido(`falta «${c}»`);
    if (!CATEGORIAS.includes(h.categoria)) throw new Pedido(`categoría: una de ${CATEGORIAS.join(', ')}`);
    if (!GRAVEDADES.includes(h.gravedad)) throw new Pedido(`gravedad: una de ${GRAVEDADES.join(', ')}`);
    const id = `H${String(p.estado.hallazgos.length + 1).padStart(2, '0')}`;
    const hueco = { id, agente, titulo: h.titulo, categoria: h.categoria, gravedad: h.gravedad, esperado: h.esperado, ocurrido: h.ocurrido, guion: h.guion, estado: 'nuevo', ronda: 1, historia: [] };
    const mal = validarGuion(h.guion); if (mal) throw new Pedido(`guion mal escrito: ${mal}`);
    p.estado.hallazgos.push(hueco);                              // se guarda el sitio antes de probar: hay varios agentes a la vez
    let r;
    try { [r] = await p.probarGuion(agente, h.guion, 1, `${p.dir}/capturas/${id}.png`); } catch (e) { if (!(e instanceof Limite)) throw e; p.guardar(); return `${id} anotado sin probar el guion: ${e.message}`; }
    hueco.alAnotar = { resultado: r.resultado, paso: r.paso, motivo: r.motivo }; p.guardar();
    const desde = (p.contado ??= {})[agente] ?? 0, otros = papelDe(agente) === 'rompedor' ? anotadosPorOtros(p, agente, desde) : ''; p.contado[agente] = p.estado.hallazgos.length;
    return `${r.resultado === 'pasa' ? `${id} anotado, pero su guion PASA: así no demuestra nada. Corrígelo con «corregir» o retíralo.` : `${id} anotado. El guion ${r.resultado === 'falla' ? 'falla' : 'no se puede completar'} en el paso ${r.paso}: ${r.motivo}. Te quedan ${p.topeDe(agente).quedan()} acciones.`}${otros ? `\nYa anotado por otros:\n${otros}` : ''}`;
  },
  async mapa(p, _, { pantallas, reglas = [], promesas = [], cuentas = [] }) {
    if (!Array.isArray(pantallas) || !pantallas.length) throw new Pedido('manda «pantallas»');
    for (const x of pantallas) {
      if (!x.nombre || !Array.isArray(x.como_llegar)) throw new Pedido('cada pantalla necesita «nombre» y «como_llegar» (una lista de acciones; vacía para la portada)');
      const mal = validarGuion({ pasos: [...x.como_llegar, { c: 'sin_errores' }] }); if (mal) throw new Pedido(`${x.nombre}: ${mal}`);
    }
    p.estado.mapa = { pantallas, reglas, promesas, cuentas }; p.guardar();
    writeFileSync(`${p.dir}/cobertura.json`, JSON.stringify(p.estado.mapa, null, 1));
    return `mapa guardado: ${pantallas.length} pantallas y ${reglas.length} reglas`;
  },
  async medir_mapa(p, agente) { const r = await medirMapa(p, agente); p.guardar(); return r; },
  // Algo que ha visto y no ha sabido repetir: sin guion, así que nunca es un fallo comprobado. La captura es la que diga, de las suyas, o una de ahora mismo.
  async visto(p, agente, { titulo, ocurrido, captura }) {
    for (const [c, v] of Object.entries({ titulo, ocurrido })) if (!String(v ?? '').trim()) throw new Pedido(`falta «${c}»`);
    const id = `V${String((p.estado.vistos ??= []).length + 1).padStart(2, '0')}`; let archivo = `${id}.png`;
    if (captura !== undefined) {
      archivo = String(captura).split(/[\\/]/).at(-1);
      if (!/^[\w-]+\.png$/.test(archivo) || !existsSync(`${p.dir}/capturas/${archivo}`)) throw new Pedido('«captura» es el archivo que te dio la acción captura; quítala y se hace una ahora');
    } else {
      const s = p.sesiones.get(agente); if (!s?.pagina) throw new Pedido('no tienes ninguna pantalla abierta: di en «captura» el archivo que te dio la acción captura');
      await s.captura(`${p.dir}/capturas/${archivo}`);
    }
    p.estado.vistos.push({ id, agente, titulo: String(titulo).slice(0, 300), ocurrido: String(ocurrido).slice(0, 2000), captura: `capturas/${archivo}` }); p.guardar();
    return `${id} apuntado como visto y no repetido. No cuenta como fallo comprobado.`;
  },
  seguridad(p, agente, { texto }) { p.estado.seguridad.push({ agente, texto: String(texto).slice(0, 600) }); p.guardar(); return 'apuntado aparte. Sigue con lo tuyo.'; },

  pendientes(p) {                                               // sin quién lo encontró ni cómo: solo el guion y lo que se esperaba
    const l = p.estado.hallazgos.filter((h) => PENDIENTE.has(h.estado));
    return l.length ? l.map((h) => JSON.stringify({ id: h.id, esperado: h.esperado, gravedad: h.gravedad, guion: h.guion })).join('\n') : 'no hay nada pendiente';
  },
  // Tres veces desde cero. La que se hizo al anotarlo, con este mismo guion y también desde cero, es la primera.
  async probar_hallazgo(p, agente, { id }) {
    const h = buscar(p, id);
    h.pruebas = h.pruebas?.length ? h.pruebas : h.alAnotar ? [h.alAnotar] : [];
    const r = await p.probarGuion(agente, h.guion, Math.max(1, 3 - h.pruebas.length), `${p.dir}/capturas/${id}.png`);
    h.pruebas.push(...r.map((x) => ({ resultado: x.resultado, paso: x.paso, motivo: x.motivo }))); p.guardar();
    return `${contarSalidas(h.pruebas)}${pantallaDe(r.find((x) => x.resultado !== 'pasa') ?? r[0])}\nQuedan ${p.topeDe(agente).quedan()} acciones.`;
  },
  veredicto(p, agente, { id, veredicto, motivo, gravedad }) {
    const h = buscar(p, id);
    if (!['confirma', 'rechaza', 'devuelve'].includes(veredicto)) throw new Pedido('veredicto: confirma, rechaza o devuelve');
    if (!String(motivo ?? '').trim()) throw new Pedido('di el motivo');
    const ultimas = (h.pruebas ?? []).slice(-3);
    if (veredicto === 'confirma' && (ultimas.length < 3 || ultimas.some((x) => x.resultado === 'pasa'))) throw new Pedido('para confirmar, el guion tiene que haber fallado tres veces de tres: usa probar_hallazgo');
    if (gravedad && GRAVEDADES.includes(gravedad)) h.gravedad = gravedad;
    h.historia.push({ agente, ronda: h.ronda, veredicto, motivo });
    h.estado = { confirma: 'confirmado', rechaza: 'rechazado', devuelve: 'devuelto' }[veredicto]; p.guardar();
    return `${id}: ${h.estado}`;
  },
  devueltos(p, agente) {
    const l = p.estado.hallazgos.filter((h) => h.estado === 'devuelto' && (h.agente === agente || h.agente === 'medidor'));
    return l.length ? l.map((h) => JSON.stringify({ id: h.id, titulo: h.titulo, esperado: h.esperado, guion: h.guion, motivo: h.historia.at(-1)?.motivo })).join('\n') : 'no te han devuelto nada';
  },
  async corregir(p, agente, { id, guion, esperado, ocurrido, retirar, motivo }) {
    const h = buscar(p, id);
    if (retirar) { h.estado = 'retirado'; h.historia.push({ agente, retirado: motivo ?? '' }); p.guardar(); return `${id} retirado`; }
    const [r] = await p.probarGuion(agente, guion ?? h.guion, 1, `${p.dir}/capturas/${id}.png`);
    if (h.estado === 'devuelto') { h.estado = 'corregido'; h.ronda++; }      // vuelve al validador: es la segunda ronda
    Object.assign(h, { guion: guion ?? h.guion, esperado: esperado ?? h.esperado, ocurrido: ocurrido ?? h.ocurrido, pruebas: [], alAnotar: { resultado: r.resultado, paso: r.paso, motivo: r.motivo } }); p.guardar();
    return `${id}: el guion ${r.resultado}${r.paso ? ` en el paso ${r.paso}: ${r.motivo}` : ''}`;
  },
  confirmados(p) {
    // La segunda ronda es obligatoria: no se escribe el informe con algo sin validar, salvo que ya no queden acciones.
    const colgando = p.estado.hallazgos.filter((h) => h.estado === 'devuelto' || PENDIENTE.has(h.estado));
    if (colgando.length && p.tope.quedan() > 0 && !p.conf.sin_mas_rondas) throw new Pedido(`falta validar ${colgando.map((h) => h.id).join(', ')}: la segunda ronda es obligatoria`);
    return JSON.stringify({ aplicacion: p.conf.descripcion, confirmados: p.estado.hallazgos.filter((h) => h.estado === 'confirmado').map(({ id, titulo, categoria, gravedad, esperado, ocurrido, guion, pruebas }) => ({ id, titulo, categoria, gravedad, esperado, ocurrido, guion, medido: pruebas?.at(-1)?.motivo })),
      sin_confirmar: p.estado.hallazgos.filter((h) => (h.estado === 'devuelto' || PENDIENTE.has(h.estado))).map(({ id, titulo, historia }) => ({ id, titulo, motivo: historia.at(-1)?.motivo ?? 'no dio tiempo a validarlo' })), mapa: p.estado.mapa?.pantallas.map((x) => x.nombre), seguridad: p.estado.seguridad.length }, null, 1);
  },
  informe(p, _, { fallos, no_probado = [], resumen = '' }) {
    if (!Array.isArray(fallos)) throw new Pedido('manda «fallos»: [{ id, titulo, categoria, gravedad, pasos, esperado, ocurrido, repetidos? }]');
    const buenos = new Map(p.estado.hallazgos.filter((h) => h.estado === 'confirmado').map((h) => [h.id, h])), usados = new Set();
    for (const f of fallos) {
      if (!buenos.has(f.id)) throw new Pedido(`${f.id} no está confirmado: no puede ir en el informe`);
      if (!GRAVEDADES.includes(f.gravedad) || !CATEGORIAS.includes(f.categoria)) throw new Pedido(`${f.id}: revisa la categoría y la gravedad`);
      for (const x of [f.id, ...(f.repetidos ?? [])]) usados.add(x);
    }
    const faltan = [...buenos.keys()].filter((x) => !usados.has(x));
    if (faltan.length) throw new Pedido(`faltan confirmados por contar: ${faltan.join(', ')}. Si repiten otro, ponlos en su «repetidos»`);
    p.estado.informe = { resumen, no_probado, fallos: fallos.map((f) => ({ ...f, guion: buenos.get(f.id).guion, captura: `capturas/${f.id}.png` })) }; p.guardar();
    writeFileSync(`${p.dir}/informe.json`, JSON.stringify(p.estado.informe, null, 1)); writeFileSync(`${p.dir}/informe.md`, enTexto(p));
    return `informe guardado con ${fallos.length} fallos`;
  },
};
const PENDIENTE = new Set(['nuevo', 'corregido']);
const buscar = (p, id) => { const h = p.estado.hallazgos.find((x) => x.id === id); if (!h) throw new Pedido(`no existe ${id}`); return h; };

function enTexto(p) {
  const { resumen, no_probado, fallos } = p.estado.informe;
  const l = [`# Informe del tester`, '', p.conf.descripcion, '', resumen, ''];
  for (const g of GRAVEDADES) for (const f of fallos.filter((x) => x.gravedad === g)) l.push(`## ${f.id} · ${g} · ${f.categoria} · ${f.titulo}`, '', '**Pasos**', '', ...[f.pasos ?? []].flat().map((x, i) => `${i + 1}. ${x}`), '', `**Se esperaba:** ${f.esperado}`, '', `**Pasó:** ${f.ocurrido}`, '', `**Captura:** \`${f.captura}\``, '', '**Guion** (falla ahora; al arreglarlo tiene que pasar)', '', '```json', JSON.stringify(f.guion), '```', '');
  l.push('## Lo que no se ha podido probar', '', ...(no_probado.length ? no_probado.map((x) => `- ${x}`) : ['- Nada que añadir.']), '');
  if (p.estado.puertos_bloqueados?.length) l.push(avisoPuertos(p.estado.puertos_bloqueados), '');
  if (p.estado.vistos?.length) l.push('## Visto y no repetido', '', ...p.estado.vistos.map((v) => `- ${v.titulo}: ${v.ocurrido} (\`${v.captura}\`)`), '');
  if (p.estado.seguridad.length) l.push('## Visto de seguridad, sin probar', '', ...p.estado.seguridad.map((x) => `- ${x.texto}`), '');
  return l.join('\n');
}

export function crearServicio(pasadas) {
  const vivas = new Map(); let navegador;
  async function atender({ orden, pasada, agente, datos }) {
    if (!/^[\w-]{4,60}$/.test(pasada ?? '') || !existsSync(`${pasadas}${pasada}/config.json`)) throw new Pedido('no conozco esa pasada');
    if (!/^[a-z]+(-[\w]{1,20})?$/.test(agente ?? '') || !ORDENES[papelDe(agente)]) throw new Pedido('no conozco ese agente');
    if (!ORDENES[papelDe(agente)].includes(orden)) throw new Pedido(`${agente} no puede pedir «${orden}». Puede: ${ORDENES[papelDe(agente)].join(', ')}`);
    if (!navegador?.isConnected()) navegador = await lanzarNavegador();
    if (!vivas.has(pasada)) vivas.set(pasada, new Pasada(`${pasadas}${pasada}`, navegador));
    return OBRAS[orden](vivas.get(pasada), agente, datos ?? {});
  }
  const servidor = http.createServer(async (pet, res) => {
    const trozos = []; for await (const t of pet) trozos.push(t);
    let texto;
    try {
      const pedido = JSON.parse(Buffer.concat(trozos).toString('utf8'));
      if (pedido.orden === 'cerrar') { await vivas.get(pedido.pasada)?.cerrar(); vivas.delete(pedido.pasada); texto = 'cerrada'; } else texto = await atender(pedido);
    } catch (e) { texto = e instanceof Pedido || e instanceof SelectorMalo || e instanceof SyntaxError ? `No: ${e.message}` : e instanceof Limite ? `LÍMITE: ${e.message}. Termina con lo que tienes.` : `Error del tester, no de la aplicación: ${e.message}`; }
    res.end(texto);
  });
  return { atender, servidor, async cerrar() { for (const p of vivas.values()) await p.cerrar(); await navegador?.close(); servidor.close(); } };
}
if (process.argv[1]?.endsWith('servicio.mjs')) {
  const pasadas = process.argv[2], socket = process.argv[3] ?? socketDe(pasadas);
  if (process.platform !== 'win32') rmSync(socket, { force: true });       // el de una vez anterior; una tubería desaparece sola
  const s = crearServicio(pasadas);
  s.servidor.listen(socket, () => console.log(`servicio listo en ${socket}`));
  for (const x of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(x, () => s.cerrar().finally(() => process.exit(0)));
  process.on('unhandledRejection', (e) => console.error('sin capturar:', e?.message));
}
