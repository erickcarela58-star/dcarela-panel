// Conteo de inventario desde el teléfono, resumen de «ventas sin descontar» y su controlador.
// La PWA CUENTA y MUESTRA; el restablecimiento (los ajustes) se aplica SOLO en la Caja, con vista previa y confirmación del dueño.
// Aquí nada escribe existencias: cada captura viaja como trabajo (`conteo_captura`) y la Caja la guarda en su sesión de conteo.
// HTML puro (probable sin DOM) + `crearConteo` (controlador que `inventario.js` suma a sus acciones data-iv). Sin claves, sin datos reales.
import * as C from './inventario-core.js?v=36.05';
import { crearColaConteo, crearVistaConteo, sesionesConCola } from './inventario-cola.js?v=36.05';
import { esc, ico, boton, plural, esqueleto, marcoHoja, campoTexto, pill, barra } from './inventario-ui.js?v=36.05';

const FILTROS = [['pendientes', 'Por contar'], ['contados', 'Contados'], ['todos', 'Todos']];
const PASO_LISTA = 60;
const TECLAS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', 'coma', '0', 'borrar'];
const nuevaBusqueda = () => ({ q: '', lista: [], cargando: false });

export const estadoInicial = () => ({
  lista: [], listaCargando: false, listaError: null, copia: null, copiaRecibidaAt: 0, pedidas: [], avisos: [],
  reporte: null, reporteEdad: null, reporteVencido: false, reporteCargando: false, reporteError: null, reportePidiendo: false, reporteAt: 0, reporteCargado: false,
  seguimiento: new Map(), cargado: false, ctxProd: new Map(),
});

// ============================================================ filas de un conteo (lo del servidor + lo contado desde este teléfono)

const pendiente = f => f.estado === 'pendiente' || f.estado === 'recontar';
const mismaCantidad = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && C.cmp(a, b) === 0;
// `ctx.vistaDe(id)` = lo contado aquí y aún no reflejado en la copia de la Caja; `ctx.prodDe(id)` = el producto conocido.
export function filasConteo(h, ctx) {
  const vista = ctx.vistaDe ? ctx.vistaDe(h.id) : {};
  return h.lineas.map(l => {
    const p = ctx.prodDe?.(l.producto_id) || null, v = vista[l.producto_id];
    // Un lote aplicado solo en parte y ya reflejado en la copia: se cree a la Caja (lo rechazado vuelve a «por contar»), no a lo local.
    const local = v && !v.fallo && !v.visto ? v : null;
    // La copia ya se leyó y no coincide con lo que se mandó: o volvió a «por contar», o sigue «contado» con la cantidad de ANTES (se rechazó la corrección).
    const correccionRechazada = !!(v && v.parcial && v.visto) && !pendiente(l) && !mismaCantidad(l.contado, v.cantidad);
    const rechazadaCaja = !!(v && v.parcial && v.visto) && (pendiente(l) || correccionRechazada);
    const contado = local ? local.cantidad : l.contado;
    const estado = local ? 'contado' : l.estado;
    const esperado = l.esperado ?? null;
    const diferencia = local ? C.diferenciaConteo(contado, esperado) : (l.diferencia ?? null);
    const valor = local ? C.valorDiferencia({ diferencia }, p?.costo_centavos) : C.valorDiferencia({ ...l, diferencia }, p?.costo_centavos);
    return { producto_id: l.producto_id, nombre: p?.nombre || 'Producto sin nombre en la copia', conocido: !!p, categoria: p?.categoria || '', codigo: p?.codigo_barras || '', estado, contado, esperado, diferencia, valor,
      enCamino: !!local && local.aplicado_ms == null, falloLocal: v?.fallo || null, rechazadaCaja, correccionRechazada, enviado: v?.cantidad ?? null, costo: p?.costo_centavos, stock: p?.stock, minimo: p?.minimo };
  });
}
const cmpNombre = (a, b) => C.sinTildes(a.nombre).localeCompare(C.sinTildes(b.nombre));
export function ordenaFilas(filas) { return [...filas].sort((a, b) => (pendiente(b) - pendiente(a)) || cmpNombre(a, b)); }
export function visiblesConteo(h, filas) {
  const q = String(h.q || '').trim();
  let lst = filas;
  if (q) lst = lst.filter(f => C.coincide({ nombre: f.nombre, codigo_barras: f.codigo, categoria: f.categoria }, q));
  else if (h.filtro === 'pendientes') lst = lst.filter(pendiente);
  else if (h.filtro === 'contados') lst = lst.filter(f => !pendiente(f));
  return ordenaFilas(lst);
}
export function progresoLocal(c, filas) {
  if (!filas.length) return C.progresoDe(c);
  const total = filas.length, contados = filas.filter(f => !pendiente(f)).length;
  return { contados, total, pct: total ? Math.round((contados / total) * 100) : 0 };
}
// El producto que sigue después de `actualId` en el orden de «por contar»; si no hay más abajo, el primero que quede.
export function siguientePendiente(filas, actualId) {
  const lst = ordenaFilas(filas).filter(pendiente).filter(f => f.producto_id !== actualId);
  return lst.length ? lst[0].producto_id : null;
}

// ============================================================ pantalla «Conteo»

const fechaHace = (iso, ahora) => { const t = Date.parse(iso); return Number.isFinite(t) ? C.haceCuanto(Math.max(0, Math.round((ahora - t) / 1000))) : ''; };

export function htmlTarjetaReporte(S, ahora = Date.now()) {
  let cuerpo;
  const dias = C.DIAS_REPORTE.map(([d, t]) => boton('rep-pide', t, 'secondary-btn', { dias: d }, S.reportePidiendo ? ' disabled' : '')).join('');
  if (S.reporteCargando && !S.reporte) cuerpo = esqueleto('Cargando el reporte');
  else if (S.reporteError && !S.reporte) cuerpo = `<div class="notice warning" role="alert">${esc(S.reporteError)} ${boton('rep-recarga', 'Reintentar', 'text-link')}</div>`;
  else if (!S.reporte) cuerpo = `<p class="inv-nota">Todavía no hay un reporte. Pídalo y la Caja revisa sus ventas y le dice cuáles no bajaron del inventario.</p><div class="inv-dias" role="group" aria-label="Revisar las ventas de los últimos">${dias}</div>`;
  else {
    const r = S.reporte, s = r.resumen, afectadas = s.ventas_afectadas;
    const top = (r.top || []).slice(0, 3).map(t => `<div class="info-line"><span>${esc(t.nombre)}${t.incierta ? ' <small>(cantidad incierta)</small>' : ''}</span><strong class="num">${esc(C.verCantidad(t.unidades_no_descontadas))}</strong></div>`).join('');
    cuerpo = `${S.reporteVencido ? `<div class="notice warning" role="status">Este reporte es de ${esc(fechaHace(r.generada_en, ahora))}. Pida uno nuevo para ver el estado de hoy.</div>` : ''}
      <div class="inv-stats">
        <div class="${afectadas ? 'is-warn' : ''}"><strong class="num">${afectadas}</strong><small>de ${esc(C.verCantidad(String(s.ventas_revisadas)))} ventas</small></div>
        <div><strong class="num">${esc(C.verCantidad(s.unidades_no_descontadas))}</strong><small>unidades</small></div>
        <div><strong class="num">${esc(C.pesos(s.valor_costo_centavos))}</strong><small>al costo</small></div></div>
      <p class="inv-nota">Del ${esc(r.desde)} al ${esc(r.hasta)}. ${afectadas ? `Son ventas que quedaron registradas pero <b>no bajaron</b> del inventario${s.ventas_inciertas ? `; en ${plural(s.ventas_inciertas, 'venta', 'ventas')} la Caja no está segura de la cantidad` : ''}.` : 'Todas las ventas revisadas descontaron su inventario.'} Es solo una lectura: no cambia nada. Para corregirlo, cuente y restablezca en la Caja.</p>
      ${top ? `<div class="card small-card inv-top">${top}</div>` : ''}
      ${S.reporteError ? `<div class="notice warning" role="alert">${esc(S.reporteError)}</div>` : ''}
      <div class="btn-pair">${boton('rep-abre', 'Ver detalle')}${boton('rep-pide', 'Pedir uno nuevo', 'secondary-btn', { dias: 30 }, S.reportePidiendo ? ' disabled' : '')}</div>`;
  }
  return `<section class="card inv-reporte" aria-label="Ventas sin descontar"><div class="section-head"><h2>Ventas sin descontar</h2>${S.reporte && S.reporteVencido ? pill('Viejo', 'warn') : S.reporte && S.reporte.resumen.ventas_afectadas ? pill('Revisar', 'warn') : S.reporte ? pill('Al día', 'ok') : ''}</div>
    ${cuerpo}${S.reportePidiendo ? '<p class="inv-progreso" role="status"><span class="inv-spin" aria-hidden="true"></span>La Caja está revisando sus ventas. Puede seguir usando la app.</p>' : ''}</section>`;
}

function filaSesion(c, ahora) {
  const st = C.estadoConteo(c.estado), pr = C.progresoDe(c);
  const oculto = C.conteoOculto(c);
  const dif = !oculto && c.con_diferencia ? ` · ${plural(c.con_diferencia, 'con diferencia', 'con diferencia')}` : '';
  return `<button class="inv-trab inv-sesion" type="button" data-iv="cnt-abre" data-id="${esc(c.id)}">
    <span class="inv-row-main"><b>${esc(c.nombre)}</b><small>Conteo n.º ${esc(c.folio)}${c.ciego ? ' · a ciegas' : ''} · ${esc(fechaHace(c.actualizado_en, ahora))}</small>
      ${barra(pr.pct, `Avance de ${c.nombre}`)}<small>${pr.contados} de ${pr.total} contados${esc(dif)}${c.revertida ? ' · revertido' : ''}</small></span>
    <span class="inv-pill" data-tono="${st.tono}">${esc(st.texto)}</span></button>`;
}
function filaPedida(p, ahora) {
  return `<article class="card small-card inv-pedida${p.estado === 'fallo' ? ' is-rechazada' : ''}"><div class="info-line"><span><b>${esc(p.nombre)}</b></span>${p.estado === 'fallo' ? pill('No se creó', 'neg') : pill('Esperando a la Caja', 'warn')}</div>
    <p class="inv-nota">${p.estado === 'fallo' ? esc(p.error || 'La Caja no pudo crear el conteo.') : 'El pedido ya está en la Caja. Cuando ella cree el conteo, aparecerá aquí.'}</p>
    ${p.estado === 'fallo' ? boton('cnt-quita-pedida', 'Quitar este aviso', 'text-link', { id: p.id }) : ''}<small class="inv-hace">${esc(fechaHace(p.pedido_en, ahora))}</small></article>`;
}

export function htmlPantallaConteo(E, ctx = {}) {
  const S = E.conteo, ahora = ctx.ahora ?? Date.now();
  if (!S) return '';
  const caja = E.puente;
  const avisoCaja = caja?.conteo_disponible === false ? '<div class="notice warning" role="status">La Caja todavía no sabe contar desde el teléfono. Actualice la Caja a la versión nueva; mientras tanto lo contado queda guardado aquí.</div>'
    : caja && caja.en_linea === false ? '<div class="notice warning" role="status">La Caja no está en línea ahora. Puede contar: queda guardado en este teléfono y se envía solo cuando vuelva.</div>' : '';
  const avisos = S.avisos.map(a => `<div class="notice warning" role="alert" data-aviso="${esc(a.id)}">${esc(a.texto)} ${boton('cnt-quita-aviso', 'Entendido', 'text-link', { id: a.id })}</div>`).join('');
  let lista;
  if (S.listaCargando && !S.lista.length && !S.pedidas.length) lista = esqueleto('Cargando conteos');
  else if (S.listaError && !S.lista.length && !S.pedidas.length) lista = `<div class="notice warning" role="alert">${esc(S.listaError)} ${boton('cnt-recarga', 'Reintentar', 'text-link')}</div>`;
  else if (!S.lista.length && !S.pedidas.length) lista = '<div class="empty"><p>Todavía no hay conteos.</p><small>Un conteo sirve para dejar el inventario en lo que de verdad hay: cuente, compare y la Caja ajusta con su confirmación.</small></div>';
  else {
    const vieja = S.copia && S.copia.vencida ? `<div class="notice warning" role="status">Los conteos son de ${esc(fechaHace(S.copia.generada_en, ahora))}: la Caja no los ha actualizado.</div>` : '';
    lista = `${vieja}${S.pedidas.map(p => filaPedida(p, ahora)).join('')}${S.lista.length ? `<div class="card inv-trabajos">${S.lista.map(c => filaSesion(c, ahora)).join('')}</div>` : ''}${S.listaError ? `<div class="notice warning" role="alert">${esc(S.listaError)}</div>` : ''}`;
  }
  return `<div class="notice inv-banner">Aquí cuenta lo que hay y ve las diferencias. <b>El restablecimiento se aplica en la Caja</b>, con su vista previa y su confirmación: desde el teléfono nunca se cambia una existencia.</div>
    ${avisoCaja}${avisos}${htmlTarjetaReporte(S, ahora)}
    <div class="section-head"><h2>Conteos</h2>${boton('cnt-nuevo', `${ico('plus', 'sm')} Nuevo conteo`, 'secondary-btn')}</div>
    <div data-slot="cnt-sesiones">${lista}</div>`;
}

// ============================================================ hoja: nuevo conteo

export function categoriasConocidas(cat) {
  const m = new Map();
  for (const p of cat.values()) { const c = String(p.categoria || '').trim(); if (c) m.set(C.sinTildes(c), c); }
  return [...m.values()].sort((a, b) => C.sinTildes(a).localeCompare(C.sinTildes(b)));
}
export function validaNuevoConteo(h) {
  const nombre = String(h.nombre || '').trim();
  if (!nombre || nombre.length > 60) return { ok: false, error: 'Póngale un nombre al conteo (hasta 60 letras), por ejemplo «Conteo de diciembre».' };
  if (C.pareceClave(nombre)) return { ok: false, error: C.AVISO_CLAVE };
  if (h.alcance === 'categoria') {
    const cats = [...new Set(h.categorias.map(x => String(x).trim()).filter(Boolean))];
    if (!cats.length) return { ok: false, error: 'Elija al menos una categoría.' };
    if (cats.length > 20) return { ok: false, error: 'Máximo 20 categorías.' };
    if (cats.some(c => c.length > 60)) return { ok: false, error: 'Una categoría es muy larga.' };
    return { ok: true, nombre, alcance: 'categoria', categorias: cats, productoIds: [] };
  }
  if (h.alcance === 'lista') {
    if (!h.productos.length) return { ok: false, error: 'Agregue al menos un producto a la lista.' };
    if (h.productos.length > 500) return { ok: false, error: 'Máximo 500 productos en una lista. Para más, use una categoría o todo el inventario.' };
    return { ok: true, nombre, alcance: 'lista', categorias: [], productoIds: h.productos.map(p => p.id) };
  }
  return { ok: true, nombre, alcance: 'todo', categorias: [], productoIds: [] };
}
export function htmlHojaConteoNuevo(h, ctx = {}) {
  const cats = ctx.categorias || [];
  const alcance = `<div class="sheet-tabs inv-modos" role="group" aria-label="Qué se va a contar">${C.ALCANCES.map(([k, n]) => `<button type="button" class="${h.alcance === k ? 'active' : ''}" data-iv="cnt-alcance" data-a="${k}" aria-pressed="${h.alcance === k}">${n}</button>`).join('')}</div>`;
  let detalle = '';
  if (h.alcance === 'todo') detalle = '<p class="inv-nota">Se cuentan todos los productos que llevan inventario. Los servicios y combos no tienen existencias propias.</p>';
  if (h.alcance === 'categoria') detalle = `<p class="inv-nota">Toque las categorías que va a contar.</p><div class="search-chips inv-cats" role="group" aria-label="Categorías">${cats.length ? cats.map(c => `<button type="button" class="chip ${h.categorias.includes(c) ? 'is-active' : ''}" data-iv="cnt-cat" data-c="${esc(c)}" aria-pressed="${h.categorias.includes(c)}">${esc(c)}</button>`).join('') : '<small class="inv-nota">Todavía no se conocen las categorías: abra primero «Existencias».</small>'}</div>`;
  if (h.alcance === 'lista') detalle = `<label class="field-label" for="iv-cnt-pq">Agregar producto</label>
    <input class="field-control" id="iv-cnt-pq" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Nombre, código o categoría" data-iv-in="cnt-pq" data-k="cnt-pq" value="${esc(h.busca.q)}">
    <div data-slot="resultados">${htmlResultadosConteo(h.busca)}</div>
    <div class="inv-chips-prod" aria-label="Productos de la lista">${h.productos.map((p, i) => `<span class="inv-chip-prod">${esc(p.nombre)}${boton('cnt-quita-prod', ico('x', 'sm') + '<span class="sr-only">Quitar</span>', 'round-button', { i }, ` aria-label="Quitar ${esc(p.nombre)}"`)}</span>`).join('')}</div>
    <p class="inv-nota">${plural(h.productos.length, 'producto', 'productos')} en la lista.</p>`;
  const cuerpo = `<p class="sheet-sub">La Caja crea la sesión de conteo y la sube; usted cuenta desde aquí o desde la Caja.</p>
    ${campoTexto('nombre', 'Nombre del conteo', h.nombre, 'maxlength="60" autocomplete="off"', 'cnt-nombre')}
    <p class="field-label" id="iv-alcance-t">¿Qué se va a contar?</p>${alcance}${detalle}
    <label class="inv-check"><input type="checkbox" data-iv-in="cnt-ciego" data-k="cnt-ciego" ${h.ciego ? 'checked' : ''}><span><b>Contar a ciegas</b><small>No muestra cuánto debería haber, para no influir en lo que cuenta. Las diferencias se ven al terminar.</small></span></label>
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}`;
  return marcoHoja('Nuevo conteo', cuerpo, `${boton('cierra-hoja', 'Cancelar')}${boton('cnt-crea', h.enviando ? 'Enviando…' : 'Pedir a la Caja', 'primary-btn', {}, h.enviando ? ' disabled' : '')}`);
}
export function htmlResultadosConteo(res) {
  if (res.cargando && !res.lista.length) return '<p class="inv-nota">Buscando…</p>';
  if (!res.lista.length) return res.q ? '<p class="inv-nota">Nada coincide. Pruebe con otra palabra o el código.</p>' : '';
  return `<div class="inv-res">${res.lista.slice(0, 8).map(p => `<button type="button" class="inv-res-fila" data-iv="cnt-elige" data-id="${esc(p.id)}"><span><b>${esc(p.nombre)}</b><small>${esc([p.categoria, p.codigo_barras].filter(Boolean).join(' · '))}</small></span></button>`).join('')}</div>`;
}

// ============================================================ hoja: contar (lista, tarjeta con teclado, terminar, diferencias)

export function htmlTecladoNumerico({ granel = false } = {}) {
  return `<div class="inv-teclado" role="group" aria-label="Teclado numérico">${TECLAS.map(t => {
    if (t === 'coma') return granel ? '<button type="button" class="inv-tecla" data-iv="cnt-tecla" data-t="." aria-label="Punto decimal">.</button>' : '<span class="inv-tecla is-vacia" aria-hidden="true"></span>';
    if (t === 'borrar') return `<button type="button" class="inv-tecla is-aux" data-iv="cnt-tecla" data-t="borrar" aria-label="Borrar el último número">${ico('x', 'sm')}<span class="sr-only">Borrar</span></button>`;
    return `<button type="button" class="inv-tecla" data-iv="cnt-tecla" data-t="${t}">${t}</button>`;
  }).join('')}</div>`;
}
const textoCant = v => (v === null || v === undefined ? '—' : C.verCantidad(v));

export function htmlPantallaTarjeta(h, ctx) {
  const f = ctx.filaActiva;
  if (!f) return '';
  const c = ctx.ctxProducto, eqs = c?.contexto?.equivalencias || [];
  const eq = h.equiv != null ? eqs[h.equiv] : null;
  const granel = ctx.granel;
  const nombreUnidad = c?.contexto?.unidad_presentacion || '';
  const v = C.leeConteo(h.teclado, { granel: true });
  const conv = eq && v.ok ? C.convierteEquivalencia(v.cantidad, eq) : null;
  const total = v.ok ? C.aplicaModo(f.contado, conv?.ok ? conv.cantidad : eq ? '0' : v.cantidad, h.modo) : null;
  return `<output class="inv-pantalla" aria-live="polite" aria-atomic="true"><span class="inv-pantalla-num num">${esc(h.teclado === '' ? '0' : h.teclado)}</span>${eq ? `<small>${esc(eq.nombre_alterno)}</small>` : nombreUnidad ? `<small>${esc(nombreUnidad)}</small>` : ''}</output>
    <p class="inv-previa" aria-live="polite">${conv && conv.ok ? `= ${esc(C.verCantidad(conv.cantidad))} ${esc(eq.unidad_alterna)}` : conv ? esc(conv.error) : '&nbsp;'}${total !== null && (conv ? conv.ok : true) && h.teclado !== '' && h.modo === 'suma' ? ` · queda en ${esc(C.verCantidad(total))}` : ''}</p>`;
}

export function htmlTarjetaConteo(h, ctx) {
  const f = ctx.filaActiva;
  if (!f) return '<div class="empty"><p>Elija un producto de la lista.</p></div>';
  const c = ctx.ctxProducto, ctxt = c?.contexto, eqs = ctxt?.equivalencias || [];
  const oculto = C.conteoOculto(h.c);
  const unidades = eqs.length ? `<div class="search-chips inv-unidades" role="group" aria-label="Contar en">${boton('cnt-unidad', 'Unidades', `chip ${h.equiv == null ? 'is-active' : ''}`, { i: '' }, ` aria-pressed="${h.equiv == null}"`)}${eqs.map((e, i) => boton('cnt-unidad', `${esc(e.nombre_alterno)} <small>× ${esc(C.verCantidad(e.factor))}</small>`, `chip ${h.equiv === i ? 'is-active' : ''}`, { i }, ` aria-pressed="${h.equiv === i}"`)).join('')}</div>` : '';
  const yaContado = f.contado !== null && f.contado !== undefined && !pendiente(f);
  const esp = oculto ? '<p class="inv-nota">Conteo a ciegas: no se muestra cuánto debería haber.</p>' : f.esperado !== null ? `<p class="inv-nota">La Caja tiene <b>${esc(C.verCantidad(f.esperado))}</b>.</p>` : '';
  return `<article class="card inv-tarjeta" aria-label="${esc(f.nombre)}">
    <div class="info-line"><span><b class="inv-tarjeta-nombre">${esc(f.nombre)}</b>${f.categoria || f.codigo ? `<small class="inv-hay">${esc([f.categoria, f.codigo].filter(Boolean).join(' · '))}</small>` : ''}</span>${f.estado === 'recontar' || f.correccionRechazada ? pill('Recontar', 'warn') : f.enCamino ? pill('En camino', 'warn') : yaContado ? pill('Contado', 'ok') : pill('Por contar')}</div>
    ${ctxt?.texto ? `<p class="inv-contexto">${esc(ctxt.texto)}</p>${ctxt.sinonimos?.length ? `<p class="inv-nota">También: ${esc(ctxt.sinonimos.join(', '))}</p>` : ''}` : ''}
    ${esp}${yaContado ? `<p class="inv-nota">Ya contado: <b>${esc(C.verCantidad(f.contado))}</b>. Puede cambiar el total o sumar lo que falte.</p>` : ''}${f.correccionRechazada ? `<p class="inv-nota is-warn">Su corrección a ${esc(C.verCantidad(f.enviado))} no se aplicó en la Caja. Cuéntelo de nuevo.</p>` : ''}
    ${unidades}
    <div data-slot="cnt-pantalla">${htmlPantallaTarjeta(h, ctx)}</div>
    ${htmlTecladoNumerico({ granel: ctx.granel })}
    <div class="inv-modo-fila"><div class="sheet-tabs inv-modos" role="group" aria-label="Cómo se cuenta">${[['fija', 'Total contado'], ['suma', 'Sumar al conteo']].map(([k, n]) => `<button type="button" class="${h.modo === k ? 'active' : ''}" data-iv="cnt-modo" data-m="${k}" aria-pressed="${h.modo === k}">${n}</button>`).join('')}</div>
      ${boton('cnt-granel', 'Con decimales', `chip ${ctx.granel ? 'is-active' : ''}`, {}, ` aria-pressed="${ctx.granel}"${ctx.granelForzado ? ' disabled' : ''}`)}</div>
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}
    ${boton('cnt-cero', 'No hay ninguno (0)', 'secondary-btn full')}</article>`;
}

function filaLista(f, oculto) {
  const estado = f.rechazadaCaja ? pill('Recontar: la Caja no lo aplicó', 'warn') : f.estado === 'recontar' ? pill('Recontar', 'warn') : f.falloLocal ? pill('No se envió', 'neg') : f.enCamino ? pill('En camino', 'warn') : pendiente(f) ? '' : pill('Contado', 'ok');
  return `<button class="inv-row inv-cuenta" type="button" data-iv="cnt-abre-prod" data-id="${esc(f.producto_id)}" data-estado="${pendiente(f) || f.rechazadaCaja ? 'bajo' : 'ok'}" aria-label="${esc(f.nombre)}${pendiente(f) ? ', por contar' : ', contado ' + esc(C.verCantidad(f.contado))}${f.correccionRechazada ? ', la Caja no aplicó su corrección a ' + esc(C.verCantidad(f.enviado)) : ''}">
    <span class="inv-row-main"><b>${esc(f.nombre)}</b>${f.categoria || f.codigo ? `<small>${esc([f.categoria, f.codigo].filter(Boolean).join(' · '))}</small>` : ''}${estado}</span>
    <span class="inv-qty"><strong>${pendiente(f) ? '—' : esc(C.verCantidad(f.contado))}</strong><small>${pendiente(f) ? 'sin contar' : f.correccionRechazada ? 'en la Caja' : 'contado'}</small></span></button>`;
}
export function htmlListaCuenta(h, ctx) {
  const filas = ctx.filas, vis = visiblesConteo(h, filas), oculto = C.conteoOculto(h.c);
  const cuenta = { pendientes: filas.filter(pendiente).length, contados: filas.filter(f => !pendiente(f)).length, todos: filas.length };
  const chips = FILTROS.map(([k, t]) => `<button type="button" class="chip ${h.filtro === k && !h.q ? 'is-active' : ''}" data-iv="cnt-filtro" data-f="${k}" aria-pressed="${h.filtro === k && !h.q}">${t} · ${cuenta[k]}</button>`).join('');
  let cuerpo;
  if (h.cargando && !filas.length) cuerpo = esqueleto('Cargando el conteo');
  else if (h.error && !filas.length) cuerpo = `<div class="notice warning" role="alert">${esc(h.error)} ${boton('cnt-recarga-conteo', 'Reintentar', 'text-link')}</div>`;
  else if (!vis.length) cuerpo = `<div class="empty"><p>${h.q ? `Nada coincide con «${esc(h.q)}».` : h.filtro === 'pendientes' ? (filas.length ? '¡Todo está contado!' : 'Esta sesión no tiene productos.') : 'No hay productos para mostrar.'}</p>${h.filtro === 'pendientes' && filas.length && !h.q ? '<small>Toque «Terminar conteo» para ver las diferencias.</small>' : ''}</div>`;
  else cuerpo = `<div class="card inv-lista" aria-live="polite">${vis.slice(0, h.verMax).map(f => filaLista(f, oculto)).join('')}</div>${vis.length > h.verMax ? boton('cnt-mas', `Ver más (${vis.length - h.verMax})`, 'secondary-btn full') : ''}`;
  return `<div class="search-chips" role="group" aria-label="Filtrar productos">${chips}</div>${cuerpo}`;
}
export function htmlProgresoConteo(h, ctx) {
  const pr = progresoLocal(h.c, ctx.filas), env = ctx.colaInfo;
  const estado = h.cargando && !ctx.filas.length ? 'Cargando…' : `${pr.contados} de ${pr.total} contados`;
  return `${barra(pr.pct, 'Avance del conteo')}<p class="inv-prog-texto" role="status" aria-live="polite">${esc(estado)}${h.hayMas ? ' · cargando más productos…' : ''}${env.pendientes ? ` · ${plural(env.pendientes, 'lote por enviar', 'lotes por enviar')}` : ''}</p>`;
}
// Lote «aplicado» por la Caja pero con líneas que NO aplicó. El contrato solo dice CUÁNTAS, no cuáles: se deduce comparando lo que se mandó con la copia.
// Devuelve qué quedó fuera: `porContar` (volvió a la lista), `correcciones` (ya estaba contado y la Caja conserva la cantidad de antes) y `candidatos` (no se puede saber cuál).
export function rechazosDeLote(pa, filas) {
  const delLote = filas.filter(f => pa.productos.includes(f.producto_id));
  const porContar = delLote.filter(f => f.rechazadaCaja && !f.correccionRechazada), correcciones = delLote.filter(f => f.correccionRechazada);
  const faltan = Math.max(0, pa.enviadas - pa.aceptadas), hallados = porContar.length + correcciones.length;
  // Los que ya coinciden con la copia: si la Caja rechazó uno de ellos, tenía exactamente la misma cantidad. Si algo del lote ya se volvió a contar, no se señala a los demás.
  const candidatos = pa.visto && hallados < faltan && !pa.recontados ? delLote.filter(f => !f.rechazadaCaja) : [];
  return { porContar, correcciones, candidatos, faltan, exacto: hallados <= faltan, resuelto: !!pa.visto && hallados === 0 && pa.recontados > 0 };
}
const noAplico = n => (n === 1 ? 'No se aplicó 1 conteo' : `No se aplicaron ${n} conteos`);
function avisoParcial(pa, ctx) {
  const r = rechazosDeLote(pa, ctx.filas), nombres = l => esc(l.map(f => f.nombre).join(', '));
  if (r.resuelto) return ''; // lo que la Caja rechazó ya se volvió a contar: no queda nada que decir de este lote
  const hallados = [...r.porContar, ...r.correcciones], partes = [];
  if (hallados.length && !r.exacto) partes.push(`${noAplico(r.faltan)} de estos: ${nombres(hallados)}.`);
  if (r.porContar.length) partes.push(`Siguen por contar: ${nombres(r.porContar)}.`);
  for (const f of r.correcciones) partes.push(`<b>${esc(f.nombre)}</b>: usted corrigió a ${esc(C.verCantidad(f.enviado))}, pero la Caja se quedó con ${esc(C.verCantidad(f.contado))}.`);
  if (r.candidatos.length) partes.push(`${noAplico(r.faltan - hallados.length)} de estos: ${nombres(r.candidatos)}. La Caja ya tenía esa misma cantidad, así que el número no cambia.`);
  if (!partes.length) partes.push('Revise cuáles siguen por contar en la lista.');
  const uno = pa.enviadas - pa.aceptadas === 1;
  return `<div class="notice warning" role="alert" data-parcial="${esc(pa.req)}"><b>La Caja aplicó ${pa.aceptadas} de ${plural(pa.enviadas, 'producto', 'productos')}.</b> ${partes.join(' ')} La Caja no pudo ubicar con certeza ${uno ? 'ese conteo' : 'esos conteos'} en su libro (hubo movimientos cerca o la hora del teléfono no coincide con la de la Caja). Por seguridad no lo aplicó${hallados.length || !r.candidatos.length ? ': vuelva a contarlos' : ''}. ${boton('cnt-quita-parcial', 'Entendido', 'text-link', { id: pa.req })}</div>`;
}
const avisosParciales = ctx => (ctx.colaInfo.parciales || []).map(pa => avisoParcial(pa, ctx)).join('');
function avisosCola(ctx) {
  const env = ctx.colaInfo;
  let out = '';
  if (env.pendientes) out += `<div class="notice" role="status">${env.sinRed ? 'Sin conexión: ' : ''}Lo contado está guardado en este teléfono y se envía solo. No se pierde ni se duplica.</div>`;
  for (const r of env.rechazados) out += `<div class="notice warning" role="alert" data-rechazo="${esc(r.requestId)}"><b>La Caja no recibió ${plural(r.cuerpo?.capturas?.length || 0, 'producto', 'productos')}:</b> ${esc(r.error || 'rechazado')}<div class="btn-pair">${boton('cnt-reabre-lote', 'Reintentar', 'secondary-btn', { id: r.requestId })}${boton('cnt-quita-lote', 'Quitar aviso', 'secondary-btn', { id: r.requestId })}</div></div>`;
  out += avisosParciales(ctx);
  for (const f of env.fallos) out += `<div class="notice warning" role="alert" data-fallo="${esc(f.req)}">La Caja no pudo aplicar un lote: ${esc(f.mensaje)} ${boton('cnt-quita-fallo', 'Entendido', 'text-link', { id: f.req })}</div>`;
  return out;
}

function htmlTerminar(h, ctx) {
  const pr = progresoLocal(h.c, ctx.filas), sinContar = pr.total - pr.contados, env = ctx.colaInfo;
  const bloqueo = env.pendientes ? `Hay ${plural(env.pendientes, 'lote', 'lotes')} por enviar a la Caja. Espere a tener conexión y a que se envíen.` : env.porSeguir ? 'La Caja todavía está aplicando lo último que contó. Espere unos segundos.' : '';
  return `<p class="sheet-sub">Al terminar, la Caja compara lo contado con lo que tiene y muestra las diferencias. <b>No cambia ninguna existencia:</b> el restablecimiento lo aplica usted en la Caja, con vista previa y confirmación.</p>
    <div class="card small-card"><div class="info-line"><span>Contados</span><strong class="num">${pr.contados}</strong></div><div class="info-line"><span>Sin contar</span><strong class="num${sinContar ? ' is-warn' : ''}">${sinContar}</strong></div></div>
    ${sinContar ? '<p class="inv-nota">Los productos que no cuente <b>se quedan como están</b>: el restablecimiento no los toca.</p>' : ''}
    ${bloqueo ? `<div class="notice warning" role="status">${esc(bloqueo)}</div>` : ''}${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}`;
}

export function htmlDiferencias(h, ctx) {
  const filas = ctx.filas.filter(f => ['sobra', 'falta'].includes(C.signoDiferencia(f.diferencia)));
  const ord = C.ordenaDiferencias(filas), res = C.resumenDiferencias(filas), cuadran = ctx.filas.filter(f => C.signoDiferencia(f.diferencia) === 'igual').length;
  const sinContar = ctx.filas.filter(pendiente).length;
  const abierta = h.c.estado === 'revision';
  const lineas = ord.map(f => {
    const sel = h.recontar.has(f.producto_id), s = C.signoDiferencia(f.diferencia);
    return `<article class="card small-card inv-dif" data-signo="${s}" data-id="${esc(f.producto_id)}">
      <div class="info-line"><span><b>${esc(f.nombre)}</b><small class="inv-hay">Contó ${esc(textoCant(f.contado))} · la Caja tiene ${esc(textoCant(f.esperado))}</small></span>
        <strong class="inv-delta" data-signo="${s === 'sobra' ? '+' : '-'}">${s === 'sobra' ? '+' : ''}${esc(C.verCantidad(f.diferencia))}<small>${s === 'sobra' ? 'sobra' : 'falta'}${Number.isSafeInteger(f.valor) ? ' · ' + esc(C.pesos(f.valor)) : ''}</small></strong></div>
      ${abierta ? boton('cnt-recontar-marca', sel ? `${ico('check', 'sm')} Se va a recontar` : 'Recontar este', sel ? 'secondary-btn is-ok' : 'secondary-btn', { id: f.producto_id }, ` aria-pressed="${sel}"`) : ''}</article>`;
  }).join('');
  return `<div class="card inv-resumen"><div class="inv-resumen-top"><div><div class="eyebrow">DIFERENCIA AL COSTO</div><div class="inv-valor num">${esc(C.pesos(res.valor_neto))}</div></div>${pill(C.estadoConteo(h.c.estado).texto, C.estadoConteo(h.c.estado).tono)}</div>
    <div class="inv-stats"><div class="${res.faltan ? 'is-neg' : ''}"><strong class="num">${res.faltan}</strong><small>faltan</small><small class="inv-sub">${esc(C.pesos(res.valor_faltante))}</small></div><div class="${res.sobran ? 'is-warn' : ''}"><strong class="num">${res.sobran}</strong><small>sobran</small><small class="inv-sub">${esc(C.pesos(res.valor_sobrante))}</small></div><div><strong class="num">${cuadran}</strong><small>cuadran</small></div></div></div>
    <div class="notice inv-banner">El restablecimiento se aplica en la Caja, con su vista previa y su confirmación. Aquí <b>no se cambia ninguna existencia</b>.</div>
    ${sinContar ? `<p class="inv-nota">${plural(sinContar, 'producto sin contar se queda', 'productos sin contar se quedan')} como ${sinContar === 1 ? 'está' : 'están'}.</p>` : ''}
    ${h.mensaje ? `<div class="notice" role="status">${esc(h.mensaje)}</div>` : ''}${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}
    <div class="section-head"><h2>Diferencias</h2><small>${ord.length}</small></div>
    ${ord.length ? lineas : '<div class="empty"><p>No hay diferencias.</p><small>Todo lo contado coincide con la Caja.</small></div>'}
    ${h.cancelando ? `<div class="card small-card inv-rechazo"><p class="inv-nota">¿Cancelar este conteo? No se borra nada: la sesión queda como cancelada y no cambia ninguna existencia.</p><div class="btn-pair">${boton('cnt-cancela-cierra', 'No cancelar')}${boton('cnt-cancela', 'Sí, cancelar el conteo', 'secondary-btn', {}, h.enviando ? ' disabled' : '')}</div></div>` : ''}`;
}

export function htmlHojaConteo(h, ctx) {
  const titulo = h.c?.nombre || 'Conteo';
  if (!h.c && h.cargando) return marcoHoja(titulo, esqueleto('Cargando el conteo'), boton('cierra-hoja', 'Cerrar'));
  if (!h.c) return marcoHoja(titulo, `<div class="notice warning" role="alert">${esc(h.error || 'No se pudo abrir el conteo.')}</div>`, `${boton('cierra-hoja', 'Cerrar')}${boton('cnt-recarga-conteo', 'Reintentar', 'primary-btn')}`);
  const estado = h.c.estado, oculto = C.conteoOculto(h.c);
  const eq = ctx.escaner ? boton('escanea', `${ico('camera', 'sm')} <span>Escanear</span>`, 'secondary-btn') : '';
  const esperando = h.c.estado === 'contando' && h.esperandoRevision;
  let cuerpo, pie;
  if (h.vista === 'diferencias' || estado === 'revision' || estado === 'aplicado' || estado === 'cancelado') {
    cuerpo = htmlDiferencias(h, ctx);
    if (estado === 'revision') pie = `${boton('cnt-reabre', 'Seguir contando')}${boton('cnt-recontar', `Recontar${h.recontar.size ? ' (' + h.recontar.size + ')' : ''}`, 'primary-btn', {}, h.recontar.size && !h.enviando ? '' : ' disabled')}`;
    else pie = boton('cierra-hoja', 'Cerrar');
    if (estado === 'revision') cuerpo += `<div class="inv-cancela">${boton('cnt-cancela-abre', 'Cancelar este conteo', 'text-link')}</div>`;
    if (estado === 'aplicado') cuerpo = '<div class="notice" role="status">Este conteo ya se aplicó en la Caja. Lo que ve es lo que se contó.</div>' + cuerpo;
    if (estado === 'cancelado') cuerpo = '<div class="notice" role="status">Este conteo se canceló. No cambió ninguna existencia.</div>' + cuerpo;
    return marcoHoja(titulo, avisosCola(ctx) + cuerpo, pie);
  }
  if (h.vista === 'terminar') {
    const pr = progresoLocal(h.c, ctx.filas), env = ctx.colaInfo, bloq = env.pendientes || env.porSeguir;
    return marcoHoja('Terminar conteo', avisosParciales(ctx) + htmlTerminar(h, ctx), `${boton('cnt-vuelve', 'Seguir contando')}${boton('cnt-termina', h.enviando ? 'Enviando…' : 'Terminar y ver diferencias', 'primary-btn', {}, bloq || h.enviando || !pr.contados ? ' disabled' : '')}`);
  }
  if (h.vista === 'tarjeta') {
    return marcoHoja(titulo, `${avisosCola(ctx)}<div data-slot="cnt-progreso">${htmlProgresoConteo(h, ctx)}</div>${h.mensaje ? `<div class="notice" role="status">${esc(h.mensaje)}</div>` : ''}${htmlTarjetaConteo(h, ctx)}`,
      `${boton('cnt-vuelve', 'Lista')}${boton('cnt-guarda', 'Guardar y siguiente', 'primary-btn')}`, { sinFoco: true });
  }
  cuerpo = `${avisosCola(ctx)}<div data-slot="cnt-progreso">${htmlProgresoConteo(h, ctx)}</div>
    ${esperando ? '<p class="inv-progreso" role="status"><span class="inv-spin" aria-hidden="true"></span>La Caja está terminando el conteo…</p>' : ''}
    ${oculto ? '<p class="inv-nota">Conteo a ciegas: la Caja no muestra cuánto debería haber hasta que termine.</p>' : ''}
    ${h.mensaje ? `<div class="notice" role="status">${esc(h.mensaje)}</div>` : ''}${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}
    <div class="inv-buscador-cuenta"><div class="search-input-wrapper">${ico('search')}<input class="field-control" type="search" inputmode="search" enterkeyhint="go" autocomplete="off" autocapitalize="off" spellcheck="false" data-iv-in="cnt-q" data-k="cnt-q" value="${esc(h.q)}" placeholder="Nombre o código de barras" aria-label="Buscar producto o escribir un código"></div>${eq}</div>
    <div data-slot="cnt-lista">${htmlListaCuenta(h, ctx)}</div>`;
  return marcoHoja(titulo, cuerpo, `${boton('cnt-pausa', 'Pausar')}${boton('cnt-termina-abre', 'Terminar conteo', 'primary-btn')}`, { sinFoco: true });
}

// ============================================================ detalle del reporte
export function htmlHojaReporte(S, ahora = Date.now()) {
  const r = S.reporte;
  if (!r) return marcoHoja('Ventas sin descontar', '<div class="empty"><p>Todavía no hay un reporte.</p></div>', boton('cierra-hoja', 'Cerrar'));
  const s = r.resumen;
  const causas = s.causas.length ? `<div class="card small-card">${[...s.causas].sort((a, b) => b.ventas - a.ventas).map(c => `<div class="info-line"><span>${esc(C.causaTexto(c.causa))}</span><strong class="num">${plural(c.ventas, 'venta', 'ventas')}<small> · ${esc(C.verCantidad(c.unidades))} u.</small></strong></div>`).join('')}</div>` : '<p class="inv-nota">No se encontró ninguna causa porque no hay ventas afectadas.</p>';
  const top = (r.top || []).length ? (r.top).map(t => `<article class="card small-card"><div class="info-line"><span><b>${esc(t.nombre)}</b><small class="inv-hay">${esc(C.causaTexto(t.causa_principal))}</small></span><strong class="num">${esc(C.verCantidad(t.unidades_no_descontadas))}<small> u. · ${plural(t.ventas, 'venta', 'ventas')}</small></strong></div>${t.incierta ? '<p class="inv-nota is-warn">La Caja no está segura de esta cantidad (por ejemplo, la receta cambió desde la venta). Revísela al contar.</p>' : ''}</article>`).join('') : '';
  const cuerpo = `<p class="sheet-sub">Del ${esc(r.desde)} al ${esc(r.hasta)} · calculado ${esc(fechaHace(r.generada_en, ahora))}.</p>
    ${S.reporteVencido ? '<div class="notice warning" role="status">Este reporte tiene más de un día. Pida uno nuevo para ver el estado de hoy.</div>' : ''}
    <div class="notice inv-banner"><b>Qué significa:</b> son ventas que se registraron pero no bajaron del inventario. Es solo una lectura: <b>no cambia nada</b>. Para corregirlo, cuente y restablezca en la Caja.</div>
    <div class="inv-stats"><div><strong class="num">${s.ventas_afectadas}</strong><small>ventas afectadas</small></div><div><strong class="num">${s.productos_afectados}</strong><small>productos</small></div><div><strong class="num">${esc(C.pesos(s.valor_costo_centavos))}</strong><small>al costo</small></div></div>
    <div class="section-head"><h2>Por qué no bajaron</h2></div>${causas}
    ${top ? `<div class="section-head"><h2>Productos más afectados</h2></div>${top}` : ''}`;
  return marcoHoja('Ventas sin descontar', cuerpo, `${boton('cierra-hoja', 'Cerrar')}${boton('rep-pide', 'Pedir uno nuevo', 'primary-btn', { dias: 30 }, S.reportePidiendo ? ' disabled' : '')}`);
}

// ============================================================ controlador
const FALLOS_TRABAJO = ['fallo_aplicacion', 'rechazado', 'cancelado', 'sin_cupo', 'ilegible', 'fallo_lectura'];
const LENTA_MS = 600_000;

export function crearConteo({ E, usa, deps, ahora, uid, nuevoId, almacen, avisa, recuerda }) {
  const S = E.conteo = estadoInicial();
  const iso = () => new Date(ahora()).toISOString();
  const sinRed = e => !e?.status;
  const ses = new Map();
  const sesion = id => {
    if (!ses.has(id)) ses.set(id, { cola: crearColaConteo({ almacen, uid, conteoId: id, ahora, nuevoId }), vista: crearVistaConteo({ almacen, uid, conteoId: id, ahora }) });
    return ses.get(id);
  };
  const prodDe = id => E.cat.get(id) || null;
  const vistaDe = id => sesion(id).vista.lee();
  const conteoAbierto = () => (E.hoja?.tipo === 'conteo' ? E.hoja : null);
  const aviso = texto => { S.avisos.push({ id: nuevoId().slice(0, 12), texto }); if (S.avisos.length > 5) S.avisos.shift(); };

  // ---- envío de lo contado: un solo vuelo por sesión; el mismo lote siempre lleva el mismo requestId ----
  const enVuelo = new Map();
  function envia(id) {
    const previo = enVuelo.get(id);
    if (previo) { previo.otra = true; return previo.p; }
    const reg = { otra: false, p: null };
    enVuelo.set(id, reg); // antes de arrancar: si no hay nada que enviar, el `finally` termina en seco y debe encontrarlo para borrarlo
    reg.p = (async () => {
      try {
        do {
          reg.otra = false;
          const s = sesion(id);
          if (!s.cola.pendientes().length || deps.enLinea?.() === false) break;
          const r = await s.cola.vacia(e => usa({ ...e.cuerpo }));
          for (const x of r.enviados) s.vista.aceptada(x.requestId);
          for (const x of r.rechazados) s.vista.fallo(x.requestId, x.error);
        } while (reg.otra);
      } catch { /* se reintenta en el siguiente sondeo */ } finally { enVuelo.delete(id); avisa(); }
    })();
    return reg.p;
  }
  const espera = () => Promise.all([...enVuelo.values()].map(r => r.p));
  const vaciaConteos = async () => { for (const id of sesionesConCola({ almacen, uid })) sesion(id); for (const id of ses.keys()) await envia(id); };
  for (const id of sesionesConCola({ almacen, uid })) sesion(id); // lo que quedó por enviar la vez pasada

  const colaInfo = id => {
    const s = sesion(id);
    return { pendientes: s.cola.pendientes().length, rechazados: s.cola.rechazados(), fallos: s.vista.fallos(), parciales: s.vista.parciales(), porSeguir: s.vista.porSeguir().length, sinRed: deps.enLinea?.() === false };
  };

  // ---- lectura ----
  async function cargaLista({ silencioso = false } = {}) {
    S.listaCargando = !silencioso && !S.lista.length;
    try {
      const r = await usa(C.cuerpo.conteos({ limite: 20 }));
      if (r?.ok !== true) throw new Error('No respondió.');
      S.lista = r.conteos || []; S.copia = r.copia || null; S.listaError = null; S.copiaRecibidaAt = ahora();
      S.pedidas = S.pedidas.filter(p => p.estado === 'fallo' || !S.lista.some(c => c.id === p.id));
    } catch (e) { S.listaError = e?.status === 409 ? C.mensajeRechazo(e, 'El inventario desde el teléfono no está activado.') : sinRed(e) ? 'Sin conexión: no se pudo leer la lista de conteos.' : C.mensajeRechazo(e, 'No se pudieron leer los conteos.'); }
    finally { S.listaCargando = false; }
  }
  async function cargaReporte({ silencioso = false } = {}) {
    S.reporteCargando = !silencioso && !S.reporte;
    try {
      const r = await usa(C.cuerpo.reporteSinDescontar());
      if (r?.ok !== true) throw new Error('No respondió.');
      S.reporte = r.reporte || null; S.reporteEdad = r.edad_s ?? null; S.reporteVencido = r.vencido === true || (S.reporte === null); S.reporteError = null; S.reporteAt = ahora();
      if (!S.reporte) S.reporteVencido = false;
    } catch (e) { S.reporteError = e?.status === 409 ? C.mensajeRechazo(e) : sinRed(e) ? 'Sin conexión: no se pudo leer el reporte.' : C.mensajeRechazo(e, 'No se pudo leer el reporte.'); }
    finally { S.reporteCargando = false; }
  }
  async function cargaInicial() {
    S.cargado = true;
    await Promise.all([cargaLista(), cargaReporte()]);
  }
  async function aseguraNombres(h) {
    const falta = () => h.lineas.some(l => !E.cat.has(l.producto_id));
    if (!falta()) return;
    try {
      for (let pag = 0; pag < 130 && falta(); pag++) {
        const r = await usa(C.cuerpo.existencias({ q: '', soloBajos: false, orden: 'nombre', pagina: pag }));
        if (E.hoja !== h) return;
        if (r?.ok !== true) break;
        recuerda(r.productos || []);
        if (r.hay_mas !== true) break;
      }
    } catch { /* los nombres que falten se muestran como «sin nombre en la copia» */ }
  }
  async function cargaConteo(h) {
    try {
      let pag = 0, hay = true, lineas = [];
      while (hay && pag <= 60) {
        const r = await usa(C.cuerpo.conteo(h.id, pag));
        if (E.hoja !== h) return;
        if (r?.ok !== true) throw new Error('No respondió.');
        if (pag === 0) h.c = r.conteo;
        lineas = lineas.concat(r.lineas || []); hay = r.hay_mas === true; pag++;
        if (pag === 1) { h.lineas = [...lineas]; h.cargando = false; h.error = null; h.hayMas = hay; if (hay) avisa(); }
      }
      h.lineas = lineas; h.hayMas = false; h.cargando = false; h.error = null;
      sesion(h.id).vista.suelta(Date.parse(h.c?.actualizado_en));
      await aseguraNombres(h);
    } catch (e) {
      if (E.hoja !== h) return;
      h.cargando = false; h.hayMas = false;
      h.error = e?.status === 404 ? 'Esta sesión de conteo ya no existe o la Caja todavía no la ha enviado.' : sinRed(e) ? 'Sin conexión. Lo que cuente se guarda en este teléfono.' : C.mensajeRechazo(e, 'No se pudo leer el conteo.');
    }
  }
  async function cargaCtx(pid) {
    if (S.ctxProd.has(pid) && !S.ctxProd.get(pid).error) return;
    S.ctxProd.set(pid, { cargando: true, contexto: null, error: null });
    try { const r = await usa(C.cuerpo.contexto(pid)); S.ctxProd.set(pid, { cargando: false, contexto: r?.contexto || null, error: null }); }
    catch (e) { S.ctxProd.set(pid, { cargando: false, contexto: null, error: sinRed(e) ? 'sin conexión' : 'error' }); }
    avisa();
  }

  // ---- hoja de conteo: datos derivados para el HTML ----
  function ctxHoja(h) {
    const filas = filasConteo(h, { vistaDe, prodDe });
    const fa = h.activo ? filas.find(f => f.producto_id === h.activo) || null : null;
    const forzado = fa ? C.esGranel(fa.stock, fa.minimo, fa.esperado, fa.contado) : false;
    return { ahora: ahora(), filas, filaActiva: fa, ctxProducto: h.activo ? S.ctxProd.get(h.activo) || null : null, granel: forzado || h.granel, granelForzado: forzado, colaInfo: colaInfo(h.id), escaner: !!deps.escaner?.disponible?.() };
  }
  const parciales = () => {
    const h = conteoAbierto();
    if (!h || !h.c) return null;
    const ctx = ctxHoja(h);
    if (h.vista === 'tarjeta') return { 'cnt-pantalla': htmlPantallaTarjeta(h, ctx) };
    if (h.vista === 'lista') return { 'cnt-lista': htmlListaCuenta(h, ctx), 'cnt-progreso': htmlProgresoConteo(h, ctx) };
    return null;
  };
  const idAccion = (h, clave) => { h.ids ||= {}; return (h.ids[clave] ||= nuevoId()); };

  // ---- seguimiento de trabajos (crear, cerrar, reporte) ----
  async function sigueTrabajo(tid, meta) {
    let t;
    try { const r = await usa(C.cuerpo.trabajo(tid)); t = r?.trabajo; } catch { return 'vivo'; }
    if (!t) return 'vivo';
    if (t.estado === 'aplicado') return 'aplicado';
    if (FALLOS_TRABAJO.includes(t.estado)) return { fallo: t.error || C.estadoTrabajo(t.estado, t.tipo).texto };
    return 'vivo';
  }
  async function seguirLotes(id) {
    const s = sesion(id);
    let cambio = false;
    for (const req of s.vista.porSeguir()) {
      try {
        const r = await usa(C.cuerpo.trabajo(req)), t = r?.trabajo;
        if (!t) continue;
        if (t.estado === 'aplicado') {
          s.vista.aplicada(req, Date.parse(t.actualizado_en) || ahora()); cambio = true;
          // El trabajo queda «aplicado» aunque la Caja haya rechazado líneas (captura_vieja / reloj_desfasado): se compara lo aceptado con lo enviado.
          const ac = t.resultado?.detalle?.aceptadas, en = t.lineas_finales?.length;
          if (Number.isInteger(ac) && Number.isInteger(en) && ac < en) s.vista.parcial(req, ac, en);
        }
        else if (FALLOS_TRABAJO.includes(t.estado)) { s.vista.fallo(req, t.error || 'La Caja no pudo aplicar lo contado.'); cambio = true; }
      } catch { /* sin red: se vuelve a intentar */ }
    }
    return cambio;
  }

  async function sondea() {
    let vivo = false, recarga = false;
    for (const id of ses.keys()) {
      if (sesion(id).cola.pendientes().length) { await envia(id); if (sesion(id).cola.pendientes().length) vivo = true; }
      if (sesion(id).vista.porSeguir().length) { if (await seguirLotes(id)) recarga = true; if (sesion(id).vista.porSeguir().length) vivo = true; }
    }
    for (const [tid, meta] of [...S.seguimiento]) {
      const r = await sigueTrabajo(tid, meta);
      if (r === 'vivo') { vivo = true; continue; }
      S.seguimiento.delete(tid);
      if (r === 'aplicado') {
        recarga = true;
        if (meta.tipo === 'reporte') { S.reportePidiendo = false; await cargaReporte({ silencioso: true }); }
        if (meta.tipo === 'cierra') { const h = conteoAbierto(); if (h && h.id === meta.conteoId) h.esperandoRevision = false; }
      } else {
        if (meta.tipo === 'reporte') { S.reportePidiendo = false; S.reporteError = `La Caja no pudo calcular el reporte: ${r.fallo}`; }
        else if (meta.tipo === 'crea') { const p = S.pedidas.find(x => x.id === meta.id); if (p) { p.estado = 'fallo'; p.error = r.fallo; } }
        else { const h = conteoAbierto(); if (h) { h.esperandoRevision = false; h.error = `La Caja no pudo hacerlo: ${r.fallo}`; h.enviando = false; } else aviso(`La Caja no pudo cambiar el conteo: ${r.fallo}`); }
      }
    }
    // Una sesión pedida que la Caja ya aplicó pero todavía no subió: se sigue mirando la lista un rato.
    const esperando = S.pedidas.filter(p => p.estado === 'esperando' && ahora() - p.pedido_en < LENTA_MS);
    if (recarga || esperando.length) { await cargaLista({ silencioso: true }); if (esperando.length) vivo = true; }
    const h = conteoAbierto();
    if (h && recarga && h.c) await cargaConteo(h);
    return vivo;
  }
  const hayVivo = () => [...ses.values()].some(s => s.cola.pendientes().length || s.vista.porSeguir().length) || S.seguimiento.size > 0
    || S.pedidas.some(p => p.estado === 'esperando' && ahora() - p.pedido_en < LENTA_MS);

  // ---- acciones data-iv ----
  const nuevaHojaNuevo = () => ({ tipo: 'conteo-nuevo', nombre: `Conteo del ${new Date(ahora() - 4 * 3600_000).toISOString().slice(0, 10)}`, alcance: 'todo', categorias: [], productos: [], busca: nuevaBusqueda(), ciego: true, error: null, enviando: false, requestId: null });
  const nuevaHojaConteo = id => ({ tipo: 'conteo', id, c: null, lineas: [], hayMas: false, cargando: true, error: null, q: '', filtro: 'pendientes', verMax: PASO_LISTA, vista: 'lista', activo: null, teclado: '', modo: 'fija', granel: false, equiv: null,
    mensaje: null, enviando: false, recontar: new Set(), cancelando: false, esperandoRevision: false });
  const filaDe = (h, pid) => ctxHoja(h).filas.find(f => f.producto_id === pid) || null;

  async function abreConteo(id) {
    E.mensaje = null;
    const h = E.hoja = nuevaHojaConteo(id);
    avisa();
    await Promise.all([cargaConteo(h), envia(id)]);
  }
  function abreProducto(h, pid) {
    h.activo = pid; h.vista = 'tarjeta'; h.teclado = ''; h.modo = 'fija'; h.equiv = null; h.granel = false; h.error = null; h.mensaje = null;
    cargaCtx(pid);
  }
  async function cierraConteo(h, accion, productoIds = []) {
    const claveId = idAccion(h, accion + ':' + [...productoIds].sort().join(','));
    const r = await usa(C.cuerpo.conteoCierra({ requestId: claveId, conteoId: h.id, accion, productoIds }));
    if (r?.ok !== true || !r.id) throw Object.assign(new Error(C.SIN_CERTEZA), { status: 0 });
    S.seguimiento.set(r.id, { tipo: 'cierra', conteoId: h.id, accion });
    return r;
  }

  const A = {
    'cnt-recarga': async () => { await cargaInicial(); },
    'cnt-quita-aviso': async (_, { id }) => { S.avisos = S.avisos.filter(a => a.id !== id); },
    'cnt-quita-pedida': async (_, { id }) => { S.pedidas = S.pedidas.filter(p => p.id !== id); },
    // --- nuevo conteo ---
    'cnt-nuevo': async () => { E.mensaje = null; E.hoja = nuevaHojaNuevo(); },
    'cnt-nombre': ({ valor }) => { const h = E.hoja; if (h?.tipo === 'conteo-nuevo') { h.nombre = String(valor).slice(0, 60); h.requestId = null; } return 'ninguno'; },
    'cnt-alcance': async (_, { a }) => { const h = E.hoja; if (h?.tipo === 'conteo-nuevo') { h.alcance = ['todo', 'categoria', 'lista'].includes(a) ? a : 'todo'; h.requestId = null; h.error = null; } },
    'cnt-cat': async (_, { c }) => { const h = E.hoja; if (h?.tipo !== 'conteo-nuevo') return; h.categorias = h.categorias.includes(c) ? h.categorias.filter(x => x !== c) : [...h.categorias, c]; h.requestId = null; },
    'cnt-ciego': ({ valor }) => { const h = E.hoja; if (h?.tipo === 'conteo-nuevo') { h.ciego = valor === true || valor === 'on'; h.requestId = null; } return 'ninguno'; },
    'cnt-pq': async ({ valor }) => { const h = E.hoja; if (h?.tipo !== 'conteo-nuevo') return 'ninguno'; h.busca.q = valor; h.busca.lista = valor.trim() ? C.filtraLocal([...E.cat.values()], { q: valor }).slice(0, 8) : []; h.busca.cargando = !!valor.trim(); return 'resultados'; },
    'cnt-pq-remoto': async () => {
      const h = E.hoja; if (h?.tipo !== 'conteo-nuevo') return 'ninguno';
      const q = h.busca.q.trim();
      if (!q) { h.busca.cargando = false; return 'resultados'; }
      try { const r = await usa(C.cuerpo.existencias({ q, soloBajos: false, orden: 'nombre', pagina: 0 })); if (h.busca.q.trim() === q && r?.ok === true) { recuerda(r.productos || []); h.busca.lista = (r.productos || []).slice(0, 8); } } catch { /* se queda con lo conocido */ }
      h.busca.cargando = false; return 'resultados';
    },
    'cnt-elige': async (_, { id }) => {
      const h = E.hoja, p = E.cat.get(id);
      if (h?.tipo !== 'conteo-nuevo' || !p || h.productos.some(x => x.id === id)) return;
      if (h.productos.length >= 500) { h.error = 'Máximo 500 productos en una lista.'; return; }
      h.productos.push({ id: p.id, nombre: p.nombre }); h.busca = nuevaBusqueda(); h.error = null; h.requestId = null;
    },
    'cnt-quita-prod': async (_, { i }) => { const h = E.hoja; if (h?.tipo === 'conteo-nuevo') { h.productos.splice(Number(i), 1); h.requestId = null; } },
    'cnt-crea': async () => {
      const h = E.hoja; if (h?.tipo !== 'conteo-nuevo' || h.enviando) return;
      const v = validaNuevoConteo(h);
      if (!v.ok) { h.error = v.error; return; }
      if (deps.enLinea?.() === false) { h.error = 'Sin conexión: pedir un conteo necesita internet. Cuando vuelva, toque «Pedir a la Caja» otra vez.'; return; }
      h.enviando = true; h.error = null; avisa();
      h.requestId ||= nuevoId();
      try {
        const r = await usa(C.cuerpo.conteoCrea({ requestId: h.requestId, nombre: v.nombre, alcance: v.alcance, categorias: v.categorias, productoIds: v.productoIds, ciego: h.ciego }));
        if (r?.ok !== true || !r.id) throw Object.assign(new Error(C.SIN_CERTEZA), { status: 0 });
        if (!S.pedidas.some(p => p.id === r.id) && !S.lista.some(c => c.id === r.id)) S.pedidas.push({ id: r.id, nombre: v.nombre, ciego: h.ciego, estado: 'esperando', error: null, pedido_en: ahora() });
        S.seguimiento.set(r.id, { tipo: 'crea', id: r.id });
        E.hoja = null; E.mensaje = 'Pedido enviado a la Caja. El conteo aparece aquí en cuanto ella lo cree.';
      } catch (e) {
        h.error = C.rechazoDefinitivo(e) || e?.status ? C.mensajeRechazo(e, 'No se pudo pedir el conteo.') : 'No hay conexión o no se pudo confirmar si llegó. Vuelva a tocar «Pedir a la Caja»: no se duplica.';
      } finally { h.enviando = false; }
    },
    // --- contar ---
    'cnt-abre': async (_, { id }) => { await abreConteo(id); },
    'cnt-recarga-conteo': async () => { const h = conteoAbierto(); if (!h) return; h.cargando = true; h.error = null; avisa(); await cargaConteo(h); },
    'cnt-filtro': async (_, { f }) => { const h = conteoAbierto(); if (h) { h.filtro = ['pendientes', 'contados', 'todos'].includes(f) ? f : 'pendientes'; h.q = ''; h.verMax = PASO_LISTA; } },
    'cnt-mas': async () => { const h = conteoAbierto(); if (h) h.verMax += PASO_LISTA; },
    'cnt-q': ({ valor }) => { const h = conteoAbierto(); if (!h) return 'ninguno'; h.q = String(valor || '').slice(0, 60); h.verMax = PASO_LISTA; return 'parcial'; },
    // Lector de códigos (teclado o cámara): si el código es de un producto de esta sesión, abre su tarjeta.
    'cnt-codigo': async ({ valor }) => {
      const h = conteoAbierto(); if (!h) return;
      const cod = String(valor || '').trim();
      if (!cod) return;
      const f = ctxHoja(h).filas.find(x => x.codigo && x.codigo === cod);
      if (!f) { h.error = `El código ${cod.slice(0, 40)} no es de ningún producto de este conteo.`; h.vista = 'lista'; return; }
      h.q = ''; abreProducto(h, f.producto_id);
    },
    'cnt-abre-prod': async (_, { id }) => { const h = conteoAbierto(); if (h && h.c?.estado === 'contando') abreProducto(h, id); else if (h) h.error = 'Esta sesión ya no admite cambios.'; },
    'cnt-vuelve': async () => { const h = conteoAbierto(); if (h) { h.vista = 'lista'; h.activo = null; h.teclado = ''; h.error = null; h.q = ''; } },
    'cnt-tecla': async (_, { t }) => { const h = conteoAbierto(); if (!h || h.vista !== 'tarjeta') return 'ninguno'; h.teclado = C.teclaNumerica(h.teclado, t, { granel: ctxHoja(h).granel }); h.error = null; return 'parcial'; },
    'cnt-modo': async (_, { m }) => { const h = conteoAbierto(); if (h) h.modo = m === 'suma' ? 'suma' : 'fija'; },
    'cnt-granel': async () => { const h = conteoAbierto(); if (h) h.granel = !h.granel; },
    'cnt-unidad': async (_, { i }) => { const h = conteoAbierto(); if (h) h.equiv = i === '' || i === undefined ? null : Number(i); },
    'cnt-cero': async () => { const h = conteoAbierto(); if (!h || h.vista !== 'tarjeta') return; h.teclado = '0'; h.modo = 'fija'; h.equiv = null; await A['cnt-guarda'](); },
    'cnt-guarda': async () => {
      const h = conteoAbierto(); if (!h || h.vista !== 'tarjeta' || !h.activo) return;
      if (h.c?.estado !== 'contando') { h.error = 'Esta sesión ya no admite cambios.'; return; }
      const ctx = ctxHoja(h), f = ctx.filaActiva;
      if (!f) { h.error = 'Elija un producto de la lista.'; return; }
      const v = C.leeConteo(h.teclado, { granel: true });
      if (!v.ok) { h.error = v.error; return; }
      const eqs = ctx.ctxProducto?.contexto?.equivalencias || [], eq = h.equiv != null ? eqs[h.equiv] : null;
      if (!eq && !ctx.granel && v.cantidad.includes('.')) { h.error = 'Este producto se cuenta en piezas enteras. Si se cuenta con decimales, active «Con decimales».'; return; }
      const conv = C.convierteEquivalencia(v.cantidad, eq);
      if (!conv.ok) { h.error = conv.error; return; }
      const actual = pendiente(f) ? null : f.contado;
      const total = C.aplicaModo(actual, conv.cantidad, h.modo);
      if (C.cmp(total, C.MAX_CANTIDAD) > 0) { h.error = 'La suma de lo contado de este producto es demasiado grande. Revise el número.'; return; }
      const s = sesion(h.id);
      const r = s.cola.captura(C.armaCaptura({ productoId: f.producto_id, cantidad: conv.cantidad, modo: h.modo, contadoEn: iso() }));
      if (!r.ok) { h.error = r.error; return; }
      s.vista.pon(f.producto_id, total, r.requestId);
      const filas = ctxHoja(h).filas, sig = siguientePendiente(filas, f.producto_id);
      h.teclado = ''; h.error = null; h.equiv = null; h.modo = 'fija'; h.granel = false;
      h.mensaje = `${f.nombre}: ${C.verCantidad(total)} contados. Guardado.`;
      if (sig) { h.activo = sig; cargaCtx(sig); } else { h.vista = 'lista'; h.activo = null; h.mensaje = '¡Todo contado! Toque «Terminar conteo» para ver las diferencias.'; }
      avisa();
      envia(h.id); // en segundo plano: contar el siguiente no espera a la red
    },
    'cnt-pausa': async () => { const h = conteoAbierto(); if (!h) return; envia(h.id); E.hoja = null; E.mensaje = 'Conteo en pausa. Lo contado está guardado en este teléfono y se envía solo; vuelva con «Seguir contando».'; },
    'cnt-reabre-lote': async (_, { id }) => { const h = conteoAbierto(); if (!h) return; const s = sesion(h.id); s.cola.cola.reabre(id); s.vista.reintenta(id); await envia(h.id); },
    'cnt-quita-lote': async (_, { id }) => { const h = conteoAbierto(); if (!h) return; const s = sesion(h.id); s.cola.cola.quita(id); s.vista.descarta(id); },
    'cnt-quita-fallo': async (_, { id }) => { const h = conteoAbierto(); if (h) sesion(h.id).vista.descarta(id); },
    'cnt-quita-parcial': async (_, { id }) => { const h = conteoAbierto(); if (h) sesion(h.id).vista.descarta(id); },
    // --- terminar / revisar ---
    'cnt-termina-abre': async () => { const h = conteoAbierto(); if (!h) return; h.vista = 'terminar'; h.error = null; envia(h.id); await seguirLotes(h.id); },
    'cnt-termina': async () => {
      const h = conteoAbierto(); if (!h || h.enviando) return;
      await envia(h.id); await seguirLotes(h.id);
      const info = colaInfo(h.id);
      if (info.pendientes) { h.error = 'Todavía hay lo contado por enviar. Espere a tener conexión y vuelva a intentar.'; return; }
      if (info.porSeguir) { h.error = 'La Caja todavía está aplicando lo último que contó. Espere unos segundos y vuelva a intentar.'; return; }
      h.enviando = true; h.error = null; avisa();
      try { await cierraConteo(h, 'revision'); h.esperandoRevision = true; h.vista = 'lista'; E.mensaje = null; h.mensaje = 'Pedido enviado. La Caja compara y muestra las diferencias en unos segundos.'; }
      catch (e) { h.error = C.rechazoDefinitivo(e) || e?.status ? C.mensajeRechazo(e, 'No se pudo terminar el conteo.') : 'No hay conexión o no se pudo confirmar si llegó. Vuelva a tocar «Terminar»: no se duplica.'; }
      finally { h.enviando = false; }
    },
    'cnt-reabre': async () => {
      const h = conteoAbierto(); if (!h || h.enviando) return;
      h.enviando = true; h.error = null; avisa();
      try { await cierraConteo(h, 'reabrir'); h.esperandoRevision = true; h.mensaje = 'Pedido enviado. En unos segundos podrá seguir contando.'; }
      catch (e) { h.error = C.mensajeRechazo(e, 'No se pudo reabrir el conteo.'); } finally { h.enviando = false; }
    },
    'cnt-recontar-marca': async (_, { id }) => { const h = conteoAbierto(); if (!h) return; if (h.recontar.has(id)) h.recontar.delete(id); else if (h.recontar.size >= 60) h.error = 'Máximo 60 productos por recuento.'; else h.recontar.add(id); },
    'cnt-recontar': async () => {
      const h = conteoAbierto(); if (!h || h.enviando || !h.recontar.size) return;
      const ids = [...h.recontar];
      h.enviando = true; h.error = null; avisa();
      try { await cierraConteo(h, 'recontar', ids); h.recontar = new Set(); h.mensaje = `Pedido enviado: ${plural(ids.length, 'producto', 'productos')} para recontar.`; h.esperandoRevision = true; }
      catch (e) { h.error = C.rechazoDefinitivo(e) || e?.status ? C.mensajeRechazo(e, 'No se pudo pedir el recuento.') : 'No hay conexión o no se pudo confirmar si llegó. Vuelva a intentar: no se duplica.'; } finally { h.enviando = false; }
    },
    'cnt-cancela-abre': async () => { const h = conteoAbierto(); if (h) h.cancelando = true; },
    'cnt-cancela-cierra': async () => { const h = conteoAbierto(); if (h) h.cancelando = false; },
    'cnt-cancela': async () => {
      const h = conteoAbierto(); if (!h || h.enviando) return;
      h.enviando = true; h.error = null; avisa();
      try { await cierraConteo(h, 'cancelar'); h.cancelando = false; h.mensaje = 'Pedido enviado. La Caja deja el conteo como cancelado; no cambia ninguna existencia.'; h.esperandoRevision = true; }
      catch (e) { h.error = C.mensajeRechazo(e, 'No se pudo cancelar el conteo.'); } finally { h.enviando = false; }
    },
    // --- reporte ---
    'rep-recarga': async () => { await cargaReporte(); },
    'rep-abre': async () => { if (S.reporte) E.hoja = { tipo: 'reporte' }; },
    'rep-pide': async (_, { dias }) => {
      if (S.reportePidiendo) return;
      const d = Number(dias) || 30;
      if (deps.enLinea?.() === false) { S.reporteError = 'Sin conexión: pedir un reporte necesita internet.'; return; }
      S.reportePidiendo = true; S.reporteError = null; avisa();
      try {
        const r = await usa(C.cuerpo.reportePide({ requestId: nuevoId(), dias: d }));
        if (r?.ok !== true || !r.id) throw Object.assign(new Error(C.SIN_CERTEZA), { status: 0 });
        S.seguimiento.set(r.id, { tipo: 'reporte' });
      } catch (e) { S.reportePidiendo = false; S.reporteError = C.mensajeRechazo(e, 'No se pudo pedir el reporte.'); }
    },
  };
  // El código escaneado con la cámara entra por la misma puerta que el escrito.
  A['cnt-codigo-camara'] = A['cnt-codigo'];
  const alCerrarHoja = h => { if (h?.tipo === 'conteo') envia(h.id); };

  return { S, A, sondea, hayVivo, cargaInicial, ctxHoja, parciales, espera, envia, vaciaConteos, alCerrarHoja, sesion, cargaLista, cargaReporte };
}
