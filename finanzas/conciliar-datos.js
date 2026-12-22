// «Conciliar con una lista» · puente entre los datos de la app y las reglas (`conciliar-core.js`). Puro: recibe datos, devuelve datos.
// Aquí NO hay escrituras nuevas: los recurrentes se cambian con las mismas funciones de «Pagos recurrentes» (recurrentes-ui.js).
import { esFecha } from './conciliar-texto.js?v=36.04';
import { guardaDefinicion, pausaDefinicion, quitaDefinicion, restauraDefinicion, defDesdeCampos } from './recurrentes-ui.js?v=36.04';

const entero = v => (v === null || v === undefined || v === '' ? null : Number.isSafeInteger(Number(v)) ? Number(v) : null);
const dia = f => { const t = String(f?.toDate ? f.toDate().toISOString() : f || '').slice(0, 10); return esFecha(t) ? t : ''; };
const ms = v => { if (!v) return null; const t = v.toDate ? v.toDate().getTime() : typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(t) ? t : null; };

export function cuentaDe(a, saldo) {
  return { id: String(a.id), nombre: a.nombre || a.banco || 'Cuenta', banco: a.banco || '', tipo: a.tipo || 'banco', moneda: a.moneda || 'DOP', saldo: entero(saldo),
    // «sin contar la Caja»: la cuenta donde caen las ventas de la Caja (no la caja chica).
    esCaja: a.tipo === 'efectivo' && (a.ligada_ventas === true || /\bcaja\b/i.test(a.nombre || '') && !/chica|menuda/i.test(a.nombre || '')),
    corteMs: a.reconciled_balance_centavos === null || a.reconciled_balance_centavos === undefined ? null : ms(a.reconciled_at) };
}
export function movimientoDe(m) {
  return { id: String(m.id), fecha: dia(m.fecha), tipo: m.tipo, monto: Math.abs(entero(m.monto_centavos) ?? 0), moneda: m.moneda || 'DOP', original: entero(m.importe_original_centavos), descripcion: m.descripcion || m.comercio || '',
    nota: String(m.nota || m.observaciones || '').slice(0, 240), cuentaId: m.cuenta_id || null, destinoId: m.cuenta_destino_id || null };
}
/* item = fila de «Compromisos» (debtCatalog); `monto` = lo que esa pantalla muestra como pagadero (null si no está verificado). */
export function compromisoDe(item, monto, enlace) {
  const raw = item.raw || {}, claves = raw.palabras_clave || raw.palabrasClave || [];
  return { id: String(item.id), nombre: item.name || 'Compromiso', acreedor: raw.acreedor || raw.proveedor || '', palabras: Array.isArray(claves) ? claves.map(String) : String(claves).split(/[,;\n]/).map(x => x.trim()).filter(Boolean),
    origen: item.source, vence: dia(item.due), monto: entero(monto), saldo: entero(item.outstanding) ?? entero(monto), enlace, categoriaId: raw.categoriaId || raw.categoria_id || '',
    tarjetaCuentaId: item.source === 'tarjeta' ? raw.cuenta_tarjeta_id || null : null, variable: Boolean(raw.montoVariable ?? raw.monto_variable), recurrente: item.source === 'planificado' || (item.source === 'compromiso' && !!raw.frecuencia && raw.frecuencia !== 'unico'), item };
}
export function recurrenteDe(d) {
  return { id: String(d.id), nombre: d.nombre || '', palabras: d.palabras || [], monto: entero(d.montoCentavos) ?? entero(d.montoMaxCentavos), moneda: d.moneda || 'DOP', pausado: d.pausado === true, dia: d.diaEsperado, frecuencia: d.frecuencia };
}
// Respuesta de `pwaBanco` · lista → cargos sin confirmar con la cuenta de Finanzas enlazada.
export function bancoDe(r) {
  const cuentas = new Map((r?.cuentas || []).map(c => [c.id, c]));
  return { estado: 'ok', pendientes: (r?.pendientes || []).filter(m => dia(m.fecha) && entero(m.monto_centavos) !== null).map(m => {
    const c = cuentas.get(m.cuenta_id);
    return { id: String(m.id), signo: m.signo > 0 ? 1 : -1, monto: Math.abs(entero(m.monto_centavos)), moneda: m.moneda || 'DOP', comercio: m.comercio || '', fecha: dia(m.fecha), estado: m.estado || 'pendiente', cuentaId: c?.cuenta_finanzas_id || null, cuentaNombre: c?.alias || '' };
  }) };
}

// ---------------- recurrentes: mismas funciones que la pantalla «Pagos recurrentes»
// `store` = almacén local; `normaliza` = DcarelaRecurrentes.normalizaRecurrente. El `rid` viaja en la definición: repetir el paso no crea otro.
export function aplicaRecurrente(paso, { store, normaliza }) {
  if (paso.op === 'crear') {
    const ya = store.leer().items.find(x => x.conciliarId === paso.rid);
    if (ya) return { ok: true, id: ya.id, deshacer: { tipo: 'recurrente', op: 'crear', id: ya.id } };
    const d = paso.def, def = defDesdeCampos({ nombre: d.nombre, frecuencia: d.frecuencia, dia: d.dia, inicio: d.inicio, moneda: d.moneda, cuentaId: d.cuentaId, palabras: d.nombre, modoMonto: 'fijo', monto: `${Math.floor(d.montoCentavos / 100)}.${String(d.montoCentavos % 100).padStart(2, '0')}` }, { conciliarId: paso.rid });
    const r = guardaDefinicion(store, def, normaliza);
    if (r.error) throw rechazo(Array.isArray(r.error) ? r.error.join(' ') : String(r.error));
    return { ok: true, id: r.id, deshacer: { tipo: 'recurrente', op: 'crear', id: r.id } };
  }
  const antes = store.leer().items.find(x => x.id === paso.id);
  if (paso.op === 'quitar') {
    if (!antes) return { ok: true, id: paso.id };                                   // ya no estaba: no hay nada que repetir
    const quitado = quitaDefinicion(store, paso.id);
    if (!quitado) throw rechazo('No se pudo guardar en este teléfono.');
    return { ok: true, id: paso.id, deshacer: { tipo: 'recurrente', op: 'quitar', quitado } };
  }
  if (!antes) throw rechazo('Ese pago recurrente ya no existe.');
  const quiere = paso.op === 'pausar';
  if ((antes.pausado === true) !== quiere && !pausaDefinicion(store, paso.id, quiere)) throw rechazo('No se pudo guardar en este teléfono.');
  return { ok: true, id: paso.id, deshacer: { tipo: 'recurrente', op: 'pausa', id: paso.id, pausado: !quiere } };
}
export function deshaceRecurrente(info, { store }) {
  if (info.op === 'crear') { if (store.leer().items.some(x => x.id === info.id) && !quitaDefinicion(store, info.id)) throw rechazo('No se pudo guardar en este teléfono.'); return { ok: true }; }
  if (info.op === 'quitar') { if (!restauraDefinicion(store, info.quitado)) throw rechazo('No se pudo guardar en este teléfono.'); return { ok: true }; }
  if (!pausaDefinicion(store, info.id, info.pausado)) throw rechazo('Ese pago recurrente ya no existe.');
  return { ok: true };
}
export const rechazo = m => Object.assign(new Error(m), { definitivo: true });
