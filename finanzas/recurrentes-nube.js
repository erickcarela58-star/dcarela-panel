// Pagos recurrentes compartidos: cada cambio va al servidor (`cost_recurrents`, la misma lista de «Compromisos») y la copia del
// teléfono sigue lo que el servidor tiene. Puro: recibe almacén, planes y la función que envía. Solo la definición se comparte;
// los períodos emparejados se calculan en cada teléfono.
// Nada se da por guardado hasta que el servidor confirma: mientras tanto el cambio espera en una cola del teléfono, por usuario y sucursal.
import { crearCola } from './inventario-cola.js?v=36.17';
import { FRECUENCIA_TXT } from './recurrentes-ui.js?v=36.17';

const MAX_COLA = 200;
const PLAZO_MS = 20000;
const SIN_ESPACIO = 'No hay espacio en este teléfono para guardar el cambio. No se cambió nada.';

const MAX_CONFIRMADAS = 300;

// La cola y, aparte, los cambios que el servidor confirmó: salir de la cola no significa haber llegado (se pudo descartar).
export function creaCola({ almacen, uid, sucursal }) {
  const cola = crearCola({ almacen, uid, prefijo: 'dcarela-recur-cola-v1', sesion: sucursal, max: MAX_COLA });
  const clave = () => `dcarela-recur-ok-v1:${uid() || 'sin-sesion'}:${sucursal}`;
  const confirmadas = () => { try { const v = JSON.parse(almacen?.getItem(clave()) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  return { ...cola, confirmadas, confirma(rids) { try { almacen.setItem(clave(), JSON.stringify([...confirmadas(), ...rids].slice(-MAX_CONFIRMADAS))); } catch { /* sin la marca se dirá que no consta, nunca «guardado» */ } } };
}

const texto = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const idPlan = p => String(p?.id || p?.recurrenteId || '');
const activo = p => p.activo !== false && p.activo !== 0;
const enPausa = p => !activo(p) && p.pausado === true;
const quitado = p => !activo(p) && !enPausa(p);
const diaValido = v => { const d = Number(v); return Number.isInteger(d) && d >= 1 && d <= 31 ? d : null; };
const segundoDia = d => (d + 15 > 31 ? d - 15 : d + 15);
// El día del plan vale si, recortado al mes, es el de su próxima fecha. Si no, manda la fecha: la Caja guarda 15 de relleno.
function diaDe(p) {
  const d = diaValido(p.diaMes1 ?? p.dia_mes_1), m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(p.proximaFecha || p.proxima_fecha || ''));
  if (!d || !m) return d;
  const fin = new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate(), dias = p.frecuencia === 'quincenal' ? [d, diaValido(p.diaMes2 ?? p.dia_mes_2) || segundoDia(d)] : [d];
  return dias.some(x => Math.min(x, fin) === +m[3]) ? d : diaValido(m[3]) || d;
}
// La versión del plan que muestra el teléfono: si otro lo cambia antes de que llegue lo de aquí, el servidor lo rechaza en vez de pisarlo.
function versionDe(p) {
  const v = p?.updated_at;
  if (v == null || v === '') return null;
  const ms = typeof v.toDate === 'function' ? v.toDate().getTime() : typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}
const mismoDato = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const enviando = e => e.intentado === true || e.intentos > 0;

// El elemento del teléfono que es ese mismo plan: por identificador, o por nombre idéntico si ninguno de los dos se repite.
function pareja(items, plan, planes) {
  const id = idPlan(plan), directo = items.find(x => x.nubeId === id || x.id === id);
  if (directo) return directo;
  const nombre = texto(plan.nombre), sueltos = items.filter(x => !x.nubeId && texto(x.nombre) === nombre);
  return nombre && sueltos.length === 1 && planes.filter(p => texto(p.nombre) === nombre).length === 1 ? sueltos[0] : null;
}

// Plan del servidor -> definición de la pantalla. Lo que se edite en «Compromisos» o el panel (nombre, monto, frecuencia, día) manda.
function definicionDe(p) {
  const d = p.definicion;
  if (!d || typeof d !== 'object') return null;
  const monto = Number(p.montoEstimadoCentavos), fijoEnPesos = (d.moneda || 'DOP') === 'DOP' && d.montoCentavos != null;
  const frecuencia = d.frecuencia !== 'semanal' && p.frecuencia !== 'semanal' && Object.hasOwn(FRECUENCIA_TXT, p.frecuencia) ? p.frecuencia : d.frecuencia;
  return { ...d, nombre: p.nombre || d.nombre, frecuencia, ...(fijoEnPesos && Number.isSafeInteger(monto) && monto > 0 ? { montoCentavos: monto } : {}),
    ...(frecuencia !== 'semanal' && diaDe(p) ? { diaEsperado: diaDe(p) } : {}) };
}

/* Pone la copia del teléfono como está el servidor. Lo que espera en la cola no se toca; lo que solo existe aquí, tampoco. */
export function sincroniza(store, planes, cola) {
  adopta({ store, cola, planes });   // antes de copiar: si no, el mismo pago saldría dos veces
  const data = store.leer(), espera = new Set(cola.lista().map(e => e.cuerpo.recurrenteId));
  let items = data.items, registros = data.registros;
  for (const p of planes || []) {
    const id = idPlan(p), def = definicionDe(p);
    if (!id || !def || espera.has(id)) continue;
    const mio = pareja(items, p, planes);
    if (quitado(p)) {
      if (mio) { items = items.filter(x => x !== mio); registros = registros.filter(r => r.recurrenteId !== mio.id); }
      continue;
    }
    const nuevo = { ...def, id: mio?.id || id, nubeId: id, pausado: enPausa(p) };
    items = mio ? items.map(x => (x === mio ? nuevo : x)) : [...items, nuevo];
  }
  if (!mismoDato(items, data.items)) store.guardar({ ...data, items, registros });
}

export function soloAqui(items, planes = [], cola = null) {
  const conocidos = new Set([...planes.map(idPlan), ...(cola?.lista() || []).map(e => e.cuerpo.recurrenteId)]);
  return items.filter(x => !x.nubeId || !conocidos.has(x.nubeId)).map(x => x.id);
}

const montoPlan = p => Number(p?.montoEstimadoCentavos ?? p?.monto_estimado_centavos ?? 0);
const montoItem = x => ((x.moneda || 'DOP') === 'DOP' ? x.montoCentavos ?? x.montoMaxCentavos : null);
const soloCambioPausa = (a, b) => Boolean(a) && (a.pausado === true) !== (b.pausado === true) && mismoDato({ ...a, pausado: null }, { ...b, pausado: null });

/* Altas que esperan y que otro teléfono ya dio de alta (mismo nombre, monto y frecuencia): se usa ese plan en vez de crear otro. */
function adopta({ store, cola, planes }) {
  for (const e of cola.lista()) {
    if (!e.nuevo || e.estado === 'rechazada' || enviando(e) || e.cuerpo.datos.activo !== true) continue;
    const d = e.cuerpo.datos, data = store.leer(), usados = new Set(data.items.map(x => x.nubeId));
    const iguales = (planes || []).filter(p => activo(p) && !usados.has(idPlan(p)) && texto(p.nombre) === texto(d.nombre) && montoPlan(p) === d.montoEstimadoCentavos && p.frecuencia === d.frecuencia);
    if (iguales.length !== 1) continue;
    const items = data.items.map(x => (x.nubeId === e.cuerpo.recurrenteId ? { ...x, nubeId: idPlan(iguales[0]) } : x));
    if (!store.guardar({ ...data, items })) continue;
    cola.confirma([e.requestId, ...(e.reemplaza || [])]); cola.quita(e.requestId);
  }
}

// Lo que viaja: los campos oficiales del plan (conservando los suyos) más la definición completa para los demás teléfonos.
function datosDe(item, { plan = {}, rid, id, op, hoy, proximo }) {
  const { id: _local, nubeId: _nube, pausado, conciliarId: _paso, ...definicion } = item;
  const quita = op === 'quitar', semanal = item.frecuencia === 'semanal', dia = semanal ? null : item.diaEsperado;
  const enPesos = (item.moneda || 'DOP') === 'DOP', previo = Number(plan.montoEstimadoCentavos ?? plan.monto_estimado_centavos ?? 0);
  const fecha = plan.proximaFecha || plan.proxima_fecha, visto = definicionDe(plan);
  const mismoDia = (visto?.frecuencia ?? plan.frecuencia) === item.frecuencia && (visto ? visto.diaEsperado : diaDe(plan)) === item.diaEsperado;
  // Un vencimiento sin pagar no se esconde: la fecha solo cambia si cambió el día o la frecuencia, o al reanudar después de vencida.
  const vencioEnPausa = enPausa(plan) && String(fecha).slice(0, 10) < hoy;
  const mismaFecha = fecha && (quita || (mismoDia && (pausado === true || !vencioEnPausa)));
  return {
    requestId: rid, operacionId: rid, recurrenteId: id, nombre: item.nombre, descripcion: plan.descripcion || item.nombre,
    categoriaId: plan.categoriaId || plan.categoria_id || 'recon-cat-otros', categoria: plan.categoria || 'Costos', acreedor: plan.acreedor || null,
    // Un monto en dólares no se pasa a pesos sin tasa: queda en la definición y el estimado conserva lo que hubiera.
    montoEstimadoCentavos: enPesos ? item.montoCentavos ?? item.montoMaxCentavos : previo, montoVariable: !enPesos || item.montoCentavos == null,
    frecuencia: item.frecuencia, intervaloDias: null, diaMes1: dia,
    diaMes2: item.frecuencia === 'quincenal' ? segundoDia(dia) : null,
    proximaFecha: mismaFecha ? fecha : proximo(item) || fecha || hoy, metodoPago: plan.metodoPago || plan.metodo_pago || 'transferencia', nota: plan.nota || null,
    // Se escriben siempre todas las marcas: el servidor mezcla y no borra las anteriores.
    activo: !quita && pausado !== true, pausado: !quita && pausado === true, estado: quita ? 'eliminado' : pausado ? 'en_pausa' : 'activo',
    motivo_desactivacion: quita ? 'Quitado desde Pagos recurrentes' : null, definicion,
  };
}

/* Pasa un plan ya pagado a su próxima fecha (p. ej. desde «Ya lo pagué»): los mismos datos que manda «Pagos recurrentes», con la
   versión que se veía. `normaliza` es el de recurrentes-core, para los planes viejos que no traen definición. */
export function avanzaPlan(plan, proximaFecha, { rid, vence, normaliza }) {
  const fecha = String(vence || plan.proximaFecha || plan.proxima_fecha || '').slice(0, 10), semanal = plan.frecuencia === 'semanal';
  const def = definicionDe(plan) || normaliza({ nombre: plan.nombre, frecuencia: plan.frecuencia || 'mensual', moneda: 'DOP', montoCentavos: montoPlan(plan),
    diaEsperado: semanal ? new Date(fecha + 'T12:00:00Z').getUTCDay() : diaDe(plan) || Number(fecha.slice(8)), inicio: fecha, palabras: [plan.nombre] }).recurrente;
  if (!def) throw new Error('A ese pago recurrente le faltan datos (monto o frecuencia). Complételo en «Pagos recurrentes».');
  const vistoEn = versionDe(plan);
  return { ...datosDe({ ...def, pausado: false }, { plan, rid, id: idPlan(plan), op: 'guardar', hoy: fecha, proximo: () => proximaFecha }),
    proximaFecha, ...(vistoEn === undefined ? {} : { vistoEn }) };
}

/* Hace el cambio en la copia del teléfono con `fn(store)` y deja en la cola lo que hay que mandar.
   ctx: { store, cola, planes, nuevoId, hoy, proximo(def), deshace }. `rid` identifica el cambio: repetirlo no lo duplica.
   Devuelve { res, enviar, rid } o { error }. `enviar:false` = no había nada que mandar (solo existía aquí o ya estaba así). */
export function cambia(ctx, rid, fn) {
  const { store, cola } = ctx, planes = ctx.planes || [], antes = store.leer(), res = fn(store);
  if (!res || res.error) return { res, error: res?.error || SIN_ESPACIO };
  const despues = store.leer(), viejo = id => antes.items.find(x => x.id === id);
  const fuera = antes.items.find(x => !despues.items.some(y => y.id === x.id)), item = fuera || despues.items.find(x => !mismoDato(x, viejo(x.id)))
    || despues.items.find(x => x.id === res.id && soloAqui([x], planes, cola).length);   // guardar sin cambios lo que solo estaba aquí también lo envía
  if (!item) return { res, enviar: false, rid };
  const op = fuera ? 'quitar' : 'guardar', deAqui = !item.nubeId;
  // Lo que solo existe en este teléfono se quita, se pausa o se deshace solo aquí, aunque haya un compromiso con el mismo nombre.
  if (deAqui && (fuera || ctx.deshace || soloCambioPausa(viejo(item.id), item))) return { res, enviar: false, rid };
  const plan = planes.find(p => (item.nubeId ? idPlan(p) === item.nubeId : !quitado(p) && pareja(antes.items, p, planes)?.id === item.id));
  if (deAqui && plan && montoPlan(plan) > 0 && montoItem(item) !== montoPlan(plan)) {
    store.guardar(antes);
    return { error: `Ya hay un compromiso compartido llamado «${plan.nombre}» con otro monto. Póngale el mismo monto o use otro nombre.` };
  }
  const id = item.nubeId || idPlan(plan) || ctx.nuevoId();
  const previas = cola.lista().filter(e => e.cuerpo.recurrenteId === id), sobran = previas.filter(e => e.estado === 'rechazada' || !enviando(e));
  const nuevo = !plan && !previas.some(enviando) && (!item.nubeId || previas.some(e => e.nuevo));
  const olvida = () => { for (const e of sobran) cola.quita(e.requestId); };
  if (op === 'quitar' && nuevo) { olvida(); return { res, enviar: false, rid }; }
  const conId = { ...despues, items: despues.items.map(x => (x.id === item.id ? { ...x, nubeId: id } : x)) };
  // Detrás de un envío propio que aún viaja, lo visto es ese envío; al reemplazar uno sin enviar o rechazado, sigue siendo lo que aquel vio.
  const delante = previas.filter(e => e.estado !== 'rechazada' && enviando(e)).at(-1);
  const vistoEn = delante ? delante.requestId : sobran.length ? sobran[0].cuerpo.datos.vistoEn : versionDe(plan);
  const cuerpo = { recurrenteId: id, datos: { ...datosDe(item, { plan, rid, id, op, hoy: ctx.hoy, proximo: ctx.proximo }), ...(vistoEn === undefined ? {} : { vistoEn }) } };
  if (!store.guardar(conId) || !cola.agrega({ requestId: rid, cuerpo, nombre: item.nombre, op, nuevo, reemplaza: sobran.flatMap(e => [e.requestId, ...(e.reemplaza || [])]) })) { store.guardar(antes); return { error: SIN_ESPACIO }; }
  olvida();
  return { res, enviar: true, rid };
}

export function estadoDe(cola, rid) {
  const e = cola.lista().find(x => x.requestId === rid || x.reemplaza?.includes(rid));
  if (!e) return { estado: cola.confirmadas().includes(rid) ? 'guardado' : 'descartado' };
  return e.estado === 'rechazada' ? { estado: 'rechazado', error: e.error } : { estado: 'espera' };
}

const conPlazo = (promesa, ms) => { let t; return Promise.race([promesa, new Promise((_, no) => { t = setTimeout(() => no(new Error('No se pudo confirmar si se guardó.')), ms); })]).finally(() => clearTimeout(t)); };
const DE_PERMISO = /^No tienes permiso/;
/* Manda en orden lo que espera. `guarda(id, datos)` confirma o lanza; `esRechazo(error)` dice si es seguro que no se guardó.
   Sin respuesta, el cambio se queda con el mismo identificador y se repite después. */
export async function envia(cola, guarda, { esRechazo = e => DE_PERMISO.test(e?.message || ''), plazoMs = PLAZO_MS } = {}) {
  return cola.vacia(async e => {
    if (!cola.lista().some(x => x.requestId === e.requestId)) return { ok: true };   // otro cambio más nuevo la reemplazó
    cola.marca(e.requestId, { intentado: true });
    try {
      const r = await conPlazo(guarda(e.cuerpo.recurrenteId, e.cuerpo.datos), plazoMs);
      if (r?.ok !== true) throw new Error('No se pudo confirmar si se guardó.');
      cola.confirma([e.requestId, ...(e.reemplaza || [])]);
      return r;
    } catch (error) {
      throw Object.assign(new Error(String(error?.message || 'No se guardó.')), { status: esRechazo(error) ? 400 : 0 });
    }
  });
}
