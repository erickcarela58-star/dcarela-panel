// «Conciliar con una lista» (Gestión y Bancos): el dueño pega o dicta un texto corrido y la pantalla lo vuelve acciones propuestas.
// SIN IA y sin salir del teléfono para entenderlo. Vista previa editable renglón por renglón; nada se guarda hasta tocar «Aplicar».
// - Interruptor «Guardar de verdad» APAGADO de fábrica: apagado solo ensaya y dice qué haría.
// - Solo usa las escrituras que ya existen (Registrar movimiento, Compromisos, Bancos, Pagos recurrentes, Cuadrar): llegan por `deps.envia`.
// - Pendientes, cierre de recibos e historial (`pwaFinancePendientes`) solo se ofrecen si el servidor dice, al entrar y otra vez justo antes de
//   guardar, que están disponibles. En ensayo o apagados, cada renglón queda como siempre y lo dice.
// - Idempotente: cada renglón guarda su requestId y su envío EXACTO antes de mandarlo. Doble toque, recarga o corte de red: el reintento manda lo mismo.
// Estructura como Bancos: HTML puro (probable sin DOM) + controlador `crea` + montaje `monta` con data-cl. Sin montos ni nombres en consola.
import * as N from './conciliar-core.js?v=36.17';

const esc = x => String(x ?? '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
const ico = (id, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="#ic-${id}"></use></svg>`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const boton = (a, texto, clase = 'secondary-btn', datos = {}, extra = '') => `<button type="button" class="${clase}" data-cl="${a}"${Object.entries(datos).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${extra}>${texto}</button>`;

// Ejemplo inventado: ningún nombre ni monto es real.
export const EJEMPLO = 'pagué ayer 4,000 a Ana de salario, pagué la luz 2,300, falta internet, quita el recurrente de agua, agrega ChatGPT como recurrente, tengo 800 más 300 más 75 sin contar la Caja';
const SIN_CONFIRMAR = 'No se pudo confirmar si se guardó. Toque «Reintentar»: si ya se guardó, no se duplica.';
const PRUEBA_CORTADA = 'No se pudo terminar la prueba. Tóquela otra vez.';
export const FINALES = ['enviando', 'hecho', 'en_espera', 'no_llego', 'sin_confirmar', 'deshecho'];
const EN_ESPERA = 'En espera: todavía no se ha enviado. Se enviará solo en cuanto se pueda.';
const NO_LLEGO = 'No se pudo enviar. Revíselo en Pagos recurrentes.';
const bloqueado = r => FINALES.includes(r.estado);
const TONO = { listo: 'ok', elegir: 'warn', ya_esta: 'neutro', no_disponible: 'neutro', no_entendi: 'warn', omitido: 'neutro', hecho: 'ok', ensayo: 'ok', en_espera: 'warn', no_llego: 'warn', sin_confirmar: 'warn', enviando: 'neutro', deshecho: 'neutro' };
const ICONO = { listo: 'check', elegir: 'edit', ya_esta: 'check', no_disponible: 'info', no_entendi: 'info', omitido: 'x', hecho: 'check', ensayo: 'check', en_espera: 'clock', no_llego: 'info', sin_confirmar: 'clock', enviando: 'clock', deshecho: 'repeat' };
const TEXTO = { ...N.ESTADOS, hecho: 'Guardado', ensayo: 'Ensayado', en_espera: 'En espera', no_llego: 'No se guardó', sin_confirmar: 'Sin confirmar', enviando: 'Guardando…', deshecho: 'Deshecho' };

// Rechazo seguro (no se guardó nada) contra «no se sabe». Ante la duda, NO se sabe: se reintenta con el mismo identificador.
export function rechazoSeguro(e) {
  if (e?.definitivo === true) return true;
  const m = String(e?.message || ''), st = Number(e?.status) || 0, cod = String(e?.code || '').replace(/^.*\//, '');
  if (/^No se pudo confirmar/i.test(m)) return false;
  if (st) return st >= 400 && st < 500 && ![408, 425, 429].includes(st);
  if (cod) return ['permission-denied', 'invalid-argument', 'failed-precondition', 'not-found', 'unauthenticated'].includes(cod);
  return e instanceof Error && e.name === 'Error' && !!m && !/red|conexi|network|fetch|timeout|tiempo|offline|abort|unavailable|servidor|no se pudo consultar|no se entiende/i.test(m);
}
const yaConfirmado = e => Number(e?.status) === 409 && /ya est[aá] «?(?:confirmado|confirmando)/i.test(String(e?.message || ''));

// ============================================================ HTML puro

function htmlTexto(E) {
  return `<section class="card cl-entrada"><label class="field-label" for="cl-texto">Su lista, como la diría</label>
    <textarea class="field-area" id="cl-texto" data-cl-in="texto" rows="5" maxlength="4000" autocapitalize="sentences" placeholder="Pagué la luz 1,850, falta internet…"${E.ocupado ? ' disabled' : ''}>${esc(E.texto)}</textarea>
    <p class="cl-nota">Para dictar, toque el micrófono de su teclado. Los montos son en pesos; si son dólares, dígalo.</p>
    ${boton('analiza', 'Revisar la lista', 'primary-btn full', {}, E.ocupado ? ' disabled' : '')}
    ${E.texto.trim() ? '' : boton('ejemplo', 'Ver un ejemplo inventado', 'text-link')}</section>`;
}

const optCuentas = (ctx, actual, vacia) => `<option value="">${vacia}</option>${ctx.cuentas.filter(a => a.moneda === 'DOP').map(a => `<option value="${esc(a.id)}"${a.id === actual ? ' selected' : ''}>${esc(a.nombre)}</option>`).join('')}`;
function htmlPregunta(q, i, r, ctx) {
  const id = `cl-${r.id}-${q.campo}`;
  if (q.campo === 'cuentaId' && q.opciones.length > 3 && r.campos.accion !== 'cuadrar') return `<div class="cl-pregunta"><label for="${id}">${esc(q.texto)}</label><select class="field-select" id="${id}" data-cl-in="campo" data-id="${esc(r.id)}" data-c="cuentaId"><option value="">Elija la cuenta</option>${q.opciones.map(o => `<option value="${esc(o.pone.cuentaId)}">${esc(o.texto)}${o.detalle ? ' · ' + esc(o.detalle) : ''}</option>`).join('')}</select></div>`;
  const escribe = q.escribe ? `<div class="cl-escribe"><input class="field-control" id="${id}" data-cl-escribe="${esc(r.id)}:${esc(q.campo)}" ${q.escribe === 'fecha' ? 'type="date"' : q.escribe === 'concepto' ? 'type="text" maxlength="80"' : q.escribe === 'dia' ? 'type="text" inputmode="numeric" maxlength="2" placeholder="Día, del 1 al 31"' : `type="text" inputmode="decimal" autocomplete="off" placeholder="${q.escribe === 'pesos' ? 'Pesos' : 'Otro monto'}"`} aria-label="${esc(q.texto)}">${boton('escribe', 'Usar', 'secondary-btn', { id: r.id, c: q.campo, t: q.escribe })}</div>` : '';
  return `<div class="cl-pregunta" role="group" aria-label="${esc(q.texto)}"><p>${esc(q.texto)}</p>${q.opciones.length ? `<div class="cl-opciones">${q.opciones.map((o, k) => boton('elige', `<span>${esc(o.texto)}</span>${o.detalle ? `<small>${esc(o.detalle)}</small>` : ''}`, 'cl-opcion', { id: r.id, q: i, o: k })).join('')}</div>` : ''}${escribe}</div>`;
}

const campoForm = (r, c, etiqueta, tipo, valor, extra = '') => `<label class="field-label" for="cl-f-${r.id}-${c}">${etiqueta}</label><input class="field-control" id="cl-f-${r.id}-${c}" data-cl-in="campo" data-id="${esc(r.id)}" data-c="${c}" type="${tipo}" value="${esc(valor ?? '')}" ${extra}>`;
const listaForm = (r, c, etiqueta, opciones, actual) => `<label class="field-label" for="cl-f-${r.id}-${c}">${etiqueta}</label><select class="field-select" id="cl-f-${r.id}-${c}" data-cl-in="campo" data-id="${esc(r.id)}" data-c="${c}">${opciones.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(actual ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const montoTexto = c => (Number.isSafeInteger(c) ? c < 0 ? '-' + montoTexto(-c) : `${String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${String(c % 100).padStart(2, '0')}` : '');
function htmlEditar(r, ctx, error) {
  const c = r.campos, a = c.accion, cuerpo = [listaForm(r, 'accion', 'Qué hacer', [...(a ? [] : [['', 'Elija']]), ...N.ACCIONES], a || '')];
  if (!['cuadrar', 'trasladar', 'nada'].includes(a)) cuerpo.push(campoForm(r, 'concepto', 'Nombre', 'text', c.concepto, 'maxlength="80"'));
  if (a === 'trasladar') cuerpo.push(campoForm(r, 'montoCentavos', 'Monto', 'text', montoTexto(c.montoCentavos), 'inputmode="decimal" autocomplete="off"'));
  if (['pagar', 'pendiente', 'crear', 'cuadrar'].includes(a)) cuerpo.push(`<div class="cl-dos"><div>${campoForm(r, 'montoCentavos', 'Monto', 'text', montoTexto(c.montoCentavos), `inputmode="${a === 'cuadrar' ? 'text' : 'decimal'}" autocomplete="off"`)}</div><div>${listaForm(r, 'moneda', 'Moneda', [['DOP', 'Pesos'], ['USD', 'Dólares']], c.moneda)}</div></div>`);
  if (['pagar', 'pendiente'].includes(a) && c.moneda !== 'DOP') cuerpo.push(campoForm(r, 'pesosCentavos', 'En pesos fueron', 'text', montoTexto(c.pesosCentavos), 'inputmode="decimal" autocomplete="off"'));
  if (a === 'pagar') cuerpo.push(campoForm(r, 'fecha', 'Fecha del pago', 'date', c.fecha || ctx.diaLista || ctx.hoy, `max="${esc(ctx.hoy)}"`), `<label class="field-label" for="cl-f-${r.id}-cuentaId">Salió de</label><select class="field-select" id="cl-f-${r.id}-cuentaId" data-cl-in="campo" data-id="${esc(r.id)}" data-c="cuentaId">${optCuentas(ctx, c.cuentaId, 'Elija la cuenta')}</select>`,
    listaForm(r, 'objetivo', 'Corresponde a', [['', 'Lo que reconozca la app'], ['suelto', 'Gasto suelto'], ...(c.objetivo === 'reparto' ? [['reparto', 'Repartido entre varios']] : []), ...(c.objetivo === 'cierre' ? [['cierre', 'Varios recibos']] : []), ...ctx.compromisos.map(k => [k.id, `${k.nombre} · ${N.detalleCompromiso(k)}`])], c.objetivo || ''));
  if (a === 'pagar' && (c.cierre || c.fuera?.length)) cuerpo.push(listaForm(r, 'cierre', 'Recibos que cierra', [['actual', c.cierre === 'no' ? 'Ninguno: solo el pago' : 'Los que eligió'], ['', 'Volver a elegir'], ...(c.cierre === 'no' ? [] : [['no', 'Ninguno: solo el pago']])], 'actual'));
  if (a === 'pagar' && typeof c.comoGasto === 'boolean') cuerpo.push(listaForm(r, 'comoGasto', 'En los gastos de su mes', [['si', 'Sí cuenta'], ['no', 'No, solo queda anotado']], c.comoGasto ? 'si' : 'no'));
  if (a === 'trasladar') cuerpo.push(campoForm(r, 'fecha', 'Fecha del pase', 'date', c.fecha || ctx.diaLista || ctx.hoy, `max="${esc(ctx.hoy)}"`), ...[['cuentaId', 'Salió de'], ['destinoId', 'Entró a']].map(([k, t]) => `<label class="field-label" for="cl-f-${r.id}-${k}">${t}</label><select class="field-select" id="cl-f-${r.id}-${k}" data-cl-in="campo" data-id="${esc(r.id)}" data-c="${k}">${optCuentas(ctx, c[k], 'Elija la cuenta')}</select>`));
  if (a === 'pendiente') cuerpo.push(campoForm(r, 'fecha', 'Vence', 'date', c.fecha || ''));
  if (a === 'cuadrar') cuerpo.push(`<label class="field-label" for="cl-f-${r.id}-cuentaId">Cuenta contada</label><select class="field-select" id="cl-f-${r.id}-cuentaId" data-cl-in="campo" data-id="${esc(r.id)}" data-c="cuentaId">${optCuentas(ctx, c.cuentaId, 'Elija la cuenta')}</select>`, listaForm(r, 'rotulo', 'Si falta efectivo, se anota como', [['', 'Lo que corresponda'], ['cambio', 'Gastos sin registrar del cambio de sistema'], ['otro', 'Cuadre corriente']], c.rotulo || ''));
  if (a === 'crear') cuerpo.push(`<div class="cl-dos"><div>${listaForm(r, 'frecuencia', 'Se cobra', [['mensual', 'Cada mes'], ['semanal', 'Cada semana'], ['quincenal', 'Cada quincena'], ['bimestral', 'Cada 2 meses'], ['trimestral', 'Cada 3 meses'], ['semestral', 'Cada 6 meses'], ['anual', 'Cada año']], c.frecuencia)}</div><div>${c.frecuencia === 'semanal' ? listaForm(r, 'dia', 'Día', [['', 'Elija'], ...N.DIAS_SEMANA.map((t, i) => [i, t])], c.dia ?? '') : campoForm(r, 'dia', 'Día del mes', 'text', c.dia ?? '', 'inputmode="numeric" maxlength="2"')}</div></div>`);
  if (['pagar', 'pendiente'].includes(a) && ctx.categorias.length) cuerpo.push(listaForm(r, 'categoriaId', 'Categoría', [['', 'La que reconozca la app'], ...ctx.categorias.map(k => [k.id, k.nombre])], c.categoriaId || ''));
  return `<div class="cl-form">${error ? `<div class="notice warning" role="alert">${esc(error)}</div>` : ''}${cuerpo.join('')}<div class="btn-pair">${boton('omite', 'Quitar renglón', 'secondary-btn', { id: r.id })}${boton('cierra-edita', 'Listo', 'primary-btn', { id: r.id })}</div></div>`;
}

export function htmlFila(r, e, E, ctx) {
  const est = bloqueado(r) || r.estado === 'ensayo' ? r.estado : e.estado, env = r.envio, fijo = bloqueado(r);
  const titulo = fijo && env ? env.titulo : e.titulo, detalle = fijo && env ? env.detalle : e.detalle, monto = fijo && env ? env.monto : e.monto;
  const abierto = E.abierto === r.id && !fijo;
  const acciones = [];
  if (est === 'sin_confirmar') acciones.push(boton('reintenta', 'Reintentar', 'secondary-btn', { id: r.id }, E.ocupado ? ' disabled' : ''), boton('olvida', 'Ya lo revisé', 'text-link', { id: r.id }));
  else if (est === 'hecho' || est === 'en_espera') { if (r.resultado?.deshacer && (r.resultado.deshacer.tipo !== 'movimiento' || ctx.puede.anular)) acciones.push(boton('deshace', r.resultado.deshacer.tipo === 'cierre' ? 'Soltar los recibos' : 'Deshacer', 'text-link', { id: r.id }, E.ocupado ? ' disabled' : '')); }
  else if (!fijo && est !== 'omitido' && !abierto) acciones.push(...(e.prueba ? [boton('prueba', 'Probar sin guardar', 'text-link', { id: r.id }, E.ocupado ? ' disabled' : '')] : []), ...(e.puedeOtro ? [boton('otro', 'No es el mismo', 'text-link', { id: r.id })] : []), boton('edita', 'Cambiar', 'text-link', { id: r.id }), boton('omite', 'Quitar', 'text-link', { id: r.id }));
  else if (est === 'omitido') acciones.push(boton('incluye', 'Devolver a la lista', 'text-link', { id: r.id }));
  const avisos = [...(r.fallo ? [`<div class="notice warning" role="alert">${esc(r.fallo)}</div>`] : []), ...(fijo ? [] : e.avisos.map(a => `<p class="cl-aviso">${esc(a)}</p>`))].join('');
  const dicho = r.resultado?.texto || (est === 'hecho' && r.resultado?.deshacer?.tipo === 'movimiento' && !ctx.puede.anular ? 'Para anularlo, hágalo en la Caja o el panel.' : '');
  const nota = (fijo || est === 'ensayo') && dicho ? `<p class="cl-resultado">${esc(dicho)}</p>` : '';
  return `<article class="cl-fila" data-fila="${esc(r.id)}" data-estado="${est}" data-cl-tono="${TONO[est]}">
    <div class="cl-cab"><span class="cl-marca" aria-hidden="true">${ico(ICONO[est], 'sm')}</span><div class="cl-que"><b>${esc(titulo)}</b><span class="cl-estado">${esc((est === e.estado && e.etiqueta) || TEXTO[est])}</span></div>${monto ? `<strong class="cl-monto">${esc(N.dinero(monto.centavos, monto.moneda))}</strong>` : ''}</div>
    <div class="cl-cuerpo">${est === 'omitido' ? '' : `<p class="cl-detalle">${esc(detalle)}</p>`}${nota}${avisos}
      ${fijo || abierto || est === 'omitido' ? '' : e.preguntas.map((q, i) => htmlPregunta(q, i, r, ctx)).join('')}
      ${abierto ? htmlEditar(r, ctx, E.errorCampo) : ''}
      ${acciones.length ? `<div class="cl-acciones">${acciones.join('')}</div>` : ''}</div></article>`;
}

function htmlCuentaTodos(evs, E, ctx, sugerida) {
  const faltan = evs.filter(e => e.preguntas.some(q => q.campo === 'cuentaId') && E.renglones.find(r => r.id === e.id)?.campos.accion === 'pagar');
  if (faltan.length < 2) return '';
  const lst = ctx.cuentas.filter(a => a.moneda === 'DOP');
  const ord = [...lst.filter(a => a.id === sugerida), ...lst.filter(a => a.id !== sugerida)];
  return `<section class="cl-todos" aria-label="Cuenta para todos los pagos"><p>¿Los ${faltan.length} pagos salieron de la misma cuenta?</p><div class="search-chips">${ord.map(a => boton('cuenta-todos', esc(a.nombre), 'chip', { cta: a.id })).join('')}</div></section>`;
}
function htmlGastoTodos(evs) {
  const n = evs.filter(e => e.preguntas.some(q => q.campo === 'comoGasto')).length;
  return n < 2 ? '' : `<section class="cl-todos" aria-label="Gastos de antes del cuadre"><p>¿Los ${n} pagos de antes del cuadre cuentan en los gastos de su mes? El saldo no cambia.</p><div class="search-chips">${boton('gasto-todos', 'Sí, todos', 'chip', { v: 'si' })}${boton('gasto-todos', 'No, solo anotarlos', 'chip', { v: 'no' })}</div></section>`;
}
// Qué ofrece hoy el servidor. Con el libro completo (`rama`) no hace falta: nada de esto pasa por ahí.
function htmlServidor(E, ctx) {
  if (ctx.puede.rama || !ctx.puede.servidor || ctx.demo) return '';
  const p = E.pendientes, que = 'Crear pendientes, cerrar recibos y anotar gastos de antes del cuadre';
  if (p.estado === 'ok' && p.modo === 'ensayo') return `<div class="notice" role="status">${que} está en ensayo: puede probarlo, pero no se guarda nada. Lo demás funciona como siempre.</div>`;
  if (p.estado === 'no') return `<div class="notice" role="status">${que} todavía no está disponible desde el teléfono. Lo demás funciona como siempre.</div>`;
  if (p.estado === 'error') return `<div class="notice warning" role="status">No se pudo saber si ya se puede crear pendientes o cerrar recibos: por ahora no se ofrecen. ${boton('lee-pendientes', 'Reintentar', 'text-link')}</div>`;
  return '';
}
// Soltarlos escribe en el servidor: va con el mismo interruptor. Las cuotas pagadas usan la misma colección, pero se manejan en Compromisos.
function htmlCierres(E, ctx) {
  const activos = ctx.puede.rama || E.pendientes.modo !== 'guardado' ? [] : E.pendientes.cierres.filter(c => c.estado === 'activo');
  const lista = activos.filter(c => !c.recibos.some(k => k.tipo === 'cuota')).slice(0, 5);
  // La última cuota deja el compromiso cerrado y sin su botón: se deshace desde aquí.
  const ultimas = activos.filter(c => c.recibos.some(k => k.tipo === 'cuota' && k.ultima === true));
  return htmlRecibos(E, lista) + htmlUltimas(E, ultimas, !lista.length);
}
function htmlRecibos(E, lista) {
  if (!lista.length) return '';
  return `<div class="section-head"><h2>Recibos cerrados desde aquí</h2><small>${lista.length}</small></div><section class="card cl-pie">${htmlInterruptor(E)}</section><div class="card cl-lista">${lista.map(c => { const n = c.recibos.length, nombres = [...new Set(c.recibos.map(k => `«${k.concepto}»`))];
    return `<article class="cl-fila"><div class="cl-cab"><div class="cl-que"><b>${plural(n, 'recibo', 'recibos')} con un pago</b><span class="cl-estado">${esc(c.pago.descripcion || 'Pago')} · ${esc(N.fechaCorta(c.pago.fecha))}</span></div><strong class="cl-monto">${esc(N.dinero(c.pago.monto_centavos))}</strong></div>
      <div class="cl-cuerpo is-raso"><p class="cl-detalle">${esc(nombres.slice(0, 4).join(', '))}${nombres.length > 4 ? ` y ${nombres.length - 4} más` : ''}</p>
      ${E.soltar === c.id ? '<p class="cl-aviso">Los recibos vuelven a quedar abiertos y el pago se conserva.</p>' : ''}<div class="cl-acciones">${E.soltar === c.id ? `${boton('suelta', 'Sí, soltarlos', 'secondary-btn', { id: c.id }, E.ocupado ? ' disabled' : '')}${boton('no-suelta', 'No', 'text-link')}` : boton('pide-soltar', 'Soltar los recibos', 'text-link', { id: c.id }, E.ocupado ? ' disabled' : '')}</div></div></article>`; }).join('')}</div>`;
}
function htmlUltimas(E, lista, conInterruptor) {
  if (!lista.length) return '';
  const ocupado = E.ocupado ? ' disabled' : '';
  return `<div class="section-head"><h2>Últimas cuotas pagadas</h2><small>${lista.length}</small></div>${conInterruptor ? `<section class="card cl-pie">${htmlInterruptor(E)}</section>` : ''}<div class="card cl-lista">${lista.map(c => `<article class="cl-fila"><div class="cl-cab"><div class="cl-que"><b>${esc(c.recibos[0].concepto)}</b><span class="cl-estado">Última cuota · ${esc(N.fechaCorta(c.pago.fecha))}</span></div><strong class="cl-monto">${esc(N.dinero(c.pago.monto_centavos))}</strong></div>
      <div class="cl-cuerpo is-raso">${E.soltar === c.id ? '<p class="cl-aviso">El compromiso vuelve a quedar abierto con esta cuota pendiente y el pago se conserva.</p>' : ''}<div class="cl-acciones">${E.soltar === c.id ? `${boton('suelta', 'Sí, deshacer', 'secondary-btn', { id: c.id }, ocupado)}${boton('no-suelta', 'No', 'text-link')}` : boton('pide-soltar', 'Deshacer', 'text-link', { id: c.id }, ocupado)}</div></div></article>`).join('')}</div>`;
}
// Solo informa: la cuota se paga en Compromisos, donde se ve el préstamo completo.
function htmlPorPreguntar(E) {
  const lista = E.pendientes.porPreguntar || [], ver = lista.slice(0, 8);
  if (!lista.length) return '';
  return `<div class="section-head"><h2>¿Son cuotas de un préstamo?</h2><small>${lista.length}</small></div><div class="card cl-lista">${ver.map(x => `<article class="cl-fila"><div class="cl-cab"><div class="cl-que"><b>${esc(x.descripcion)}</b><span class="cl-estado">${esc(N.fechaCorta(x.fecha))}${x.prestamos.length ? ` · ${esc(x.prestamos.slice(0, 3).join(' o '))}` : ''}</span></div><strong class="cl-monto">${esc(N.dinero(x.monto))}</strong></div>
      ${x.motivo ? `<div class="cl-cuerpo is-raso"><p class="cl-detalle">${esc(x.motivo)}</p></div>` : ''}</article>`).join('')}</div><p class="cl-nota">${lista.length > ver.length ? `Hay ${lista.length - ver.length} más. ` : ''}Si uno es la cuota, abra el préstamo en Pagos, toque «Pagar esta cuota» y elija «Ya está en el libro».</p>`;
}
function htmlSaldos(total) {
  if (!total.length) return '';
  return `<div class="section-head"><h2>Cómo quedarían sus cuentas</h2></div><div class="card cl-saldos">${total.map(t => `<div class="info-line"><span>${esc(t.nombre)}</span><strong>${t.antes === null ? 'Sin verificar' : `<small>${esc(N.dinero(t.antes, t.moneda))}</small><i aria-hidden="true">→</i><span class="sr-only">queda en </span>${esc(N.dinero(t.despues, t.moneda))}`}</strong></div>`).join('')}</div>`;
}
const htmlInterruptor = E => { const v = E.deVerdad; return `<div class="cl-interruptor"><div class="row-copy"><b id="cl-sw">Guardar de verdad</b><small>${v ? 'Encendido: al tocar «Aplicar» se guarda en sus cuentas.' : 'Apagado: solo ensaya y le dice qué haría. No guarda nada.'}</small></div><button class="switch ${v ? 'on' : ''}" type="button" role="switch" aria-checked="${v}" aria-labelledby="cl-sw" data-cl="interruptor"${E.ocupado ? ' disabled' : ''}><span></span></button></div>`; };
function htmlPie(n, E, ctx) {
  const v = E.deVerdad;
  const txt = E.ocupado ? (v ? 'Guardando…' : 'Ensayando…') : `${v ? 'Aplicar' : 'Ensayar'} ${plural(n.listo, 'cambio', 'cambios')}`;
  const falta = n.elegir + n.no_entendi;
  return `<section class="card cl-pie">${htmlInterruptor(E)}
    ${ctx.demo && v ? '<p class="cl-nota">En la demostración solo los pagos recurrentes se guardan, en este teléfono. Lo demás se ensaya.</p>' : ''}
    ${falta ? `<p class="cl-nota is-warn">${falta === 1 ? 'Hay 1 renglón que necesita' : `Hay ${falta} renglones que necesitan`} que usted elija. ${n.listo ? 'Puede aplicar los demás ahora.' : 'Resuélvalos para poder aplicar.'}</p>` : ''}
    ${boton('aplica', txt, 'primary-btn full', {}, !n.listo || E.ocupado ? ' disabled' : '')}</section>`;
}
// 36.17: lo de menos uso, a un toque. Al repintar se respeta lo que estaba abierto; `abrir`: trae algo y sale abierto.
const plegar = (id, titulo, html, abrir = '', previo = globalThis.document?.querySelector?.(`details[data-plegado="${id}"]`), firma = String(abrir || '').replace(/"/g, '')) => `<details class="plegado" data-plegado="${id}"${firma ? ` data-firma="${firma}"` : ''}${(firma && firma !== previo?.dataset?.firma) || previo?.open ? ' open' : ''}><summary><span>${titulo}</span><span class="chev" aria-hidden="true">›</span></summary>${html}</details>`;

const htmlCerrados = (E, ctx) => { const h = htmlCierres(E, ctx); return h ? plegar('cl-cerrados', 'Recibos y cuotas cerrados', h, E.soltar || '') : ''; };

export function htmlPantalla(E, evs, ctx, extra = {}) {
  const avisos = `${E.error ? `<div class="notice warning" role="alert">${esc(E.error)}</div>` : ''}${E.mensaje ? `<div class="notice ${E.mensajeTono || ''}" role="status">${esc(E.mensaje)}</div>` : ''}`;
  if (!E.renglones.length) return `<div class="cl">${avisos}${htmlServidor(E, ctx)}${htmlTexto(E)}${htmlPorPreguntar(E)}${htmlCerrados(E, ctx)}</div>`;
  const vivos = evs.filter(e => { const r = E.renglones.find(x => x.id === e.id); return !bloqueado(r); }), n = N.cuenta(vivos);
  const hechos = E.renglones.filter(r => r.estado === 'hecho').length, dudas = E.renglones.filter(r => r.estado === 'sin_confirmar').length, espera = E.renglones.filter(r => r.estado === 'en_espera').length, perdidos = E.renglones.filter(r => r.estado === 'no_llego').length;
  const resumen = [[hechos, 'guardado', 'guardados', 'ok'], [espera, 'en espera', 'en espera', 'warn'], [perdidos, 'sin guardar', 'sin guardar', 'warn'], [dudas, 'sin confirmar', 'sin confirmar', 'warn'], [n.listo, 'listo', 'listos', 'ok'], [n.elegir + n.no_entendi, 'por elegir', 'por elegir', 'warn'], [n.ya_esta, 'ya está', 'ya están', ''], [n.no_disponible, 'no se puede aquí', 'no se pueden aquí', '']].filter(x => x[0]);
  const banco = E.banco.estado === 'error' ? `<div class="notice warning" role="status">No se pudieron leer los cargos de Bancos: puede haber alguno sin confirmar que ya cuente uno de estos pagos. ${boton('lee-banco', 'Reintentar', 'text-link')}</div>` : '';
  const vieja = E.creada && E.creada < ctx.hoy && vivos.some(e => ['listo', 'elegir'].includes(e.estado)) ? `<div class="notice" role="status">Esta lista es del ${esc(N.fechaCorta(E.creada))}. Los pagos sin fecha se anotan con ese día.</div>` : '';
  return `<div class="cl">${avisos}
    <section class="cl-resumen"><div class="cl-cuentas" role="status">${resumen.map(([k, uno, var_, t]) => `<span data-cl-tono="${t}"><b>${k}</b> ${k === 1 ? uno : var_}</span>`).join('')}</div>${boton('texto', 'Cambiar el texto', 'text-link', {}, E.ocupado ? ' disabled' : '')}</section>
    ${E.recortado ? '<div class="notice warning" role="status">La lista era muy larga: se leyó solo la primera parte. Revise el final y péguelo aparte.</div>' : ''}${vieja}${banco}${htmlServidor(E, ctx)}
    ${htmlCuentaTodos(vivos, E, ctx, extra.ultimaCuenta)}${htmlGastoTodos(vivos)}
    <div class="card cl-lista">${E.renglones.map((r, i) => htmlFila(r, evs[i], E, ctx)).join('')}</div>
    ${htmlSaldos(N.efectoTotal(vivos, ctx))}
    ${vivos.some(e => e.estado !== 'omitido') ? htmlPie(n, E, ctx) : ''}
    ${boton('nueva', 'Empezar otra lista', 'text-link cl-nueva', {}, E.ocupado ? ' disabled' : '')}</div>`;
}

// ============================================================ controlador (sin DOM)
/* deps: { contexto(), leeBanco?(), leePendientes?(), recarga?(), envia(paso,{intentos}), deshace?(info,rid), preparaCuadre?(paso), almacen, clave, nuevoId(), enLinea(), ultimaCuenta?(), alCambiar?() } */
export function crea(deps) {
  const { contexto, almacen = null, clave = 'dcarela-conciliar-v1', nuevoId, enLinea = () => true } = deps;
  const avisa = () => deps.alCambiar?.();
  const E = { texto: '', renglones: [], creada: null, recortado: false, abierto: null, errorCampo: null, deVerdad: false, ocupado: false, mensaje: null, mensajeTono: '', error: null, banco: { estado: deps.leeBanco ? 'sin_leer' : 'no', pendientes: [] }, pendientes: { estado: deps.leePendientes ? 'sin_leer' : 'no', cierres: [] }, soltar: null, aplicados: [], rev: 0, sello: null };

  // ---- memoria del teléfono: la lista, sus decisiones y los envíos en curso sobreviven a cerrar la app
  const lee = k => { try { return JSON.parse(almacen?.getItem(k) || 'null'); } catch { return null; } };
  const pon = (k, v) => { if (!almacen) return false; try { almacen.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  // `sello`: marca de cada guardado; si la del teléfono no es la mía, otra ventana escribió después.
  const otraVentana = () => { const g = lee(clave); return !!g && (g.sello ?? null) !== E.sello; };
  const guarda = () => { const previo = E.sello; E.rev++; E.sello = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; const ok = pon(clave, { v: 1, rev: E.rev, sello: E.sello, texto: E.texto, creada: E.creada, recortado: E.recortado, renglones: E.renglones }); if (!ok) { E.rev--; E.sello = previo; } return ok; };
  const guardaAplicados = () => pon(clave + ':aplicados', E.aplicados.slice(-200));
  function restaura() {
    const g = lee(clave);
    if (g?.v === 1 && Array.isArray(g.renglones)) {
      Object.assign(E, { texto: String(g.texto || ''), creada: g.creada || null, recortado: !!g.recortado, rev: g.rev || 0, sello: g.sello ?? null, renglones: g.renglones.filter(r => r?.id && r.frase && r.campos) });
      // Se cerró mientras guardaba: no se sabe si llegó. Se reintenta a mano con el mismo identificador.
      // Si era una prueba en ensayo, no dejó nada: se puede probar otra vez, con el mismo identificador.
      for (const r of E.renglones) if (r.envio?.prueba && ['enviando', 'sin_confirmar'].includes(r.estado)) { r.estado = 'rechazado'; r.fallo = PRUEBA_CORTADA; r.envio = { ...r.envio, rechazado: true }; }
      for (const r of E.renglones) if (r.estado === 'enviando') { r.estado = 'sin_confirmar'; r.fallo = 'La app se cerró mientras se guardaba. ' + SIN_CONFIRMAR; }
    }
    const a = lee(clave + ':aplicados'); E.aplicados = Array.isArray(a) ? a : [];
    E.deVerdad = lee(clave + ':interruptor') === true;
  }
  restaura();

  // Lo que esperaba al servidor pasa a «Guardado» solo si consta que llegó; si se rechazó o se descartó, se dice.
  const SEGUN_ENVIO = { guardado: ['hecho', ''], espera: ['en_espera', EN_ESPERA], rechazado: ['no_llego', NO_LLEGO], descartado: ['no_llego', NO_LLEGO] };
  const refresca = () => { for (const r of E.renglones) if (['en_espera', 'no_llego'].includes(r.estado)) { const [estado, texto] = SEGUN_ENVIO[deps.estadoEnvio?.(r.envio?.rid)] || [r.estado, r.resultado?.texto]; r.estado = estado; r.resultado = { ...r.resultado, texto }; if (estado === 'no_llego') E.mensaje = null; } };
  const ctx = () => { refresca(); const c = contexto(); const anulados = new Set(c.anulados || []); const sinConfirmar = E.renglones.filter(r => ['sin_confirmar', 'enviando'].includes(r.estado) && r.envio?.apunte).map(r => ({ ...r.envio.apunte, enDuda: true }));
    const p = E.pendientes;
    // Cuentas con algo sin confirmar: su cuadre espera (de un envío guardado por una versión anterior no se sabe cuál es: esperan todas).
    const enDuda = E.renglones.filter(r => ['sin_confirmar', 'enviando'].includes(r.estado) && r.envio && r.envio.tipo !== 'cuadre').flatMap(r => r.envio.cuentas || c.cuentas.map(a => a.id));
    return { ...c, enDuda, puede: { ...c.puede, pendientes: p.estado === 'ok' ? p : null }, pagosUsados: p.pagosUsados || [], cambioHecho: lee(clave + ':cambio') === true || (c.movimientos || []).some(m => N.esAjusteDelCambio(m.nota || '')), banco: E.banco, diaLista: E.creada && E.creada < c.hoy ? E.creada : c.hoy, aplicados: [...E.aplicados.filter(a => !anulados.has(a.id)), ...sinConfirmar],
      cargosEnCurso: E.renglones.filter(bloqueado).flatMap(r => (r.envio?.pasos || []).filter(p => p.via === 'banco').map(p => p.datos.id)) }; };
  const vacia = id => ({ id, estado: 'omitido', titulo: '', detalle: '', monto: null, preguntas: [], avisos: [], efectos: [], plan: null });
  // Los renglones ya enviados no se vuelven a evaluar (su propio pago ya está en el libro).
  function evalua(c = ctx()) {
    const vivos = E.renglones.filter(r => !bloqueado(r)), m = new Map(N.evalua(vivos, c).map(e => [e.id, e]));
    return E.renglones.map(r => m.get(r.id) || vacia(r.id));
  }
  const de = id => E.renglones.find(r => r.id === id);
  const di = (texto, tono = '') => { E.mensaje = texto; E.mensajeTono = tono; };
  const limpia = () => { E.mensaje = null; E.error = null; };
  const tocado = r => { if (r.estado === 'ensayo' || r.estado === 'rechazado') r.estado = null; r.resultado = null; r.fallo = null; for (const x of E.renglones) if (x.estado === 'ensayo') { x.estado = null; x.resultado = null; } };

  async function leeBanco() {
    if (!deps.leeBanco) return;
    try { E.banco = await deps.leeBanco(); } catch { E.banco = { estado: 'error', pendientes: E.banco.pendientes || [] }; }
    avisa();
  }

  // Lo que ofrece el servidor se pregunta, no se recuerda: ante la duda no se ofrece nada.
  async function leePendientes() {
    if (!deps.leePendientes) return;
    try { E.pendientes = { cierres: [], ...await deps.leePendientes() }; } catch { E.pendientes = { estado: 'error', cierres: [] }; }
    avisa();
  }

  // ---- cambios del dueño en un renglón
  const REINICIA = { accion: ['objetivo', 'destinoId', 'igual', 'banco', 'bancoVisto', 'confirmado', 'seguro', 'sobrante', 'pases', 'cierre', 'fuera', 'antes', 'comoGasto', 'duplicado'], concepto: ['objetivo', 'igual', 'banco', 'bancoVisto', 'sobrante', 'cierre', 'fuera', 'duplicado'], objetivo: ['sobrante', 'cierre', 'fuera'], montoCentavos: ['igual', 'banco', 'bancoVisto', 'confirmado', 'seguro', 'sobrante', 'cierre', 'duplicado'], moneda: ['igual', 'banco', 'pesosCentavos', 'cierre', 'duplicado'], fecha: ['igual', 'banco', 'antes', 'comoGasto', 'duplicado'], cuentaId: ['antes', 'comoGasto', 'duplicado'], igual: ['cierre', 'fuera'], frecuencia: ['dia'] };
  const VACIO = { confirmado: false };
  function cambia(r, pone) {
    const previa = r.campos.accion;
    for (const [c, v] of Object.entries(pone)) {
      if (r.campos[c] === v) continue;
      r.campos[c] = v;
      for (const k of REINICIA[c] || []) if (!(k in pone)) r.campos[k] = VACIO[k] ?? null;
    }
    if (pone.igual === 'otro') r.campos.vistos = N.parecidosDe(r, ctx());   // «no es el mismo» vale para los que tenía delante, no para uno que aparezca después
    if (pone.accion === 'nada') { r.campos.omitido = true; r.campos.accion = previa; }   // «Devolver a la lista» lo deja como estaba
    tocado(r);
  }
  // Texto escrito por el dueño → valor del campo. Devuelve { error } si no se entiende.
  function leeCampo(c, v, ctxA, accion) {
    const t = String(v ?? '').trim();
    // Solo un saldo contado puede ser negativo: «-550.00».
    if (c === 'montoCentavos' && accion === 'cuadrar' && /^[-−]/.test(t.replace(/^(?:RD\$|\$)\s*/i, ''))) { const x = leeCampo(c, t.replace(/[-−]\s*/, ''), ctxA); return x.valor ? { valor: -x.valor } : x; }
    if (c === 'montoCentavos' || c === 'pesosCentavos') { if (!t) return { valor: null }; const n = N.leeNumero(t.replace(/^(?:RD\$|US\$|\$)\s*/i, '')); return n === null || (n <= 0 && c === 'pesosCentavos') ? { error: 'No se entiende ese monto. Escríbalo así: 1,250.50' } : { valor: n }; }
    if (c === 'fecha') return !t ? { valor: null } : N.esFecha(t) ? { valor: t } : { error: 'Esa fecha no es válida.' };
    if (c === 'dia') return !t ? { valor: null } : /^\d{1,2}$/.test(t) && Number(t) <= 31 ? { valor: Number(t) } : { error: 'El día va del 1 al 31.' };
    if (c === 'concepto') return { valor: t.slice(0, 80) };
    if (c === 'cuentaId' || c === 'destinoId') return { valor: ctxA.cuentas.some(a => a.id === t) ? t : null };
    if (c === 'comoGasto') return { valor: t === 'si' };
    if (c === 'moneda') return { valor: ['DOP', 'USD'].includes(t) ? t : 'DOP' };
    return { valor: t || null };
  }

  // ---- aplicar
  // Rechazos que `pwa-finance-pendientes.cjs` solo da tras leer su bitácora. Los de antes (apagado, no_disponible, datos_invalidos…)
  // y cualquiera que no se conozca no dicen si el intento anterior se guardó: en un reintento queda «sin confirmar».
  const TRAS_LA_BITACORA = new Set(['posible_duplicado', 'fecha_futura', 'saldo_fuera_de_rango', 'cuenta_no_existe', 'cuenta_no_admite', 'cuenta_sin_cuadre', 'cuadre_cambio', 'posterior_al_cuadre',
    'pago_no_valido', 'pago_no_existe', 'pago_cambio', 'pago_ya_usado', 'recibo_no_existe', 'compromiso_por_cuotas', 'recibo_ya_cerrado', 'recibo_sin_saldo', 'recibo_cambio', 'diferencia_sin_confirmar',
    'cuota_no_admitida', 'fecha_igual', 'cierre_no_existe', 'cierre_ya_revertido', 'no_admitido']);
  const firma = e => JSON.stringify([e.id, e.plan && { ...e.plan, obj: e.plan.obj?.id, objetivo: e.plan.objetivo?.id ?? e.plan.objetivo, partes: e.plan.partes?.map(x => [x.obj?.id, x.pesos]), cargo: e.plan.cargo?.id }]);
  function falla(r, err) {
    // El servidor encontró otro igual: no se guardó y la respuesta es suya.
    const paso = r.envio.pasos[r.envio.i];
    if (err?.code === 'posible_duplicado' && paso?.via === 'pendientes') r.campos.duplicado = String(err.message || 'Ya hay uno igual. ¿Es otro distinto?').slice(0, 240);
    // Reintento de algo que quizá ya llegó: un fallo de sesión, de permiso o del propio teléfono no demuestra que no se guardó.
    const st = Number(err?.status) || 0, cod = String(err?.code || '').replace(/^.*\//, '');
    // Una prueba en ensayo que se cortó no dejó nada; si se repite igual, va con el mismo identificador.
    if (r.envio.prueba && !rechazoSeguro(err)) { r.estado = 'rechazado'; r.fallo = PRUEBA_CORTADA; r.envio = { ...r.envio, rechazado: true }; return 'rechazado'; }
    // Un rechazo de «pendientes» sí lo demuestra, pero solo si salió después de mirar si ese identificador ya se guardó.
    const respondio = paso?.via === 'pendientes' && st >= 400 && st < 500 && TRAS_LA_BITACORA.has(err?.code);
    const dudaPrevia = err?.code === 'id_en_uso' || r.envio.intentos > 1 && (err?.definitivo === true && !respondio || st === 401 || st === 403 || ['permission-denied', 'unauthenticated'].includes(cod));
    if (!dudaPrevia && rechazoSeguro(err) && !(r.envio.i > 0)) { r.estado = 'rechazado'; r.fallo = `No se guardó: ${String(err.message || 'rechazado').slice(0, 240)}`; r.envio = { ...r.envio, rechazado: true }; return 'rechazado'; }
    // El pago ya quedó y el servidor rechazó cerrar los recibos: es definitivo, y con el pago anotado se cierran después sin repetirlo.
    if (!dudaPrevia && r.envio.i > 0 && paso?.via === 'pendientes' && rechazoSeguro(err) && err?.code !== 'ocupado') { quedaHecho(r, `El pago quedó anotado, pero los recibos NO se cerraron: ${String(err.message).slice(0, 240)} Diga «no debo nada de…» para cerrarlos con ese pago.`, null); return 'parcial'; }
    r.estado = 'sin_confirmar';
    if (r.envio.i > 0 && r.envio.i < r.envio.partes) { r.fallo = `Se anotaron ${r.envio.i} de las ${r.envio.partes} partes de este pago${rechazoSeguro(err) ? `: ${String(err.message).slice(0, 200)}` : ''}. Toque «Reintentar»: lo ya anotado no se repite.`; return 'duda'; }
    r.fallo = r.envio.i > 0 && paso?.via === 'pendientes' ? 'El pago ya quedó anotado, pero no se pudo confirmar si se cerraron los recibos. Toque «Reintentar»: nada se repite.' : r.envio.i > 0 ? `El pago ya quedó anotado, pero falta marcar el cargo en Bancos${rechazoSeguro(err) ? `: ${String(err.message).slice(0, 200)}` : ''}. Toque «Reintentar» o confírmelo en Bancos como «Ya está registrado».` : SIN_CONFIRMAR;
    return 'duda';
  }
  function quedaHecho(r, texto, deshacer) {
    const env = r.envio;
    r.estado = 'hecho'; r.fallo = null; r.resultado = { texto, deshacer };
    if (env.deCambio) pon(clave + ':cambio', true);
    if (env.apunte && !E.aplicados.some(a => a.id === env.apunte.id)) { E.aplicados.push(env.apunte); guardaAplicados(); }
  }
  // Manda los pasos que falten de un renglón. Todo queda escrito en el teléfono ANTES de cada envío.
  async function manda(r) {
    const env = r.envio;
    r.estado = 'enviando'; r.fallo = null;
    while (env.i < env.pasos.length) {
      let paso = env.pasos[env.i], res;
      try {
        if (paso.via === 'cuadre') { paso = env.pasos[env.i] = deps.preparaCuadre(paso); }
        env.intentos++;
        if (!guarda()) throw Object.assign(new Error('No hay espacio en este teléfono para llevar la cuenta de lo guardado, así que no se envió.'), { definitivo: true });
        avisa();
        res = await deps.envia(paso, { intentos: env.intentos });
        if (res?.ok !== true && !res?.ensayo) throw new Error('No se pudo confirmar si se guardó.');
      } catch (err) {
        if (paso.via === 'banco' && yaConfirmado(err) && (env.i > 0 || env.intentos > 1)) res = { ok: true };   // el intento anterior sí llegó
        else { const q = falla(r, err); guarda(); return q; }
      }
      // El servidor pasó a ensayo a mitad: lo ya anotado sigue anotado y se dice.
      if (res.ensayo && env.i > 0) { quedaHecho(r, `El pago quedó anotado, pero los recibos siguen abiertos. ${res.texto || ''}`.trim(), null); guarda(); return 'parcial'; }
      if (res.ensayo) { r.estado = 'ensayo'; r.envio = null; r.resultado = { texto: res.texto || 'Demostración: no se guardó nada.' }; guarda(); return 'ensayo'; }
      if (res.deshacer) env.deshacer = env.deshacer ? { ...env.deshacer, mas: [...(env.deshacer.mas || []), res.deshacer] } : res.deshacer;
      if (res.id && env.apunte && env.i === 0) env.apunte.id = res.id;   // el identificador real del movimiento, para no contarlo dos veces
      if (res.enEspera) env.enEspera = true;
      // El cierre que sigue apunta al movimiento que de verdad quedó. Se corrige antes de su primer envío, nunca después.
      const sigue = env.pasos[env.i + 1];
      if (res.id && paso.via === 'banco' && sigue?.via === 'pendientes' && sigue.campos.pago) sigue.campos.pago.movimientoId = res.id;
      if (res.texto) env.dicho = res.texto;
      env.i++; env.intentos = 0;
      guarda();
    }
    // Un cargo del banco ya cerrado no se deshace aquí: anular solo el gasto dejaría el cargo confirmado sin su pago.
    const deshacer = env.tipo === 'banco' && env.deshacer?.tipo !== 'cierre' ? null : env.deshacer;
    const texto = env.dicho ? `${env.dicho}${env.pasos.some(p => p.via === 'banco') ? ' En Bancos quedó confirmado.' : ''}` : env.tipo === 'cuadre' ? 'Un cuadre no se deshace: se corrige con otro cuadre.' : env.tipo === 'banco' ? 'Quedó confirmado también en Bancos. Desde aquí no se deshace.' : env.enEspera ? EN_ESPERA : '';
    quedaHecho(r, texto, deshacer);
    if (env.enEspera) r.estado = 'en_espera';
    guarda();
    return r.estado;
  }
  function preparaEnvio(r, e, c) {
    const previo = r.envio?.rechazado ? r.envio : null, rid = previo?.rid || nuevoId();
    let pasos = N.pasosDe(e.plan, c, rid);
    // Tras un rechazo se conserva el identificador solo si se manda exactamente lo mismo; si cambió algo, es otra operación.
    if (previo && JSON.stringify(previo.original) !== JSON.stringify(pasos)) { const otro = nuevoId(); pasos = N.pasosDe(e.plan, c, otro); return nuevoEnvio(otro, pasos, e); }
    return nuevoEnvio(rid, pasos, e);
  }
  const nuevoEnvio = (rid, pasos, e) => ({ rid, pasos, original: JSON.parse(JSON.stringify(pasos)), i: 0, intentos: 0, tipo: e.plan.tipo, titulo: e.titulo, detalle: e.detalle, monto: e.monto, deshacer: null, partes: e.plan.partes?.length || 0, deCambio: e.plan.deCambio === true, cuentas: [e.plan.cuentaId, e.plan.tarjeta, e.plan.destinoId].filter(Boolean),
    apunte: ['pago', 'banco', 'traslado', 'historial'].includes(e.plan.tipo) || (e.plan.tipo === 'cierre' && e.plan.modo !== 'existente') ? { id: rid, ...(e.plan.tarjeta ? { tipo: 'transferencia', cuentaId: e.plan.cuentaId, destinoId: e.plan.tarjeta } : {}), fecha: e.plan.fecha, monto: e.plan.pesos, moneda: 'DOP', concepto: e.titulo, ...(e.plan.cargo ? { cargo: e.plan.cargo.id } : {}), ...(e.plan.moneda !== 'DOP' ? { original: e.plan.montoCentavos } : {}) } : null });

  const pagosPorElegir = evs => N.pagosPorElegir(evs, E.renglones);   // el cuadre espera
  function ensaya(evs) {
    const espera = pagosPorElegir(evs), lst = N.ordenAplicar(evs).filter(e => !(espera && e.plan.tipo === 'cuadre')), dejado = espera && evs.some(e => e.estado === 'listo' && e.plan?.tipo === 'cuadre');
    for (const e of lst) { const r = de(e.id); r.estado = 'ensayo'; r.fallo = null; r.resultado = { texto: e.plan.partes ? `Ensayo: se anotaría en ${e.plan.partes.length} partes.` : ENSAYO[e.plan.tipo] }; }
    guarda();
    di(`Ensayo: ${plural(lst.length, 'cambio se haría', 'cambios se harían')}. No se guardó nada. Para guardarlos, encienda «Guardar de verdad».${dejado ? ' El cuadre espera a que elija qué hacer con los pagos que faltan.' : ''}`);
  }
  async function aplica(evsVistos) {
    limpia();
    // Otra ventana pudo aplicar esta misma lista: manda lo que esté guardado en el teléfono.
    if (otraVentana()) { restaura(); E.error = 'Esta lista cambió en otra ventana. Revise cómo quedó antes de aplicar.'; return; }
    if (!E.deVerdad) return ensaya(evsVistos);
    if (!enLinea()) { E.error = 'Sin conexión: no se guardó nada. Su lista queda aquí; aplíquela cuando vuelva la señal.'; return; }
    // Se vuelve a leer todo justo antes de guardar: si algo cambió, ese renglón no se aplica sin que usted lo vea.
    const vistos = new Map(evsVistos.map(e => [e.id, firma(e)]));
    try { await deps.recarga?.(); } catch { E.error = 'No se pudo leer el libro antes de guardar. No se guardó nada.'; return; }
    await leeBanco(); await leePendientes();
    const c = ctx(), evs = evalua(c), lst = N.ordenAplicar(evs), seguros = lst.filter(e => vistos.get(e.id) === firma(e));
    const cambiaron = evsVistos.filter(e => e.estado === 'listo').length - seguros.length;
    const cta = { hecho: 0, en_espera: 0, ensayo: 0, rechazado: 0, duda: 0, parcial: 0 }; let frenado = '';
    const porElegir = pagosPorElegir(evs);
    for (const e of seguros) {
      // Mientras se leía el libro, otra ventana pudo empezar a guardar la misma lista: se mira justo antes de cada envío.
      if (otraVentana()) { restaura(); E.error = 'Esta lista cambió en otra ventana. Revise cómo quedó antes de aplicar.'; break; }
      const r = de(e.id);
      if (e.plan.tipo === 'cuadre' && porElegir) { frenado = ' El cuadre se dejó para después: primero elija qué hacer con los pagos que faltan, o quítelos.'; continue; }
      if (e.plan.tipo === 'cuadre' && (cta.rechazado || cta.duda || cambiaron || (cta.ensayo && !c.demo))) { frenado = ' El cuadre se dejó para después: primero resuelva lo pendiente.'; continue; }
      if (e.plan.tipo === 'cuadre' && (cta.hecho || cta.parcial)) { try { await deps.recarga?.(); } catch { frenado = ' El cuadre se dejó para después: no se pudo leer el saldo nuevo.'; continue; } }
      r.envio = preparaEnvio(r, e, c);
      const q = await manda(r);
      cta[q]++;
      avisa();
      if (q === 'duda' && !(r.envio?.i > 0)) { frenado = ' Se detuvo ahí: lo que falta sigue listo.'; break; }           // sin red: no se sigue a ciegas
    }
    if (cta.hecho || cta.parcial || cta.rechazado) { try { await deps.recarga?.(); } catch { /* lo guardado ya está; el libro se actualiza al volver */ } await leeBanco(); await leePendientes(); }
    const partes = [cta.parcial && `${plural(cta.parcial, 'pago anotado', 'pagos anotados')} sin cerrar sus recibos`, cta.hecho && plural(cta.hecho, 'cambio guardado', 'cambios guardados'), cta.en_espera && `${cta.en_espera} en espera: todavía sin enviar`, cta.ensayo && (c.demo ? `${cta.ensayo} en demostración (sin guardar)` : `${cta.ensayo} en ensayo: no se ${cta.ensayo === 1 ? 'guardó' : 'guardaron'}`), cta.rechazado && plural(cta.rechazado, 'rechazado', 'rechazados'), cta.duda && `${cta.duda} sin confirmar`, cambiaron > 0 && `${plural(cambiaron, 'renglón cambió', 'renglones cambiaron')} al leer de nuevo: revíselo antes de aplicar`].filter(Boolean);
    di((partes.length ? partes.join(' · ') + '.' : 'No había nada listo para guardar.') + frenado, cta.rechazado || cta.duda || cta.en_espera || cta.parcial || (cta.ensayo && !c.demo) || cambiaron > 0 ? 'warning' : cta.hecho ? 'ok' : '');
  }
  async function deshace(r) {
    limpia();
    const info = r.resultado?.deshacer;
    if (!info || !['hecho', 'en_espera'].includes(r.estado)) return;
    let espera = false;
    if (info.tipo !== 'recurrente' && !enLinea()) { E.error = 'Sin conexión: no se deshizo nada.'; return; }
    try {
      // Un pago repartido se deshace entero; si se corta, repetirlo no anula dos veces.
      for (const [i, y] of [info, ...(info.mas || [])].entries()) { const x = await deps.deshace(y, r.envio.rid + '-d' + (i || '')); if (x?.ok !== true) throw new Error('No se pudo confirmar.'); if (x.enEspera) espera = true; }
      r.estado = 'deshecho'; r.fallo = null; r.resultado = { texto: 'Se deshizo. Queda anotado en el historial del libro.', deshacer: null };
      if (info.tipo === 'recurrente') r.resultado.texto = espera ? 'Se deshizo en este teléfono. Falta enviarlo: véalo en Pagos recurrentes.' : 'Se deshizo.';
      if (info.tipo === 'cierre') r.resultado.texto = 'Los recibos volvieron a quedar abiertos. El pago sigue en el libro.';   // el pago es dinero real: no se olvida
      else { E.aplicados = E.aplicados.filter(a => a.id !== r.envio.apunte?.id); guardaAplicados(); }
      guarda(); di(espera ? EN_ESPERA : info.tipo === 'cierre' ? 'Se soltaron los recibos.' : 'Se deshizo.', espera ? 'warning' : 'ok');
      try { await deps.recarga?.(); } catch { /* se actualiza al volver */ }
      if (info.tipo === 'cierre') await leePendientes();
    } catch (err) {
      r.fallo = rechazoSeguro(err) ? `No se deshizo: ${String(err.message).slice(0, 240)}` : 'No se pudo confirmar si se deshizo. Toque «Deshacer» otra vez: no se repite.';
      guarda();
    }
  }

  // ---- acciones (data-cl)
  let candado = false;
  const conCandado = async fn => { if (candado) return; candado = true; E.ocupado = true; avisa(); try { await fn(); } finally { candado = false; E.ocupado = false; avisa(); } };
  const A = {
    ejemplo: () => { E.texto = EJEMPLO; guarda(); },
    texto: () => { limpia(); if (E.renglones.some(r => r.estado === 'sin_confirmar')) { E.error = 'Primero resuelva lo que quedó «Sin confirmar».'; return; } E.renglones = []; E.abierto = null; guarda(); },
    nueva: () => { limpia(); if (E.renglones.some(r => r.estado === 'sin_confirmar')) { E.error = 'Primero resuelva lo que quedó «Sin confirmar».'; return; } Object.assign(E, { texto: '', renglones: [], creada: null, abierto: null, recortado: false }); guarda(); },
    analiza: async () => {
      limpia();
      if (!E.texto.trim()) { E.error = 'Escriba, pegue o dicte su lista primero.'; return; }
      const c = ctx(), r = N.renglones(E.texto, c);
      if (!r.renglones.length) { E.error = 'No encontré pagos, pendientes ni montos en ese texto. Pruebe así: «pagué la luz 1,850, falta internet».'; return; }
      Object.assign(E, { renglones: r.renglones.map(x => ({ ...x, estado: null, envio: null, resultado: null, fallo: null })), recortado: r.recortado, creada: c.hoy, abierto: null, errorCampo: null });
      guarda();
      await leeBanco(); await leePendientes();
    },
    'lee-banco': () => leeBanco(),
    'lee-pendientes': () => leePendientes(),
    // Prueba de un renglón contra el servidor en ensayo. Si mientras tanto pasó a guardar de verdad, no se manda: se muestra y se aplica como todo.
    prueba: ({ id }) => conCandado(async () => {
      limpia();
      if (!enLinea()) { E.error = 'Sin conexión: no se pudo probar.'; return; }
      await leePendientes();
      const r = de(id), c = ctx(), e = evalua(c).find(x => x.id === id);
      if (!r || bloqueado(r) || !e?.prueba) { E.error = 'Eso cambió: revíselo antes de seguir. No se guardó nada.'; return; }
      r.envio = { ...preparaEnvio(r, { ...e, plan: e.prueba }, c), prueba: true };
      await manda(r);
    }),
    'pide-soltar': ({ id }) => { limpia(); E.soltar = id; },
    'no-suelta': () => { E.soltar = null; },
    suelta: ({ id }) => conCandado(async () => {
      limpia();
      const cuota = E.pendientes.cierres.some(x => x.id === id && x.recibos?.some(k => k.tipo === 'cuota'));
      if (!E.deVerdad) { E.error = `Encienda «Guardar de verdad» para ${cuota ? 'deshacer la cuota' : 'soltar los recibos'}.`; return; }
      if (!enLinea()) { E.error = `Sin conexión: no se ${cuota ? 'deshizo' : 'soltó'} nada.`; return; }
      try {
        const x = await deps.deshace({ tipo: 'cierre', id }, `soltar-${id}`);
        if (x?.ok !== true) throw new Error('No se pudo confirmar.');
        E.soltar = null;
        for (const r of E.renglones) if (r.estado === 'hecho' && r.resultado?.deshacer?.id === id) { r.estado = 'deshecho'; r.resultado = { texto: 'Los recibos volvieron a quedar abiertos. El pago sigue en el libro.', deshacer: null }; }
        guarda(); di(x.texto || (cuota ? 'Se deshizo la cuota.' : 'Se soltaron los recibos.'), 'ok');
      } catch (err) { E.error = rechazoSeguro(err) ? `No se ${cuota ? 'deshizo' : 'soltaron'}: ${String(err.message).slice(0, 240)}` : `No se pudo confirmar si se ${cuota ? 'deshizo' : 'soltaron'}. Toque otra vez: no se repite.`; }
      try { await deps.recarga?.(); } catch { /* se actualiza al volver */ }
      await leePendientes();
    }),
    elige: ({ id, q, o }) => { const r = de(id), e = evalua().find(x => x.id === id), op = e?.preguntas[Number(q)]?.opciones[Number(o)]; if (!r || bloqueado(r) || !op) return; limpia(); cambia(r, op.pone); guarda(); },
    escribe: ({ id, c: campo, t, valor }) => { const r = de(id); if (!r || bloqueado(r)) return; limpia(); const c = t === 'monto' ? 'montoCentavos' : campo, v = leeCampo(c, valor, ctx(), r.campos.accion); if (v.error || v.valor === null || v.valor === '') { r.fallo = v.error || 'Escriba el dato antes de tocar «Usar».'; return; } cambia(r, { [c]: v.valor }); guarda(); },
    campo: ({ id, c, valor }) => { const r = de(id); if (!r || bloqueado(r) || !(c in r.campos)) return; limpia(); const v = leeCampo(c, valor, ctx(), r.campos.accion); E.errorCampo = v.error || null; if (v.error || (c === 'cierre' && v.valor === 'actual')) return; cambia(r, c === 'cierre' ? { cierre: v.valor, fuera: null } : { [c]: v.valor }); if (r.campos.omitido) E.abierto = null; guarda(); },
    edita: ({ id }) => { E.abierto = id; E.errorCampo = null; },
    'cierra-edita': () => { E.abierto = null; E.errorCampo = null; },
    omite: ({ id }) => { const r = de(id); if (r && !bloqueado(r)) { r.campos.omitido = true; tocado(r); E.abierto = null; guarda(); } },
    incluye: ({ id }) => { const r = de(id); if (r && !bloqueado(r)) { r.campos.omitido = false; guarda(); } },
    otro: ({ id }) => { const r = de(id); if (r && !bloqueado(r)) { cambia(r, { igual: 'otro' }); guarda(); } },
    'cuenta-todos': ({ cta }) => { for (const e of evalua()) { const r = de(e.id); if (r.campos.accion === 'pagar' && e.preguntas.some(q => q.campo === 'cuentaId')) cambia(r, { cuentaId: cta }); } guarda(); },
    'gasto-todos': ({ v }) => { limpia(); for (const e of evalua()) if (e.preguntas.some(q => q.campo === 'comoGasto')) cambia(de(e.id), { comoGasto: v === 'si' }); guarda(); },
    interruptor: () => { limpia(); E.deVerdad = !E.deVerdad; if (!pon(clave + ':interruptor', E.deVerdad)) { E.deVerdad = false; E.error = 'Este teléfono no deja guardar el interruptor: se queda apagado.'; } for (const r of E.renglones) if (r.estado === 'ensayo') { r.estado = null; r.resultado = null; } },
    aplica: () => conCandado(() => aplica(evalua())),
    reintenta: ({ id }) => conCandado(async () => {
      const r = de(id); limpia();
      if (!r || r.estado !== 'sin_confirmar' || !r.envio) return;
      if (!E.deVerdad) { E.error = 'Encienda «Guardar de verdad» para reintentar.'; return; }
      if (!enLinea()) { E.error = 'Sin conexión: se queda sin confirmar. Reintente cuando vuelva la señal.'; return; }
      const q = await manda(r);
      if (['hecho', 'parcial'].includes(q)) { di(q === 'hecho' ? 'Confirmado: quedó guardado una sola vez.' : 'El pago quedó guardado una sola vez, sin cerrar sus recibos.', q === 'hecho' ? 'ok' : 'warning'); try { await deps.recarga?.(); } catch { /* se actualiza al volver */ } await leeBanco(); await leePendientes(); }
    }),
    olvida: ({ id }) => { const r = de(id); if (r?.estado !== 'sin_confirmar') return; if (r.envio?.apunte && !E.aplicados.some(a => a.id === r.envio.apunte.id)) { E.aplicados.push(r.envio.apunte); guardaAplicados(); } E.renglones = E.renglones.filter(x => x !== r); guarda(); },
    deshace: ({ id }) => conCandado(async () => { const r = de(id); if (r) await deshace(r); }),
  };
  async function accion(nombre, datos = {}) {
    if (!Object.prototype.hasOwnProperty.call(A, nombre)) return false;
    if (candado && !['edita', 'cierra-edita'].includes(nombre)) return false;    // mientras guarda no se toca nada
    await A[nombre](datos);
    avisa();
    return true;
  }
  return { estado: E, accion, evalua, contexto: ctx, leeBanco, leePendientes, escribeTexto: t => { E.texto = String(t || '').slice(0, 4000); guarda(); }, html: () => { const c = ctx(); return htmlPantalla(E, evalua(c), c, { ultimaCuenta: deps.ultimaCuenta?.() }); } };
}
const ENSAYO = { cierre: 'Ensayo: se cerrarían esos recibos con un solo pago.', historial: 'Ensayo: se anotaría como historial, sin mover el saldo.', traslado: 'Ensayo: se anotaría el pase entre sus cuentas, sin gasto.', pago: 'Ensayo: se anotaría este pago.', banco: 'Ensayo: se confirmaría el cargo del banco.', pendiente: 'Ensayo: quedaría en Pagos.', recurrente: 'Ensayo: se cambiaría en Pagos recurrentes.', compromiso_quitar: 'Ensayo: se quitaría de Pagos.', cuadre: 'Ensayo: se cuadraría la cuenta.' };

// ============================================================ montaje
export function monta(host, deps) {
  if (!host || host.dataset.conciliarMontado === '1') return null;
  host.dataset.conciliarMontado = '1';
  let vivo = true;
  const pinta = () => {
    if (!vivo) return;
    // Un repintado no puede tumbar lo que se está escribiendo.
    const a = document.activeElement, foco = a && host.contains(a) ? { id: a.id, v: a.value, s: a.selectionStart, e: a.selectionEnd, escribe: a.hasAttribute('data-cl-escribe') } : null;
    const escritos = new Map([...host.querySelectorAll('[data-cl-escribe]')].map(x => [x.id, x.value]));
    host.innerHTML = ctrl.html();
    for (const [id, v] of escritos) { const el = v && document.getElementById(id); if (el) el.value = v; }
    if (foco?.id) { const el = document.getElementById(foco.id); if (el) { el.focus({ preventScroll: true }); try { if (foco.s != null) el.setSelectionRange(foco.s, foco.e); } catch { /* sin selección */ } } }
  };
  const ctrl = crea({ ...deps, alCambiar: pinta });
  host.addEventListener('click', ev => {
    const b = ev.target.closest('[data-cl]');
    if (!b || !host.contains(b) || b.disabled) return;
    const d = { ...b.dataset };
    if (b.dataset.cl === 'escribe') d.valor = b.parentElement.querySelector('[data-cl-escribe]')?.value;
    if (b.dataset.cl === 'analiza' || b.dataset.cl === 'aplica') document.activeElement?.blur?.();
    const abre = b.dataset.cl === 'edita';
    Promise.resolve(ctrl.accion(b.dataset.cl, d)).then(() => { if (abre) host.querySelector(`[data-fila="${CSS.escape(d.id)}"] .cl-form select`)?.focus({ preventScroll: false }); });
  });
  host.addEventListener('input', ev => { if (ev.target.dataset?.clIn === 'texto') ctrl.escribeTexto(ev.target.value); });
  host.addEventListener('change', ev => { const t = ev.target; if (t.dataset?.clIn === 'campo') ctrl.accion('campo', { id: t.dataset.id, c: t.dataset.c, valor: t.value }); });
  pinta();
  if (ctrl.estado.renglones.length) ctrl.leeBanco();
  ctrl.leePendientes();
  ctrl.pinta = pinta;
  ctrl.limpia = () => { vivo = false; };
  return ctrl;
}
