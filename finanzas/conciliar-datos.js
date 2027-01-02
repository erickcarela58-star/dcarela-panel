// «Conciliar con una lista» · puente entre los datos de la app y las reglas (`conciliar-core.js`). Puro: recibe datos, devuelve datos.
// Los recurrentes se cambian con las mismas funciones de «Pagos recurrentes» (recurrentes-ui.js); lo de `pwaFinancePendientes` se manda por
// `pendientesServidor` (data-source.js) y aquí solo se traduce: qué dice el servidor que se puede y qué respondió.
import { esFecha } from './conciliar-texto.js?v=36.19';
import { guardaDefinicion, pausaDefinicion, quitaDefinicion, restauraDefinicion, defDesdeCampos } from './recurrentes-ui.js?v=36.19';

const entero = v => (v === null || v === undefined || v === '' ? null : Number.isSafeInteger(Number(v)) ? Number(v) : null);
const dia = f => { const t = String(f?.toDate ? f.toDate().toISOString() : f || '').slice(0, 10); return esFecha(t) ? t : ''; };
const ms = v => { if (!v) return null; const t = v.toDate ? v.toDate().getTime() : typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(t) ? t : null; };

// Dinero de la Caja que todavía no pasó por un corte (ventas, abonos y gastos del turno).
const delTurno = m => m.origen === 'pos_venta' || m.origen === 'caja_operacion' || m.source === 'pos_operation';
/* Cuentas con lo que hace falta para cuadrarlas. `saldoDe(cuenta, movimientos)` = el mismo saldo que muestra la app.
   La caja del turno es la que ENTREGA los cortes («Caja Chica»). «Efectivo» los RECIBE: es dinero fuera de la Caja y sí se cuadra. */
export function cuentasDe(cuentas, movimientos, saldoDe) {
  const cortes = movimientos.filter(m => m.origen === 'cash_cut' && m.cuenta_id && m.cuenta_destino_id && m.cuenta_id !== m.cuenta_destino_id);
  const reciben = new Set(cortes.map(m => String(m.cuenta_destino_id))), entregan = new Set(cortes.map(m => String(m.cuenta_id)).filter(id => !reciben.has(id)));
  const sinTurno = movimientos.filter(m => !delTurno(m));
  return cuentas.map(a => {
    const saldo = saldoDe(a, movimientos), fuera = saldoDe(a, sinTurno);
    return cuentaDe(a, saldo, { esTurno: String(a.id) === 'caja_chica' || entregan.has(String(a.id)), turno: Number.isSafeInteger(saldo) && Number.isSafeInteger(fuera) ? saldo - fuera : 0 });
  });
}
export function cuentaDe(a, saldo, { esTurno = false, turno = 0 } = {}) {
  const esCaja = a.tipo === 'efectivo' && (esTurno || /\bcaja\b/i.test(a.nombre || '') && !/chica|menuda/i.test(a.nombre || ''));
  const corte = a.reconciled_balance_centavos === null || a.reconciled_balance_centavos === undefined ? null : ms(a.reconciled_at);
  return { id: String(a.id), nombre: a.nombre || a.banco || 'Cuenta', banco: a.banco || '', tipo: a.tipo || 'banco', moneda: a.moneda || 'DOP', saldo: entero(saldo),
    // `esCaja` = el dinero del turno. `recibeVentas` = la cuenta a donde van esas ventas; `turno` = lo del turno que ya está dentro de su saldo.
    esCaja, recibeVentas: a.tipo === 'efectivo' && a.ligada_ventas === true && (a.moneda || 'DOP') === 'DOP' && !esCaja, turno,
    corteMs: corte, corteIso: Number.isFinite(corte) ? new Date(corte).toISOString() : null };
}
const ENLACES = ['obligacion_id', 'obligacionId', 'compromiso_id', 'compromisoId'];
export function movimientoDe(m) {
  return { id: String(m.id), fecha: dia(m.fecha), tipo: m.tipo, monto: Math.abs(entero(m.monto_centavos) ?? 0), moneda: m.moneda || 'DOP', original: entero(m.importe_original_centavos), descripcion: m.descripcion || m.comercio || '',
    nota: String(m.nota || m.observaciones || '').slice(0, 240), cuentaId: m.cuenta_id || null, destinoId: m.cuenta_destino_id || null,
    // La Caja no trae la factura en el asiento: lo dice su clave, o el motivo si el dinero salió de la gaveta.
    ...(ENLACES.some(k => m[k]) || /^(?:salida|anulado)-costo_pago:/.test(m.idempotency_key || '') || (/^operation-cash-/.test(String(m.id)) && /^Pago de factura: /.test(m.descripcion || '')) ? { enlazado: true } : {}), ...(m.historial === true ? { historial: true } : {}),
    // «Gastos no documentados» de un cuadre: ahí puede estar ya contado un gasto viejo que se anote después.
    ...(m.es_ajuste_conciliacion === true && m.afecta_resultado !== false ? { ajuste: true } : {}) };
}
/* Lo que `cierra_recibos` puede cerrar: una obligación con saldo, o un compromiso de una sola vez. `saldo` es el que trae el documento
   (null solo si un compromiso no lo anota). Saldos de proveedor, planes, tarjetas, préstamos y lo que se repite se pagan por otro camino. */
const plano = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const UNA_VEZ = new Set(['unica', 'unico', 'una vez', 'one_time', 'once']);
export function reciboDe(item) {
  const raw = item?.raw || {};
  if (item?.source === 'factura') {
    const id = String(raw.id || raw.obligacionId || ''), saldo = entero(raw.saldoCentavos ?? raw.saldo_centavos);
    return id && id.length <= 160 && !id.includes('/') && !id.startsWith('supplier:') && raw.source !== 'supplier_balance' && saldo > 0 ? { tipo: 'obligacion', id, saldo } : null;
  }
  if (item?.source === 'compromiso') {
    const id = String(raw.id || ''), saldo = entero(raw.saldo_pendiente_centavos), tipo = plano(raw.tipo);
    return id && id.length <= 160 && !id.includes('/') && !tipo.startsWith('prestamo') && tipo !== 'loan' && UNA_VEZ.has(plano(raw.frecuencia || raw.frequency)) && (saldo === null || saldo > 0) ? { tipo: 'compromiso', id, saldo } : null;
  }
  return null;
}
/* item = fila de «Compromisos» (debtCatalog); `monto` = lo que esa pantalla muestra como pagadero (null si no está verificado). */
export function compromisoDe(item, monto, enlace) {
  const raw = item.raw || {}, claves = raw.palabras_clave || raw.palabrasClave || [];
  return { id: String(item.id), nombre: item.name || 'Compromiso', acreedor: raw.acreedor || raw.proveedor || '', palabras: Array.isArray(claves) ? claves.map(String) : String(claves).split(/[,;\n]/).map(x => x.trim()).filter(Boolean),
    origen: item.source, vence: dia(item.due), monto: entero(monto), saldo: entero(item.outstanding) ?? entero(monto), enlace, categoriaId: raw.categoriaId || raw.categoria_id || '',
    tarjetaCuentaId: item.source === 'tarjeta' ? raw.cuenta_tarjeta_id || null : null, variable: Boolean(raw.montoVariable ?? raw.monto_variable), recurrente: item.source === 'planificado' || (item.source === 'compromiso' && !!raw.frecuencia && raw.frecuencia !== 'unico'), recibo: reciboDe(item), item };
}
const CERRADO = new Set(['pagado', 'pagada', 'anulado', 'anulada', 'cerrado', 'cerrada', 'cancelado', 'cancelada', 'completado', 'completada', 'eliminado', 'eliminada', 'inactivo', 'inactiva', 'archivado', 'archivada']);
/* «Compromisos» esconde un recibo si ve un pago parecido en nombre y monto, pero en el libro sigue abierto. Para decir «no debo nada de…» hacen
   falta todos. `vistos` = los que esa pantalla sí muestra (compromisoDe). */
export function recibosOcultos({ costObligations = [], commitments = [] }, vistos) {
  const ya = new Set(vistos.map(k => k.recibo && `${k.recibo.tipo}/${k.recibo.id}`).filter(Boolean));
  const abiertos = [...costObligations.map(raw => ({ source: 'factura', name: raw.concepto || raw.descripcion, due: raw.venceEn || raw.vence_en || raw.fechaVencimiento, raw })),
    ...commitments.map(raw => ({ source: 'compromiso', name: raw.nombre, due: raw.proximo_vencimiento || raw.fecha_inicio, raw }))];
  return abiertos.filter(x => !CERRADO.has(plano(x.raw.estado)) && x.raw.activo !== false && !x.raw.cierre_recibos_id).map(x => ({ x, rec: reciboDe(x) })).filter(({ rec }) => rec && !ya.has(`${rec.tipo}/${rec.id}`))
    .map(({ x, rec }) => ({ ...compromisoDe({ ...x, id: `oculto:${rec.tipo}:${rec.id}`, outstanding: rec.saldo }, rec.saldo ?? entero(x.raw.monto_centavos), null), oculto: true }));
}
export function recurrenteDe(d) {
  return { id: String(d.id), nombre: d.nombre || '', palabras: d.palabras || [], monto: entero(d.montoCentavos) ?? entero(d.montoMaxCentavos), moneda: d.moneda || 'DOP', pausado: d.pausado === true, dia: d.diaEsperado, frecuencia: d.frecuencia };
}
// Lo que Bancos ya advierte de un aviso, dicho también aquí. Los códigos leves (apagado de fábrica, simulación, sin categoría) no dicen nada del pago.
const MOTIVO_LEVE = new Set(['antes_de_encender', 'simulacion', 'sin_categoria']);
function alertasDe(m) {
  const s = m.sugerencia || {};
  return [m.posible_duplicado_de && 'Bancos lo señala como repetido con otro movimiento.', m.auto_motivo && !MOTIVO_LEVE.has(m.auto_motivo_codigo) && `El banco no lo registró solo: ${m.auto_motivo}`,
    !m.cuenta_id && (m.cuentas_candidatas || []).length && 'El aviso puede ser de varias cuentas.', s.factura && 'Hay una factura captada por ese mismo importe: compruebe que no esté ya anotada.',
    s.tipo_finanzas === 'transferencia' && !['retiro', 'pago_tarjeta'].includes(m.tipo) && 'Bancos lo propone como pase entre sus cuentas.'].filter(Boolean);
}
// Respuesta de `pwaBanco` · lista → cargos sin confirmar con la cuenta de Finanzas enlazada, y lo que el banco ya registró solo.
export function bancoDe(r) {
  const cuentas = new Map((r?.cuentas || []).map(c => [c.id, c]));
  return { estado: 'ok', pendientes: (r?.pendientes || []).filter(m => dia(m.fecha) && entero(m.monto_centavos) !== null).map(m => {
    const c = cuentas.get(m.cuenta_id);
    return { id: String(m.id), signo: m.signo > 0 ? 1 : -1, monto: Math.abs(entero(m.monto_centavos)), moneda: m.moneda || 'DOP', comercio: m.comercio || '', fecha: dia(m.fecha), estado: m.estado || 'pendiente', cuentaId: c?.cuenta_finanzas_id || null, cuentaNombre: c?.alias || '',
      tipo: m.tipo || '', traslado: m.sugerencia?.tipo_finanzas === 'transferencia' || ['retiro', 'pago_tarjeta'].includes(m.tipo), recibidoMs: ms(m.recibido_en), formato: m.formato || '', venta: !!m.sugerencia?.venta && !m.sugerencia?.corte, alertas: alertasDe(m) };
  }), confirmados: (r?.confirmados || []).filter(m => m.automatico && m.ledger_id && dia(m.fecha) && entero(m.monto_centavos) !== null).map(m => ({ id: String(m.ledger_id), tipo: m.signo > 0 ? 'ingreso' : 'gasto', signo: m.signo > 0 ? 1 : -1, fecha: dia(m.fecha), monto: Math.abs(entero(m.monto_centavos)), moneda: m.moneda || 'DOP',
    original: entero(m.original?.monto_centavos), descripcion: m.comercio || '', cuentaId: cuentas.get(m.cuenta_id)?.cuenta_finanzas_id || null, automatico: true })) };
}

// ---------------- `pwaFinancePendientes`: pendientes, cierre de recibos e historial
// Respuesta de `estado` → lo que la pantalla puede ofrecer. Cualquier otra forma cuenta como «no se sabe»: no se ofrece nada.
export function pendientesDe(r) {
  if (r?.disponible !== true || !['ensayo', 'guardado'].includes(r.modo) || !Array.isArray(r.operaciones)) return { estado: 'no' };
  const cierres = Array.isArray(r.cierres) ? r.cierres : [];
  return { estado: 'ok', modo: r.modo, operaciones: r.operaciones, maximo: Number.isSafeInteger(r.recibos_maximo) ? r.recibos_maximo : 40, cierres,
    pagosUsados: cierres.filter(c => c.estado === 'activo').map(c => String(c.pago?.movimiento_id || '')).filter(Boolean), porPreguntar: cuotasPorPreguntar(r.cuotas_por_preguntar),
    ...(r.medio_en_pago === true && r.impuesto_transferencias === true ? { medioEnPago: true } : {}) };
}
// Gastos que parecen la cuota de un préstamo y que el servidor no se atrevió a enlazar solo. Solo viene si hay alguno; lo que no se entienda no se enseña.
const cuotasPorPreguntar = l => (Array.isArray(l) ? l : []).filter(x => x?.movimiento?.id && esFecha(dia(x.movimiento.fecha)) && entero(x.movimiento.monto_centavos) !== null).map(x => ({ id: String(x.movimiento.id),
  fecha: dia(x.movimiento.fecha), monto: Math.abs(entero(x.movimiento.monto_centavos)), descripcion: String(x.movimiento.descripcion || 'Gasto'), motivo: String(x.motivo || ''),
  prestamos: (Array.isArray(x.candidatos) ? x.candidatos : []).map(c => String(c?.nombre || '')).filter(Boolean) }));
const pesos = c => `RD$${String(Math.floor(Math.abs(c) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(Math.abs(c) % 100).padStart(2, '0')}`;
const dia10 = f => (esFecha(f) ? `${Number(f.slice(8))}/${Number(f.slice(5, 7))}/${f.slice(0, 4)}` : 'sin fecha');
// Los avisos del servidor nombran campos técnicos: se dicen con palabras del dueño y se decide por `codigo`.
const textoAviso = a => (a.codigo === 'puede_estar_en_gastos_no_documentados' ? `Ojo: los cuadres de esa cuenta ya tienen ${Number.isSafeInteger(a.monto_centavos) ? pesos(a.monto_centavos) : 'dinero'} en gastos no documentados desde esa fecha; si este estaba ahí, cuenta dos veces.`
  : a.codigo === 'el_pago_se_conserva' ? 'El pago sigue en el libro: solo se soltaron los recibos.' : String(a.texto || ''));
export function textoRespuesta(r) {
  const x = r.resultado || {}, si = r.guardado === true, sin = x.recibos_sin_aviso_a_la_caja || [];
  const recibos = l => `${l.length} ${l.length === 1 ? 'recibo' : 'recibos'}`;
  const hecho = { crea_pendiente: () => `${si ? 'Quedó' : 'Quedaría'} pendiente «${x.concepto}», ${pesos(x.monto_centavos)}, para el ${dia10(x.vence_en)}. No mueve dinero.`,
    cierra_recibos: () => `${x.recibos.length === 1 ? (si ? 'Se cerró' : 'Se cerraría') : si ? 'Se cerraron' : 'Se cerrarían'} ${recibos(x.recibos)} con un solo pago de ${pesos(x.pago.monto_centavos)}.${x.diferencia_centavos ? ` Diferencia aceptada: ${pesos(x.diferencia_centavos)} ${x.diferencia_centavos > 0 ? 'de más' : 'de menos'}.` : ''}${x.pago.modo === 'nuevo' ? '' : ' El saldo no se mueve.'}`,
    revierte_cierre: () => `${x.recibos.length === 1 ? (si ? 'Volvió a quedar abierto' : 'Volvería a quedar abierto') : si ? 'Volvieron a quedar abiertos' : 'Volverían a quedar abiertos'} ${recibos(x.recibos)}. El pago de ${pesos(x.pago_conservado.monto_centavos)} se conserva.`,
    anota_historial: () => `${si ? 'Quedó' : 'Quedaría'} como historial del ${dia10(x.fecha)}: no mueve el saldo${x.cuenta_como_gasto ? ' y cuenta en los gastos de ese mes' : ' ni cuenta en los gastos del mes'}.` }[r.operacion];
  const nombres = [...new Set(sin.map(id => (x.recibos || []).find(k => k.id === id)?.concepto || id))];
  return [si ? '' : 'Ensayo, no se guardó.', hecho ? hecho() : '', sin.length ? `La Caja no se entera de ${sin.length === 1 ? 'este' : `estos ${sin.length}`}: ${nombres.slice(0, 4).map(n => `«${n}»`).join(', ')}${nombres.length > 4 ? ` y ${nombres.length - 4} más` : ''}. Si allá ${sin.length === 1 ? 'sale abierto, márquelo' : 'salen abiertos, márquelos'} como ${sin.length === 1 ? 'pagado' : 'pagados'}.` : '',
    ...(r.operacion === 'revierte_cierre' ? [] : r.avisos || []).map(textoAviso)].filter(Boolean).join(' ');
}
// El cuerpo sale tal cual se guardó en el teléfono. `manda` = pendientesServidor(operacion, campos).
export async function enviaPendientes(paso, manda) {
  const r = await manda(paso.operacion, paso.campos), texto = textoRespuesta(r);
  if (r.guardado !== true) return { ensayo: true, servidor: true, texto };
  return { ok: true, id: r.resultado.pago?.movimiento_id || r.resultado.movimiento_id || r.resultado.obligacion_id || r.id, texto, deshacer: r.operacion === 'cierra_recibos' ? { tipo: 'cierre', id: r.resultado.cierre_id } : null };
}
// Un cierre se revierte una sola vez: su solicitud lleva siempre el mismo identificador y el mismo motivo, y repetirla no hace nada más.
export async function sueltaCierre(cierreId, manda) {
  const r = await manda('revierte_cierre', { requestId: `soltar-${cierreId}`.slice(-80), cierreId, motivo: 'Soltado desde «Conciliar con una lista»' });
  if (r.guardado !== true) throw rechazo('Está en modo de prueba: no se soltó ningún recibo.');
  return { ok: true, texto: textoRespuesta(r) };
}

// ---------------- recurrentes: mismas funciones que la pantalla «Pagos recurrentes»
// `store` = almacén local; `normaliza` = DcarelaRecurrentes.normalizaRecurrente. El `rid` viaja en la definición: repetir el paso no crea otro.
export function aplicaRecurrente(paso, { store, normaliza }) {
  if (paso.op === 'crear') {
    const ya = store.leer().items.find(x => x.conciliarId === paso.rid);
    if (ya) return { ok: true, id: ya.id, deshacer: { tipo: 'recurrente', op: 'crear', id: ya.id } };
    const d = paso.def, def = defDesdeCampos({ nombre: d.nombre, frecuencia: d.frecuencia, dia: d.dia, inicio: d.inicio, moneda: d.moneda, cuentaId: d.cuentaId, palabras: (d.palabras?.length ? d.palabras : [d.nombre]).join(','), modoMonto: 'fijo', monto: `${Math.floor(d.montoCentavos / 100)}.${String(d.montoCentavos % 100).padStart(2, '0')}` }, { conciliarId: paso.rid });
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
