// Una sesión de navegador que se maneja como lo haría una persona: pulsa, escribe, vuelve atrás, abre otra pestaña,
// se queda sin red. Cada acción gasta del tope antes de hacerse y todo el tráfico pasa por la Puerta (limites.mjs).
// Un control al que una persona no llegaría (fuera de la pantalla, tapado) aquí tampoco se puede pulsar.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { exigirLocal, Puerta, Limite } from './limites.mjs';
import { localizar, SelectorMalo } from './selector.mjs';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const ESPERA_CONTROL = 2500, ASENTAR_MAX = 6000, CALMA = 150, SIN_RESPUESTA = 8000, PLAZO = 2500;
export const ESPERA_MAX = 60000;                             // lo más que se puede pedir en «esperar» y en «plazo»

export class Imposible extends Error {}                       // la acción no se ha podido hacer

export async function lanzarNavegador() {
  const cierre = await new Puerta().abrir();                  // lo que no vaya por la puerta de su sesión acaba aquí
  const navegador = await chromium.launch({ proxy: { server: cierre.direccion },
    args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--webrtc-ip-handling-policy=disable_non_proxied_udp'] });
  navegador.on('disconnected', () => cierre.cerrar());
  return navegador;
}

const conPlazo = (promesa, ms, mensaje) => {
  let reloj;
  promesa.catch(() => {});
  return Promise.race([promesa, new Promise((_, mal) => { reloj = setTimeout(() => mal(new Imposible(mensaje)), ms); })])
    .finally(() => clearTimeout(reloj));
};

export const hoyMas = (dias = 0) => {
  const f = new Date(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }) + 'T12:00:00Z');
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
};
// {{hoy}}, {{hoy+7}}, {{hoy-1}} son fechas; {{x*60}} es la letra x sesenta veces.
export const rellenar = (t) => String(t)
  .replace(/\{\{hoy(?:([+-])(\d+))?\}\}/g, (_, s, n) => hoyMas(n ? Number(s + n) : 0))
  .replace(/\{\{(.)\*(\d{1,5})\}\}/gu, (_, l, n) => l.repeat(Math.min(Number(n), 20000)));

// Si un paso pide esperar más de lo que se admite, el motivo; si no, null. No se recorta: quien lo pide creería que ha
// esperado todo ese rato.
export function esperaDeMas({ a, ms, plazo } = {}) {
  for (const [que, v] of [['esperar', a === 'esperar' ? ms : undefined], ['plazo', plazo]]) if (v !== undefined && !(Number.isFinite(v) && v >= 0 && v <= ESPERA_MAX)) return `«${que}» admite hasta ${ESPERA_MAX} ms (${ESPERA_MAX / 1000} segundos) y has pedido ${JSON.stringify(v)}: no se ha hecho. Para esperar más, pon varios seguidos`;
  return null;
}

export class Sesion {
  constructor({ navegador, url, tope, ancho = 1280, alto = 800, puertos, alBloquear }) {
    Object.assign(this, { navegador, tope, ancho, alto });
    this.base = exigirLocal(url).href; this.puerta = new Puerta({ url, puertos, alBloquear });
    this.pestanas = []; this.actual = 0; this.sucesos = []; this.ultima = { ms: 0 }; this.enVuelo = new Set(); this.siguienteDialogo = null;
  }

  // Si no se llega a abrir, no queda nada: una puerta olvidada mantiene vivo el proceso para siempre.
  async abrir() { try { return await this.#abrir(); } catch (e) { await this.cerrar(); throw e; } }
  async #abrir() {
    await this.puerta.abrir();
    this.contexto = await this.navegador.newContext({ proxy: { server: this.puerta.direccion }, locale: 'es-ES',
      timezoneId: 'Europe/Madrid', viewport: { width: this.ancho, height: this.alto }, acceptDownloads: true });
    this.contexto.setDefaultTimeout(ESPERA_CONTROL);
    await this.contexto.addInitScript(() => {
      const m = { cambio: performance.now() };
      Object.defineProperty(window, '__calma', { value: () => performance.now() - m.cambio });
      new MutationObserver(() => { m.cambio = performance.now(); }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    this.contexto.on('page', (p) => this.#vigilar(p));
    await this.contexto.newPage();
    return this;
  }

  async cerrar() { await this.contexto?.close().catch(() => {}); await this.puerta.cerrar(); }

  get pagina() { return this.pestanas[this.actual]; }

  #vigilar(p) {
    this.pestanas.push(p);
    const apuntar = (tipo, texto) => this.sucesos.push({ tipo, texto: String(texto).slice(0, 300), pestana: this.pestanas.indexOf(p) + 1 });
    p.on('pageerror', (e) => apuntar('error', `error sin capturar: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) apuntar('error', `consola: ${m.text()}`); });
    p.on('crash', () => apuntar('error', 'la página se ha caído'));
    p.on('request', (r) => { if (r.resourceType() !== 'eventsource') this.enVuelo.add(r); });
    p.on('requestfinished', (r) => this.enVuelo.delete(r));
    p.on('requestfailed', (r) => { this.enVuelo.delete(r); if (r.failure()?.errorText !== 'net::ERR_ABORTED') apuntar('red', `${r.method()} ${ruta(r.url())} no llega`); });
    // Si la aplicación no lee el cuerpo de una respuesta, el navegador no la da nunca por terminada.
    p.on('response', (r) => { setTimeout(() => this.enVuelo.delete(r.request()), 400).unref(); if (r.headers()['x-tester'] === 'bloqueada') apuntar('red', `${r.request().method()} ${r.url().slice(0, 200)} no se deja: el navegador solo abre la copia que se prueba. No es un fallo de la aplicación`); else if (r.status() >= 400) apuntar('red', `${r.request().method()} ${ruta(r.url())} responde ${r.status()}`); });
    p.on('download', (d) => apuntar('descarga', d.suggestedFilename()));
    p.on('dialog', async (d) => {
      const respuesta = this.siguienteDialogo ?? 'aceptar'; this.siguienteDialogo = null;
      apuntar('dialogo', `${d.type()}: «${d.message()}» → ${respuesta}`);
      await (respuesta === 'cancelar' ? d.dismiss() : d.accept()).catch(() => {});
    });
    p.on('close', () => { const i = this.pestanas.indexOf(p); this.pestanas.splice(i, 1); this.actual = Math.max(0, Math.min(this.actual, this.pestanas.length - 1)); });
  }

  // Espera a que la página se quede quieta y devuelve cuánto ha tardado de verdad.
  async asentar(desde = Date.now()) {
    const p = this.pagina;
    for (;;) {
      const antes = Date.now();
      let calma = 0;
      try { calma = await conPlazo(p.evaluate(() => (document.readyState === 'loading' ? 0 : window.__calma?.() ?? 1000)), SIN_RESPUESTA, 'la página no responde'); }
      catch (e) { if (e instanceof Imposible) { this.sucesos.push({ tipo: 'error', texto: `la página lleva ${SIN_RESPUESTA / 1000} s sin responder` }); return { ms: Date.now() - desde, colgada: true }; } }
      const ocupado = Date.now() - antes > 100;
      if (!this.enVuelo.size && calma >= CALMA && !ocupado) return { ms: Math.max(0, Math.round(Date.now() - desde - calma)) };
      if (Date.now() - desde > ASENTAR_MAX) return { ms: Date.now() - desde, cargando: true };
      await new Promise((ok) => setTimeout(ok, 40));
    }
  }

  async #control(p, en) {
    const l = localizar(p, en);
    try { await l.first().waitFor({ state: 'attached', timeout: ESPERA_CONTROL }); } catch (e) {
      if (/Unknown engine|not a valid selector|Unexpected token/i.test(e.message)) throw new SelectorMalo(`control mal escrito: ${en}`);
      throw new Imposible(`no encuentro ${en}`);
    }
    const n = await l.count();
    if (n > 1) throw new Imposible(`hay ${n} controles que cumplen ${en}: añade #1, #2… o << para decir cuál`);
    return l;
  }

  async #alcanzar(l, en) {
    if (!await l.isVisible()) throw new Imposible(`${en} no se ve`);
    if (await l.isDisabled().catch(() => false)) throw new Imposible(`${en} está desactivado`);
    const problema = await conPlazo(l.evaluate(alcance), SIN_RESPUESTA, 'la página no responde');
    if (problema) throw new Imposible(`no se puede llegar a ${en}: ${problema}`);
  }

  async hacer(accion) {
    const { a } = accion;
    const obra = ACCIONES[a];
    if (!obra) throw new SelectorMalo(`no existe la acción «${a}»`);
    const demas = esperaDeMas(accion); if (demas) throw new SelectorMalo(demas);
    this.tope.gastar(a === 'a_la_vez' ? (accion.acciones ?? []).length || 1 : 1);
    if (accion.pestana && a !== 'pestana') this.#irAPestana(accion.pestana);
    const desde = Date.now();
    try { await obra.call(this, accion, this.pagina); } catch (e) {
      if (e instanceof Imposible || e instanceof SelectorMalo || e instanceof Limite) throw e;
      throw new Imposible(explicar(e));
    } finally { this.ultima = a === 'esperar' ? this.ultima : await this.asentar(desde); }
    return this.ultima;
  }

  #irAPestana(n) {
    if (!this.pestanas[n - 1]) throw new Imposible(`no hay pestaña ${n}`);
    this.actual = n - 1;
  }

  static acciones() {
    return {
      async ir({ url }, p) {
        const aqui = URL.canParse(p.url()) && this.puerta.admite(new URL(p.url())) ? p.url() : this.base;      // si un enlace ha llevado fuera, «/» sigue siendo la portada
        const destino = this.puerta.exigir(rellenar(url), aqui);
        await p.goto(destino.href, { waitUntil: 'commit', timeout: 15000 }).catch((e) => { if (!/ERR_ABORTED/.test(e.message)) throw e; });
      },
      async pulsar({ en, veces = 1 }, p) {
        const l = await this.esperarControl(p, en);
        await this.alcanzarControl(l, en);
        if (veces === 1) return l.click();
        // Varios toques seguidos en el mismo sitio, como un dedo impaciente: no espera a la página entre uno y otro.
        const c = await l.boundingBox();
        for (let i = 0; i < Math.min(veces, 10); i++) await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
      },
      async escribir({ en, texto }, p) { const l = await this.esperarControl(p, en); await this.alcanzarControl(l, en); await l.fill(rellenar(texto)); },
      async teclear({ en, texto, ritmo = 60 }, p) {           // letra a letra, sin borrar lo que hay
        if (en) { const l = await this.esperarControl(p, en); await this.alcanzarControl(l, en); await l.focus(); }
        for (const letra of rellenar(texto)) { await p.keyboard.insertText(letra); await new Promise((ok) => setTimeout(ok, Math.min(ritmo, 1000))); }
      },
      async tecla({ tecla, veces = 1 }, p) { for (let i = 0; i < Math.min(veces, 60); i++) await p.keyboard.press(tecla); },
      async elegir({ en, opcion }, p) { const l = await this.esperarControl(p, en); await this.alcanzarControl(l, en); await l.selectOption({ label: opcion }); },
      async marcar({ en, valor = true }, p) { const l = await this.esperarControl(p, en); await this.alcanzarControl(l, en); await l.setChecked(valor); },
      async atras(_, p) { await p.goBack({ waitUntil: 'commit' }); },
      async adelante(_, p) { await p.goForward({ waitUntil: 'commit' }); },
      async recargar(_, p) { await p.reload({ waitUntil: 'commit', timeout: 15000 }); },
      async pestana({ n, url }) {
        if (n !== 'nueva') { this.irAPestana(n); return this.pagina.bringToFront(); }
        await this.contexto.newPage();
        this.actual = this.pestanas.length - 1;
        await ACCIONES.ir.call(this, { url: url ?? this.pestanas[0].url() }, this.pagina);
      },
      async red({ modo, ruta: donde, ms, codigo }) {
        if (!['normal', 'lenta', 'cortada', 'error'].includes(modo)) throw new SelectorMalo('modo de red: normal, lenta, cortada o error');
        this.puerta.ponerRed({ modo, ruta: donde, ms: Math.min(ms ?? 3000, 10000), codigo });
        await this.contexto.setOffline(modo === 'cortada' && !donde);
      },
      async pantalla({ ancho, alto = 800 }, p) { await p.setViewportSize({ width: ancho, height: alto }); },
      async olvidar_sesion() { await this.contexto.clearCookies(); },
      async esperar({ ms = 1000 }) { await new Promise((ok) => setTimeout(ok, ms)); },
      async dialogo({ respuesta }) { this.siguienteDialogo = respuesta; },
      async desplazar({ hasta = 'abajo' }, p) { await p.evaluate((h) => window.scrollTo(0, h === 'arriba' ? 0 : document.documentElement.scrollHeight), hasta); },
      async a_la_vez({ acciones = [] }) {
        // Los controles se buscan antes, para que las acciones salgan juntas de verdad.
        const listas = await Promise.all(acciones.map(async (x) => {
          const p = this.pestanas[(x.pestana ?? this.actual + 1) - 1];
          if (!p) throw new Imposible(`no hay pestaña ${x.pestana}`);
          if (x.a !== 'pulsar') throw new SelectorMalo('a_la_vez solo admite «pulsar»');
          const l = await this.esperarControl(p, x.en); await this.alcanzarControl(l, x.en);
          return l;
        }));
        await Promise.all(listas.map((l) => l.click({ noWaitAfter: true })));
      },
    };
  }
  esperarControl(p, en) { return this.#control(p, en); }
  alcanzarControl(l, en) { return this.#alcanzar(l, en); }
  irAPestana(n) { this.#irAPestana(n); }

  // Comprueba algo de la pantalla. Reintenta hasta el plazo; devuelve null si se cumple o el motivo si no.
  async comprobar(c) {
    const prueba = COMPROBACIONES[c.c];
    if (!prueba) throw new SelectorMalo(`no existe la comprobación «${c.c}»`);
    const demas = esperaDeMas(c); if (demas) throw new SelectorMalo(demas);
    const plazo = c.plazo ?? PLAZO, hasta = Date.now() + plazo;
    const niega = c.c === 'no_visible' || (c.c === 'texto' && c.no_hay !== undefined);
    if (niega || c.c === 'cuantos') await new Promise((ok) => setTimeout(ok, 350));
    let motivo;
    for (;;) {
      try { motivo = await conPlazo(prueba.call(this, c, this.pagina), SIN_RESPUESTA + 4000, 'la página no responde'); }
      catch (e) { if (e instanceof SelectorMalo || e instanceof Limite) throw e; motivo = e instanceof Imposible ? e.message : explicar(e); }
      if (!motivo) return null;
      if (Date.now() > hasta || UNA_VEZ.has(c.c)) return motivo;
      await new Promise((ok) => setTimeout(ok, 80));
    }
  }

  async instantanea(max = 7000) {
    const p = this.pagina;
    if (!p) return { url: '', titulo: '', foco: '', arbol: '(no queda ninguna pestaña abierta)' };
    try {
      const [arbol, titulo, foco] = await conPlazo(Promise.all([p.locator('body').ariaSnapshot({ timeout: 4000 }), p.title(),
        p.evaluate(() => { const e = document.activeElement; return !e || e === document.body ? '' : `${e.tagName.toLowerCase()} ${(e.getAttribute('aria-label') || e.innerText || e.name || e.id || '').trim().slice(0, 40)}`; })]), SIN_RESPUESTA, 'la página no responde');
      return { url: p.url().replace(new URL(this.base).origin, ''), titulo, foco, arbol: arbol.length > max ? `${arbol.slice(0, max)}\n… (recortado: ${arbol.length} letras)` : arbol };
    } catch (e) { return { url: p.url(), titulo: '', foco: '', arbol: `(no se puede leer la pantalla: ${explicar(e)})` }; }
  }

  async captura(archivo) { await this.pagina.screenshot({ path: archivo, timeout: 5000 }); }

  async axe() {
    const p = this.pagina;
    await p.evaluate(AXE);
    const r = await conPlazo(p.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] })), 15000, 'axe no termina');
    return r.violations.map((v) => ({ regla: v.id, impacto: v.impact, ayuda: v.help, nodos: v.nodes.map((n) => ({ html: n.html.slice(0, 160), que: (n.failureSummary ?? '').split('\n').slice(1, 3).join(' ').trim().slice(0, 200) })) }));
  }

  // Lo que se sale de la pantalla o está tapado al ancho actual.
  async encaje() { return conPlazo(this.pagina.evaluate(encaje, `(${alcance})`), SIN_RESPUESTA, 'la página no responde'); }
}

const ruta = (u) => { try { const x = new URL(u); return x.pathname + x.search; } catch { return u; } };
const explicar = (e) => String(e?.message ?? e).split('\n').filter((l) => !/^\s*(-|Call log|=+)/.test(l)).join(' ').replace(/\x1b\[\d+m/g, '').slice(0, 220);

// Corre en la página: ¿llegaría una persona a este control? Devuelve null o el problema.
function alcance(el) {
  const caja = () => el.getBoundingClientRect();
  if (!caja().width || !caja().height) return 'no ocupa sitio en la pantalla';
  for (let p = el.parentElement; p; p = p.parentElement) {     // recortado por un contenedor que no se desplaza
    const s = getComputedStyle(p), r = p.getBoundingClientRect(), c = caja();
    const x = c.left + c.width / 2, y = c.top + c.height / 2;
    if (p === document.body || p === document.documentElement) break;
    if (['hidden', 'clip'].includes(s.overflowX) && (x < r.left || x > r.right)) return 'queda fuera, cortado, y no hay forma de desplazarse hasta él';
    if (['hidden', 'clip'].includes(s.overflowY) && r.height > 0 && (y < r.top || y > r.bottom)) return 'queda fuera, cortado, y no hay forma de desplazarse hasta él';
  }
  // Si la página no deja desplazarse a los lados, un programa sí podría mover el control hasta la vista; una persona, no.
  const raiz = document.documentElement, fijo = [raiz, document.body].some((e) => ['hidden', 'clip'].includes(getComputedStyle(e).overflowX));
  if (fijo) { scrollTo(0, scrollY); const c = caja(), x = c.left + c.width / 2; if (x < 0 || x > innerWidth) return 'queda fuera de la pantalla y no hay forma de desplazarse hasta él'; }
  el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  const c = caja(), x = c.left + c.width / 2, y = c.top + c.height / 2;
  if (x < 0 || x > innerWidth) return 'queda fuera de la pantalla';
  if (y < 0 || y > innerHeight) return 'queda fuera de la pantalla';
  const encima = document.elementFromPoint(x, y);
  if (encima && encima !== el && !el.contains(encima) && !encima.contains(el) && !(encima.closest('label')?.control === el)) {
    const id = encima.closest('[id],[class],nav,header,footer,dialog') ?? encima;
    return `lo tapa ${id.tagName.toLowerCase()} «${(id.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)}»`;
  }
  return null;
}

function encaje(fuente) {
  const alcance = eval(fuente);
  const x = scrollX, y = scrollY, problemas = [], cuenta = {};
  const PAPEL = { A: 'link', BUTTON: 'button', SELECT: 'combobox', TEXTAREA: 'textbox' }, ENTRADA = { checkbox: 'checkbox', radio: 'radio', number: 'spinbutton', search: 'searchbox', submit: 'button', button: 'button' };
  const nombre = (e) => (e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.innerText || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const sobra = document.documentElement.scrollWidth - innerWidth;
  if (sobra > 1) problemas.push({ tipo: 'desborde', texto: `la página se sale ${sobra} px a lo ancho` });
  for (const e of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[tabindex="0"]')) {
    if (!e.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) continue;
    const papel = e.getAttribute('role') ?? PAPEL[e.tagName] ?? ENTRADA[e.type] ?? 'textbox', n = nombre(e), clave = `${papel} ${n}`;
    cuenta[clave] = (cuenta[clave] ?? 0) + 1;
    if (e.disabled) continue;
    const p = alcance(e);
    if (p) problemas.push({ tipo: 'inalcanzable', en: n ? `${papel} ~ ${JSON.stringify(n)} #${cuenta[clave]}` : null, texto: `${papel} «${n}»: ${p}` });
  }
  scrollTo(x, y);
  return problemas.slice(0, 30);
}

const limpiar = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const textoVisible = (p) => p.evaluate(() => {
  const campos = [...document.querySelectorAll('input:not([type=password]):not([type=hidden]),textarea')].filter((e) => e.checkVisibility()).map((e) => e.value).join('\n');
  return document.body.innerText + '\n' + campos;
}).then(limpiar);

const COMPROBACIONES = {
  async texto({ hay, no_hay, en }, p) {
    const t = en ? limpiar(await (await this.esperarControl(p, en)).innerText()) : await textoVisible(p);
    if (hay !== undefined && !t.includes(limpiar(rellenar(hay)))) return `no aparece «${hay}»${en ? `; pone «${t.slice(0, 120)}»` : ''}`;
    if (no_hay !== undefined && t.includes(limpiar(rellenar(no_hay)))) return `aparece «${no_hay}»`;
    return null;
  },
  async visible({ en }, p) { return await localizar(p, en).filter({ visible: true }).count() ? null : `no se ve ${en}`; },
  async no_visible({ en }, p) { return await localizar(p, en).filter({ visible: true }).count() ? `se ve ${en}` : null; },
  async cuantos({ en, son, min, max }, p) {
    const n = await localizar(p, en).filter({ visible: true }).count();
    return (son !== undefined && n !== son) || (min !== undefined && n < min) || (max !== undefined && n > max) ? `hay ${n} de ${en}` : null;
  },
  async valor({ en, es }, p) { const v = await (await this.esperarControl(p, en)).inputValue(); return v === rellenar(es) ? null : `${en} contiene «${v.slice(0, 120)}»`; },
  async activo({ en, es = true }, p) { const v = await (await this.esperarControl(p, en)).isEnabled(); return v === es ? null : `${en} está ${v ? 'activo' : 'desactivado'}`; },
  async marcado({ en, es = true }, p) { const v = await (await this.esperarControl(p, en)).isChecked(); return v === es ? null : `${en} ${v ? 'está' : 'no está'} marcado`; },
  async url({ contiene, no_contiene }, p) {
    const u = decodeURIComponent(p.url());
    return (contiene !== undefined && !u.includes(contiene)) || (no_contiene !== undefined && u.includes(no_contiene)) ? `la dirección es ${ruta(p.url())}${new URL(u).hash}` : null;
  },
  async foco({ en }, p) { return await (await this.esperarControl(p, en)).evaluate((e) => e === document.activeElement || e.contains(document.activeElement)) ? null : `el foco no está en ${en}`; },
  async alcanzable({ en }, p) { const l = await this.esperarControl(p, en); await this.alcanzarControl(l, en); return null; },
  async sin_errores() { const e = this.sucesos.filter((s) => s.tipo === 'error'); return e.length ? e[0].texto : null; },
  async sin_desborde() { const e = (await this.encaje()).filter((x) => x.tipo === 'desborde'); return e.length ? e[0].texto : null; },
  async axe({ regla }) { const v = (await this.axe()).filter((x) => !regla || x.regla === regla); return v.length ? `${v[0].regla}: ${v[0].ayuda} (${v[0].nodos.length}): ${v[0].nodos[0].html}` : null; },
  async tarda_menos({ ms }) { return this.ultima.ms <= ms ? null : `la última acción tardó ${this.ultima.ms} ms${this.ultima.cargando ? ' y seguía cargando' : ''}`; },
};
const UNA_VEZ = new Set(['axe', 'tarda_menos', 'sin_desborde']);
export const NOMBRES_COMPROBACIONES = Object.keys(COMPROBACIONES);
const ACCIONES = Sesion.acciones();
export const NOMBRES_ACCIONES = Object.keys(ACCIONES);
