// «Ya lo pagué» en la lista de Compromisos. Puro: busca qué cargo puede ser ese pago, arma los envíos con las operaciones que ya
// existen (`pwaFinancePendientes`, Bancos, registro y pagos recurrentes) y pinta la hoja. No escribe nada por sí mismo.
import { admiteCuota, cuotaEnPanel, compromisoDe, cuentasPara, cuadreDe, versionDe, venceDe, idDe } from './cuotas.js?v=36.17';
import { reciboDe } from './conciliar-datos.js?v=36.17';

export const DIAS = 10;
const PARECIDO = 0.1;            // «monto parecido»: hasta un 10 % de diferencia
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const plano = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const GENERICAS = new Set(['pago', 'pagos', 'cuota', 'mensual', 'anual', 'plan', 'suscripcion', 'servicio', 'servicios', 'factura', 'cargo', 'demo', 'compra', 'banco', 'cuenta', 'para']);
const ALIAS = [['claude', 'anthropic', 'antropic'], ['chatgpt', 'openai'], ['antigravity', 'google']];

// Palabras que identifican al comercio, con sus otros nombres.
export function claves(...textos) {
  const palabras = plano(textos.join(' ')).split(/[^a-z0-9]+/).filter(p => p.length >= 4 && !GENERICAS.has(p) && !/^\d+$/.test(p));
  return new Set(palabras.flatMap(p => ALIAS.find(g => g.includes(p)) || [p]));
}
export const comparten = (a, b) => [...a].some(p => b.has(p));
export const dias = (a, b) => (DIA.test(a) && DIA.test(b) ? Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 86400000) : NaN);

// El día de República Dominicana (UTC-4, sin horario de verano) de un instante.
export const diaRD = v => { const t = typeof v === 'number' ? v : Date.parse(v ?? ''); return Number.isFinite(t) ? new Date(t - 4 * 3600000).toISOString().slice(0, 10) : ''; };
const diaDe = v => (String(v ?? '').length > 10 ? diaRD(v) : String(v ?? ''));
// ¿El cargo ya estaba dentro del saldo que se contó? Como `yaDentro` de conciliar-core.js: por el día o por la hora del aviso. El mismo
// día y sin hora fiable (la de un estado de cuenta es la de importarlo) no se sabe: null, y se pregunta.
export function enCuadre(cargo, cuadre) {
  const corte = Date.parse(cuadre || '');
  if (!Number.isFinite(corte)) return false;
  const dia = diaRD(corte);
  if (cargo.fecha !== dia) return cargo.fecha < dia;
  return cargo.formato !== 'estado_cuenta' && Number.isFinite(cargo.recibidoMs) ? cargo.recibidoMs <= corte : null;
}

// ---- Lo que quedó a medias, guardado en el teléfono por usuario y negocio: identificadores, pasos y cuántos se confirmaron. Ni llaves
// ni textos del banco. Si el teléfono no deja guardar, todo sigue como antes.
const PREFIJO = 'dcarela-ya-pague:v1:';
export function medias(almacen, uid, negocio) {
  const clave = `${PREFIJO}${uid}:${negocio}`;
  // Cada registro se valida al leer: uno dañado se descarta y nunca llega a la pantalla.
  const lee = () => {
    try {
      const todo = uid && JSON.parse(almacen.getItem(clave));
      if (!todo) return {};
      const buenos = Object.fromEntries(Object.entries(objeto(todo) ? todo : {}).filter(([id, r]) => registroValido(r, id)));
      if (!objeto(todo) || Object.keys(buenos).length < Object.keys(todo).length) escribe(buenos);
      return buenos;
    } catch { return {}; }
  };
  const escribe = todo => { try { if (!uid) return; if (Object.keys(todo).length) almacen.setItem(clave, JSON.stringify(todo)); else almacen.removeItem(clave); } catch { /* sin sitio */ } };
  const quita = id => { const { [id]: fuera, ...resto } = lee(); if (fuera) escribe(resto); };
  return { lee, quita,
    guarda(q) {
      // El plan se vuelve a armar al continuar, con el libro recién leído.
      const envios = q.envios.map(p => (p.via === 'plan' ? { via: p.via, planId: p.planId, proximaFecha: p.proximaFecha, operacionId: p.operacionId, movimientoId: p.movimientoId, antes: p.antes } : p));
      escribe({ ...lee(), [q.id]: { id: q.id, nombre: q.c.nombre, vence: q.c.vence, tipo: q.c.tipo, ids: q.ids, hechos: q.hechos, envios, rechazados: q.rechazados, pregunta: q.pregunta } });
    } };
}
// Al cerrar sesión no queda nada de ese usuario.
export function olvidaMedias(almacen, uid) {
  try { for (let i = almacen.length - 1; i >= 0; i--) { const k = almacen.key(i); if (k?.startsWith(`${PREFIJO}${uid}:`) || k?.startsWith(`${TURNO}${uid}:`) || k?.startsWith(`${VUELO}${uid}:`) || k?.startsWith(`${MANUAL}${uid}:`)) almacen.removeItem(k); } } catch { /* sin almacenamiento */ }
}
const objeto = x => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const texto = (...v) => v.every(x => typeof x === 'string' && x);
const envioValido = p => {
  if (!objeto(p)) return false;
  if (p.via === 'plan') return texto(p.planId, p.proximaFecha, p.operacionId);
  if (p.via === 'movimiento') return objeto(p.datos) && texto(p.datos.requestId, p.datos.cuentaId, p.datos.fecha) && Number.isSafeInteger(p.datos.montoCentavos);
  if (p.via === 'banco') return objeto(p.datos) && texto(p.datos.id, p.datos.modo);
  return p.via === 'pendientes' && texto(p.operacion) && objeto(p.campos) && texto(p.campos.requestId) && (!p.operacion.startsWith('cierra') || objeto(p.campos.pago));
};
const registroValido = (r, id) => objeto(r) && r.id === id && typeof r.nombre === 'string' && typeof r.vence === 'string' && texto(r.tipo)
  && Array.isArray(r.ids) && Array.isArray(r.envios) && r.envios.length > 0 && r.envios.every(envioValido)
  && Number.isInteger(r.hechos) && r.hechos >= 0 && r.hechos <= r.envios.length
  && (r.rechazados === undefined || Array.isArray(r.rechazados)) && (r.pregunta == null || (objeto(r.pregunta) && texto(r.pregunta.id, r.pregunta.fecha)));

// ---- Un solo envío a la vez entre pestañas. Con `navigator.locks`; si el teléfono no lo tiene, un turno anotado que caduca solo. Devuelve
// false, sin hacer nada, si no se consigue.
const TURNO = 'dcarela-ya-pague-turno:';
export async function conTurno(nav, almacen, uid, negocio, hace) {
  const nombre = `${TURNO}${uid}:${negocio}`;
  if (nav?.locks?.request) return nav.locks.request(nombre, { ifAvailable: true }, async candado => { if (!candado) return false; await hace(() => {}); return true; });
  const ficha = `${Date.now()}-${Math.random()}`;
  const pone = () => almacen.setItem(nombre, JSON.stringify({ ficha, hasta: Date.now() + 90_000 }));
  const mio = () => { try { return JSON.parse(almacen.getItem(nombre)); } catch { return null; } };
  try {
    const otro = mio();
    // Más allá de su propia duración no lo puso este código (o el reloj cambió): no cuenta.
    if (otro?.hasta > Date.now() && otro.hasta <= Date.now() + 90_000) return false;
    pone();
    await new Promise(r => setTimeout(r, 60));
    if (mio()?.ficha !== ficha) return false;
  } catch { return false; }
  try { await hace(() => { try { pone(); } catch { /* sigue con el anterior */ } }); return true; }
  finally { try { if (mio()?.ficha === ficha) almacen.removeItem(nombre); } catch { /* caduca solo */ } }
}

// ---- Lo que el envío pendiente va a anotar como gasto (null si no anota ninguno).
export function gastoDe(paso) {
  if (paso.via === 'movimiento') return { id: paso.datos.requestId, ...paso.datos };
  if (paso.via === 'banco') return paso.datos.modo === 'registrar' ? { id: `banco-${String(paso.datos.id).replace(/^bm-/, '')}`, cuentaId: paso.datos.cuentaId, montoCentavos: paso.monto, fecha: paso.datos.fecha } : null;
  if (paso.via !== 'pendientes') return null;
  const g = paso.operacion === 'anota_historial' ? paso.campos : paso.campos.pago;
  return g?.cuentaId && g.modo !== 'existente' ? { ...g, id: paso.campos.requestId } : null;
}
const CERRADOS = /^(anulad|eliminad|cancelad)/;
const diasEntre = (a, b) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5;
// Un gasto del libro que puede ser ese mismo: misma cuenta y monto, a pocos días.
export const cerrado = m => CERRADOS.test(String(m.estado || '').toLowerCase());
export const gastoIgual = (libro, g, rechazados = []) => libro.find(m => m.tipo === 'gasto' && m.id !== g.id && !rechazados.includes(m.id)
  && (m.cuenta_id || m.cuentaId) === g.cuentaId && (m.monto_centavos ?? m.montoCentavos) === g.montoCentavos
  && diasEntre(String(m.fecha || '').slice(0, 10), g.fecha) <= 3 && !cerrado(m));

// La respuesta a «¿Es ese pago?». Si es ese, no se anota otro: lo que faltaba usa el que ya está.
export function responde(q, esEse) {
  const { id, monto } = q.pregunta || {};
  if (!id) return;
  const enVuelo = q.pregunta.enVuelo;
  q.pregunta = null;
  if (enVuelo && esEse) { q.mismo = id; return; }
  const paso = q.envios[q.hechos];
  if (!esEse) {
    q.rechazados = [...(q.rechazados || []), id];
    q.envios = q.envios.map((p, i) => (i < q.hechos || p.via !== 'pendientes' ? p : p.campos.pago ? { ...p, campos: { ...p.campos, pago: { ...p.campos.pago, confirmaDuplicado: true } } } : { ...p, campos: { ...p.campos, confirmaDuplicado: true } }));
    return;
  }
  const existente = { modo: 'existente', movimientoId: id, montoVistoCentavos: monto };
  if (paso.via === 'banco') q.envios[q.hechos] = { via: 'banco', datos: { ...paso.datos, modo: 'ya_registrado', tipo: null, cuentaId: null, cuentaDestinoId: null, categoriaId: null, fecha: null, montoCentavos: null } };
  else if (paso.via === 'pendientes' && paso.campos.pago) q.envios[q.hechos] = { ...paso, campos: { ...paso.campos, pago: existente } };
  else q.hechos++;
  q.envios = q.envios.map((p, i) => (i < q.hechos ? p : p.via === 'plan' ? { ...p, movimientoId: id, datos: undefined } : p.campos?.pago?.modo === 'existente' ? { ...p, campos: { ...p.campos, pago: existente } } : p));
}
// ---- Gastos enviados sin una respuesta segura: descartar la tarjeta no los borra, porque todavía pueden llegar. Cada uno guarda su envío
// tal cual, ligado a compromiso y período, hasta que el servidor o el libro lo confirman, se cierra sesión o pasan 24 horas.
const VUELO = 'dcarela-ya-pague-vuelo:';
export function vuelos(almacen, uid, negocio) {
  const clave = `${VUELO}${uid}:${negocio}`;
  const vivo = v => objeto(v) && envioValido(v.paso) && Boolean(gastoDe(v.paso)) && Date.now() - v.t < 864e5;
  const lee = () => { try { const l = JSON.parse(almacen.getItem(clave)); return Array.isArray(l) ? l.filter(vivo) : []; } catch { return []; } };
  const escribe = l => { try { if (l.length) almacen.setItem(clave, JSON.stringify(l)); else almacen.removeItem(clave); } catch { /* sin sitio */ } };
  return {
    de: (id, vence) => lee().filter(v => v.id === id && v.vence === vence),
    quita: rid => escribe(lee().filter(v => gastoDe(v.paso).id !== rid)),
    // true si no estaba: solo quien lo anotó puede borrarlo ante un rechazo.
    // Siempre queda guardado lo último que salió: el servidor compara el contenido de cada identificador.
    pone(q, paso) { const todo = lee(), rid = gastoDe(paso).id; if (todo.some(v => gastoDe(v.paso).id === rid)) { escribe(todo.map(v => (gastoDe(v.paso).id === rid ? { ...v, paso } : v))); return false; } escribe([...todo, { id: q.id, vence: q.c.vence, t: Date.now(), paso }]); return true; },
  };
}
// ---- Registros a mano (gasto, ingreso o transferencia) enviados sin respuesta. Como `vuelos`: sobreviven a recargar la página, por usuario y negocio, hasta cerrar sesión o 24 horas.
const MANUAL = 'dcarela-entrada-vuelo:';
// Parecido: mismo tipo, cuenta (la de origen en una transferencia) y monto, en la moneda en que se escribió.
const rasgos = (action, d) => JSON.stringify([action, d.tipo, d.cuentaId || d.cuentaOrigenId, d.montoCentavos, d.monedaOriginal, d.importeOriginalCentavos]);
export function manuales(almacen, uid, negocio) {
  const clave = `${MANUAL}${uid}:${negocio}`;
  const vivo = v => objeto(v) && objeto(v.data) && Boolean(v.data.requestId) && Date.now() - v.t < 864e5;
  const lee = () => { try { const l = JSON.parse(almacen.getItem(clave)); return Array.isArray(l) ? l.filter(vivo) : []; } catch { return []; } };
  const escribe = l => { try { if (l.length) almacen.setItem(clave, JSON.stringify(l)); else almacen.removeItem(clave); } catch { /* sin sitio */ } };
  const de = rid => lee().find(v => v.data.requestId === rid);
  return {
    de,
    parecido: (action, data, otros = []) => lee().reverse().find(v => v.data.requestId !== data.requestId && !otros.includes(v.data.requestId) && rasgos(v.action, v.data) === rasgos(action, data)),
    quita: rid => escribe(lee().filter(v => v.data.requestId !== rid)),
    // true si no estaba. Queda lo último que salió con ese identificador.
    pone(action, data) { const antes = de(data.requestId); escribe([...lee().filter(v => v.data.requestId !== data.requestId), { t: antes?.t || Date.now(), n: (antes?.n || 0) + 1, action, data }]); return !antes; },
  };
}

// Al volver a anotar: `igual` es un envío anterior sin respuesta de la misma forma, cuenta y monto (hay que preguntar si es ese); `otros`,
// los que siguen en el aire y no coinciden.
const forma = p => `${p.via}:${p.operacion || ''}:${p.campos?.pago?.modo || p.datos?.modo || ''}`;
export function previo(q, previos) {
  const i = q.envios.findIndex((p, j) => j >= q.hechos && gastoDe(p));
  if (i < 0) return { otros: [] };
  const g = gastoDe(q.envios[i]);
  if (previos.some(v => gastoDe(v.paso).id === g.id)) return { otros: [] };   // este ya salió: se avisó antes de enviarlo
  const vivos = previos.filter(v => !q.rechazados?.includes(gastoDe(v.paso).id));   // los que ya dijo que son otro pago no cuentan
  const igual = vivos.find(v => forma(v.paso) === forma(q.envios[i]) && gastoDe(v.paso).cuentaId === g.cuentaId && gastoDe(v.paso).montoCentavos === g.montoCentavos);
  return igual ? { igual: gastoDe(igual.paso), paso: igual.paso, otros: [] } : { otros: vivos };
}
// Es ese: se repite el envío original entero, con su identificador, para que el servidor lo reconozca.
export function repite(q, original) {
  const i = q.envios.findIndex((p, j) => j >= q.hechos && gastoDe(p)), g = gastoDe(q.envios[i]), rid = gastoDe(original).id;
  // «Es un pago distinto» sí viaja con el original (los cierres y el historial lo admiten; el registro de un movimiento no).
  const nuevo = q.envios[i], distinto = nuevo.via === 'pendientes' && (nuevo.campos.pago || nuevo.campos).confirmaDuplicado === true;
  const paso = !distinto ? original : { ...original, campos: original.campos.pago ? { ...original.campos, pago: { ...original.campos.pago, confirmaDuplicado: true } } : { ...original.campos, confirmaDuplicado: true } };
  q.envios = q.envios.map((p, j) => (j === i ? paso : p.via === 'plan' && p.movimientoId === g.id ? { ...p, movimientoId: rid, datos: undefined } : p));
}
export function htmlPregunta(q, id, { esc, dinero, dia }) {
  if (!q.pregunta) return '';
  const g = q.pregunta, boton = (accion, rotulo) => `<button class="secondary-btn" type="button" data-do="${accion}" data-id="${esc(id)}">${rotulo}</button>`;
  const texto = !g.enVuelo ? `Ya hay en el libro un gasto de ${dinero(g.monto)} del ${dia(g.fecha)}: «${esc(g.nombre)}». ¿Es ese pago?`
    : g.llego ? `Ya está en el libro un envío igual que no había contestado: ${dinero(g.monto)} del ${dia(g.fecha)}. ¿Es ese mismo pago?`
      : `Hay un envío igual que no contestó (${dinero(g.monto)} del ${dia(g.fecha)}) y todavía puede llegar. ¿Es ese mismo pago?`;
  // En un solo bloque: suelto, el par de botones se quedaría fijo abajo, separado de lo que pregunta.
  return `<div data-pregunta style="margin-top:8px"><div class="notice warning" role="alert" tabindex="-1">${texto}${g.enVuelo ? ' Con «Sí» se conservan la fecha y la categoría originales.' : ''}</div><div class="btn-pair" style="margin-top:8px">${boton('yp-es-ese', 'Sí, es ese')}${boton('yp-es-otro', 'No, es otro')}</div></div>`;
}
// Lo guardado, listo para repetir los mismos envíos: no se sabe si el pendiente llegó, así que no se rearma nada.
export const retoma = r => ({ id: r.id, ids: r.ids, c: { nombre: r.nombre, vence: r.vence, tipo: r.tipo }, envios: r.envios, hechos: r.hechos, rechazados: r.rechazados, pregunta: r.pregunta, retomado: true, guardado: true, incierto: true, firma: '', f: {}, lista: [], error: '' });

// Cómo se cierra cada fila. null = no lleva «Ya lo pagué» (la tarjeta tiene «Pagar tarjeta»; el saldo de un suplidor no es un recibo).
export function tipoDeCierre(item, compromisos = []) {
  if (!item || item.source === 'tarjeta' || item.raw?.cuenta_tarjeta_id || item.raw?.tarjeta_cuenta_id) return null;
  if (item.source === 'planificado') return { tipo: 'plan', item };
  const comp = compromisoDe(item, compromisos);
  if (cuotaEnPanel(comp)) return { tipo: 'panel', item: comp };
  if (admiteCuota(comp)) return { tipo: 'cuota', item: comp };
  const recibo = reciboDe(item);
  return recibo ? { tipo: 'recibo', item, recibo } : null;
}

// Cargos del banco por confirmar y gastos del libro que pueden ser este pago: monto parecido o el mismo comercio, a 10 días o menos.
export function candidatos({ nombre, palabras = [], vence, monto }, { movimientos = [], banco = [] } = {}) {
  const suyas = claves(nombre, ...palabras);
  const evalua = (tipo, x, fecha, centavos, texto, moneda) => {
    const lejos = Math.abs(dias(fecha, vence)), comercio = comparten(suyas, claves(texto));
    const parecido = moneda === 'DOP' && monto > 0 && Math.abs(centavos - monto) <= Math.round(monto * PARECIDO);
    return lejos <= DIAS && (parecido || comercio) ? { tipo, id: x.id, ref: `${tipo}:${x.id}`, fecha, monto: centavos, moneda, texto, cuentaId: tipo === 'banco' ? x.cuentaId : x.cuenta_id, comercio, parecido, lejos, ...(tipo === 'banco' ? { recibidoMs: x.recibidoMs, formato: x.formato } : {}) } : null;
  };
  return [
    ...banco.filter(b => b.signo < 0 && b.cuentaId && !['retiro', 'pago_tarjeta'].includes(b.tipo) && (!b.estado || b.estado === 'pendiente'))
      .map(b => evalua('banco', b, b.fecha, b.monto, b.comercio || 'Cargo del banco', b.moneda || 'DOP')),
    ...movimientos.map(m => evalua('libro', m, diaDe(m.fecha), m.monto_centavos, m.descripcion || 'Gasto', 'DOP')),
  ].filter(Boolean).sort((a, b) => (b.comercio + b.parecido) - (a.comercio + a.parecido) || Math.abs(a.monto - monto) - Math.abs(b.monto - monto) || a.lejos - b.lejos);
}

// Lo detectado por correo o tarjeta que cae en el ciclo de este pago: mismo comercio y a 10 días o menos. Solo un cobro (o el
// alta) prueba que se pagó; un aviso de renovación o de cancelación no. La cifra en pesos solo vale si el cobro fue en pesos.
export function cobrosDe({ nombre, palabras = [], vence }, suscripciones = []) {
  const suyas = claves(nombre, ...palabras);
  return suscripciones.filter(s => ['cobro', 'alta'].includes(s.ultimo_evento) && comparten(suyas, claves(s.proveedor, s.nombre))
    && Math.abs(dias(diaDe(s.ultimo_evento_at), vence)) <= DIAS).map(s => {
    const original = String(s.importe_original || ''), enPesos = /RD\$|\bDOP\b/i.test(original) && Number.isSafeInteger(s.importe_rd_centavos) && s.importe_rd_centavos > 0;
    return { id: s.id, nombre: s.nombre || s.proveedor, fecha: diaDe(s.ultimo_evento_at), original, centavos: enPesos ? s.importe_rd_centavos : null };
  }).sort((a, b) => b.fecha.localeCompare(a.fecha));
}
export function propuestaDe(cobros, dia) {
  if (!cobros.length) return null;
  const uno = cobros.length === 1 ? cobros[0] : null;
  const dicho = c => `${c.nombre}: cobro${c.original ? ' de ' + c.original : ''} el ${dia(c.fecha)}`;
  const aviso = uno ? `Llegó el ${dicho(uno).replace(': cobro', ', cobro')}.${uno.centavos ? '' : ' Escriba cuánto salió en pesos o elija el cargo: no se calcula con ninguna tasa.'}`
    : `Hay ${cobros.length} cobros en este ciclo (${cobros.map(dicho).join('; ')}). Revise cuál es antes de cerrar.`;
  return { aviso, ...(uno ? { fecha: uno.fecha, monto: uno.centavos ? (uno.centavos / 100).toFixed(2) : '' } : { monto: '' }) };
}

// El período que paga este cierre, como lo nombra recurrentes-core.js (AAAA-MM, AAAA-MM-b o el día si es semanal).
export function periodoDe(definicion, vence, core) {
  if (!definicion || !DIA.test(vence)) return '';
  const lejos = x => Math.abs(dias(x.fecha, vence)), mas = n => new Date(Date.parse(vence + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const def = { ...definicion, inicio: DIA.test(definicion.inicio) && definicion.inicio < vence ? definicion.inicio : mas(-20), fin: null };
  return core.periodosEsperados(def, mas(-20), mas(20)).sort((a, b) => lejos(a) - lejos(b))[0]?.periodo || '';
}

// La fecha que le toca al plan después de la que se está pagando.
const MESES = { mensual: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
export function siguienteFecha(plan, vence) {
  if (!DIA.test(vence)) return '';
  const frecuencia = plano(plan.frecuencia || 'mensual'), suma = n => new Date(Date.parse(vence + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  if (frecuencia === 'semanal') return suma(7);
  // Quincenal: los dos días del plan, o la regla de recurrentes-core.js (el día y 15 más, o 30 menos si se pasa de 31).
  if (frecuencia === 'quincenal') {
    const uno = Number(plan.definicion?.diaEsperado ?? plan.diaMes1 ?? plan.dia_mes_1), otro = Number(plan.diaMes2 ?? plan.dia_mes_2) || (uno + 15 <= 31 ? uno + 15 : uno - 15);
    const [a, b] = vence.split('-').map(Number), del = k => [uno, otro].map(x => new Date(Date.UTC(a, b - 1 + k, Math.min(x, new Date(Date.UTC(a, b + k, 0)).getUTCDate()))).toISOString().slice(0, 10)).sort();
    return uno > 0 && del(0).includes(vence) ? [...del(0), ...del(1)].find(x => x > vence) : suma(15);
  }
  if (!MESES[frecuencia]) return '';
  const [y, m, d] = vence.split('-').map(Number), guardado = Number(plan.definicion?.diaEsperado ?? plan.diaMes1 ?? plan.dia_mes_1);
  const tope = n => new Date(Date.UTC(y, m - 1 + MESES[frecuencia] + 1, 0)).getUTCDate();
  // El día guardado vale si es el de esta fecha (o el recortado del mes corto); la Caja guarda 15 de relleno.
  const finDeEste = new Date(Date.UTC(y, m, 0)).getUTCDate(), dia = guardado && Math.min(guardado, finDeEste) === d ? guardado : d;
  return new Date(Date.UTC(y, m - 1 + MESES[frecuencia], Math.min(dia, tope()))).toISOString().slice(0, 10);
}

export const idPlanDe = item => String(item.raw?.id || item.raw?.recurrenteId || item.recurringId || '');
const previstoDe = c => (c.tipo === 'recibo' ? c.recibo.saldo : Number.isSafeInteger(c.monto) && c.monto > 0 ? c.monto : null);
export { previstoDe, venceDe, cuentasPara, cuadreDe };

/* c = {tipo, item, recibo?, monto (previsto), vence, nombre}. f = {como, monto, cuentaId, categoriaId, fecha, cuentaComoGasto, acepta,
   confirmaDuplicado, proxima}. Devuelve los envíos en orden; cada uno con su identificador fijo para repetirlo sin duplicar. */
export function pasos(c, f, { cuentas, todas = cuentas, categorias, lista = [], puede, centavos, nuevoId, idDeCargo }) {
  // Solo viaja una categoría que exista y siga activa.
  const categoriaId = !categorias || categorias.some(x => x.id === f.categoriaId) ? f.categoriaId || null : null;
  const elegido = lista.find(x => x.ref === f.como) || null, descripcion = `Pago ${c.nombre}`.slice(0, 500);
  if (!elegido && f.como !== 'cuenta' && f.como !== 'incluido') throw new Error('Elija cómo lo pagó.');
  if (c.tipo === 'panel') throw new Error('Este préstamo tiene intereses o cargos pendientes: hay que separar el capital. Páguelo en el panel.');
  if (c.tipo === 'plan') {
    if (!puede.plan) throw new Error('Este teléfono todavía no puede pasar el plan al mes siguiente. No se guardó nada.');
    if (!DIA.test(f.proxima) || f.proxima <= c.vence) throw new Error('Diga para cuándo queda el próximo pago: tiene que ser después de este.');
  } else if (!puede.pendientes) throw new Error('Esto todavía no está disponible desde el teléfono. No se guardó nada.');

  const enPesos = elegido?.tipo !== 'libro' && (!elegido || elegido.moneda !== 'DOP');
  const real = elegido && !enPesos ? elegido.monto : centavos(f.monto);
  if (!(real > 0)) throw new Error('Escriba cuánto salió en pesos.');
  const previsto = previstoDe(c);
  if (c.tipo !== 'plan' && previsto !== real && !f.acepta) throw new Error('El monto no coincide con lo previsto: marque que lo da por pagado así.');

  const gastoDe = (cuentaId, fecha, confirmaDuplicado, lista = cuentas) => {
    const cuenta = lista.find(a => a.id === cuentaId);
    if (!cuenta) throw new Error('Elija la cuenta.');
    if (!DIA.test(fecha)) throw new Error('Elija la fecha del pago.');
    return { cuentaId, montoCentavos: real, categoriaId, descripcion, fecha, confirmaDuplicado };
  };
  const historico = (cuentaId, fecha, confirmaDuplicado, lista = cuentas) => {
    const cuadre = cuadreDe(lista.find(a => a.id === cuentaId));
    if (!cuadre) throw new Error('Esa cuenta no tiene un cuadre: elija otra o «Pagué desde una cuenta».');
    return { ...gastoDe(cuentaId, fecha, confirmaDuplicado, lista), cuadreVisto: cuadre, antesDelCuadre: true, cuentaComoGasto: f.cuentaComoGasto !== false };
  };
  const yaRegistrado = () => ({ via: 'banco', datos: { id: elegido.id, modo: 'ya_registrado', tipo: null, cuentaId: null, cuentaDestinoId: null, categoriaId: null, descripcion, fecha: null, montoCentavos: null } });

  let antes = [], pago, despues = [];
  if (elegido?.tipo === 'libro') pago = { modo: 'existente', movimientoId: elegido.id, montoVistoCentavos: elegido.monto };
  else if (elegido) {
    // Cargo del banco sin confirmar: se resuelve aquí mismo para que no quede pendiente y se descuente dos veces.
    const dentro = enCuadre(elegido, cuadreDe(todas.find(a => a.id === elegido.cuentaId)));
    if (dentro === null && !['si', 'no'].includes(f.enCuadre)) throw new Error('Diga si ese pago ya estaba en su cuadre.');
    if (dentro ?? f.enCuadre === 'si') { pago = { modo: 'nuevo_historial', ...historico(elegido.cuentaId, elegido.fecha, true, todas) }; despues = [yaRegistrado()]; }
    else {
      antes = [{ via: 'banco', monto: real, datos: { id: elegido.id, modo: 'registrar', tipo: 'gasto', cuentaId: elegido.cuentaId, cuentaDestinoId: null, categoriaId, descripcion, fecha: elegido.fecha, montoCentavos: elegido.moneda === 'DOP' ? null : real } }];
      pago = { modo: 'existente', movimientoId: idDeCargo(elegido.id), montoVistoCentavos: real };
    }
  } else if (f.como === 'cuenta') {
    // `medio` solo si el servidor anunció el impuesto: el que no lo conoce rechaza el pago entero.
    if (puede.medio && !f.medio) throw new Error('Diga cómo lo pagó: transferencia, tarjeta o efectivo.');
    pago = { modo: 'nuevo', ...gastoDe(f.cuentaId, f.fecha, f.confirmaDuplicado === true), ...(puede.medio ? { medio: f.medio } : {}) };
  }
  else pago = { modo: 'nuevo_historial', ...historico(f.cuentaId, f.fecha, f.confirmaDuplicado === true) };

  if (c.tipo === 'plan') {
    const { modo, ...gasto } = pago;
    const movimiento = modo === 'existente' ? gasto.movimientoId : null;
    const anota = modo === 'existente' ? []
      : modo === 'nuevo' ? [{ via: 'movimiento', datos: { cuentaId: gasto.cuentaId, tipo: 'gasto', montoCentavos: real, categoriaId: gasto.categoriaId, descripcion, fecha: gasto.fecha, requestId: nuevoId(), ...(gasto.medio ? { medio: gasto.medio } : {}) } }]
        : [{ via: 'pendientes', operacion: 'anota_historial', campos: { requestId: nuevoId(), ...gasto } }];
    if (anota[0]?.operacion === 'anota_historial' && !puede.pendientes) throw new Error('Este teléfono todavía no puede anotar un pago anterior al cuadre. No se guardó nada.');
    // El asiento que paga el plan: el que ya estaba o el que se anota ahora (su identificador es el de la solicitud).
    return [...antes, ...anota, ...despues, { via: 'plan', planId: idPlanDe(c.item), proximaFecha: f.proxima, operacionId: nuevoId(), movimientoId: movimiento || anota[0]?.datos?.requestId || anota[0]?.campos?.requestId }];
  }
  const comun = { requestId: nuevoId(), pago, nota: '', aceptaDiferencia: previsto !== real };
  const cierre = c.tipo === 'cuota'
    ? { via: 'pendientes', operacion: 'cierra_cuota', campos: { ...comun, compromisoId: idDe(c.item), venceVisto: venceDe(c.item), vistoEn: versionDe(c.item.raw),
      saldoVistoCentavos: Number.isSafeInteger(c.item.raw?.saldo_pendiente_centavos) ? c.item.raw.saldo_pendiente_centavos : null } }
    : { via: 'pendientes', operacion: 'cierra_recibos', campos: { ...comun, recibos: [{ tipo: c.recibo.tipo, id: c.recibo.id, saldoVistoCentavos: c.recibo.saldo }] } };
  return [...antes, cierre, ...despues];
}

// Diferencia entre lo previsto y lo que salió, dicha antes de guardar.
export function textoDiferencia(previsto, real, dinero) {
  if (!(previsto > 0) || !(real > 0) || previsto === real) return '';
  return `Previsto ${dinero(previsto)}, salió ${dinero(real)}: ${dinero(Math.abs(real - previsto))} ${real > previsto ? 'de más' : 'de menos'}.`;
}

export function htmlDiferencia(c, f, { real, dinero, bloqueo = '' }) {
  const previsto = previstoDe(c);
  const texto = c.tipo === 'plan' ? textoDiferencia(previsto, real, dinero).replace('Previsto', 'Estimado')
    : previsto === null && real > 0 ? `No tiene monto previsto: quedará pagado con ${dinero(real)}.` : textoDiferencia(previsto, real, dinero);
  if (!texto) return '';
  return `<div class="notice warning" role="status">${texto}</div>${c.tipo === 'plan' ? '' : `<label class="check-line"><input type="checkbox" name="yp-acepta"${f.acepta ? ' checked' : ''}${bloqueo}><span>Darlo por pagado así</span></label>`}`;
}

export function html(c, f, { cuentas, todas = cuentas, categorias = [], lista, mirando, aviso, esc, dinero, dia, real, hechos, incierto, ocupado, error, duplicado, medios, cargo = '' }) {
  if (c.tipo === 'panel') return '<div class="notice warning">Este préstamo tiene intereses o cargos pendientes: hay que separar el capital. Páguelo en el panel.</div>';
  const previsto = previstoDe(c), elegido = lista.find(x => x.ref === f.como) || null;
  const bloqueo = hechos || incierto ? ' disabled' : '';
  const dudoso = elegido?.tipo === 'banco' && enCuadre(elegido, cuadreDe(todas.find(a => a.id === elegido.cuentaId))) === null;
  const anotaGasto = elegido?.tipo === 'banco' || f.como === 'cuenta' || f.como === 'incluido';
  const radio = (valor, texto, detalle = '') => `<label class="check-line"><input type="radio" name="yp-como" value="${esc(valor)}"${f.como === valor ? ' checked' : ''}${bloqueo}><span>${esc(texto)}${detalle ? `<br><small>${esc(detalle)}</small>` : ''}</span></label>`;
  const campo = (id, rotulo, control) => `<label class="field-label" for="${id}">${rotulo}</label>${control}`;
  const pideMonto = f.como === 'cuenta' || f.como === 'incluido' || Boolean(elegido && elegido.moneda !== 'DOP');
  const pideCuenta = f.como === 'cuenta' || f.como === 'incluido';
  return `<p class="soft-note">${esc(c.nombre)} · vence el ${esc(dia(c.vence))}${previsto ? ` · previsto ${esc(dinero(previsto))}` : ''}.</p>
${aviso ? `<div class="notice" role="status">${esc(aviso)}</div>` : ''}
<fieldset style="border:0;margin:0;padding:0;min-width:0"><legend class="field-label">¿Cómo lo pagó?</legend>
${lista.map(x => radio(x.ref, `${x.tipo === 'banco' ? 'Cargo del banco' : 'Ya está en el libro'}: ${x.moneda === 'DOP' ? dinero(x.monto) : `${x.moneda} ${(x.monto / 100).toFixed(2)}`} · ${dia(x.fecha)}`, x.texto)).join('')}
${mirando ? '<p class="soft-note">Mirando Bancos…</p>' : ''}
${radio('cuenta', 'Pagué desde una cuenta (se descuenta ahora)')}${radio('incluido', 'Ya está incluido en mi último cuadre', 'No se descuenta otra vez.')}</fieldset>
${dudoso ? `<fieldset style="border:0;margin:0;padding:0;min-width:0"><legend class="field-label">¿Ya estaba en su cuadre?</legend>
${[['si', 'Sí, ya estaba cuando conté: no baja el saldo'], ['no', 'No, fue después: baja el saldo']].map(([v, t]) => `<label class="check-line"><input type="radio" name="yp-enCuadre" value="${v}"${f.enCuadre === v ? ' checked' : ''}${bloqueo}><span>${t}</span></label>`).join('')}</fieldset>` : ''}
${anotaGasto ? campo('yp-categoriaId', 'Categoría', `<select class="field-select" id="yp-categoriaId" name="yp-categoriaId"${bloqueo}><option value="">Sin categoría</option>${categorias.map(x => `<option value="${esc(x.id)}"${x.id === f.categoriaId ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>`) : ''}
${pideMonto ? campo('yp-monto', 'Cuánto salió (RD$)', `<input class="field-control" id="yp-monto" name="yp-monto" inputmode="decimal" autocomplete="off" value="${esc(f.monto)}"${bloqueo}>`) : ''}
${pideCuenta ? campo('yp-cuentaId', 'Cuenta', `<select class="field-select" id="yp-cuentaId" name="yp-cuentaId"${bloqueo}>${cuentas.filter(a => f.como !== 'incluido' || cuadreDe(a)).map(a => `<option value="${esc(a.id)}"${a.id === f.cuentaId ? ' selected' : ''}>${esc(a.nombre)}</option>`).join('')}</select>`) + campo('yp-fecha', 'Fecha del pago', `<input class="field-control" type="date" id="yp-fecha" name="yp-fecha" value="${esc(f.fecha)}"${bloqueo}>`) : ''}
${f.como === 'cuenta' && medios ? campo('yp-medio', 'Forma de pago', `<select class="field-select" id="yp-medio" name="yp-medio"${bloqueo}><option value="">Elija…</option>${medios.map(([v, t]) => `<option value="${v}"${f.medio === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`) + `<div id="yp-cargo">${cargo}</div>` : ''}
${f.como === 'incluido' ? `<label class="check-line"><input type="checkbox" name="yp-cuentaComoGasto"${f.cuentaComoGasto ? ' checked' : ''}${bloqueo}><span>Cuenta como gasto del mes (quite la marca si ya entró en «gastos no documentados»)</span></label>` : ''}
<div id="yp-diferencia">${htmlDiferencia(c, f, { real, dinero, bloqueo })}</div>
${c.tipo === 'plan' ? campo('yp-proxima', 'El próximo pago queda para', `<input class="field-control" type="date" id="yp-proxima" name="yp-proxima" value="${esc(f.proxima)}"${bloqueo}>`) : ''}
${duplicado ? `<label class="check-line"><input type="checkbox" name="yp-confirmaDuplicado"${f.confirmaDuplicado ? ' checked' : ''}${bloqueo}><span>Es un pago distinto aunque haya otro igual</span></label>` : ''}
${error ? `<div class="notice warning" role="alert">${esc(error)}</div>` : ''}
<button class="primary-btn full" type="button" data-do="yp-save"${ocupado ? ' disabled' : ''} style="margin-top:14px">${hechos || incierto ? 'Reintentar lo que falta' : 'Marcar como pagado'}</button>`;
}
