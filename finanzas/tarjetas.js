// Tarjeta de crédito: la deuda se guarda en negativo. Solo presenta y calcula; no escribe nada.
// Un saldo positivo solo es «a favor» si su cuadre lo dice (la marca va en la nota, que guarda el servidor); si no, falta cuadrar.
export const MARCA_A_FAVOR = 'Saldo a favor confirmado';
// v583 admite 500 caracteres en el motivo de una conciliación.
export const motivoAFavor = reason => (reason ? `${MARCA_A_FAVOR}: ${reason}` : MARCA_A_FAVOR).slice(0, 500);
export function aFavorConfirmado(cuenta, movimientos = []) {
  const cuadre = movimientos.filter(m => m.cuenta_id === cuenta?.id && m.origen === 'conciliacion_propietario')
    .sort((a, b) => String(b.source_timestamp || b.created_at || b.fecha).localeCompare(String(a.source_timestamp || a.created_at || a.fecha)))[0];
  return Boolean(cuadre) && String(cuadre.nota || '').startsWith(MARCA_A_FAVOR) && cuadre.saldo_resultante_centavos > 0
    && cuadre.saldo_resultante_centavos === cuenta.reconciled_balance_centavos;
}
export function situacion(saldo, limite = 0, aFavor = false) {
  if (aFavor && saldo > 0) return { sinCuadrar: false, aFavor: true, deuda: saldo, disponible: limite > 0 ? limite + saldo : null, usado: limite > 0 ? 0 : null };
  if (!Number.isSafeInteger(saldo) || saldo > 0) return { sinCuadrar: true, deuda: null, disponible: null, usado: null };
  return { sinCuadrar: false, deuda: saldo, disponible: limite > 0 ? Math.max(0, limite + saldo) : null,
    usado: limite > 0 ? Math.min(100, Math.round(-saldo * 100 / limite)) : null };
}

// tarjetas: [{id, nombre, moneda, saldo, limite, vence}]. `pagar` y `cuadrar` dicen si este teléfono puede.
export function htmlBloque(tarjetas, { esc, dinero, dia, pagar, cuadrar, compacta }) {
  return tarjetas.map(t => {
    const s = situacion(t.saldo, t.limite, t.aFavor), boton = (accion, texto, on) =>
      `<button class="primary-btn full" type="button" data-do="${accion}" data-id="${esc(t.id)}"${on ? '' : ' disabled'}>${texto}</button>`;
    const titulo = `<b>${esc(t.nombre)}</b><br><small>Tarjeta de crédito${t.vence ? ' · pago ' + esc(dia(t.vence)) : ' · sin fecha de pago'}</small>`;
    // En el Resumen va bajo el saldo, en una franja: nombre, deuda y botón, para verlos al abrir.
    if (compacta) {
      const franja = (dato, accion, texto, on) => `<div class="card" data-tarjeta="${esc(t.id)}" style="position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding:10px 12px"><span style="min-width:0"><small>${esc(t.nombre)}</small><br>${dato}</span>${accion ? `<button class="pay-btn" type="button" data-do="${accion}" data-id="${esc(t.id)}" style="flex:none"${on ? '' : ' disabled'}>${texto}</button>` : ''}</div>`;
      if (s.sinCuadrar) return franja('<b class="warning-text">Falta cuadrar esta tarjeta</b>', 'reconcile', 'Cuadrar', cuadrar);
      if (s.aFavor) return franja(`<b>Saldo a favor ${dinero(s.deuda, t.moneda)}</b>`, '', '', false);
      return franja(`<b style="font-size:1.2rem${s.deuda < 0 ? ';color:var(--neg)' : ''}">${dinero(s.deuda, t.moneda)}</b>`, s.deuda < 0 ? 'card-pay' : '', 'Pagar tarjeta', pagar);
    }
    if (s.sinCuadrar) return `<div class="card" data-tarjeta="${esc(t.id)}" style="margin-top:12px"><div class="info-line"><span>${titulo}</span></div>
<div class="notice warning" role="status">Falta cuadrar esta tarjeta: el libro no dice cuánto se debe.</div>${boton('reconcile', 'Cuadrar tarjeta', cuadrar)}</div>`;
    return `<div class="card" data-tarjeta="${esc(t.id)}" style="margin-top:12px"><div class="info-line"><span>${titulo}</span><strong class="${s.deuda < 0 ? 'expense-text' : ''}">${s.aFavor ? 'Saldo a favor ' : ''}${dinero(s.deuda, t.moneda)}</strong></div>
${s.disponible === null ? '' : `<div class="info-line"><span>Disponible</span><strong>${dinero(s.disponible, t.moneda)}</strong></div>`}${s.deuda < 0 ? boton('card-pay', 'Pagar tarjeta', pagar) : ''}</div>`;
  }).join('');
}

// Cuadrar: el dueño escribe lo que enseña el banco («Disponible» o «Deuda») y aquí sale el saldo negativo.
export function saldoDesdeBanco(modo, centavos, limite, confirmaAFavor = false) {
  if (!Number.isSafeInteger(centavos) || centavos < 0) throw new Error('Escriba la cifra del banco sin signo.');
  if (modo === 'saldo_a_favor') {
    if (confirmaAFavor !== true) throw new Error('Confirme que el banco le debe ese dinero: no es una deuda.');
    return centavos;
  }
  if (modo !== 'disponible') return centavos === 0 ? 0 : -centavos;
  if (!(limite > 0)) throw new Error('Esta tarjeta no tiene límite: configúrelo o escriba la deuda.');
  if (centavos > limite) throw new Error('El disponible no puede ser más que el límite. Revise el límite de la tarjeta.');
  return centavos - limite;
}

// Si la deuda sube, la diferencia no se vuelve gasto sola: la persona dice qué es. En tarjeta nunca se manda como gasto
// (el servidor nuevo lo rechaza): las compras sin anotar se registran primero, una por una.
export function revisaDiferencia({ saldoActual, objetivo, respuesta }) {
  if (saldoActual > 0 || objetivo >= saldoActual) return;
  if (respuesta === 'compras') throw new Error('Regístrelas primero, una por una con su fecha y categoría, y luego cuadre la tarjeta. No se guardó.');
  if (respuesta !== 'saldo') throw new Error('Diga qué es la diferencia antes de guardar.');
}

export function htmlCuadre({ nombre, moneda, saldo, limite, aFavor }, { esc, dinero }) {
  const s = situacion(saldo, limite, aFavor);
  const radio = (valor, texto) => `<label class="option-line"><input type="radio" name="cuadre-diferencia" value="${valor}"><span>${texto}</span></label>`;
  return `<div class="account-large"><small>${esc(nombre)} · Deuda en el libro</small><strong class="${s.sinCuadrar ? 'warning-text' : s.deuda < 0 ? 'expense-text' : ''}">${s.sinCuadrar ? 'Falta cuadrar' : (s.aFavor ? 'a favor ' : '') + dinero(s.deuda, moneda)}</strong></div>
<label class="field-label" for="cuadre-modo">Qué enseña el banco</label><select class="field-select" id="cuadre-modo" name="cuadre-modo">${limite > 0 ? '<option value="disponible">Disponible</option>' : ''}<option value="deuda">Deuda</option><option value="saldo_a_favor">Saldo a favor (el banco me debe)</option></select>
<label class="option-line"><input type="checkbox" name="cuadre-afavor"><span>Solo para «Saldo a favor»: confirmo que el banco me debe ese dinero; no es una deuda</span></label>
<label class="field-label" for="reconcile-amount">Cifra del banco (${esc(moneda)})</label><input class="field-control" id="reconcile-amount" name="reconcile-amount" placeholder="Ej. 12500.00" inputmode="decimal" autocomplete="off">
${limite > 0 ? `<p class="soft-note">Límite ${dinero(limite, moneda)}.</p>` : '<p class="soft-note">Configure el límite en Más → Otras opciones → Tarjetas para poder escribir el disponible.</p>'}
<div class="notice" id="cuadre-previa" role="status">Escriba la cifra para ver cómo queda la deuda.</div>
${s.sinCuadrar ? '<p class="soft-note">El saldo positivo se corrige sin contarlo como gasto.</p>' : `<fieldset style="border:0;margin:0;padding:0;min-width:0"><legend class="field-label">Si la deuda sube, ¿qué es la diferencia?</legend>
${radio('saldo', 'Solo corregir la deuda; no cuenta como gasto')}${radio('compras', 'Son compras que todavía no anoté')}</fieldset>`}
<label class="field-label" for="reconcile-reason">Nota (opcional)</label><textarea class="field-area" id="reconcile-reason" name="reconcile-reason" rows="2" placeholder="Estado del banco y fecha"></textarea>
<button class="primary-btn full" data-do="reconcile-save" style="margin-top:15px">Cuadrar tarjeta</button>`;
}
