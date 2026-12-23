// Mediciones sin modelo. Va a cada pantalla del mapa en una copia nueva y mide: errores de consola, accesibilidad con
// axe-core, lo que se sale o no se alcanza a varios anchos y, si la carga va justa, la mediana de cinco. Lo que encuentra
// lo apunta como cualquier otro hallazgo, con su guion, y pasa por el mismo validador.
import { Sesion } from './motor/navegador.mjs';
import { Limite } from './motor/limites.mjs';

export const ANCHOS = [375, 320, 768];
export const CARGA_MAX = 1500;                                // ms en esta máquina, sin red de por medio
const JUSTA = 800;
const mediana = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

export async function medirMapa(p, agente) {
  const pantallas = p.estado.mapa?.pantallas ?? [], vistas = new Set(), lineas = [];
  const anotar = (h) => { const id = `H${String(p.estado.hallazgos.length + 1).padStart(2, '0')}`; p.estado.hallazgos.push({ id, agente, estado: 'nuevo', ronda: 1, historia: [], ...h }); lineas.push(`${id}: ${h.titulo}`); };
  const una = async (x) => {
    const s = await new Sesion({ navegador: p.navegador, url: await p.copia(), tope: p.topeDe(agente) }).abrir(), apuntar = p.registrar(agente, `${agente}/${x.nombre}`);
    const hacer = async (a) => { const r = await s.hacer(a); await apuntar(a, s, r); return r; };
    try {
      await hacer({ a: 'ir', url: s.base });
      for (const a of x.como_llegar) if (a.a) await hacer(a); else await s.comprobar(a);
      const errores = s.sucesos.filter((e) => e.tipo === 'error');
      if (errores.length && !vistas.has(errores[0].texto)) { vistas.add(errores[0].texto); anotar({ categoria: 'bloqueos', gravedad: 'media', titulo: `Error sin capturar en «${x.nombre}»`, esperado: 'La pantalla se abre sin errores', ocurrido: errores[0].texto, guion: { pasos: [...x.como_llegar, { c: 'sin_errores' }] } }); }
      for (const v of await s.axe()) {
        const huella = `${v.regla} ${v.nodos[0].html.replace(/"[^"]*"|\d+/g, '')}`;
        if (vistas.has(huella)) continue; vistas.add(huella);
        anotar({ categoria: 'accesibilidad', gravedad: v.impacto === 'critical' || v.impacto === 'serious' ? 'media' : 'leve', titulo: `Accesibilidad en «${x.nombre}»: ${v.ayuda}`, esperado: `Se cumple la regla «${v.regla}» de WCAG`, ocurrido: `${v.nodos.length} sitios, por ejemplo ${v.nodos[0].html}. ${v.nodos[0].que}`, guion: { pasos: [...x.como_llegar, { c: 'axe', regla: v.regla }] } });
      }
      const tiempos = [(await hacer({ a: 'recargar' })).ms];
      if (tiempos[0] > JUSTA) { while (tiempos.length < 5) tiempos.push((await hacer({ a: 'recargar' })).ms); if (mediana(tiempos) > CARGA_MAX) anotar({ categoria: 'rendimiento', gravedad: 'media', titulo: `«${x.nombre}» tarda en cargar`, esperado: `La pantalla carga en menos de ${CARGA_MAX} ms en local`, ocurrido: `mediana de cinco: ${mediana(tiempos)} ms`, guion: { pasos: [...x.como_llegar, { a: 'recargar' }, { c: 'tarda_menos', ms: CARGA_MAX }] } }); }
      const malos = new Map();                                 // un aviso por pantalla y tipo, en el primer ancho donde sale
      for (const ancho of [1280, ...ANCHOS]) {
        const alto = ancho < 500 ? 667 : 800;
        if (ancho !== 1280) await hacer({ a: 'pantalla', ancho, alto });
        for (const e of await s.encaje()) {
          if (e.tipo === 'inalcanzable' && !e.en) continue;
          const v = malos.get(e.tipo); if (v) { if (v.ancho === ancho) v.mas++; continue; }
          malos.set(e.tipo, { ...e, ancho, alto, mas: 0 });
        }
      }
      for (const [tipo, m] of malos) {
        if (tipo === 'inalcanzable') { const k = `${m.texto} ${m.ancho}`; if (vistas.has(k)) continue; vistas.add(k); }
        anotar({ categoria: 'movil', gravedad: tipo === 'desborde' ? 'media' : 'grave', titulo: tipo === 'desborde' ? `«${x.nombre}» se sale de la pantalla a ${m.ancho} px` : `En «${x.nombre}», a ${m.ancho} px, no se alcanza ${m.texto.split(': ')[0]}`,
          esperado: tipo === 'desborde' ? `Todo cabe a lo ancho en ${m.ancho} px` : 'El control se ve y se puede tocar', ocurrido: `${m.texto}${m.mas ? ` (y ${m.mas} más igual)` : ''}`,
          guion: { pasos: [{ a: 'pantalla', ancho: m.ancho, alto: m.alto }, ...x.como_llegar, tipo === 'desborde' ? { c: 'sin_desborde' } : { c: 'alcanzable', en: m.en }] } });
      }
    } catch (e) { if (e instanceof Limite) throw e; lineas.push(`${x.nombre}: no se ha podido medir entera: ${e.message}`); } finally { await s.cerrar(); }
  };
  try { for (const x of pantallas) await una(x); } catch (e) { if (!(e instanceof Limite)) throw e; lineas.push(`LÍMITE: ${e.message}`); }
  return `${pantallas.length} pantallas medidas\n${lineas.join('\n') || 'nada fuera de su sitio'}`;
}
