/* Guarda contable de la conciliación: «gastos no documentados» crea un gasto por todo el faltante.
   Si después se anota por separado un gasto hecho antes del conteo, queda contado dos veces.
   No calcula saldos. */

const TIMINGS_THAT_DO_NOT_DUPLICATE = new Set(['ninguno', 'despues']);

export function unrecordedExpenseBlock({ unrecorded, timing }) {
  if (!unrecorded || TIMINGS_THAT_DO_NOT_DUPLICATE.has(timing)) return '';
  if (timing === 'antes') {
    return 'Desmarque «gastos no documentados»: los gastos de antes del conteo que anote por separado contarían dos veces.';
  }
  return 'Para marcar «gastos no documentados», indique si los gastos que faltan por anotar fueron antes o después del conteo.';
}

const timingOption = (value, text) => `<label class="option-line"><input type="radio" name="reconcile-expense-timing" value="${value}"><span>${text}</span></label>`;

export function unrecordedExpenseFieldsHtml() {
  return `<label class="option-line" style="margin-top:10px"><input type="checkbox" name="reconcile-unrecorded-expense" value="1"><span>Registrar faltante como <strong>gastos no documentados</strong></span></label>
<div class="notice warning">Déjela sin marcar si va a anotar esos gastos: contarían dos veces. Anote primero los de antes del conteo. El corte queda con la hora en que guarda: concilie justo después de contar.</div>
<fieldset style="border:0;margin:0;padding:0;min-width:0"><legend class="field-label">Solo si la marca: lo que falta por anotar, ¿fue antes o después del conteo?</legend>
${timingOption('ninguno', 'No anotaré por separado ningún gasto de este faltante')}
${timingOption('despues', 'Solo me faltan gastos de después del conteo')}
${timingOption('antes', 'Me faltan gastos de antes del conteo, o no estoy seguro')}
</fieldset>`;
}
