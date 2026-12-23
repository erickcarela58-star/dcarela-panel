// Contexto por producto: lo que el dueño sabe de cada producto (qué es, cómo se le dice, cómo se vende, de qué está hecho) para que la Caja
// y la IA lo entiendan. Dos caminos: escribirlo a mano (se guarda en la Caja) o «Describir con IA» (texto + hasta 3 fotos).
// REGLAS: la IA solo PROPONE (crear/modificar producto, contexto, equivalencias, receta) y nada se aplica sin «Confirmar», línea por línea.
// La IA la ejecuta la Caja con SUS claves: aquí NO hay claves, nunca se muestran ni se guardan, y ninguna línea tiene precio, costo ni existencia.
import * as C from './inventario-core.js?v=36.07';
import { esc, ico, boton, plural, esqueleto, marcoHoja, campoTexto, areaTexto, pill } from './inventario-ui.js?v=36.07';
import { MAX_FOTOS, huellaDeBlob } from './inventario-foto.js?v=36.07';

const nuevaBusqueda = () => ({ q: '', lista: [], cargando: false });

// ¿Se puede usar la IA ahora? Si no, se explica y no hay botón.
export function iaDisponible(puente) {
  if (puente && puente.en_linea === false) return { ok: false, motivo: 'La Caja no está en línea ahora, así que la IA no puede trabajar. Puede escribir el contexto a mano.' };
  if (puente && puente.contexto_disponible === false) return { ok: false, motivo: 'La IA de la Caja está apagada, sin clave o sin cupo hoy. Puede escribir el contexto a mano; la clave se pone en la Caja, nunca aquí.' };
  return { ok: true, motivo: '' };
}

// ============================================================ hoja: contexto de un producto (a mano)
const filaEq = (e, i) => `<div class="inv-eq" data-i="${i}"><div class="inv-campos"><div><label class="field-label" for="iv-eqn${i}">Se llama</label><input class="field-control" id="iv-eqn${i}" data-iv-in="ctx-eq" data-i="${i}" data-c="nombre_alterno" data-k="eqn${i}" maxlength="40" placeholder="caja" value="${esc(e.nombre_alterno)}"></div>
  <div><label class="field-label" for="iv-eqf${i}">Trae cuántas</label><input class="field-control" id="iv-eqf${i}" inputmode="decimal" data-iv-in="ctx-eq" data-i="${i}" data-c="factor" data-k="eqf${i}" placeholder="12" value="${esc(e.factor)}"></div></div>
  <div class="inv-campos"><div><label class="field-label" for="iv-equ${i}">De qué unidad</label><input class="field-control" id="iv-equ${i}" data-iv-in="ctx-eq" data-i="${i}" data-c="unidad_alterna" data-k="equ${i}" maxlength="20" placeholder="unidades" value="${esc(e.unidad_alterna)}"></div>
  <div class="inv-eq-quita">${boton('ctx-quita-eq', ico('x', 'sm') + '<span class="sr-only">Quitar</span>', 'round-button', { i }, ` aria-label="Quitar la equivalencia ${esc(e.nombre_alterno || i + 1)}"`)}</div></div></div>`;

export function htmlHojaContexto(h, ctx = {}) {
  const ia = iaDisponible(ctx.puente);
  const cuerpo = h.cargando ? esqueleto('Cargando el contexto') : `<p class="sheet-sub">Cuéntele a la Caja qué es este producto y cómo se maneja. Esto <b>no cambia el precio ni las existencias</b>. Lo guarda la Caja y queda el historial de cambios.</p>
    ${h.version ? `<p class="inv-nota">Versión ${h.version} guardada en la Caja.</p>` : '<p class="inv-nota">Todavía no tiene contexto.</p>'}
    ${areaTexto('texto', 'Qué es y cómo se maneja', h.texto, `maxlength="${C.MAX_CONTEXTO}" placeholder="Ej.: Papel brillante para fotos de 4x6. Viene en paquete de 100 hojas."`, 'ctx-campo')}
    <p class="inv-nota inv-cuenta-letras" data-slot="ctx-cuenta">${h.texto.length} de ${C.MAX_CONTEXTO}</p>
    ${campoTexto('sinonimos', 'Otros nombres (separados por coma)', h.sinonimos, 'maxlength="320" autocomplete="off" placeholder="papel foto, papel 4r"', 'ctx-campo')}
    ${campoTexto('unidad_presentacion', 'Cómo se presenta (opcional)', h.unidad_presentacion, 'maxlength="40" autocomplete="off" placeholder="paquete"', 'ctx-campo')}
    ${campoTexto('como_descuenta', 'Cómo descuenta, si es material de un combo (opcional)', h.como_descuenta, 'maxlength="200" autocomplete="off"', 'ctx-campo')}
    <div class="section-head"><h2>Equivalencias</h2><small>${h.equivalencias.length} de ${C.MAX_EQUIVALENCIAS}</small></div>
    <p class="inv-nota">Sirven para contar en otra unidad: «3 caja» se convierte solo.</p>
    ${h.equivalencias.map(filaEq).join('')}
    ${h.equivalencias.length < C.MAX_EQUIVALENCIAS ? boton('ctx-agrega-eq', `${ico('plus', 'sm')} Agregar equivalencia`, 'secondary-btn') : ''}
    ${ia.ok ? `<div class="inv-ia-oferta">${boton('ctx-abre-ia', `${ico('sparkle', 'sm')} Describir con IA`, 'secondary-btn full', { id: h.producto.id })}<p class="inv-nota">La IA de la Caja prepara una propuesta con su texto o sus fotos; usted la revisa y confirma.</p></div>` : `<div class="notice" role="status" data-ia="apagada">${esc(ia.motivo)}</div>`}
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}`;
  return marcoHoja(`Contexto: ${h.producto.nombre}`, cuerpo, `${boton('cierra-hoja', 'Cerrar')}${boton('ctx-guarda', h.enviando ? 'Enviando…' : 'Guardar en la Caja', 'primary-btn', {}, h.cargando || h.enviando ? ' disabled' : '')}`);
}

// ============================================================ hoja: describir con IA
const textoCuentaIa = h => `${h.texto.length} de ${C.MAX_TEXTO_IA}. No escriba claves ni contraseñas: las claves solo viven en la Caja.`;
export function htmlHojaContextoIa(h, ctx = {}) {
  const ocupado = ['preparando', 'subiendo', 'creando'].includes(h.fase);
  const lleno = h.fotos.length >= MAX_FOTOS;
  const miniaturas = h.fotos.length ? `<div class="inv-fotos">${h.fotos.map((f, i) => `<figure class="inv-foto ${f.estado === 'error' ? 'is-error' : ''}"><img src="${esc(f.url)}" alt="Foto ${i + 1} de ${h.fotos.length}"><figcaption>${f.estado === 'subida' ? 'Subida' : f.estado === 'subiendo' ? 'Subiendo…' : f.estado === 'error' ? 'Falló' : `${Math.max(1, Math.round(f.size / 1024))} KB`}</figcaption>${ocupado ? '' : boton('quita-foto', ico('x', 'sm') + '<span class="sr-only">Quitar</span>', 'round-button', { i }, ` aria-label="Quitar foto ${i + 1}"`)}</figure>`).join('')}</div>` : '';
  const entrada = (tipo, cap, texto, icono) => `<label class="secondary-btn inv-file${lleno || ocupado ? ' is-off' : ''}">${ico(icono, 'sm')} ${texto}<input class="inv-file-in" type="file" accept="image/*"${cap ? ' capture="environment"' : ''}${cap ? '' : ' multiple'} data-iv-file="${tipo}"${lleno || ocupado ? ' disabled' : ''}></label>`;
  const progreso = { preparando: 'Preparando la foto…', subiendo: 'Subiendo la foto…', creando: 'Enviando a la Caja…' }[h.fase];
  const ia = iaDisponible(ctx.puente);
  const prods = h.productos.map((p, i) => `<span class="inv-chip-prod">${esc(p.nombre)}${ocupado ? '' : boton('ctx-quita-prod-ia', ico('x', 'sm') + '<span class="sr-only">Quitar</span>', 'round-button', { i }, ` aria-label="Quitar ${esc(p.nombre)}"`)}</span>`).join('');
  const cuerpo = `<p class="sheet-sub">Escriba lo que sabe de sus productos y, si quiere, agregue fotos de la etiqueta o la caja. La IA de la Caja prepara una <b>propuesta</b>: <b>nada se aplica</b> hasta que usted la revise y confirme línea por línea. La IA nunca toca precios, costos ni existencias.</p>
    ${ia.ok ? '' : `<div class="notice warning" role="status" data-ia="apagada">${esc(ia.motivo)}</div>`}
    ${areaTexto('texto', 'Qué quiere que la Caja sepa', h.texto, `maxlength="${C.MAX_TEXTO_IA}" placeholder="Ej.: El papel 4x6 viene en paquete de 100 hojas y también lo llaman papel foto."`, 'ctx-ia-campo')}
    <p class="inv-nota inv-cuenta-letras" data-slot="ctx-cuenta">${textoCuentaIa(h)}</p>
    <p class="field-label">Productos de los que habla (opcional)</p>${prods ? `<div class="inv-chips-prod">${prods}</div>` : '<p class="inv-nota">Si no elige ninguno, la IA propone según el texto.</p>'}
    ${h.productos.length < 10 ? `<input class="field-control" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Buscar producto" aria-label="Buscar producto" data-iv-in="ctx-ia-pq" data-k="ctx-ia-pq" value="${esc(h.busca.q)}"><div data-slot="resultados">${htmlResultadosCtx(h.busca, 'ctx-elige-prod-ia')}</div>` : ''}
    ${miniaturas}
    <div class="inv-captura">${entrada('camara', true, 'Tomar foto', 'camera')}${entrada('galeria', false, 'Elegir de la galería', 'box')}</div>
    <p class="inv-nota">Hasta ${MAX_FOTOS} fotos. Se reducen en el teléfono y se quitan los datos de ubicación antes de subirlas.</p>
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}
    ${progreso ? `<p class="inv-progreso" role="status"><span class="inv-spin" aria-hidden="true"></span>${progreso}</p>` : ''}`;
  return marcoHoja('Describir con IA', cuerpo, `${boton('cierra-hoja', 'Cancelar', 'secondary-btn', {}, ocupado ? ' disabled' : '')}${boton('ctx-envia-ia', h.error && h.requestId ? 'Reintentar' : 'Enviar a la IA', 'primary-btn', {}, !ia.ok || ocupado || !h.texto.trim() ? ' disabled' : '')}`);
}
export function htmlResultadosCtx(res, accion, extra = {}) {
  if (res.cargando && !res.lista.length) return '<p class="inv-nota">Buscando…</p>';
  if (!res.lista.length) return res.q ? '<p class="inv-nota">Nada coincide. Pruebe con otra palabra o el código.</p>' : '';
  const ex = Object.entries(extra).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<div class="inv-res">${res.lista.slice(0, 8).map(p => `<button type="button" class="inv-res-fila" data-iv="${accion}" data-id="${esc(p.id)}"${ex}><span><b>${esc(p.nombre)}</b><small>${esc([p.categoria, p.codigo_barras].filter(Boolean).join(' · '))}</small></span></button>`).join('')}</div>`;
}

// ============================================================ propuesta de la IA (editable campo a campo)
const input = (i, c, etiqueta, valor, extra = '') => `<label class="field-label" for="iv-x${i}${c}">${esc(etiqueta)}</label><input class="field-control" id="iv-x${i}${c}" data-iv-in="ctx-campo-ia" data-i="${i}" data-c="${esc(c)}" data-k="x${i}${c}" value="${esc(valor)}" autocomplete="off" ${extra}>`;
const casilla = (i, c, etiqueta, valor) => `<label class="inv-check"><input type="checkbox" data-iv-in="ctx-campo-ia" data-i="${i}" data-c="${esc(c)}" data-k="x${i}${c}" ${valor ? 'checked' : ''}><span><b>${esc(etiqueta)}</b></span></label>`;
const NOTA_SIN_PRECIO = '<p class="inv-nota">El precio de venta y el costo se ponen en la Caja: la IA no los toca.</p>';

function camposLinea(l, i, ctx) {
  const d = l.datos;
  switch (l.accion) {
    case 'modificar_contexto':
      return `${areaTexto('x' + i + 'texto', 'Qué es y cómo se maneja', d.texto, `maxlength="${C.MAX_CONTEXTO}" data-i="${i}"`, 'ctx-campo-ia').replace(`data-c="x${i}texto"`, `data-c="texto"`)}
        ${input(i, 'sinonimos', 'Otros nombres (separados por coma)', d.sinonimos)}${input(i, 'unidad_presentacion', 'Cómo se presenta', d.unidad_presentacion, 'maxlength="40"')}${input(i, 'como_descuenta', 'Cómo descuenta (opcional)', d.como_descuenta, 'maxlength="200"')}`;
    case 'agregar_equivalencia':
      return `<div class="inv-campos"><div>${input(i, 'nombre_alterno', 'Se llama', d.nombre_alterno, 'maxlength="40"')}</div><div>${input(i, 'factor', 'Trae cuántas', d.factor, 'inputmode="decimal"')}</div></div>${input(i, 'unidad_alterna', 'De qué unidad', d.unidad_alterna, 'maxlength="20"')}`;
    case 'crear_producto':
      return `<p class="inv-nota"><b>Producto nuevo.</b> Se creará en la Caja al confirmar, sin existencias.</p>${input(i, 'nombre', 'Nombre', d.nombre, 'maxlength="120"')}${input(i, 'codigo_barras', 'Código de barras (opcional)', d.codigo_barras, 'maxlength="40" inputmode="numeric"')}${input(i, 'categoria', 'Categoría (opcional)', d.categoria, 'maxlength="60"')}
        <div class="inv-campos"><div>${input(i, 'unidad_medida', 'Unidad', d.unidad_medida, 'maxlength="20"')}</div><div>${input(i, 'stock_minimo', 'Mínimo para avisar', d.stock_minimo, 'inputmode="decimal"')}</div></div>
        <label class="field-label" for="iv-x${i}tipo">Es</label><select class="field-select" id="iv-x${i}tipo" data-iv-in="ctx-campo-ia" data-i="${i}" data-c="tipo" data-k="x${i}tipo">${C.TIPOS_PRODUCTO_IA.map(([k, n]) => `<option value="${k}"${d.tipo === k ? ' selected' : ''}>${n}</option>`).join('')}</select>
        ${casilla(i, 'venta_granel', 'Se vende a granel (con decimales)', d.venta_granel)}${casilla(i, 'usa_inventario', 'Lleva control de inventario', d.usa_inventario)}${NOTA_SIN_PRECIO}`;
    case 'modificar_producto': {
      const campos = C.CAMPOS_PRODUCTO.filter(([k]) => Object.hasOwn(d.cambios, k));
      return `<p class="inv-nota">Cambios a los datos del producto (no precio, costo ni existencia):</p>${campos.map(([k, n, tipo]) => `<div class="inv-cambio">${tipo === 'bool' ? casilla(i, 'cambios.' + k, n, d.cambios[k]) : input(i, 'cambios.' + k, n, d.cambios[k], tipo === 'decimal' ? 'inputmode="decimal"' : '')}${boton('ctx-quita-cambio', 'Quitar este cambio', 'text-link', { i, k })}</div>`).join('')}${NOTA_SIN_PRECIO}`;
    }
    case 'definir_receta': {
      const filas = d.componentes.map((c, j) => {
        const nuevo = c.nuevo_ref ? ctx.nuevoDe?.(c.nuevo_ref) : null;
        const nombre = nuevo ? `${nuevo} (producto nuevo)` : ctx.nombreDe?.(c.producto_id) || 'Producto';
        return `<div class="inv-comp${c.quitado ? ' is-fuera' : ''}"><div class="info-line"><span><b>${esc(nombre)}</b></span>${boton('ctx-quita-comp', c.quitado ? 'Volver a poner' : 'Quitar', 'text-link', { i, j })}</div>
          ${c.quitado ? '' : input(i, 'comp.' + j, 'Cantidad por cada combo', c.cantidad, 'inputmode="decimal"')}</div>`;
      }).join('');
      return `<p class="inv-nota"><b>Receta nueva</b> (de qué materiales está hecho el combo y cuánto lleva cada uno). Al confirmar, reemplaza la receta que tenga.</p>${filas}`;
    }
    default: return '';
  }
}

function htmlLineaCtx(l, i, h, ctx) {
  const dud = l.confianza !== 'alta' || l.motivos.length;
  const prod = l.accion === 'crear_producto' ? '' : l.producto_id ? `<div class="info-line"><span><small class="inv-leido">Producto</small><b>${esc(l.nombre || ctx.nombreDe?.(l.producto_id) || 'Producto')}</b></span>${boton('ctx-cambia', 'Cambiar', 'text-link', { i })}</div>`
    : `<div class="inv-sin"><p class="inv-nota">Elija el producto${l.nombre ? ` («${esc(l.nombre)}»)` : ''}:</p>${l.candidatos.map(c => boton('ctx-elige', esc(c.nombre), 'inv-cand', { i, id: c.id })).join('')}${boton('ctx-busca', 'Buscar otro', 'secondary-btn', { i })}</div>`;
  const pick = h.picker && h.picker.i === i ? `<div class="inv-picker"><input class="field-control" type="search" autocomplete="off" placeholder="Buscar producto" data-iv-in="ctx-pq" data-i="${i}" data-k="cpq${i}" value="${esc(h.picker.q)}"><div data-slot="resultados">${htmlResultadosCtx(h.picker, 'ctx-elige', { i })}</div></div>` : '';
  return `<article class="card small-card inv-linea${dud ? ' inv-dudosa' : ''}${l.incluida ? '' : ' is-fuera'}" data-i="${i}" data-linea="${esc(l.linea_id)}">
    <div class="info-line"><span><small class="inv-leido">${esc(C.ACCIONES_CONTEXTO[l.accion] || 'Cambio')}</small></span><span class="inv-der">${pill(C.CONFIANZAS[l.confianza] || 'Revisar', l.confianza === 'alta' ? 'ok' : l.confianza === 'baja' ? 'warn' : '')}${boton('ctx-incluye', l.incluida ? 'Quitar' : 'Incluir', 'text-link', { i })}</span></div>
    ${l.incluida ? `${l.motivos.length ? `<ul class="inv-motivos">${l.motivos.map(m => `<li>${esc(C.motivoContextoTexto(m))}</li>`).join('')}</ul>` : ''}
      ${prod}${pick}${camposLinea(l, i, ctx)}
      ${dud ? boton('ctx-revisada', l.revisada ? `${ico('check', 'sm')} Revisada` : 'Ya la revisé', l.revisada ? 'secondary-btn is-ok' : 'secondary-btn', { i }, ` aria-pressed="${l.revisada}"`) : ''}` : '<p class="inv-nota">Esta línea no se aplicará.</p>'}
  </article>`;
}

export function htmlPendientesCtx(prop) {
  const p = C.pendientesDeContexto(prop);
  return p.length ? `<div class="notice warning" role="status"><b>Falta para confirmar:</b><ul class="inv-pend">${p.slice(0, 6).map(x => `<li>${esc(x)}</li>`).join('')}${p.length > 6 ? `<li>y ${p.length - 6} más</li>` : ''}</ul></div>` : '<div class="notice" role="status">Todo revisado. Al confirmar, la Caja aplicará solo las líneas que dejó.</div>';
}
export function htmlConfirmaPieCtx(prop, h) {
  const n = prop.lineas.filter(l => l.incluida).length, listo = C.pendientesDeContexto(prop).length === 0;
  return `${boton('rechaza-abre', 'Rechazar', 'secondary-btn')}${C.propuestaVacia(prop) ? '' : boton('ctx-confirma', `Confirmar ${plural(n, 'línea', 'líneas')}`, 'primary-btn', {}, (listo && !h.enviando ? '' : ' disabled') + ' data-slot="btn-confirma"')}`;
}
export function htmlPropuestaContexto(h, ctx = {}) {
  const prop = h.ctxProp;
  return `<div class="notice inv-banner"><b>Esto es una propuesta de la IA.</b> No se ha cambiado nada en la Caja. Corrija lo que haga falta, quite lo que no quiera y confirme.</div>
    ${prop.resumen ? `<p class="inv-nota">${esc(prop.resumen)}</p>` : ''}
    ${C.propuestaVacia(prop) ? '<div class="empty"><p>La IA no encontró nada que proponer.</p><small>Puede rechazar esta propuesta y escribir el contexto a mano.</small></div>' : `<div class="section-head"><h2>Líneas</h2><small>${prop.lineas.length}</small></div>${prop.lineas.map((l, i) => htmlLineaCtx(l, i, h, ctx)).join('')}
    <div data-slot="pend">${htmlPendientesCtx(prop)}</div>`}
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}
    ${h.rechazo ? `<div class="card small-card inv-rechazo">${campoTexto('motivo-rechazo', 'Motivo del rechazo', h.rechazo.motivo, 'maxlength="200" autocomplete="off" placeholder="Ej.: la IA entendió mal"')}<div class="btn-pair">${boton('rechaza-cierra', 'No rechazar')}${boton('rechaza-envia', 'Rechazar propuesta', 'secondary-btn', {}, h.enviando ? ' disabled' : '')}</div></div>` : ''}`;
}

// ============================================================ controlador
export function crearContexto({ E, usa, deps, ahora, nuevoId, avisa, recuerda, abreTrabajo, cargaTrabajos, cargaCtxConteo = () => {} }) {
  const sinRed = e => !e?.status;
  const nuevaHojaManual = (p) => ({ tipo: 'contexto', producto: { id: p.id, nombre: p.nombre }, cargando: true, texto: '', sinonimos: '', unidad_presentacion: '', como_descuenta: '', equivalencias: [], version: 0, error: null, enviando: false, requestId: null });
  const nuevaHojaIa = (productos = []) => ({ tipo: 'contexto-ia', texto: '', productos, busca: nuevaBusqueda(), fotos: [], requestId: null, fase: 'elegir', error: null });
  const hojaM = () => (E.hoja?.tipo === 'contexto' ? E.hoja : null);
  const hojaIa = () => (E.hoja?.tipo === 'contexto-ia' ? E.hoja : null);
  const hojaP = () => (E.hoja?.tipo === 'trabajo' && E.hoja.ctxProp ? E.hoja : null);
  const linea = i => hojaP()?.ctxProp?.lineas?.[Number(i)];
  const nombreDe = id => E.cat.get(id)?.nombre || null;
  const nuevoDe = ref => { const l = hojaP()?.ctxProp?.lineas.find(x => x.linea_id === ref && x.accion === 'crear_producto'); return l ? String(l.datos.nombre || '').trim() || 'Producto nuevo' : null; };
  const reiniciaIdIa = h => { h.requestId = null; for (const f of h.fotos) if (f.estado === 'subida') f.estado = 'lista'; };

  async function abreManual(id) {
    const p = E.cat.get(id); if (!p) return;
    const h = E.hoja = nuevaHojaManual(p);
    avisa();
    try {
      const r = await usa(C.cuerpo.contexto(id));
      if (E.hoja !== h) return;
      const c = r?.contexto;
      if (c) Object.assign(h, { texto: c.texto || '', sinonimos: (c.sinonimos || []).join(', '), unidad_presentacion: c.unidad_presentacion || '', como_descuenta: c.como_descuenta || '',
        equivalencias: (c.equivalencias || []).map(e => ({ nombre_alterno: e.nombre_alterno, factor: e.factor, unidad_alterna: e.unidad_alterna })), version: c.version || r.version || 0 });
      h.error = null;
    } catch (e) { if (E.hoja === h) h.error = sinRed(e) ? 'Sin conexión: no se pudo leer el contexto guardado. Puede escribir uno nuevo, pero reemplazaría al anterior; mejor espere a tener conexión.' : C.mensajeRechazo(e, 'No se pudo leer el contexto.'); }
    finally { if (E.hoja === h) h.cargando = false; }
  }

  const A = {
    'abre-contexto': async (_, { id }) => { await abreManual(id); },
    'ctx-campo': ({ valor }, { c }) => { const h = hojaM(); if (!h || !['texto', 'sinonimos', 'unidad_presentacion', 'como_descuenta'].includes(c)) return 'ninguno'; h[c] = String(valor); h.requestId = null; return 'derivados'; },
    'ctx-eq': ({ valor }, { i, c }) => { const h = hojaM(), e = h?.equivalencias[Number(i)]; if (e && ['nombre_alterno', 'factor', 'unidad_alterna'].includes(c)) { e[c] = String(valor); h.requestId = null; } return 'ninguno'; },
    'ctx-agrega-eq': async () => { const h = hojaM(); if (h && h.equivalencias.length < C.MAX_EQUIVALENCIAS) { h.equivalencias.push({ nombre_alterno: '', factor: '', unidad_alterna: '' }); h.requestId = null; } },
    'ctx-quita-eq': async (_, { i }) => { const h = hojaM(); if (h) { h.equivalencias.splice(Number(i), 1); h.requestId = null; } },
    'ctx-guarda': async () => {
      const h = hojaM(); if (!h || h.enviando || h.cargando) return;
      const v = C.validaContextoManual({ texto: h.texto, sinonimos: h.sinonimos, unidad_presentacion: h.unidad_presentacion, como_descuenta: h.como_descuenta, equivalencias: h.equivalencias });
      if (!v.ok) { h.error = v.error; return; }
      if (deps.enLinea?.() === false) { h.error = 'Sin conexión: guardar el contexto necesita internet. Vuelva a tocar «Guardar en la Caja» cuando tenga.'; return; }
      h.enviando = true; h.error = null; avisa();
      h.requestId ||= nuevoId();
      const d = v.datos;
      try {
        const r = await usa(C.cuerpo.contextoGuarda({ requestId: h.requestId, productoId: h.producto.id, texto: d.texto, sinonimos: d.sinonimos, unidadPresentacion: d.unidad_presentacion, comoDescuenta: d.como_descuenta, equivalencias: d.equivalencias }));
        if (r?.ok !== true || !r.id) throw Object.assign(new Error(C.SIN_CERTEZA), { status: 0 });
        E.seguimiento.add(r.id); cargaCtxConteo(h.producto.id);
        E.hoja = null; E.mensaje = 'Contexto enviado a la Caja. Ella lo guarda y queda el historial de cambios.';
        await cargaTrabajos();
      } catch (e) { h.error = C.rechazoDefinitivo(e) || e?.status ? C.mensajeRechazo(e, 'No se pudo guardar el contexto.') : 'No hay conexión o no se pudo confirmar si llegó. Vuelva a tocar «Guardar en la Caja»: no se duplica.'; }
      finally { h.enviando = false; }
    },
    // --- describir con IA ---
    'ctx-abre-ia': async (_, { id }) => { const p = id ? E.cat.get(id) : null; E.hoja = nuevaHojaIa(p ? [{ id: p.id, nombre: p.nombre }] : []); },
    'ctx-ia-campo': ({ valor }) => { const h = hojaIa(); if (h) { h.texto = String(valor).slice(0, C.MAX_TEXTO_IA); reiniciaIdIa(h); } return 'derivados'; },
    'ctx-ia-pq': async ({ valor }) => { const h = hojaIa(); if (!h) return 'ninguno'; h.busca.q = valor; h.busca.lista = valor.trim() ? C.filtraLocal([...E.cat.values()], { q: valor }).slice(0, 8) : []; h.busca.cargando = !!valor.trim(); return 'resultados'; },
    'ctx-ia-pq-remoto': async () => {
      const h = hojaIa(); if (!h) return 'ninguno';
      const q = h.busca.q.trim();
      if (q) { try { const r = await usa(C.cuerpo.existencias({ q, soloBajos: false, orden: 'nombre', pagina: 0 })); if (h.busca.q.trim() === q && r?.ok === true) { recuerda(r.productos || []); h.busca.lista = (r.productos || []).slice(0, 8); } } catch { /* nada */ } }
      h.busca.cargando = false; return 'resultados';
    },
    'ctx-elige-prod-ia': async (_, { id }) => { const h = hojaIa(), p = E.cat.get(id); if (h && p && h.productos.length < 10 && !h.productos.some(x => x.id === id)) { h.productos.push({ id: p.id, nombre: p.nombre }); h.busca = nuevaBusqueda(); reiniciaIdIa(h); } },
    'ctx-quita-prod-ia': async (_, { i }) => { const h = hojaIa(); if (h) { h.productos.splice(Number(i), 1); reiniciaIdIa(h); } },
    'ctx-envia-ia': async () => {
      const h = hojaIa(); if (!h || ['preparando', 'subiendo', 'creando'].includes(h.fase)) return;
      const ia = iaDisponible(E.puente);
      if (!ia.ok) { h.error = ia.motivo; return; }
      const texto = h.texto.trim();
      if (!texto) { h.error = 'Escriba qué quiere que la Caja sepa.'; return; }
      if (texto.length > C.MAX_TEXTO_IA) { h.error = `El texto es muy largo (máximo ${C.MAX_TEXTO_IA} letras).`; return; }
      if (C.pareceClave(texto)) { h.error = C.AVISO_CLAVE; return; }
      if (deps.enLinea?.() === false) { h.error = 'Sin conexión: la IA necesita internet para enviarse. Puede escribir el contexto a mano.'; return; }
      if (h.fotos.length && !deps.subeFoto) { h.error = 'Las fotos no están disponibles en este origen.'; return; }
      h.error = null; avisa();
      h.requestId ||= nuevoId();
      try {
        if (h.fotos.length) {
          h.fase = 'subiendo'; avisa();
          for (const f of h.fotos) {
            if (f.estado === 'subida') continue;
            f.estado = 'subiendo'; avisa();
            try { await deps.subeFoto({ requestId: h.requestId, sha: f.sha, blob: f.blob, nombre: `foto-${h.fotos.indexOf(f) + 1}.jpg` }); f.estado = 'subida'; } catch (e) { f.estado = 'error'; throw e; }
          }
        }
        h.fase = 'creando'; avisa();
        const r = await usa(C.cuerpo.trabajoContexto({ requestId: h.requestId, texto, fotos: h.fotos.map(f => f.sha), productoIds: h.productos.map(p => p.id), proveedorId: null }));
        if (r?.ok !== true || !r.id) throw Object.assign(new Error(C.SIN_CERTEZA), { status: 0 });
        for (const f of h.fotos) if (f.url && deps.revoca) deps.revoca(f.url);
        E.seguimiento.add(r.id);
        await abreTrabajo(r.id);
        await cargaTrabajos();
      } catch (e) {
        h.fase = 'elegir';
        h.error = C.rechazoDefinitivo(e) || e?.status ? C.mensajeRechazo(e, 'No se pudo enviar a la IA.') : sinRed(e) ? 'No hay conexión o no se pudo confirmar si llegó. Vuelva a tocar «Reintentar»: no se duplica.' : C.mensajeRechazo(e);
      }
    },
    // --- propuesta de la IA ---
    'ctx-campo-ia': ({ valor }, { i, c }) => {
      const l = linea(i); if (!l) return 'ninguno';
      const d = l.datos;
      if (c.startsWith('cambios.')) { const k = c.slice(8); if (Object.hasOwn(d.cambios || {}, k)) d.cambios[k] = typeof d.cambios[k] === 'boolean' ? valor === true : String(valor); }
      else if (c.startsWith('comp.')) { const comp = d.componentes?.[Number(c.slice(5))]; if (comp) comp.cantidad = String(valor); }
      else if (Object.hasOwn(d, c) && c !== 'cambios' && c !== 'componentes') d[c] = typeof d[c] === 'boolean' ? valor === true : String(valor);
      return 'derivados';
    },
    'ctx-incluye': async (_, { i }) => { const l = linea(i); if (l) l.incluida = !l.incluida; },
    'ctx-revisada': async (_, { i }) => { const l = linea(i); if (l) l.revisada = !l.revisada; },
    'ctx-quita-cambio': async (_, { i, k }) => { const l = linea(i); if (l?.datos.cambios) delete l.datos.cambios[k]; },
    'ctx-quita-comp': async (_, { i, j }) => { const c = linea(i)?.datos.componentes?.[Number(j)]; if (c) c.quitado = !c.quitado; },
    'ctx-cambia': async (_, { i }) => { const h = hojaP(), l = linea(i); if (!l) return; l.producto_id = null; l.revisada = false; h.picker = { i: Number(i), ...nuevaBusqueda() }; },
    'ctx-busca': async (_, { i }) => { const h = hojaP(); if (h) h.picker = { i: Number(i), ...nuevaBusqueda() }; },
    'ctx-pq': async ({ valor }) => { const h = hojaP(); if (!h?.picker) return 'ninguno'; h.picker.q = valor; h.picker.lista = valor.trim() ? C.filtraLocal([...E.cat.values()], { q: valor }).slice(0, 8) : []; h.picker.cargando = !!valor.trim(); return 'resultados'; },
    'ctx-pq-remoto': async () => {
      const h = hojaP(); if (!h?.picker) return 'ninguno';
      const q = h.picker.q.trim();
      if (q) { try { const r = await usa(C.cuerpo.existencias({ q, soloBajos: false, orden: 'nombre', pagina: 0 })); if (h.picker?.q.trim() === q && r?.ok === true) { recuerda(r.productos || []); h.picker.lista = (r.productos || []).slice(0, 8); } } catch { /* nada */ } }
      if (h.picker) h.picker.cargando = false; return 'resultados';
    },
    'ctx-elige': async (_, { i, id }) => {
      const h = hojaP(), l = linea(i), p = E.cat.get(id) || l?.candidatos.find(c => c.id === id);
      if (!l || !p) return;
      l.producto_id = id; l.nombre = p.nombre; l.motivos = l.motivos.filter(m => !['producto_ambiguo', 'sin_producto'].includes(m)); l.revisada = true; h.picker = null;
    },
    'ctx-confirma': async () => {
      const h = hojaP(); if (!h || h.enviando) return;
      const pend = C.pendientesDeContexto(h.ctxProp);
      if (pend.length) { h.error = pend[0]; return; }
      h.enviando = true; h.error = null; avisa();
      try {
        const r = await usa(C.cuerpo.confirmaContexto({ id: h.ctxProp.id, version: h.ctxProp.version, lineas: C.lineasConfirmaContexto(h.ctxProp) }));
        if (r?.ok !== true) throw new Error(C.SIN_CERTEZA);
        E.mensaje = 'Confirmado. Se envió a la Caja y ella lo aplica.'; E.seguimiento.add(h.ctxProp.id);
        h.ctxProp = null; await abreTrabajo(h.id, { silencioso: true }); await cargaTrabajos();
      } catch (e) {
        if (e?.status === 409 && /propuesta cambi/i.test(e.message)) { h.ctxProp = null; await abreTrabajo(h.id, { silencioso: true }); h.error = e.message; }
        else h.error = sinRed(e) ? 'No se pudo confirmar si llegó. No cierre: vuelva a tocar Confirmar; no se duplica.' : C.mensajeRechazo(e, 'No se pudo confirmar. No se cambió nada.');
      } finally { h.enviando = false; }
    },
  };

  // Valores que se actualizan en sitio mientras se escribe en la propuesta.
  const derivados = () => {
    const h = hojaP(); if (!h) return null;
    const prop = h.ctxProp;
    return { suma: '', subs: [], pend: htmlPendientesCtx(prop), difiere: false, confirma: { disabled: C.pendientesDeContexto(prop).length > 0 || h.enviando, texto: `Confirmar ${plural(prop.lineas.filter(l => l.incluida).length, 'línea', 'líneas')}` } };
  };
  // Lo que cambia mientras se escribe (contador de letras y botón «Enviar») se actualiza en sitio, sin repintar la hoja.
  const derivadosHoja = () => {
    const m = hojaM(), ia = hojaIa();
    if (m) return { cuenta: `${m.texto.length} de ${C.MAX_CONTEXTO}` };
    if (ia) return { cuenta: textoCuentaIa(ia), envia: { disabled: !iaDisponible(E.puente).ok || ['preparando', 'subiendo', 'creando'].includes(ia.fase) || !ia.texto.trim() } };
    return null;
  };
  const ctxHtml = () => ({ puente: E.puente, nombreDe, nuevoDe });
  return { A, derivados, derivadosHoja, ctxHtml, abreManual };
}
