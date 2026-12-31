// Cola local de registros de inventario hechos a mano: sirve para reintentar sin duplicar cuando no hay conexión.
// Cada registro lleva su requestId; el servidor lo trata como idempotente (mismo id y mismo contenido = misma respuesta).
// Un registro NUNCA se borra solo: sale de la cola cuando el servidor lo acepta, o cuando el dueño decide quitarlo.
// Solo guarda lo mínimo para mostrar y reenviar (productos por id y nombre, cantidades). Sin claves, sin fotos.
import { rechazoDefinitivo, mensajeRechazo, fusionaCaptura, cuerpo as cuerpoDe, MAX_CAPTURAS_LOTE, nuevoId as nuevoIdCore } from './inventario-core.js?v=36.17';

export const MAX_COLA = 50;
export const MAX_COLA_CONTEO = 200;               // 200 lotes de hasta 60 capturas por sesión de conteo
const PREFIJO = 'dcarela-inv-cola-v1';
const PREFIJO_CONTEO = 'dcarela-inv-conteo-v1';
const CLAVE = (uid, prefijo, sesion) => `${prefijo}:${uid || 'sin-sesion'}${sesion ? ':' + sesion : ''}`;

// `prefijo` y `sesion` separan colas: la de registros a mano (una por usuario) y una por cada sesión de conteo.
export function crearCola({ almacen, uid = () => '', ahora = () => Date.now(), prefijo = PREFIJO, sesion = null, max = MAX_COLA } = {}) {
  const k = () => CLAVE(uid(), prefijo, sesion);
  const lee = () => {
    try { const v = JSON.parse(almacen?.getItem(k()) || '[]'); return Array.isArray(v) ? v.filter(e => e && typeof e.requestId === 'string' && e.cuerpo) : []; } catch { return []; }
  };
  const guarda = lista => { if (!almacen) return false; try { almacen.setItem(k(), JSON.stringify(lista)); return true; } catch { return false; } };
  return {
    lista: lee,
    pendientes: () => lee().filter(e => e.estado !== 'rechazada'),
    // Devuelve false si no hay dónde guardarlo (el dueño debe saberlo: no se promete un reintento que no existe).
    agrega(entrada) {
      const l = lee();
      if (l.some(e => e.requestId === entrada.requestId)) return true;
      if (l.length >= max) return false;
      return guarda([...l, { estado: 'pendiente', intentos: 0, error: null, creada_en: ahora(), ...entrada }]);
    },
    marca(requestId, parche) { return guarda(lee().map(e => (e.requestId === requestId ? { ...e, ...parche } : e))); },
    quita(requestId) { return guarda(lee().filter(e => e.requestId !== requestId)); },
    // Manda en orden lo que esté pendiente. `enviar(entrada)` debe devolver el resultado del servidor o lanzar.
    // Devuelve { enviados:[{requestId, respuesta}], rechazados:[], quedan:n, sinRed:bool }.
    async vacia(enviar) {
      const enviados = [], rechazados = [];
      let sinRed = false;
      for (const e of lee().filter(x => x.estado !== 'rechazada')) {
        try {
          const respuesta = await enviar(e);
          if (respuesta?.ok !== true) throw new Error('Llegó una respuesta que no se entiende.');
          this.quita(e.requestId);
          enviados.push({ requestId: e.requestId, respuesta });
        } catch (error) {
          if (rechazoDefinitivo(error)) {
            this.marca(e.requestId, { estado: 'rechazada', error: mensajeRechazo(error), intentos: (e.intentos || 0) + 1 });
            rechazados.push({ requestId: e.requestId, error: mensajeRechazo(error) });
            continue; // un rechazo no frena a los demás
          }
          this.marca(e.requestId, { intentos: (e.intentos || 0) + 1, error: null });
          sinRed = true;
          break; // sin red o servidor caído: se conserva el orden y se reintenta después
        }
      }
      return { enviados, rechazados, quedan: lee().filter(x => x.estado !== 'rechazada').length, sinRed };
    },
    // El dueño quiere reintentar un registro rechazado (por ejemplo, tras encender el servicio).
    reabre(requestId) { return this.marca(requestId, { estado: 'pendiente', error: null }); },
  };
}

// ============================================================================================================================
// Conteo: una cola por sesión. Cada entrada es un LOTE de hasta 60 capturas con su propio requestId.
// - Mientras un lote no se haya intentado enviar está «abierto»: una captura nueva del mismo producto se funde en él (el servidor rechaza
//   un producto repetido dentro de un lote) y una de otro producto se agrega.
// - Al enviar, los lotes abiertos se SELLAN: su contenido ya no cambia. Así el reintento lleva exactamente el mismo requestId y el mismo
//   contenido, y el servidor lo reconoce (`deduplicated`) en vez de duplicar. Lo que se cuenta después va a un lote nuevo.
// - Sin red nada se pierde y el orden se conserva; un rechazo claro (p. ej. «conteo_cerrado») queda visible y no frena a los demás.
// - Solo guarda producto, cantidad, modo y hora. Sin claves, sin fotos.
// ============================================================================================================================
export function crearColaConteo({ almacen, uid = () => '', conteoId, ahora = () => Date.now(), nuevoId = nuevoIdCore } = {}) {
  const cola = crearCola({ almacen, uid, ahora, prefijo: PREFIJO_CONTEO, sesion: conteoId, max: MAX_COLA_CONTEO });
  const abierto = e => e && e.estado === 'pendiente' && !e.sellado && !(e.intentos > 0);
  const detalle = n => `${n} ${n === 1 ? 'producto contado' : 'productos contados'}`;
  return {
    cola,
    lista: cola.lista,
    pendientes: cola.pendientes,
    rechazados: () => cola.lista().filter(e => e.estado === 'rechazada'),
    capturasPendientes: () => cola.pendientes().flatMap(e => e.cuerpo?.capturas || []),
    // Agrega (o funde) una captura. Devuelve { ok, requestId } o { ok:false, error }.
    captura(c) {
      const l = cola.lista(), ultimo = l[l.length - 1];
      if (abierto(ultimo)) {
        const caps = ultimo.cuerpo.capturas, i = caps.findIndex(x => x.producto_id === c.producto_id);
        let nuevas;
        if (i >= 0) {
          const f = fusionaCaptura(caps[i], c);
          if (!f.ok) return { ok: false, error: f.error };
          nuevas = caps.map((x, j) => (j === i ? f.captura : x));
        } else if (caps.length < MAX_CAPTURAS_LOTE) nuevas = [...caps, c];
        if (nuevas) {
          const ok = cola.marca(ultimo.requestId, { cuerpo: cuerpoDe.conteoCaptura({ requestId: ultimo.requestId, conteoId, capturas: nuevas }), resumen: { titulo: 'Conteo', detalle: detalle(nuevas.length) } });
          return ok ? { ok: true, requestId: ultimo.requestId } : { ok: false, error: 'No hay espacio para guardar lo contado en este teléfono.' };
        }
      }
      const requestId = nuevoId();
      const guardado = cola.agrega({ requestId, kind: 'conteo_capturas', cuerpo: cuerpoDe.conteoCaptura({ requestId, conteoId, capturas: [c] }), resumen: { titulo: 'Conteo', detalle: detalle(1) } });
      return guardado ? { ok: true, requestId } : { ok: false, error: 'No hay espacio para guardar lo contado en este teléfono. Envíe lo que está por enviar o quite lo rechazado.' };
    },
    sella() { for (const e of cola.lista()) if (abierto(e)) cola.marca(e.requestId, { sellado: true }); },
    async vacia(enviar) { this.sella(); return cola.vacia(enviar); },
  };
}

// Lo contado desde este teléfono y todavía no reflejado en la copia que la Caja sube. Evita que el conteo «desaparezca» mientras
// el lote viaja o la Caja lo aplica. Es solo lo que se MUESTRA: la Caja sigue siendo la única que guarda el conteo.
const DIA_MS = 86_400_000;
export function crearVistaConteo({ almacen, uid = () => '', conteoId, ahora = () => Date.now() } = {}) {
  const k = () => `${CLAVE(uid(), PREFIJO_CONTEO, conteoId)}:vista`;
  const lee = () => { try { const v = JSON.parse(almacen?.getItem(k()) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
  const guarda = v => { if (!almacen) return false; try { almacen.setItem(k(), JSON.stringify(v)); return true; } catch { return false; } };
  const cambia = (f) => { const v = lee(); f(v); return guarda(v); };
  return {
    lee,
    // Volver a contar un producto de un lote aplicado en parte lo saca de ese lote; los demás recuerdan cuántos ya se volvieron a contar para que el aviso no quede de más.
    pon(productoId, cantidad, requestId) { return cambia(v => {
      const previo = v[productoId];
      if (previo?.parcial && previo.req !== requestId) for (const [p, x] of Object.entries(v)) if (p !== productoId && x.req === previo.req && x.parcial) x.parcial.recontados = (x.parcial.recontados || 0) + 1;
      v[productoId] = { cantidad, req: requestId, aceptada: false, aplicado_ms: null, fallo: null, en: ahora() };
    }); },
    // El servidor aceptó el lote: ya no está en la cola local.
    aceptada(requestId) { return cambia(v => { for (const x of Object.values(v)) if (x.req === requestId) x.aceptada = true; }); },
    aplicada(requestId, ms) { return cambia(v => { for (const x of Object.values(v)) if (x.req === requestId) x.aplicado_ms = ms; }); },
    fallo(requestId, mensaje) { return cambia(v => { for (const x of Object.values(v)) if (x.req === requestId) x.fallo = String(mensaje || 'La Caja no pudo aplicarlo.').slice(0, 200); }); },
    // Lotes aceptados cuyo resultado en la Caja todavía no conocemos.
    porSeguir() { return [...new Set(Object.values(lee()).filter(x => x.aceptada && x.aplicado_ms == null && !x.fallo).map(x => x.req))]; },
    // La copia de la Caja ya es más nueva que lo aplicado (o pasó un día): lo local deja de hacer falta. EXCEPCIÓN: un lote que la Caja aplicó SOLO EN PARTE
    // (`parcial`) se conserva, marcado como «visto en la copia», hasta que el dueño toque «Entendido» o vuelva a contar el producto: el contrato no dice cuáles líneas rechazó, y el
    // aviso no puede desaparecer solo con la siguiente recarga ni al día siguiente. Lo mismo con un lote que la Caja no pudo aplicar (`fallo`).
    suelta(copiaMs) {
      return cambia(v => {
        for (const [p, x] of Object.entries(v)) {
          const vencido = ahora() - (x.en || 0) > DIA_MS;
          const reflejado = x.aplicado_ms != null && Number.isFinite(copiaMs) && copiaMs >= x.aplicado_ms;
          if (vencido && !x.parcial && !x.fallo) delete v[p];
          else if (reflejado) { if (x.parcial) x.visto = true; else delete v[p]; }
        }
      });
    },
    // La Caja cerró el lote como «aplicado» pero aceptó solo `aceptadas` de las `enviadas` (las demás no se pudieron ubicar con certeza en el libro o traían una hora desfasada).
    parcial(requestId, aceptadas, enviadas) { return cambia(v => { for (const x of Object.values(v)) if (x.req === requestId) x.parcial = { aceptadas, enviadas }; }); },
    parciales() {
      const m = new Map();
      for (const [p, x] of Object.entries(lee())) if (x.parcial) { const e = m.get(x.req) || { req: x.req, aceptadas: x.parcial.aceptadas, enviadas: x.parcial.enviadas, ...(x.parcial.recontados ? { recontados: x.parcial.recontados } : {}), productos: [], visto: true }; e.productos.push(p); e.visto = e.visto && !!x.visto; m.set(x.req, e); }
      return [...m.values()];
    },
    // «Reintentar» un lote rechazado: vuelve a contar como en camino.
    reintenta(requestId) { return cambia(v => { for (const x of Object.values(v)) if (x.req === requestId) { x.fallo = null; x.aceptada = false; x.aplicado_ms = null; } }); },
    // El dueño vio el aviso de un lote que la Caja no aplicó.
    descarta(requestId) { return cambia(v => { for (const [p, x] of Object.entries(v)) if (x.req === requestId) delete v[p]; }); },
    fallos: () => { const m = new Map(); for (const x of Object.values(lee())) if (x.fallo) m.set(x.req, x.fallo); return [...m].map(([req, mensaje]) => ({ req, mensaje })); },
  };
}

// Sesiones de conteo que dejaron lotes por enviar en este teléfono (por ejemplo, el dueño cerró la app sin red). Solo con un almacén que sepa
// enumerar sus claves (localStorage). Devuelve los id de sesión.
export function sesionesConCola({ almacen, uid = () => '' } = {}) {
  const ids = new Set();
  try {
    const pre = `${PREFIJO_CONTEO}:${uid() || 'sin-sesion'}:`;
    for (let i = 0; i < (almacen?.length || 0); i++) {
      const k = almacen.key(i);
      if (typeof k === 'string' && k.startsWith(pre) && !k.endsWith(':vista')) ids.add(k.slice(pre.length));
    }
  } catch { /* sin enumeración: solo se reintenta lo de la sesión que se abra */ }
  return [...ids].filter(id => /^[A-Za-z0-9-]{16,80}$/.test(id));
}
