// «Inventario» en Central Finanzas (Gestión → Inventario): ver qué queda, registrar a mano y registrar con una foto.
// Cadena obligatoria (las claves NUNCA salen de la Caja): PWA → servidor del CRM (cola de trabajos) → puente de la Caja (lee la foto con SUS
// claves y devuelve una PROPUESTA) → aquí el dueño la revisa línea por línea y confirma → recién entonces la Caja registra el movimiento.
// Esta pantalla no escribe inventario por su cuenta ni infiere nada: leer una foto solo propone. Sin claves, sin datos reales.
// Estructura como Bancos: HTML puro (probable sin DOM) + controlador `crea` + montaje `monta` con data-iv (no choca con data-do de la app).
import * as C from './inventario-core.js?v=36.19';
import { crearCola } from './inventario-cola.js?v=36.19';
import { MAX_FOTOS, huellaDeBlob } from './inventario-foto.js?v=36.19';
import { esc, ico, datos, boton, plural, esqueleto, marcoHoja, campoTexto, pill } from './inventario-ui.js?v=36.19';
import { crearConteo, htmlPantallaConteo, htmlHojaConteo, htmlHojaConteoNuevo, htmlHojaReporte, htmlResultadosConteo, htmlTarjetaReporte, categoriasConocidas, visiblesConteo } from './inventario-conteo.js?v=36.19';
import { crearContexto, htmlHojaContexto, htmlHojaContextoIa, htmlPropuestaContexto, htmlConfirmaPieCtx, htmlResultadosCtx } from './inventario-contexto.js?v=36.19';

const TONO_ESTADO = { agotado: ['Agotado', 'neg'], bajo: ['Bajo mínimo', 'warn'], ok: ['', ''] };
const PASOS_FOTO = [['recibido', 'Enviada'], ['leyendo', 'Leyendo'], ['propuesta', 'Propuesta'], ['confirmado', 'Confirmada'], ['aplicado', 'Registrada']];
const PASOS_CTX = [['recibido', 'Enviada'], ['leyendo', 'La IA lee'], ['propuesta', 'Propuesta'], ['confirmado', 'Confirmada'], ['aplicado', 'Aplicada']];
const FILTROS = [['todo', 'Todo'], ['bajo', 'Bajo mínimo'], ['agotado', 'Sin existencia']];
const ORDENES = [['nombre', 'Nombre'], ['faltante', 'Lo que más falta'], ['valor', 'Mayor valor']];
const MODO_AYUDA = {
  entrada: 'Mercancía que llegó. Suma a lo que hay.',
  salida: 'Sale sin venta: merma, regalo, consumo propio. Resta de lo que hay.',
  conteo: 'Ajuste directo: escriba lo que hay en el estante y la diferencia se registra como ajuste. Para contar todo con calma, use la pestaña «Conteo».',
};

// ============================================================ pantallas (HTML puro)

export function pillEstado(estado) {
  const [t, tono] = TONO_ESTADO[estado] || ['', ''];
  return t ? `<span class="inv-pill" data-tono="${tono}">${t}</span>` : '';
}

// 36.17: lo de menos uso, a un toque. Al repintar se respeta lo que estaba abierto; `abrir`: trae algo y sale abierto.
const plegar = (id, titulo, html, abrir = '', previo = globalThis.document?.querySelector?.(`details[data-plegado="${id}"]`), firma = String(abrir || '').replace(/"/g, '')) => `<details class="plegado" data-plegado="${id}"${firma ? ` data-firma="${firma}"` : ''}${(firma && firma !== previo?.dataset?.firma) || previo?.open ? ' open' : ''}><summary><span>${titulo}</span><span class="chev" aria-hidden="true">›</span></summary>${html}</details>`;

export function htmlFila(p) {
  const sub = esc(p.categoria || '');
  const min = C.esDecimal(p.minimo) && C.cmp(p.minimo, '0') > 0 ? `mín. ${C.verCantidad(p.minimo)}` : '';
  return `<button class="inv-row" type="button" data-iv="abre-producto" data-id="${esc(p.id)}" data-estado="${esc(p.estado)}" aria-label="${esc(p.nombre)}: ${esc(C.verCantidad(p.stock))} en existencia${p.estado === 'agotado' ? ', agotado' : p.estado === 'bajo' ? ', bajo el mínimo' : ''}">
    <span class="inv-row-main"><b>${esc(p.nombre)}</b>${sub || pillEstado(p.estado) ? `<small>${sub}${pillEstado(p.estado)}</small>` : ''}</span>
    <span class="inv-qty"><strong>${esc(C.verCantidad(p.stock))}</strong><small>${esc(min)}</small></span></button>`;
}

export function htmlLista(E) {
  const filas = filasVisibles(E);
  if (E.cargando && !filas.length) return esqueleto();
  if (!filas.length) {
    if (E.error && !E.desdeSnapshot) return '';
    const sinCopia = !E.instantanea && !E.q && E.filtro === 'todo' && !E.cargando;
    const t = sinCopia ? 'La Caja todavía no ha enviado sus existencias.' : E.q ? `Nada coincide con «${esc(E.q)}».` : E.filtro === 'agotado' ? 'Nada está agotado.' : E.filtro === 'bajo' ? 'Nada está bajo el mínimo.' : 'No hay productos para mostrar.';
    return `<div class="empty"><p>${t}</p>${sinCopia ? '<small>Cuando la Caja esté abierta y en línea, aparecerán aquí.</small>' : ''}</div>`;
  }
  return filas.map(htmlFila).join('');
}

function htmlAvisoDatos(E, ahora) {
  if (E.cargando && !E.instantanea && !E.resumen) return '';
  const d = C.estadoDatos({ instantanea: E.instantanea, puente: E.puente, recibidoAt: E.recibidoAt, ahora, sinConexion: E.desconectado });
  if (d.nivel === 'ok') return '';
  return `<div class="notice ${d.nivel === 'sin' ? '' : 'warning'}" role="status" data-nivel="${d.nivel}">${esc(d.texto)}</div>`;
}

function htmlResumen(E, ahora) {
  const r = E.resumen;
  if (!r) return '';
  const d = C.estadoDatos({ instantanea: E.instantanea, puente: E.puente, recibidoAt: E.recibidoAt, ahora, sinConexion: E.desconectado });
  const caja = E.puente ? (E.puente.en_linea ? 'Caja en línea' : 'Caja sin conexión') : '';
  // En Conteo y Actividad basta el valor; si la copia está vieja o la Caja no responde, se sigue diciendo.
  if (E.pantalla !== 'existencias') return `<section class="card inv-resumen is-linea" aria-label="Resumen del inventario">
    <div class="info-line"><span>Valor al costo</span><strong class="num">${esc(C.pesos(r.valor_costo_centavos))}</strong></div>
    ${E.puente && !E.puente.en_linea ? `<span class="inv-pill" data-tono="warn">${caja}</span>` : ''}
    ${d.edad !== null && d.nivel !== 'ok' ? `<p class="inv-fresh" data-nivel="${d.nivel}"><span class="inv-dot" aria-hidden="true"></span>${esc(d.nivel === 'caja_fuera' ? d.texto : 'Datos de ' + C.haceCuanto(d.edad))}</p>` : ''}
  </section>`;
  return `<section class="card inv-resumen" aria-label="Resumen del inventario">
    <div class="inv-resumen-top"><div><div class="eyebrow">VALOR AL COSTO</div><div class="inv-valor num">${esc(C.pesos(r.valor_costo_centavos))}</div></div>
    ${caja ? `<span class="inv-pill" data-tono="${E.puente.en_linea ? 'ok' : 'warn'}">${caja}</span>` : ''}</div>
    <div class="inv-stats">
      <div><strong class="num">${esc(C.verCantidad(String(r.productos)))}</strong><small>productos</small></div>
      <div class="${r.bajos ? 'is-warn' : ''}"><strong class="num">${r.bajos}</strong><small>bajo mínimo</small></div>
      <div class="${r.agotados ? 'is-neg' : ''}"><strong class="num">${r.agotados}</strong><small>sin existencia</small></div>
    </div>
    ${d.edad !== null ? `<p class="inv-fresh" data-nivel="${d.nivel}"><span class="inv-dot" aria-hidden="true"></span>${esc(d.nivel === 'ok' || d.nivel === 'caja_fuera' ? d.texto : 'Datos de ' + C.haceCuanto(d.edad))}</p>` : ''}
  </section>`;
}

function htmlExistencias(E) {
  const cuenta = { bajo: E.resumen?.bajos, agotado: E.resumen?.agotados };
  const chips = FILTROS.map(([k, t]) => `<button type="button" class="chip ${E.filtro === k ? 'is-active' : ''}" data-iv="filtro" data-f="${k}" aria-pressed="${E.filtro === k}">${t}${cuenta[k] ? ` · ${cuenta[k]}` : ''}</button>`).join('');
  return `<div class="card inv-buscador">
    <div class="search-input-wrapper">${ico('search')}<input class="field-control" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" data-iv-in="q" data-k="q" value="${esc(E.q)}" placeholder="Nombre, código o categoría" aria-label="Buscar producto"></div>
    <div class="search-chips" role="group" aria-label="Filtrar existencias">${chips}</div>
    ${plegar('inv-orden', 'Más opciones', `<label class="inv-orden"><span>Ordenar por</span><select class="field-select" data-iv-in="orden" data-k="orden" aria-label="Ordenar por">${ORDENES.map(([k, t]) => `<option value="${k}"${E.orden === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`, E.orden !== 'nombre')}
  </div>
  ${E.error && !E.desdeSnapshot ? `<div class="notice warning" role="alert">${esc(E.error)} ${boton('recarga', 'Reintentar', 'text-link')}</div>` : ''}
  <div data-slot="lista">${htmlListaConMas(E)}</div>`;
}
export function htmlListaConMas(E) {
  return `<div class="card inv-lista" aria-live="polite">${htmlLista(E)}</div>${E.hayMas && !E.pendiente ? boton('mas', E.cargandoMas ? 'Cargando…' : 'Ver más productos', 'secondary-btn full', {}, E.cargandoMas ? ' disabled' : '') : ''}`;
}

function filaCola(e) {
  const rech = e.estado === 'rechazada';
  return `<article class="card small-card inv-cola${rech ? ' is-rechazada' : ''}" data-id="${esc(e.requestId)}">
    <div class="info-line"><span><b>${esc(e.titulo || 'Registro')}</b></span><span class="inv-pill" data-tono="${rech ? 'neg' : 'warn'}">${rech ? 'No se envió' : 'Por enviar'}</span></div>
    <p>${esc(e.detalle || '')}</p>
    <p class="inv-nota">${rech ? esc(e.error || 'No se aceptó.') : 'Guardado en este teléfono. Se envía solo en cuanto haya conexión; no se duplica.'}</p>
    <div class="btn-pair">${rech ? boton('reabre-cola', 'Reintentar', 'secondary-btn', { id: e.requestId }) : boton('envia-cola', 'Enviar ahora', 'secondary-btn', { id: e.requestId })}${boton('quita-cola', 'Quitar de la lista', 'secondary-btn', { id: e.requestId })}</div></article>`;
}

function filaTrabajo(t, ahora) {
  const st = C.estadoTrabajo(t.estado, t.tipo);
  const hace = C.haceCuanto(Math.max(0, Math.round((ahora - Date.parse(t.actualizado_en || t.creado_en)) / 1000)));
  return `<button class="inv-trab${t.requiere_accion ? ' is-accion' : ''}" type="button" data-iv="abre-trabajo" data-id="${esc(t.id)}">
    <span class="inv-row-main"><b>${esc(C.tituloTrabajo(t))}${t.n_lineas ? ' · ' + plural(t.n_lineas, 'línea', 'líneas') : ''}</b>
    <small>${esc(hace)}${t.error ? ' · ' + esc(t.error) : ''}</small></span>
    <span class="inv-pill" data-tono="${st.tono}">${esc(st.texto)}</span></button>`;
}

function htmlActividad(E, ahora) {
  const cola = E.cola.map(filaCola).join('');
  let trab;
  if (E.trabajosCargando && !E.trabajos.length) trab = esqueleto();
  else if (E.trabajosError && !E.trabajos.length) trab = `<div class="notice warning" role="alert">${esc(E.trabajosError)} ${boton('recarga-trabajos', 'Reintentar', 'text-link')}</div>`;
  else if (!E.trabajos.length) trab = '<div class="empty"><p>Todavía no hay registros desde el teléfono.</p><small>Lo que registre aquí o por foto aparecerá en esta lista, con su estado.</small></div>';
  else trab = `<div class="card inv-trabajos">${E.trabajos.map(t => filaTrabajo(t, ahora)).join('')}</div>`;
  return `${cola ? `<div class="section-head"><h2>Por enviar</h2></div>${cola}` : ''}<div class="section-head"><h2>Registros recientes</h2>${boton('recarga-trabajos', ico('refresh', 'sm') + '<span class="sr-only">Actualizar</span>', 'round-button', {}, ' aria-label="Actualizar registros"')}</div>${trab}`;
}

export function htmlPrincipal(E, ctx = {}) {
  const ahora = ctx.ahora ?? Date.now();
  if (E.sinServicio) return `<div class="card error-screen"><div class="error-symbol">!</div><p>El inventario desde el teléfono todavía no está disponible.</p><small>Se sigue llevando en la Caja, como siempre.</small>${boton('recarga', 'Reintentar')}</div>`;
  if (E.apagado) return `<div class="card error-screen"><div class="error-symbol">!</div><p>${esc(E.apagado)}</p><small>Un administrador puede encenderlo en SERVICIOS. Nada se pierde mientras tanto.</small>${boton('recarga', 'Reintentar')}</div>`;
  const accion = E.trabajos.filter(t => t.requiere_accion).length;
  const pend = E.cola.length;
  const enCurso = (E.conteo?.lista || []).filter(c => c.estado === 'contando' || c.estado === 'revision').length;
  const tabs = `<div class="sheet-tabs three inv-tabs" role="group" aria-label="Sección de inventario">
    <button type="button" class="${E.pantalla === 'existencias' ? 'active' : ''}" data-iv="pantalla" data-p="existencias" aria-pressed="${E.pantalla === 'existencias'}">Existencias</button>
    <button type="button" class="${E.pantalla === 'conteo' ? 'active' : ''}" data-iv="pantalla" data-p="conteo" aria-pressed="${E.pantalla === 'conteo'}">Conteo${enCurso ? ` <span class="inv-badge">${enCurso}</span>` : ''}</button>
    <button type="button" class="${E.pantalla === 'actividad' ? 'active' : ''}" data-iv="pantalla" data-p="actividad" aria-pressed="${E.pantalla === 'actividad'}">Actividad${accion + pend ? ` <span class="inv-badge">${accion + pend}</span>` : ''}</button></div>`;
  return `<div class="inv" data-inv>
    ${E.mensaje ? `<div class="notice" role="status">${esc(E.mensaje)}</div>` : ''}
    ${accion ? `<button class="notice inv-aviso-accion" type="button" data-iv="pantalla" data-p="actividad">${ico('check', 'sm')} ${plural(accion, 'propuesta espera su revisión', 'propuestas esperan su revisión')}</button>` : ''}
    ${htmlAvisoDatos(E, ahora)}
    ${E.cargando && !E.resumen ? `<section class="card inv-resumen">${esqueleto()}</section>` : htmlResumen(E, ahora)}
    <div class="inv-acciones">${boton('abre-registrar', `${ico('plus', 'sm')} Registrar`, 'primary-btn')}${boton('abre-foto', `${ico('camera', 'sm')} Con foto`, 'secondary-btn')}</div>
    ${tabs}
    ${E.pantalla === 'actividad' ? htmlActividad(E, ahora) : E.pantalla === 'conteo' ? htmlPantallaConteo(E, { ahora }) : htmlExistencias(E)}
  </div>`;
}

// ---- hojas ----

export function htmlResultados(res, accion = 'elige-prod', extra = {}) {
  if (res.cargando && !res.lista.length) return '<p class="inv-nota">Buscando…</p>';
  if (!res.lista.length) return res.q ? '<p class="inv-nota">Nada coincide. Pruebe con otra palabra o el código.</p>' : '';
  return `<div class="inv-res">${res.lista.slice(0, 8).map(p => `<button type="button" class="inv-res-fila" data-iv="${accion}" data-id="${esc(p.id)}"${datos(extra)}><span><b>${esc(p.nombre)}</b><small>${esc(p.categoria || '')}</small></span><span class="inv-qty"><strong>${esc(C.verCantidad(p.stock))}</strong><small>hay</small></span></button>`).join('')}</div>`;
}

function htmlLineaRegistro(l, i, modo) {
  const campos = modo === 'entrada'
    ? `<div class="inv-campos"><div><label class="field-label" for="iv-c${i}">Cantidad que llegó</label><input class="field-control" id="iv-c${i}" inputmode="decimal" autocomplete="off" placeholder="0" data-iv-in="linea" data-i="${i}" data-c="cantidad" data-k="l${i}c" value="${esc(l.cantidad)}"></div>
       <div><label class="field-label" for="iv-k${i}">Costo por unidad <small>(opcional)</small></label><input class="field-control" id="iv-k${i}" inputmode="decimal" autocomplete="off" placeholder="${esc(C.centavosATexto(l.costo_actual) || '0.00')}" data-iv-in="linea" data-i="${i}" data-c="costo" data-k="l${i}k" value="${esc(l.costo)}"></div></div>
       <p class="inv-nota">Sin costo, se usa el actual (${esc(C.pesos(l.costo_actual))}).</p>`
    : modo === 'salida'
      ? `<div class="inv-campos"><div><label class="field-label" for="iv-c${i}">Cantidad que sale</label><input class="field-control" id="iv-c${i}" inputmode="decimal" autocomplete="off" placeholder="0" data-iv-in="linea" data-i="${i}" data-c="cantidad" data-k="l${i}c" value="${esc(l.cantidad)}"></div></div>`
      : `<div class="inv-campos"><div><label class="field-label" for="iv-n${i}">Cantidad contada</label><input class="field-control" id="iv-n${i}" inputmode="decimal" autocomplete="off" placeholder="0" data-iv-in="linea" data-i="${i}" data-c="contado" data-k="l${i}n" value="${esc(l.contado)}"></div></div>`;
  return `<article class="card small-card inv-linea" data-i="${i}">
    <div class="info-line"><span><b>${esc(l.nombre)}</b><small class="inv-hay">Hay ${esc(C.verCantidad(l.stock_visto))}</small></span>${boton('quita-linea', ico('x', 'sm') + '<span class="sr-only">Quitar</span>', 'round-button', { i }, ` aria-label="Quitar ${esc(l.nombre)}"`)}</div>${campos}</article>`;
}

export function htmlHojaRegistrar(h) {
  if (h.paso === 'revisar') return htmlHojaRevisar(h);
  const t = `<div class="sheet-tabs inv-modos" role="group" aria-label="Tipo de registro">${C.MODOS.map(([k, n]) => `<button type="button" class="${h.modo === k ? 'active' : ''}" data-iv="modo" data-m="${k}" aria-pressed="${h.modo === k}">${n}</button>`).join('')}</div>`;
  const referencia = h.modo === 'entrada' ? campoTexto('referencia', 'Factura o referencia (opcional)', h.referencia, 'maxlength="60" autocomplete="off"') : '';
  const motivo = h.modo === 'entrada' ? ''
    : campoTexto('motivo', h.modo === 'salida' ? 'Motivo de la salida' : 'Motivo del ajuste', h.motivo, `maxlength="120" autocomplete="off" placeholder="${h.modo === 'salida' ? 'Ej.: merma, regalo, consumo propio' : 'Conteo físico'}"`);
  const cuerpoHtml = `<p class="sheet-sub">Usted confirma; la Caja lo registra.</p>
    ${t}<p class="inv-nota">${esc(MODO_AYUDA[h.modo])}</p>
    ${h.corrige ? `<div class="notice">Este ajuste corrige un registro anterior. El registro original no se borra: queda el historial completo.</div>` : ''}
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}
    <div data-slot="lineas">${h.lineas.map((l, i) => htmlLineaRegistro(l, i, h.modo)).join('') || '<div class="empty"><p>Aún no hay productos.</p><small>Busque abajo y toque el que quiera.</small></div>'}</div>
    <label class="field-label" for="iv-pq">Agregar producto</label>
    <input class="field-control" id="iv-pq" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Nombre, código o categoría" data-iv-in="pq" data-k="pq" value="${esc(h.busca.q)}">
    <div data-slot="resultados">${htmlResultados(h.busca)}</div>
    ${motivo}
    ${plegar('inv-registro', 'Más opciones', referencia + campoTexto('nota', 'Nota (opcional)', h.nota, 'maxlength="200" autocomplete="off"'), Boolean(h.nota || (referencia && h.referencia)))}`;
  return marcoHoja({ entrada: 'Registrar entrada', salida: 'Registrar salida', conteo: 'Registrar ajuste' }[h.modo], cuerpoHtml,
    `${boton('cierra-hoja', 'Cancelar')}${boton('revisa', 'Revisar', 'primary-btn')}`);
}

function htmlHojaRevisar(h) {
  const nombres = { entrada: 'entrada', salida: 'salida', conteo: 'ajuste' };
  const filas = h.vista.map(v => `<div class="info-line inv-rev"><span><b>${esc(v.nombre)}</b><small>${esc(C.verCantidad(v.antes))} → ${esc(C.verCantidad(v.despues))}${v.costo !== undefined ? ' · costo ' + esc(C.pesos(v.costo)) : ''}</small></span><strong class="inv-delta" data-signo="${C.cmp(v.delta, '0') >= 0 ? '+' : '-'}">${C.cmp(v.delta, '0') >= 0 ? '+' : ''}${esc(C.verCantidad(v.delta))}</strong></div>`).join('');
  const cuerpoHtml = `<p class="sheet-sub">Revise cada producto antes de enviar.</p>
    <div class="card inv-revision">${filas}</div>
    ${h.referencia ? `<p class="inv-nota">Referencia: ${esc(h.referencia)}</p>` : ''}${h.motivoFinal ? `<p class="inv-nota">Motivo: ${esc(h.motivoFinal)}</p>` : ''}${h.nota ? `<p class="inv-nota">Nota: ${esc(h.nota)}</p>` : ''}
    <div class="notice">Al confirmar, el registro se envía a la Caja y ella lo aplica. Si no hay internet, queda guardado en este teléfono y se envía solo, sin duplicarse. Las existencias que ve aquí se actualizan cuando la Caja las vuelve a enviar.</div>
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}`;
  return marcoHoja('Confirmar ' + nombres[h.modo], cuerpoHtml, `${boton('edita', 'Volver')}${boton('envia', 'Confirmar y enviar', 'primary-btn', {}, h.enviando ? ' disabled' : '')}`);
}

export function htmlHojaFoto(h, puente) {
  const noDisp = puente && (puente.en_linea === false || puente.foto_disponible === false);
  const motivoNo = puente?.en_linea === false ? 'La Caja no está en línea ahora: no puede leer la foto.' : 'La lectura por foto está apagada o sin cupo hoy en la Caja.';
  const ocupado = ['preparando', 'subiendo', 'creando'].includes(h.fase);
  const miniaturas = h.fotos.length ? `<div class="inv-fotos">${h.fotos.map((f, i) => `<figure class="inv-foto ${f.estado === 'error' ? 'is-error' : ''}"><img src="${esc(f.url)}" alt="Foto ${i + 1} de ${h.fotos.length}"><figcaption>${f.estado === 'subida' ? 'Subida' : f.estado === 'subiendo' ? 'Subiendo…' : f.estado === 'error' ? 'Falló' : `${Math.max(1, Math.round(f.size / 1024))} KB`}</figcaption>${ocupado ? '' : boton('quita-foto', ico('x', 'sm') + '<span class="sr-only">Quitar</span>', 'round-button', { i }, ` aria-label="Quitar foto ${i + 1}"`)}</figure>`).join('')}</div>` : '';
  const lleno = h.fotos.length >= MAX_FOTOS;
  const entrada = (tipo, cap, texto, icono) => `<label class="secondary-btn inv-file${lleno || ocupado ? ' is-off' : ''}">${ico(icono, 'sm')} ${texto}<input class="inv-file-in" type="file" accept="image/*"${cap ? ' capture="environment"' : ''}${cap ? '' : ' multiple'} data-iv-file="${tipo}"${lleno || ocupado ? ' disabled' : ''}></label>`;
  const progreso = { preparando: 'Preparando la foto…', subiendo: 'Subiendo la foto…', creando: 'Enviando a la Caja…' }[h.fase];
  const cuerpoHtml = `<p class="sheet-sub">La Caja lee la foto con IA y le devuelve una propuesta. <b>Nada se registra</b> hasta que usted la revise y confirme.</p>
    <div class="sheet-tabs inv-modos" role="group" aria-label="Qué está fotografiando">${C.TIPOS_FOTO.map(([k, n]) => `<button type="button" class="${h.tipoFoto === k ? 'active' : ''}" data-iv="tipo-foto" data-t="${k}" aria-pressed="${h.tipoFoto === k}"${ocupado ? ' disabled' : ''}>${n}</button>`).join('')}</div>
    ${noDisp ? `<div class="notice warning" role="status">${esc(motivoNo)} Puede registrar a mano.</div>` : ''}
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}
    ${miniaturas}
    <div class="inv-captura">${entrada('camara', true, 'Tomar foto', 'camera')}${entrada('galeria', false, 'Elegir de la galería', 'box')}</div>
    <p class="inv-nota">Hasta ${MAX_FOTOS} fotos, con buena luz.</p>
    ${plegar('inv-foto', 'Más opciones', `${campoTexto('nota', 'Nota (opcional)', h.nota, 'maxlength="200" autocomplete="off"')}<p class="inv-nota">Las fotos se reducen en el teléfono y se quitan los datos de ubicación antes de subirlas.</p>`, Boolean(h.nota))}
    ${progreso ? `<p class="inv-progreso" role="status"><span class="inv-spin" aria-hidden="true"></span>${progreso}</p>` : ''}`;
  return marcoHoja('Registrar con foto', cuerpoHtml,
    `${boton('cierra-hoja', 'Cancelar', 'secondary-btn', {}, ocupado ? ' disabled' : '')}${boton('envia-foto', h.error && h.requestId ? 'Reintentar' : 'Enviar a leer', 'primary-btn', {}, !h.fotos.length || noDisp || ocupado ? ' disabled' : '')}`);
}

export function htmlHojaProducto(h) {
  const p = h.producto, mv = h.movimientos;
  const filas = h.cargando ? esqueleto() : h.error ? `<div class="notice warning">${esc(h.error)}</div>` : !mv?.length ? '<div class="empty"><p>Sin movimientos recientes en la copia.</p></div>'
    : `<div class="card">${mv.map(m => `<div class="info-line inv-rev"><span><b>${esc(({ venta: 'Venta', anulacion: 'Anulación', entrada: 'Entrada', ajuste: 'Ajuste', devolucion: 'Devolución', ensamble: 'Ensamble', desarme: 'Desarme' })[m.tipo] || m.tipo)}</b><small>${esc(String(m.fecha || '').slice(0, 16).replace('T', ' '))}${m.motivo ? ' · ' + esc(m.motivo) : ''}</small></span><strong class="inv-delta" data-signo="${C.cmp(m.cantidad_delta, '0') >= 0 ? '+' : '-'}">${C.cmp(m.cantidad_delta, '0') >= 0 ? '+' : ''}${esc(C.verCantidad(m.cantidad_delta))}<small>queda ${esc(C.verCantidad(m.stock_resultante))}</small></strong></div>`).join('')}</div>`;
  return marcoHoja(p.nombre, `<div class="card inv-resumen"><div class="inv-resumen-top"><div><div class="eyebrow">EN EXISTENCIA</div><div class="inv-valor num">${esc(C.verCantidad(p.stock))}</div></div>${pillEstado(p.estado)}</div>
    <div class="inv-stats"><div><strong class="num">${esc(C.verCantidad(p.minimo))}</strong><small>mínimo</small></div><div><strong class="num">${esc(C.pesos(p.costo_centavos))}</strong><small>costo</small></div><div><strong class="num">${esc(C.pesos(p.valor_centavos))}</strong><small>valor</small></div></div></div>
    ${p.codigo_barras ? `<p class="inv-nota">Código: ${esc(p.codigo_barras)}</p>` : ''}<div class="section-head"><h2>Últimos movimientos</h2></div>${filas}`,
  `${boton('cierra-hoja', 'Cerrar')}${boton('abre-contexto', 'Contexto', 'secondary-btn', { id: p.id })}${boton('registra-de-producto', 'Registrar este producto', 'primary-btn', { id: p.id })}`);
}

// ---- trabajo (estado, propuesta editable) ----
function htmlPasos(t) {
  if (t.tipo !== 'foto' && t.tipo !== 'contexto_ia') return '';
  const PASOS = t.tipo === 'foto' ? PASOS_FOTO : PASOS_CTX;
  const orden = PASOS.map(x => x[0]);
  const idx = t.estado === 'aplicando' ? orden.indexOf('confirmado') : orden.indexOf(t.estado);
  const fin = ['aplicado'].includes(t.estado);
  return `<ol class="inv-pasos" aria-label="Avance">${PASOS.map(([k, n], i) => `<li class="${i < idx || fin ? 'hecho' : i === idx ? 'actual' : ''}" ${i === idx ? 'aria-current="step"' : ''}>${n}</li>`).join('')}</ol>`;
}

// «Viene por caja»: la cuenta a la vista y dos salidas; nunca convierte sin un toque y se puede deshacer.
function htmlCuentaCaja(l) {
  const v = l.decision === 'unidad' ? C.cuentaEnUnidades(l) : C.conversionDe(l), u = l.tipo_unidad;
  if (v.error !== undefined) return v.error ? `<p class="inv-nota is-warn">${esc(v.error)}</p>` : '';
  if (v.a_mano) return `<p class="inv-cuenta"><b>${esc(C.verCantidad(v.ahora.cantidad))} ${v.ahora.cantidad === '1' ? 'unidad' : 'unidades'}</b> × ${esc(C.pesos(v.ahora.costo))} = <b>${esc(C.pesos(v.ahora.total))}</b></p>
    <p class="inv-nota">${l.juntas.length ? 'Con lo juntado.' : 'Cambiado a mano.'} La factura trae ${esc(C.verCantidad(v.antes.cantidad))} ${C.nombrePresentacion(u, v.antes.cantidad)} × ${esc(C.verCantidad(v.factor))} = ${esc(C.verCantidad(v.cantidad))} a ${esc(C.pesos(v.costo))}.</p>`;
  const dif = v.diferencia ? `<p class="inv-nota">Por el redondeo, el total de la línea cambia ${esc(C.pesos(Math.abs(v.diferencia)))} ${v.diferencia > 0 ? 'de más' : 'de menos'}.</p>` : '';
  return `<p class="inv-cuenta">${esc(C.verCantidad(v.antes.cantidad))} ${C.nombrePresentacion(u, v.antes.cantidad)} × ${esc(C.verCantidad(v.factor))} = <b>${esc(C.verCantidad(v.cantidad))} unidades</b><br>${esc(C.pesos(v.antes.costo))} ${C.articuloPresentacion(u)} ${C.nombrePresentacion(u)} = <b>${esc(C.pesos(v.costo))} por unidad</b></p>${dif}`;
}
function htmlCaja(l, i) {
  if (!l.paquete) return '';
  const u = l.tipo_unidad, nom = C.nombrePresentacion(u);
  if (l.decision) {
    const deshace = l.juntas.length ? '' : boton('prop-caja-deshace', 'Deshacer', 'text-link', { i });
    return `<div class="inv-comp inv-caja"><div class="info-line"><span><small class="inv-leido">${l.decision === 'unidad' ? 'Pasado a unidades' : `Se deja por ${nom}`}</small></span>${deshace}</div>${l.decision === 'unidad' ? `<div data-slot="caja:${i}" aria-live="polite">${htmlCuentaCaja(l)}</div>` : '<p class="inv-nota">Se registrará la cantidad y el costo como están escritos aquí, sin pasarlos a unidades.</p>'}</div>`;
  }
  return `<div class="inv-comp inv-caja"><b class="inv-caja-titulo">Viene por ${nom}</b><label class="field-label" for="iv-pf${i}">¿Cuántas unidades trae ${C.articuloPresentacion(u)} ${nom}?</label>
    <input class="field-control" id="iv-pf${i}" inputmode="decimal" autocomplete="off" placeholder="Ej.: 12" data-iv-in="prop-linea" data-i="${i}" data-c="factor" data-k="p${i}f" value="${esc(l.factor)}">
    <div data-slot="caja:${i}" aria-live="polite">${htmlCuentaCaja(l)}</div>
    <div class="btn-pair">${boton('prop-caja-igual', 'Dejar como está', 'secondary-btn', { i })}${boton('prop-caja-unidad', 'Usar por unidad', 'secondary-btn is-ok', { i }, C.conversionDe(l).error === undefined ? '' : ' disabled')}</div></div>`;
}
function htmlCosto(l, i) {
  const v = C.comparaCosto(l);
  if (!v) return '';
  if (v.pct === null) return '<p class="inv-nota">Sin costo anterior.</p>';
  if (v.antes === v.nuevo) return '<p class="inv-nota">El costo no cambió.</p>';
  const pct = v.pct === 0 ? (v.nuevo > v.antes ? 'sube menos de 1 %' : 'baja menos de 1 %') : `${v.pct > 0 ? '+' : '−'}${Math.abs(v.pct)}&nbsp;%`;
  const visto = l.costo_visto === v.nuevo;
  return `<p class="inv-costo${v.sube || v.baja ? ' is-warn' : ''}">Costo actual ${esc(C.pesos(v.antes))} → <b>${esc(C.pesos(v.nuevo))}</b> (${pct})</p>${v.sube ? '<p class="inv-nota is-warn">Subió más de 10 %.</p>' : ''}
    ${v.baja ? `<p class="inv-nota is-warn">Bajó más de 30 %. Revise que la caja y la unidad no estén confundidas.</p>${boton('prop-costo-visto', visto ? `${ico('check', 'sm')} Costo revisado` : 'El costo está bien', visto ? 'secondary-btn is-ok' : 'secondary-btn', { i }, ` aria-pressed="${visto}"`)}` : ''}`;
}
const htmlPorque = l => { const t = C.porquesTexto(l); return t.length ? `<small class="inv-porque${l.includes('medida_distinta') ? ' is-warn' : ''}">${t.map(esc).join(' · ')}</small>` : ''; };
function htmlRepetida(prop, i, junta) {
  const l = prop.lineas[i], otra = C.repetidaCon(prop, i);
  if (otra < 0) return '';
  const v = C.juntaDe(prop, i, otra);
  if (junta && junta.i === i && v.error === undefined) return `<div class="inv-comp" role="group" aria-label="Juntar líneas repetidas"><p class="inv-cuenta">${v.partes.map(x => esc(C.verCantidad(x))).join(' + ')} = <b>${esc(C.verCantidad(v.cantidad))}</b><br>Costo promedio <b>${esc(C.pesos(v.costo))}</b></p>${v.diferencia ? `<p class="inv-nota">Por el redondeo, el total cambia ${esc(C.pesos(Math.abs(v.diferencia)))}.</p>` : ''}
    <div class="btn-pair">${boton('prop-junta-no', 'No juntar', 'secondary-btn')}${boton('prop-junta-si', 'Sí, juntar', 'secondary-btn is-ok', { i, id: String(otra) })}</div></div>`;
  return `<div class="inv-comp"><p class="inv-nota is-warn">«${esc(l.nombre)}» también está en el renglón ${otra + 1}.</p>${v.error !== undefined ? `<p class="inv-nota">${esc(v.error)}</p>` : boton('prop-junta', 'Juntar', 'secondary-btn', { i })}</div>`;
}
const leidoLinea = (l, i) => `<small class="inv-leido">Renglón ${i + 1}${l.unidad ? ` · «${esc(l.unidad)}»` : ''}</small><b>${esc(l.texto || '—')}</b>`;

function htmlLineaPropuesta(l, i, prop, h) {
  const { picker } = h;
  if (Number.isInteger(l.junta_en)) return `<article class="card small-card inv-linea is-junta" data-i="${i}" data-linea="${esc(l.linea_id)}"><div class="info-line"><span>${leidoLinea(l, i)}<small class="inv-porque">Juntada con el renglón ${l.junta_en + 1}</small></span>${boton('prop-separa', 'Separar', 'text-link', { i })}</div></article>`;
  if (l.aceptada && C.lineaLista(prop, i)) return `<article class="card small-card inv-linea is-lista" data-i="${i}" data-linea="${esc(l.linea_id)}"><div class="info-line"><span>${leidoLinea(l, i)}<small class="inv-porque">${ico('check', 'sm')} ${esc(l.crear ? l.crear.nombre : l.nombre)}<br>${esc(C.verCantidad(C.leeCantidad(l.cantidad)))} × ${esc(C.pesos(C.aCentavos(l.costo)))} = ${esc(subLinea(l))}</small></span>${boton('prop-abre', 'Editar', 'text-link', { i })}</div></article>`;
  const dud = l.dudosa && !l.revisada, motivos = C.motivosVivos(l);
  const producto = l.crear
    ? `<div class="inv-nuevo"><p class="inv-nota"><b>Producto nuevo.</b> Se creará en la Caja al confirmar.</p>
        ${campoPr(i, 'nombre', 'Nombre', l.crear.nombre, 'maxlength="120"')}${campoPr(i, 'codigo', 'Código de barras (opcional)', l.crear.codigo_barras, 'inputmode="numeric" maxlength="20"')}${campoPr(i, 'precio', 'Precio de venta (RD$)', l.crear.precio, 'inputmode="decimal"')}
        ${boton('prop-usa-existente', 'Usar un producto que ya existe', 'text-link', { i })}</div>`
    : l.producto_id ? `<div class="info-line inv-elegido"><span><small class="inv-leido">Producto en su inventario</small><b>${esc(l.nombre)}</b>${htmlPorque(l.porque)}</span>${boton('prop-cambia', 'Cambiar', 'text-link', { i })}</div>
        ${prop.admite && l.elegida ? `<label class="inv-recuerda"><input type="checkbox" data-iv-in="prop-recordar" data-i="${i}" data-k="p${i}r"${l.recordar ? ' checked' : ''}><span>Recordar para la próxima factura de este proveedor</span></label>` : ''}`
      : `<div class="inv-sin"><p class="inv-nota">Elija el producto:</p>${l.candidatos.map(c => boton('prop-elige', `<span>${esc(c.nombre)}${htmlPorque([].concat(c.porque ?? []))}</span> <small>${Math.round((c.puntaje || 0) * 100)}%</small>`, 'inv-cand', { i, id: c.id })).join('')}
        ${boton('prop-busca', 'Buscar otro', 'secondary-btn', { i })}${boton('prop-nuevo', 'Crear producto nuevo', 'secondary-btn', { i })}</div>`;
  const pick = picker && picker.i === i ? `<div class="inv-picker"><input class="field-control" type="search" autocomplete="off" placeholder="Buscar producto" aria-label="Buscar producto" data-iv-in="prop-pq" data-i="${i}" data-k="ppq${i}" value="${esc(picker.q)}"><div data-slot="resultados">${htmlResultados(picker, 'prop-elige', { i })}</div></div>` : '';
  const por = l.paquete && l.decision !== 'unidad' ? C.nombrePresentacion(l.tipo_unidad) : 'unidad';
  return `<article class="card small-card inv-linea${l.dudosa ? ' inv-dudosa' : ''}${l.incluida ? '' : ' is-fuera'}" data-i="${i}" data-linea="${esc(l.linea_id)}">
    <div class="info-line"><span>${leidoLinea(l, i)}</span>${boton('prop-incluye', l.incluida ? 'Quitar' : 'Incluir', 'text-link', { i })}</div>
    ${l.incluida ? `${motivos.length ? `<ul class="inv-motivos">${motivos.map(m => `<li>${esc(C.motivoTexto(m))}</li>`).join('')}</ul>` : ''}
      ${producto}${pick}${htmlCaja(l, i)}
      <div class="inv-campos"><div><label class="field-label" for="iv-pc${i}">Cantidad</label><input class="field-control" id="iv-pc${i}" inputmode="decimal" autocomplete="off" data-iv-in="prop-linea" data-i="${i}" data-c="cantidad" data-k="p${i}c" value="${esc(l.cantidad)}"></div>
      <div><label class="field-label" for="iv-pk${i}">Costo por ${por} (RD$)</label><input class="field-control" id="iv-pk${i}" inputmode="decimal" autocomplete="off" data-iv-in="prop-linea" data-i="${i}" data-c="costo" data-k="p${i}k" value="${esc(l.costo)}"></div></div>
      <p class="inv-nota">Línea: <b data-slot="sub:${i}">${esc(subLinea(l))}</b></p>
      <div data-slot="costo:${i}">${htmlCosto(l, i)}</div>
      <div data-slot="repe:${i}">${htmlRepetida(prop, i, h.junta)}</div>
      ${l.dudosa ? boton('prop-revisada', l.revisada ? `${ico('check', 'sm')} Revisada` : 'Ya la revisé', l.revisada ? 'secondary-btn is-ok' : 'secondary-btn', { i }, ` aria-pressed="${l.revisada}"`) : ''}` : '<p class="inv-nota">Esta línea no se registrará.</p>'}
    ${dud && l.incluida ? '<span class="inv-marca" aria-hidden="true">Revisar</span>' : ''}</article>`;
}
export function htmlCuentaLineas(prop) {
  const n = C.cuentaLineas(prop);
  return `<p class="inv-cuenta"><b>${plural(n.total, 'renglón', 'renglones')}:</b> ${plural(n.listas, 'listo', 'listos')}, ${n.faltan} por revisar${n.fuera ? `, ${n.fuera} fuera` : ''}</p>
    ${n.por_aceptar || n.faltan || prop.solo ? `<div class="btn-pair">${n.por_aceptar ? boton('prop-acepta', `Aceptar los listos (${n.por_aceptar})`, 'secondary-btn') : ''}${prop.solo ? boton('prop-solo', 'Ver todos', 'secondary-btn') : n.faltan ? boton('prop-solo', 'Ver solo los que faltan', 'secondary-btn') : ''}</div>` : ''}`;
}
const campoPr = (i, c, etiqueta, valor, extra = '') => `<label class="field-label" for="iv-n${c}${i}">${esc(etiqueta)}</label><input class="field-control" id="iv-n${c}${i}" data-iv-in="prop-nuevo-campo" data-i="${i}" data-c="${c}" data-k="n${i}${c}" value="${esc(valor)}" autocomplete="off" ${extra}>`;
function subLinea(l) {
  const c = C.leeCantidad(l.cantidad), k = C.aCentavos(l.costo);
  return c && k !== null ? C.pesos(C.valorEnCentavos(c, k)) : '—';
}

export function htmlPendientes(prop) {
  const p = C.pendientesDePropuesta(prop);
  return p.length ? `<div class="notice warning" role="status"><b>Falta para confirmar:</b><ul class="inv-pend">${p.slice(0, 6).map(x => `<li>${esc(x)}</li>`).join('')}${p.length > 6 ? `<li>y ${p.length - 6} más</li>` : ''}</ul></div>` : '<div class="notice" role="status">Todo revisado. Al confirmar, la Caja registrará solo las líneas que dejó.</div>';
}
export function htmlConfirmaPie(prop, h) {
  const n = prop.lineas.filter(l => l.incluida).length;
  const bloqueada = C.propuestaBloqueada(prop);
  const listo = C.pendientesDePropuesta(prop).length === 0;
  return `${boton('rechaza-abre', 'Rechazar', 'secondary-btn')}${bloqueada ? '' : boton('prop-confirma', `Confirmar ${plural(n, 'línea', 'líneas')}`, 'primary-btn', {}, (listo && !h.enviando ? '' : ' disabled') + ' data-slot="btn-confirma"')}`;
}

function htmlPropuesta(h) {
  const prop = h.prop, d = prop.documento;
  const suma = C.totalLineas(prop), total = d?.total_centavos;
  const difiere = C.sumaDifiere(prop);
  const bloqueada = C.propuestaBloqueada(prop);
  return `<div class="notice inv-banner"><b>Esto es una propuesta.</b> No se ha registrado nada. Corrija lo que haga falta y confirme.</div>
    ${prop.resumen ? `<p class="inv-nota">${esc(prop.resumen)}</p>` : ''}
    ${bloqueada ? `<div class="notice warning" role="alert">${prop.estado === 'duplicado' ? 'Parece una factura que ya se leyó antes. Puede rechazarla.' : 'La foto no se leyó. Puede rechazarla y registrar a mano.'}</div>` : ''}
    <div class="card small-card inv-doc">
      ${d ? `<div class="info-line"><span>Proveedor leído</span><strong>${esc(prop.proveedor_texto || 'No se leyó')}</strong></div>
      ${d.fecha ? `<div class="info-line"><span>Fecha</span><strong>${esc(d.fecha)}</strong></div>` : ''}
      ${Number.isSafeInteger(total) ? `<div class="info-line"><span>Total de la factura</span><strong class="num">${esc(C.pesos(total))}</strong></div>` : ''}` : ''}
      <div class="info-line"><span>Suma de las líneas</span><strong class="num${difiere ? ' is-warn' : ''}" data-slot="suma-prop">${esc(C.pesos(suma))}</strong></div>
      ${difiere ? '<p class="inv-nota is-warn" data-slot="suma-aviso">La suma no coincide con el total de la factura: revise cantidades y costos.</p>' : '<p class="inv-nota" data-slot="suma-aviso"></p>'}
      ${campoTexto('referencia', 'Factura o referencia', prop.referencia, 'maxlength="60" autocomplete="off"')}
      ${campoTexto('nota', 'Nota (opcional)', prop.nota, 'maxlength="200" autocomplete="off"')}
    </div>
    ${bloqueada ? '' : `<div class="section-head"><h2>Renglones</h2><small>${prop.lineas.length}</small></div><div class="inv-renglones" data-slot="cuenta-prop" role="status">${htmlCuentaLineas(prop)}</div>
    <p class="inv-nota">El precio de venta se revisa en la Caja después de registrar.</p>
    ${prop.lineas.map((l, i) => (!prop.solo || prop.solo.includes(i) ? htmlLineaPropuesta(l, i, prop, h) : '')).join('')}
    <div data-slot="pend">${htmlPendientes(prop)}</div>`}
    ${h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : ''}
    ${h.rechazo ? `<div class="card small-card inv-rechazo">${campoTexto('motivo-rechazo', 'Motivo del rechazo', h.rechazo.motivo, 'maxlength="200" autocomplete="off" placeholder="Ej.: foto de otra factura"')}<div class="btn-pair">${boton('rechaza-cierra', 'No rechazar')}${boton('rechaza-envia', 'Rechazar propuesta', 'secondary-btn', {}, h.enviando ? ' disabled' : '')}</div></div>` : ''}`;
}

export function htmlHojaTrabajo(h, ctx = {}) {
  const t = h.t;
  if (!t) return marcoHoja('Registro', h.error ? `<div class="notice warning" role="alert">${esc(h.error)}</div>` : esqueleto(), boton('cierra-hoja', 'Cerrar'));
  const st = C.estadoTrabajo(t.estado, t.tipo);
  const ahora = ctx.ahora ?? Date.now();
  const titulo = t.tipo === 'foto' ? 'Foto para inventario' : t.tipo === 'manual' ? (t.subtipo === 'entrada' ? 'Entrada de inventario' : 'Ajuste de inventario') : C.tituloTrabajo(t);
  const esCtx = t.tipo === 'contexto_ia';
  const cabeza = `<div class="inv-estado"><span class="inv-pill" data-tono="${st.tono}">${esc(st.texto)}</span>${t.creado_en ? `<small>${esc(C.haceCuanto(Math.round((ahora - Date.parse(t.creado_en)) / 1000)))}</small>` : ''}</div>${htmlPasos(t)}`;
  let cuerpoHtml = cabeza;
  let pie = boton('cierra-hoja', 'Cerrar');
  if (t.estado === 'propuesta' && h.prop) { cuerpoHtml += htmlPropuesta(h); pie = htmlConfirmaPie(h.prop, h); }
  else if (t.estado === 'propuesta' && h.ctxProp) { cuerpoHtml += htmlPropuestaContexto(h, ctx.ctxHtml || {}); pie = htmlConfirmaPieCtx(h.ctxProp, h); }
  else {
    if (C.estadoTrabajo(t.estado).vivo) cuerpoHtml += `<p class="inv-progreso" role="status"><span class="inv-spin" aria-hidden="true"></span>${esc(t.estado === 'recibido' ? (esCtx ? 'Su pedido está en la cola. La Caja lo tomará en cuanto pueda; puede cerrar esta ventana.' : t.tipo === 'foto' ? 'La foto está en la cola. La Caja la tomará en cuanto pueda; puede cerrar esta ventana.' : 'Está en la cola. La Caja lo tomará en cuanto pueda; puede cerrar esta ventana.') : t.estado === 'leyendo' ? (esCtx ? 'La IA de la Caja está preparando una propuesta. Suele tardar unos segundos.' : 'La Caja está leyendo la foto. Suele tardar unos segundos.') : t.estado === 'vencido' ? 'La Caja no respondió a tiempo. Se reintentará sola.' : t.tipo === 'conteo' || t.tipo === 'reporte' || t.tipo === 'contexto' ? 'La Caja lo está aplicando. Puede cerrar esta ventana.' : 'La Caja está aplicando el registro. Puede cerrar esta ventana.')}</p>`;
    if (['recibido', 'leyendo'].includes(t.estado)) pie = `${boton('cierra-hoja', 'Cerrar')}${boton('cancela-trabajo', 'Cancelar envío', 'secondary-btn', {}, h.enviando ? ' disabled' : '')}`;
    if (t.estado === 'confirmado' || t.estado === 'aplicando') cuerpoHtml += '<div class="notice">Ya está en manos de la Caja. Las existencias de esta pantalla se actualizan cuando la Caja las vuelve a enviar.</div>';
    if (t.estado === 'aplicado' && t.tipo !== 'foto' && t.tipo !== 'manual') {
      cuerpoHtml += `<div class="notice" role="status">${esc(t.tipo === 'contexto_ia' ? 'La Caja aplicó lo que usted confirmó.' : 'Listo en la Caja.')}</div>`;
    } else if (t.estado === 'aplicado') {
      cuerpoHtml += `<div class="card small-card"><div class="info-line"><span>Folio en la Caja</span><strong>${esc(t.resultado?.folio || '—')}</strong></div><div class="info-line"><span>Productos</span><strong>${t.resultado?.lineas?.length ?? t.n_lineas ?? 0}</strong></div></div>
        <p class="inv-nota">Un registro aplicado no se borra ni se edita. Si algo quedó mal, haga un ajuste con motivo: queda anotado como corrección.</p>`;
      pie = `${boton('cierra-hoja', 'Cerrar')}${boton('corrige', 'Corregir con un ajuste', 'secondary-btn', { id: t.id })}`;
    }
    if (t.error && t.estado !== 'aplicado') cuerpoHtml += `<div class="notice warning" role="alert">${esc(t.error)}</div>`;
    if (['sin_cupo', 'ilegible', 'fallo_lectura'].includes(t.estado)) pie = esCtx ? `${boton('cierra-hoja', 'Cerrar')}${boton('ctx-abre-ia', 'Probar otra vez', 'primary-btn')}` : `${boton('cierra-hoja', 'Cerrar')}${boton('registra-a-mano', 'Registrar a mano', 'primary-btn')}`;
    if (h.error) cuerpoHtml += `<div class="notice warning" role="alert">${esc(h.error)}</div>`;
  }
  if (h.historial?.length) cuerpoHtml += `<details class="inv-historial"><summary>Historial del registro</summary><ol>${h.historial.map(e => `<li><b>${esc(C.estadoTrabajo(e.a, t.tipo).texto)}</b> <small>${esc(String(e.en || '').slice(0, 16).replace('T', ' '))}</small>${e.detalle ? `<br><small>${esc(e.detalle)}</small>` : ''}</li>`).join('')}</ol></details>`;
  return marcoHoja(titulo, cuerpoHtml, pie);
}

export function htmlHoja(E, ctx = {}) {
  const h = E.hoja;
  if (!h) return '';
  if (h.tipo === 'registrar') return htmlHojaRegistrar(h);
  if (h.tipo === 'foto') return htmlHojaFoto(h, E.puente);
  if (h.tipo === 'producto') return htmlHojaProducto(h);
  if (h.tipo === 'trabajo') return htmlHojaTrabajo(h, ctx);
  if (h.tipo === 'conteo-nuevo') return htmlHojaConteoNuevo(h, ctx);
  if (h.tipo === 'conteo') return htmlHojaConteo(h, ctx.cnt || {});
  if (h.tipo === 'reporte') return htmlHojaReporte(E.conteo, ctx.ahora);
  if (h.tipo === 'contexto') return htmlHojaContexto(h, { puente: E.puente });
  if (h.tipo === 'contexto-ia') return htmlHojaContextoIa(h, { puente: E.puente });
  return '';
}

// ---- tarjeta rápida del Resumen: solo aparece si hay algo que atender ----
export function htmlTarjetaInicio(datosIni, ahora = Date.now()) {
  if (!datosIni?.resumen) return '';
  const r = datosIni.resumen, cn = datosIni.conteo || null, rp = datosIni.reporte || null;
  const hayReporte = !!(rp && rp.ventas_afectadas > 0);
  if (!r.bajos && !r.agotados && !cn && !hayReporte) return '';
  const edad = C.edadDatos({ instantanea: datosIni.instantanea, recibidoAt: datosIni.recibidoAt, ahora });
  const viejo = edad !== null && edad > C.VENCE_SEG;
  const partes = [
    r.bajos ? `<b class="num">${r.bajos}</b> bajo mínimo` : '',
    r.agotados ? `<b class="num">${r.agotados}</b> sin existencia` : '',
    cn ? `Conteo en curso: ${esc(cn.nombre)} (${cn.contados} de ${cn.total})` : '',
    hayReporte ? `<b class="num">${rp.ventas_afectadas}</b> ${rp.ventas_afectadas === 1 ? 'venta' : 'ventas'} sin descontar` : '',
    viejo ? `Datos de ${esc(C.haceCuanto(edad))}` : '',
  ].filter(Boolean).join(' · ');
  return `<section class="card inv-home" aria-label="Inventario"><button class="setting-row" type="button" data-do="route" data-route="inventario"><span class="row-copy"><b>${r.bajos || r.agotados ? 'Inventario por reponer' : 'Inventario'}</b><small>${partes}</small></span><span class="chev" aria-hidden="true">›</span></button></section>`;
}

// ============================================================ lógica

function filasVisibles(E) {
  // Mientras el servidor contesta, se filtra al instante lo que ya se conoce; luego manda la respuesta del servidor.
  if (E.pendiente) return C.filtraLocal([...E.cat.values()], { q: E.q, filtro: E.filtro, orden: E.orden });
  return E.filas.filter(p => C.pasaFiltro(p, E.filtro));
}

const nuevaBusqueda = () => ({ q: '', lista: [], cargando: false });
const SNAP = uid => `dcarela-inv-snap-v1:${uid || 'sin-sesion'}`;
const MAX_SNAP = 400;

export function crea(deps) {
  const ahora = deps.ahora || (() => Date.now());
  const uid = deps.uid || (() => '');
  const nuevoId = deps.nuevoId || C.nuevoId;
  const almacen = deps.almacen || null;
  const cola = crearCola({ almacen, uid, ahora });
  const E = {
    pantalla: 'existencias', q: '', filtro: 'todo', orden: 'nombre',
    filas: [], total: 0, pagina: 0, hayMas: false, resumen: null, instantanea: null, puente: null, recibidoAt: 0,
    cargando: false, cargandoMas: false, error: null, apagado: null, sinServicio: false, desconectado: false, desdeSnapshot: false, pendiente: false,
    trabajos: [], trabajosCargando: false, trabajosError: null, cola: [], mensaje: null, hoja: null,
    cat: new Map(), seguimiento: new Set(),
  };
  let serie = 0;
  const usa = async cuerpoPeticion => deps.pedir(cuerpoPeticion);
  const sinRed = e => !e?.status;
  const avisa = () => { try { deps.alCambiar?.(); } catch { /* la pantalla se repinta sola después */ } };
  const refrescaCola = () => { E.cola = cola.lista().map(e => ({ ...e, titulo: e.resumen?.titulo, detalle: e.resumen?.detalle })); };
  const recuerda = filas => { for (const p of filas) E.cat.set(p.id, p); };

  // ---- instantánea local para cuando no hay conexión ----
  function guardaSnapshot() {
    if (!almacen) return;
    try { almacen.setItem(SNAP(uid()), JSON.stringify({ t: ahora(), resumen: E.resumen, instantanea: E.instantanea, puente: E.puente, filas: [...E.cat.values()].slice(0, MAX_SNAP) })); } catch { /* sin espacio: no pasa nada */ }
  }
  function leeSnapshot() {
    if (!almacen) return false;
    try {
      const s = JSON.parse(almacen.getItem(SNAP(uid())) || 'null');
      if (!s || !Array.isArray(s.filas) || !s.resumen) return false;
      recuerda(s.filas);
      Object.assign(E, { resumen: s.resumen, instantanea: s.instantanea, puente: s.puente, recibidoAt: s.t, desdeSnapshot: true, filas: C.ordena(s.filas, 'nombre').slice(0, 50), hayMas: false });
      return true;
    } catch { return false; }
  }

  async function cargar({ silencioso = false } = {}) {
    const mi = ++serie;
    E.cargando = !silencioso; E.pagina = 0; E.pendiente = !!(E.q || E.filtro !== 'todo');
    try {
      const r = await usa(C.cuerpo.existencias({ q: E.q, soloBajos: E.filtro !== 'todo', orden: E.orden, pagina: 0 }));
      if (mi !== serie) return;
      if (r?.ok !== true) throw new Error('El inventario no respondió.');
      Object.assign(E, { filas: r.productos || [], total: r.total ?? 0, hayMas: r.hay_mas === true, instantanea: r.instantanea, puente: r.puente, aviso: r.aviso || null, recibidoAt: ahora(), error: null, apagado: null, sinServicio: false, desconectado: false, desdeSnapshot: false, pendiente: false });
      if (r.resumen) E.resumen = r.resumen;
      recuerda(E.filas);
      if (!E.q && E.filtro === 'todo' && E.pagina === 0) guardaSnapshot();
    } catch (e) {
      if (mi !== serie) return;
      E.pendiente = false;
      E.sinServicio = C.sinServicio(e);
      if (E.sinServicio) E.error = null;
      else if (e?.status === 409) { E.apagado = C.mensajeDe(e, 'El inventario desde el teléfono no está activado.'); E.error = null; }
      else if (sinRed(e)) {
        E.desconectado = true;
        if (!E.resumen) leeSnapshot();
        E.error = E.resumen ? null : 'Sin conexión: no se pudo leer el inventario.';
        if (E.resumen) { E.mensaje = null; E.filas = C.filtraLocal([...E.cat.values()], { q: E.q, filtro: E.filtro, orden: E.orden }).slice(0, 50); E.desdeSnapshot = true; }
      } else E.error = C.mensajeDe(e, 'No se pudo leer el inventario. Intente otra vez.');
    } finally { if (mi === serie) E.cargando = false; }
  }
  async function cargarMas() {
    if (E.cargandoMas || !E.hayMas) return;
    const mi = serie;
    E.cargandoMas = true;
    try {
      const r = await usa(C.cuerpo.existencias({ q: E.q, soloBajos: E.filtro !== 'todo', orden: E.orden, pagina: E.pagina + 1 }));
      if (mi !== serie) return;
      if (r?.ok === true) { E.pagina += 1; const vistos = new Set(E.filas.map(p => p.id)); E.filas = [...E.filas, ...(r.productos || []).filter(p => !vistos.has(p.id))]; E.hayMas = r.hay_mas === true; recuerda(r.productos || []); }
    } catch (e) { E.mensaje = C.mensajeDe(e, 'No se pudieron cargar más productos.'); } finally { E.cargandoMas = false; }
  }
  async function cargaTrabajos() {
    E.trabajosCargando = true;
    try {
      const r = await usa(C.cuerpo.trabajos({ limite: 30 }));
      if (r?.ok !== true) throw new Error('No respondió.');
      E.trabajos = r.trabajos || []; E.trabajosError = null;
    } catch (e) { E.trabajosError = e?.status === 409 ? C.mensajeDe(e) : sinRed(e) ? 'Sin conexión: no se pudo leer la lista de registros.' : C.mensajeDe(e, 'No se pudo leer la lista de registros.'); } finally { E.trabajosCargando = false; }
  }
  async function vaciaCola() {
    const r = await vaciaManual();
    try { await cnt.vaciaConteos(); } catch { /* lo contado se reintenta en el siguiente sondeo */ }
    return r;
  }
  async function vaciaManual() {
    refrescaCola();
    if (!cola.pendientes().length) return { enviados: [], rechazados: [], quedan: 0, sinRed: false };
    if (deps.enLinea && deps.enLinea() === false) return { enviados: [], rechazados: [], quedan: cola.pendientes().length, sinRed: true };
    const r = await cola.vacia(e => usa({ ...e.cuerpo }));
    for (const x of r.enviados) E.seguimiento.add(x.requestId);
    refrescaCola();
    if (r.enviados.length) { E.mensaje = r.enviados.length === 1 ? 'Enviado a la Caja. Aparece en «Actividad».' : `${r.enviados.length} registros enviados a la Caja.`; await cargaTrabajos(); }
    return r;
  }

  // Costo de hoy de cada producto elegido (solo si ya se conoce; no se inventa ni se pide aparte).
  function ponCostos(prop) { for (const l of prop?.lineas || []) l.costo_actual = C.costoDeHoy(l, E.cat); }
  // Cambiar o quitar una línea a la que se juntaron otras las separa primero: ninguna se pierde sin que se vea.
  const suelta = (prop, l) => { if (l.juntas.length) C.separaLinea(prop, l.juntas[0].j); };

  // ---- trabajo abierto ----
  async function abreTrabajo(id, { silencioso = false } = {}) {
    if (!silencioso) { E.hoja = { tipo: 'trabajo', id, t: null, historial: [], prop: null, ctxProp: null, picker: null, rechazo: null, error: null, enviando: false }; avisa(); }
    try {
      const r = await usa(C.cuerpo.trabajo(id));
      if (r?.ok !== true || !r.trabajo) throw new Error('No respondió.');
      const h = E.hoja;
      if (!h || h.tipo !== 'trabajo' || h.id !== id) return;
      const anterior = h.t;
      h.t = r.trabajo; h.historial = r.historial || []; h.error = null;
      if (r.trabajo.estado === 'propuesta' && r.trabajo.tipo === 'contexto_ia') {
        if (!h.ctxProp || h.ctxProp.version !== r.trabajo.version_propuesta || h.ctxProp.id !== id) h.ctxProp = C.editableDeContexto(r.trabajo);
        h.prop = null;
      } else if (r.trabajo.estado === 'propuesta') {
        // Lo que el dueño ya editó se conserva mientras la propuesta sea la misma versión.
        if (!h.prop || h.prop.version !== r.trabajo.version_propuesta || h.prop.id !== id) { h.prop = C.editableDePropuesta(r.trabajo); h.junta = null; }
        ponCostos(h.prop);
      } else { h.prop = null; h.ctxProp = null; }
      if (anterior && anterior.estado !== r.trabajo.estado) E.seguimiento.add(id);
    } catch (e) {
      if (E.hoja?.tipo === 'trabajo' && E.hoja.id === id) { E.hoja.error = e?.status === 404 ? 'Este registro ya no existe.' : sinRed(e) ? 'Sin conexión. Se vuelve a intentar solo.' : C.mensajeDe(e, 'No se pudo leer el registro.'); }
    }
  }

  // ---- buscadores de producto (hoja de registro y selector de la propuesta) ----
  async function buscaProductos(estadoBusqueda, q) {
    estadoBusqueda.q = q;
    const t = String(q || '').trim();
    estadoBusqueda.lista = t ? C.filtraLocal([...E.cat.values()], { q: t }).filter(p => p.estado !== undefined).slice(0, 8) : [];
    if (!t) { estadoBusqueda.cargando = false; return; }
    estadoBusqueda.cargando = true;
    try {
      const r = await usa(C.cuerpo.existencias({ q: t, soloBajos: false, orden: 'nombre', pagina: 0 }));
      if (estadoBusqueda.q !== q) return;
      if (r?.ok === true) { recuerda(r.productos || []); estadoBusqueda.lista = (r.productos || []).slice(0, 8); }
    } catch { /* se queda con lo conocido */ } finally { if (estadoBusqueda.q === q) estadoBusqueda.cargando = false; }
  }

  const nuevaHojaRegistro = (modo = 'entrada', extra = {}) => ({ tipo: 'registrar', modo, lineas: [], referencia: '', motivo: '', nota: '', paso: 'editar', corrige: null, busca: nuevaBusqueda(), error: null, vista: [], enviando: false, ...extra });
  const lineaDe = p => ({ producto_id: p.id, nombre: p.nombre, stock_visto: p.stock, costo_actual: p.costo_centavos, cantidad: '', costo: '', contado: '' });

  const cnt = crearConteo({ E, usa, deps, ahora, uid, nuevoId, almacen, avisa, recuerda });
  const ctxC = crearContexto({ E, usa, deps, ahora, nuevoId, avisa, recuerda, abreTrabajo, cargaTrabajos, cargaCtxConteo: pid => cnt.S.ctxProd.delete(pid) });

  const A = {
    pantalla: async (_, { p }) => {
      E.pantalla = p === 'actividad' ? 'actividad' : p === 'conteo' ? 'conteo' : 'existencias'; E.mensaje = null;
      if (E.pantalla === 'actividad') { refrescaCola(); await cargaTrabajos(); }
      if (E.pantalla === 'conteo') { if (!cnt.S.cargado) { avisa(); await cnt.cargaInicial(); } else { await Promise.all([cnt.cargaLista({ silencioso: true }), cnt.cargaReporte({ silencioso: true })]); } }
    },
    filtro: async (_, { f }) => { E.filtro = ['bajo', 'agotado'].includes(f) ? f : 'todo'; E.pendiente = true; avisa(); await cargar({ silencioso: true }); },
    orden: async ({ valor }) => { E.orden = ['faltante', 'valor'].includes(valor) ? valor : 'nombre'; E.pendiente = true; avisa(); await cargar({ silencioso: true }); },
    q: ({ valor }) => { E.q = String(valor || '').slice(0, 60); E.pendiente = true; return 'lista'; },
    consulta: async () => { await cargar({ silencioso: true }); return 'lista'; },
    mas: async () => { await cargarMas(); },
    recarga: async () => { E.error = null; E.apagado = null; E.sinServicio = false; E.mensaje = null; await cargar(); await cargaTrabajos(); },
    'recarga-trabajos': async () => { await cargaTrabajos(); },
    // cola local
    'envia-cola': async () => { await vaciaCola(); },
    'reabre-cola': async (_, { id }) => { cola.reabre(id); await vaciaCola(); },
    'quita-cola': async (_, { id }) => { cola.quita(id); refrescaCola(); },
    // hoja de registro manual
    'abre-registrar': async (_, { modo } = {}) => { E.mensaje = null; E.hoja = nuevaHojaRegistro(['salida', 'conteo'].includes(modo) ? modo : 'entrada'); },
    'registra-de-producto': async (_, { id }) => {
      const p = E.cat.get(id);
      E.hoja = nuevaHojaRegistro('entrada');
      if (p) E.hoja.lineas.push(lineaDe(p));
    },
    'registra-a-mano': async () => { E.hoja = nuevaHojaRegistro('entrada'); },
    corrige: async (_, { id }) => { E.hoja = nuevaHojaRegistro('conteo', { corrige: id, motivo: 'Corrección del registro ' + String(id).slice(0, 8) }); },
    modo: async (_, { m }) => { const h = E.hoja; if (h?.tipo !== 'registrar') return; h.modo = ['salida', 'conteo'].includes(m) ? m : 'entrada'; h.error = null; if (h.modo === 'conteo' && !h.motivo) h.motivo = ''; },
    campo: ({ valor }, { c }) => {
      const h = E.hoja; if (!h) return 'ninguno';
      if (h.tipo === 'registrar' && ['referencia', 'motivo', 'nota'].includes(c)) h[c] = valor;
      else if (h.tipo === 'foto' && c === 'nota') h.nota = valor;
      else if (h.tipo === 'trabajo') { if (c === 'motivo-rechazo' && h.rechazo) h.rechazo.motivo = valor; else if (h.prop && ['referencia', 'nota'].includes(c)) h.prop[c] = valor; }
      return 'ninguno';
    },
    linea: ({ valor }, { i, c }) => { const l = E.hoja?.lineas?.[Number(i)]; if (l && ['cantidad', 'costo', 'contado'].includes(c)) l[c] = valor; return 'ninguno'; },
    pq: async ({ valor }) => { const h = E.hoja; if (h?.tipo !== 'registrar') return 'ninguno'; h.busca.q = valor; h.busca.lista = valor.trim() ? C.filtraLocal([...E.cat.values()], { q: valor }).slice(0, 8) : []; h.busca.cargando = !!valor.trim(); return 'resultados'; },
    'pq-remoto': async () => { const h = E.hoja; if (h?.tipo === 'registrar') { await buscaProductos(h.busca, h.busca.q); return 'resultados'; } return 'ninguno'; },
    'elige-prod': async (_, { id }) => {
      const h = E.hoja, p = E.cat.get(id);
      if (h?.tipo !== 'registrar' || !p) return;
      if (h.lineas.some(l => l.producto_id === id)) { h.error = `«${p.nombre}» ya está en la lista.`; return; }
      if (h.lineas.length >= C.MAX_LINEAS_MANUAL) { h.error = `Máximo ${C.MAX_LINEAS_MANUAL} productos por registro.`; return; }
      if (p.estado === undefined) return;
      h.lineas.push(lineaDe(p)); h.busca = nuevaBusqueda(); h.error = null;
    },
    'quita-linea': async (_, { i }) => { const h = E.hoja; if (h?.tipo === 'registrar') h.lineas.splice(Number(i), 1); },
    revisa: async () => {
      const h = E.hoja; if (h?.tipo !== 'registrar') return;
      const r = C.armaManual({ modo: h.modo, lineas: h.lineas, motivo: h.motivo });
      if (!r.ok) { h.error = r.error; return; }
      Object.assign(h, { error: null, paso: 'revisar', armado: r, vista: r.resumen, motivoFinal: h.modo === 'entrada' ? '' : (String(h.motivo).trim() || 'Conteo físico') });
    },
    edita: async () => { const h = E.hoja; if (h?.tipo === 'registrar') { h.paso = 'editar'; h.error = null; } },
    envia: async () => {
      const h = E.hoja; if (h?.tipo !== 'registrar' || h.paso !== 'revisar' || h.enviando || !h.armado?.ok) return;
      if (String(h.referencia).length > 60 || String(h.nota).length > 200) { h.error = 'La referencia o la nota es demasiado larga.'; return; }
      const requestId = nuevoId();
      const cuerpoManual = C.cuerpo.trabajoManual({ requestId, tipo: h.armado.tipo, referencia: h.modo === 'entrada' ? h.referencia : '', nota: h.nota, lineas: h.armado.lineas, corrigeId: h.corrige });
      const titulo = { entrada: 'Entrada', salida: 'Salida', conteo: 'Ajuste por conteo' }[h.modo];
      // Primero se guarda en el teléfono: si se corta la conexión, el registro no se pierde y no se duplica al reintentar.
      const guardado = cola.agrega({ requestId, kind: 'manual', cuerpo: cuerpoManual, resumen: { titulo, detalle: `${plural(h.armado.lineas.length, 'producto', 'productos')}${h.referencia && h.modo === 'entrada' ? ' · ' + h.referencia : ''}` } });
      if (!guardado) { h.error = 'No hay espacio para guardar el registro en este teléfono. Envíe o quite los que están por enviar.'; return; }
      E.hoja = null; E.pantalla = 'actividad'; E.mensaje = 'Guardado en este teléfono. Enviando a la Caja…';
      refrescaCola();
      const r = await vaciaCola();
      if (r.rechazados.length) E.mensaje = 'No se aceptó el registro: ' + r.rechazados[0].error;
      else if (cola.pendientes().length) E.mensaje = 'Quedó guardado en este teléfono y se enviará solo en cuanto haya conexión. No se duplica.';
      await cargaTrabajos();
    },
    // hoja de producto
    'abre-producto': async (_, { id }) => {
      const p = E.cat.get(id); if (!p) return;
      E.hoja = { tipo: 'producto', producto: p, movimientos: null, cargando: true, error: null };
    },
    'carga-movimientos': async () => {
      const h = E.hoja; if (h?.tipo !== 'producto') return;
      try { const r = await usa(C.cuerpo.movimientos(h.producto.id, 20)); if (E.hoja === h) { h.movimientos = r?.movimientos || []; h.error = null; } }
      catch (e) { if (E.hoja === h) h.error = sinRed(e) ? 'Sin conexión: no se pudieron leer los movimientos.' : C.mensajeDe(e, 'No se pudieron leer los movimientos.'); }
      finally { if (E.hoja === h) h.cargando = false; }
    },
    // foto
    'abre-foto': async () => { E.mensaje = null; E.hoja = { tipo: 'foto', tipoFoto: 'factura_proveedor', fotos: [], requestId: null, nota: '', fase: 'elegir', error: null }; },
    'tipo-foto': async (_, { t }) => { const h = E.hoja; if (h?.tipo === 'foto' && !h.requestId) h.tipoFoto = C.TIPOS_FOTO.some(x => x[0] === t) ? t : h.tipoFoto; },
    'agrega-fotos': async (_, { archivos }) => {
      const h = E.hoja; if (h?.tipo !== 'foto' || !Array.isArray(archivos)) return;
      h.error = null; h.fase = 'preparando'; avisa();
      for (const f of archivos) {
        if (h.fotos.length >= MAX_FOTOS) { h.error = `Máximo ${MAX_FOTOS} fotos por envío.`; break; }
        try {
          const r = await deps.comprime(f);
          const sha = await (deps.huella || huellaDeBlob)(r.blob);
          if (h.fotos.some(x => x.sha === sha)) { h.error = 'Esa foto ya está en la lista.'; continue; }
          h.fotos.push({ id: nuevoId(), sha, blob: r.blob, size: r.blob.size, estado: 'lista', url: deps.urlDe ? deps.urlDe(r.blob) : '' }); avisa();
        } catch (e) { h.error = C.mensajeDe(e, 'No se pudo preparar la foto.'); }
      }
      h.fase = 'elegir';
    },
    'quita-foto': async (_, { i }) => { const h = E.hoja; if (h?.tipo !== 'foto' || h.fase !== 'elegir') return; const [f] = h.fotos.splice(Number(i), 1); if (f?.url && deps.revoca) deps.revoca(f.url); },
    'envia-foto': async () => {
      const h = E.hoja; if (h?.tipo !== 'foto' || !h.fotos.length || ['subiendo', 'creando', 'preparando'].includes(h.fase)) return;
      if (deps.enLinea && deps.enLinea() === false) { h.error = 'Sin conexión: la foto necesita internet para enviarse. Puede registrar a mano.'; return; }
      if (!deps.subeFoto) { h.error = 'Las fotos no están disponibles en este origen.'; return; }
      h.error = null; avisa();
      h.requestId ||= nuevoId(); // el mismo id en cada reintento: la subida y el trabajo son idempotentes
      try {
        h.fase = 'subiendo'; avisa();
        for (const f of h.fotos) {
          if (f.estado === 'subida') continue;
          f.estado = 'subiendo'; avisa();
          try { await deps.subeFoto({ requestId: h.requestId, sha: f.sha, blob: f.blob, nombre: `foto-${h.fotos.indexOf(f) + 1}.jpg` }); f.estado = 'subida'; }
          catch (e) { f.estado = 'error'; throw e; }
        }
        h.fase = 'creando'; avisa();
        const r = await usa(C.cuerpo.trabajoFoto({ requestId: h.requestId, tipoFoto: h.tipoFoto, fotos: h.fotos.map(f => f.sha), nota: h.nota }));
        if (r?.ok !== true || !r.id) throw Object.assign(new Error(C.SIN_CERTEZA), { status: 0 });
        for (const f of h.fotos) if (f.url && deps.revoca) deps.revoca(f.url);
        E.seguimiento.add(r.id);
        await abreTrabajo(r.id);
        await cargaTrabajos();
        if (r.estado === 'sin_cupo') E.mensaje = null;
      } catch (e) {
        h.fase = 'elegir';
        h.error = C.rechazoDefinitivo(e) || e?.status ? C.mensajeDe(e, 'No se pudo enviar la foto.') : sinRed(e) ? 'No hay conexión o no se pudo confirmar si llegó. Vuelva a pulsar «Reintentar»: no se duplica.' : C.mensajeDe(e);
      }
    },
    // trabajo
    'abre-trabajo': async (_, { id }) => { await abreTrabajo(id); },
    'cancela-trabajo': async () => {
      const h = E.hoja; if (h?.tipo !== 'trabajo' || h.enviando) return;
      h.enviando = true; h.error = null;
      try { await usa(C.cuerpo.cancela(h.id)); await abreTrabajo(h.id, { silencioso: true }); await cargaTrabajos(); } catch (e) { h.error = C.mensajeDe(e, 'No se pudo cancelar. Vuelva a intentarlo.'); } finally { h.enviando = false; }
    },
    'rechaza-abre': async () => { const h = E.hoja; if (h?.tipo === 'trabajo') h.rechazo = { motivo: '' }; },
    'rechaza-cierra': async () => { const h = E.hoja; if (h?.tipo === 'trabajo') h.rechazo = null; },
    'rechaza-envia': async () => {
      const h = E.hoja; if (h?.tipo !== 'trabajo' || !h.rechazo || h.enviando) return;
      const m = String(h.rechazo.motivo || '').trim();
      if (m.length < 3 || m.length > 200) { h.error = 'Escriba el motivo (entre 3 y 200 letras).'; return; }
      h.enviando = true; h.error = null;
      try { await usa(C.cuerpo.rechaza(h.id, m)); h.rechazo = null; h.prop = null; h.ctxProp = null; E.mensaje = 'Propuesta rechazada. No se registró nada.'; await abreTrabajo(h.id, { silencioso: true }); await cargaTrabajos(); }
      catch (e) { h.error = C.mensajeDe(e, 'No se pudo rechazar. Vuelva a intentarlo.'); } finally { h.enviando = false; }
    },
    'prop-linea': ({ valor }, { i, c }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l && (['cantidad', 'costo'].includes(c) || (c === 'factor' && l.paquete && !l.decision))) l[c] = valor; return 'derivados'; },
    'prop-nuevo-campo': ({ valor }, { i, c }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l?.crear && ['nombre', 'codigo', 'precio'].includes(c)) l.crear[c === 'codigo' ? 'codigo_barras' : c] = valor; return 'derivados'; },
    'prop-incluye': async (_, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l && !Number.isInteger(l.junta_en)) { suelta(E.hoja.prop, l); l.incluida = !l.incluida; } },
    'prop-revisada': async (_, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l) l.revisada = !l.revisada; },
    'prop-caja-unidad': async (_, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l) C.usaPorUnidad(l); },
    'prop-caja-igual': async (_, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l) C.dejaComoEsta(l); },
    'prop-caja-deshace': async (_, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l) C.deshaceDecision(l); },
    'prop-costo-visto': async (_, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (!l) return; const k = C.aCentavos(l.costo); l.costo_visto = l.costo_visto === k ? null : k; },
    'prop-recordar': ({ valor }, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l) l.recordar = valor === true; return 'ninguno'; },
    'prop-acepta': async () => { const p = E.hoja?.prop; if (p) C.aceptaListas(p); },
    'prop-abre': async (_, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (l) l.aceptada = false; },
    // Lista fija mientras dura el filtro: una línea que se completa no desaparece bajo el dedo.
    'prop-solo': async () => { const p = E.hoja?.prop; if (p) p.solo = p.solo ? null : p.lineas.map((l, i) => i).filter(i => p.lineas[i].incluida && !C.lineaLista(p, i)); },
    'prop-junta': async (_, { i }) => { const h = E.hoja; if (h?.prop) h.junta = { i: Number(i) }; },
    'prop-junta-no': async () => { if (E.hoja) E.hoja.junta = null; },
    'prop-junta-si': async (_, { i, id }) => { const h = E.hoja; if (!h?.prop || h.junta?.i !== Number(i)) return; C.juntaLineas(h.prop, Number(i), Number(id)); h.junta = null; },
    'prop-separa': async (_, { i }) => { const h = E.hoja; if (h?.prop) C.separaLinea(h.prop, Number(i)); },
    'prop-elige': async (_, { i, id }) => {
      const h = E.hoja, l = h?.prop?.lineas?.[Number(i)], p = E.cat.get(id) || l?.candidatos?.find(c => c.id === id);
      if (!l || !p) return;
      suelta(h.prop, l);
      l.producto_id = id; l.nombre = p.nombre; l.crear = null; l.motivos = l.motivos.filter(m => !['sin_producto', 'codigo_o_nombre_repetido', 'sugerido_por_parecido', 'memoria_por_revisar'].includes(m)); h.picker = null;
      l.porque = [].concat(l.candidatos.find(c => c.id === id)?.porque ?? []); l.elegida = true; l.recordar = true; ponCostos(h.prop);
    },
    'prop-cambia': async (_, { i }) => { const h = E.hoja, l = h?.prop?.lineas?.[Number(i)]; if (!l) return; suelta(h.prop, l); l.producto_id = null; l.nombre = l.texto; l.porque = []; if (!l.motivos.includes('sin_producto') && !l.candidatos.length) l.motivos = [...l.motivos]; h.picker = { i: Number(i), ...nuevaBusqueda() }; },
    'prop-busca': async (_, { i }) => { const h = E.hoja; if (h?.prop) h.picker = { i: Number(i), ...nuevaBusqueda() }; },
    'prop-pq': async ({ valor }) => { const h = E.hoja; if (!h?.picker) return 'ninguno'; h.picker.q = valor; h.picker.lista = valor.trim() ? C.filtraLocal([...E.cat.values()], { q: valor }).slice(0, 8) : []; h.picker.cargando = !!valor.trim(); return 'resultados'; },
    'prop-pq-remoto': async () => { const h = E.hoja; if (h?.picker) { await buscaProductos(h.picker, h.picker.q); return 'resultados'; } return 'ninguno'; },
    'prop-nuevo': async (_, { i }) => { const l = E.hoja?.prop?.lineas?.[Number(i)]; if (!l) return; suelta(E.hoja.prop, l); l.crear = { nombre: String(l.texto || l.nombre || '').slice(0, 120), codigo_barras: '', precio: '' }; l.producto_id = null; E.hoja.picker = null; },
    'prop-usa-existente': async (_, { i }) => { const h = E.hoja, l = h?.prop?.lineas?.[Number(i)]; if (!l) return; l.crear = null; h.picker = { i: Number(i), ...nuevaBusqueda() }; },
    'prop-confirma': async () => {
      const h = E.hoja; if (h?.tipo !== 'trabajo' || !h.prop || h.enviando) return;
      const pend = C.pendientesDePropuesta(h.prop);
      if (pend.length) { h.error = pend[0]; return; }
      h.enviando = true; h.error = null;
      try {
        const r = await usa(C.cuerpo.confirma({ id: h.prop.id, version: h.prop.version, lineas: C.lineasConfirma(h.prop), proveedorId: h.prop.proveedor_id, referencia: h.prop.referencia, nota: h.prop.nota }));
        if (r?.ok !== true) throw new Error(C.SIN_CERTEZA);
        E.mensaje = 'Confirmado. Se envió a la Caja y ella lo registra.'; E.seguimiento.add(h.prop.id);
        h.prop = null; await abreTrabajo(h.id, { silencioso: true }); await cargaTrabajos();
      } catch (e) {
        if (e?.status === 409 && /propuesta cambi/i.test(e.message)) { h.prop = null; await abreTrabajo(h.id, { silencioso: true }); h.error = e.message; }
        else h.error = sinRed(e) ? 'No se pudo confirmar si llegó. No cierre: vuelva a pulsar Confirmar; no se duplica.' : C.mensajeDe(e, 'No se pudo confirmar. No se registró nada.');
      } finally { h.enviando = false; }
    },
    'cierra-hoja': async () => {
      const h = E.hoja;
      if (h?.tipo === 'foto' || h?.tipo === 'contexto-ia') for (const f of h.fotos) if (f.url && deps.revoca) deps.revoca(f.url);
      cnt.alCerrarHoja(h);
      E.hoja = null;
    },
  };

  Object.assign(A, cnt.A, ctxC.A);
  // Enter en el buscador del conteo: un código largo se busca como código; si queda un solo producto, se abre.
  A['cnt-enter'] = async ({ valor }) => {
    const h = E.hoja; if (h?.tipo !== 'conteo' || !h.c) return;
    const q = String(valor || '').trim();
    if (/^\d{6,}$/.test(q)) { await A['cnt-codigo']({ valor: q }); return; }
    const vis = visiblesConteo(h, cnt.ctxHoja(h).filas);
    if (vis.length === 1 && h.c.estado === 'contando') await A['cnt-abre-prod']({}, { id: vis[0].producto_id });
  };

  async function accion(nombre, valores = {}, d = {}) {
    const fn = A[nombre];
    if (!fn) return false;
    const r = await fn(valores, d);
    return typeof r === 'string' ? r : 'todo';
  }

  // Valores derivados que se actualizan en sitio (sin repintar, para no perder el foco ni un toque en curso).
  function derivados() {
    const h = E.hoja;
    if (h?.tipo === 'contexto' || h?.tipo === 'contexto-ia') return ctxC.derivadosHoja();
    if (h?.tipo === 'trabajo' && h.ctxProp) return ctxC.derivados();
    if (h?.tipo !== 'trabajo' || !h.prop) return null;
    const prop = h.prop, out = { suma: C.pesos(C.totalLineas(prop)), subs: prop.lineas.map(subLinea), pend: htmlPendientes(prop), cuenta_prop: htmlCuentaLineas(prop),
      zonas: prop.lineas.map((l, i) => ({ caja: l.paquete && l.decision !== 'igual' ? htmlCuentaCaja(l) : null, costo: htmlCosto(l, i), repe: htmlRepetida(prop, i, h.junta), sin_cuenta: C.conversionDe(l).error !== undefined })) };
    out.confirma = { disabled: C.pendientesDePropuesta(prop).length > 0 || h.enviando, texto: `Confirmar ${plural(prop.lineas.filter(l => l.incluida).length, 'línea', 'líneas')}` };
    out.difiere = C.sumaDifiere(prop);
    return out;
  }

  // Lo que sigue vivo: se consulta cada tanto. Devuelve true si todavía hay algo por seguir.
  async function sondea() {
    let vivo = false;
    if (cola.pendientes().length) { const r = await vaciaManual(); vivo = vivo || r.quedan > 0; }
    try { if (await cnt.sondea()) vivo = true; } catch { /* se reintenta */ }
    const h = E.hoja;
    if (h?.tipo === 'trabajo' && h.t && C.estadoTrabajo(h.t.estado).vivo && !h.enviando) { await abreTrabajo(h.id, { silencioso: true }); vivo = true; }
    if (E.pantalla === 'actividad' || [...E.seguimiento].length) {
      const antes = JSON.stringify(E.trabajos.map(t => [t.id, t.estado]));
      await cargaTrabajos();
      if (E.trabajos.some(t => C.estadoTrabajo(t.estado).vivo)) vivo = true;
      const cambio = JSON.stringify(E.trabajos.map(t => [t.id, t.estado])) !== antes;
      let aplicado = false;
      for (const id of [...E.seguimiento]) {
        const t = E.trabajos.find(x => x.id === id);
        if (!t || !C.estadoTrabajo(t.estado).vivo) { E.seguimiento.delete(id); if (t?.estado === 'aplicado' && cambio) { E.mensaje = 'La Caja registró el movimiento.'; aplicado = true; } }
      }
      if (aplicado) await cargar({ silencioso: true }); // las cantidades cambiaron: se vuelve a pedir la lista
    }
    return vivo;
  }
  const hayVivo = () => cnt.hayVivo() || cola.pendientes().length > 0 || (E.hoja?.tipo === 'trabajo' && E.hoja.t && C.estadoTrabajo(E.hoja.t.estado).vivo) || E.trabajos.some(t => C.estadoTrabajo(t.estado).vivo) || E.seguimiento.size > 0;

  refrescaCola();
  const ctxHojaHtml = () => ({ ahora: ahora(), ctxHtml: ctxC.ctxHtml(), cnt: E.hoja?.tipo === 'conteo' ? cnt.ctxHoja(E.hoja) : null, categorias: E.hoja?.tipo === 'conteo-nuevo' ? categoriasConocidas(E.cat) : [] });
  return { estado: E, cargar, cargaTrabajos, accion, derivados, sondea, hayVivo, vaciaCola, cola, conteo: cnt, contexto: ctxC, parciales: cnt.parciales, html: () => htmlPrincipal(E, { ahora: ahora() }), htmlHoja: () => htmlHoja(E, ctxHojaHtml()), htmlLista: () => htmlListaConMas(E), leeSnapshot };
}

// ============================================================ montaje (DOM)

export function monta(host, deps) {
  if (!host || host.dataset.inventarioMontado === '1') return null;
  host.dataset.inventarioMontado = '1';
  const mov = deps.movimiento || {};
  let overlay = null, abierta = null, tTexto = null, tSondeo = null, tBusca = null, cerrando = false, vivo = true;
  const ctrl = crea({ ...deps, alCambiar: () => { if (vivo) pinta(); } });
  const E = ctrl.estado;
  const enCurso = new Set();

  const guardaFoco = raiz => {
    const a = document.activeElement;
    if (!a || !raiz.contains(a) || !a.dataset?.k) return null;
    return { k: a.dataset.k, s: a.selectionStart, e: a.selectionEnd };
  };
  const devuelveFoco = (raiz, f) => {
    if (!f) return;
    const el = raiz.querySelector(`[data-k="${CSS.escape(f.k)}"]`);
    if (!el) return;
    try { el.focus({ preventScroll: true }); if (f.s != null && el.setSelectionRange) el.setSelectionRange(f.s, f.e); } catch { /* sin foco */ }
  };
  const pintaHost = () => {
    const f = guardaFoco(host);
    host.innerHTML = ctrl.html();
    devuelveFoco(host, f);
  };
  const quitaOverlay = () => {
    if (!overlay) return;
    apagaCamara();
    const ov = overlay; overlay = null; abierta = null;
    mov.liberarModal?.();
    document.body.classList.remove('modal-open');
    ov.remove();
  };
  const pintaOverlay = () => {
    const h = E.hoja;
    if (!h) {
      if (overlay && !cerrando) {
        cerrando = true;
        const ov = overlay, sh = ov.querySelector('.sheet');
        const fin = () => { cerrando = false; if (overlay === ov && !E.hoja) quitaOverlay(); };
        if (mov.cerrarHoja && sh) { ov.style.pointerEvents = 'none'; mov.cerrarHoja(ov, sh).then(fin, fin); } else fin();
      }
      return;
    }
    const clave = h.tipo + (h.tipo === 'trabajo' || h.tipo === 'conteo' ? ':' + h.id : '') + (h.tipo === 'conteo' ? ':' + h.vista + ':' + (h.activo || '') : '') + (h.tipo === 'producto' || h.tipo === 'contexto' ? ':' + h.producto.id : '');
    const html = ctrl.htmlHoja();
    if (overlay && cerrando) { quitaOverlay(); cerrando = false; } // se pidió otra hoja mientras se cerraba la anterior
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'overlay inv-overlay';
      overlay.dataset.ivOverlay = '1';
      overlay.innerHTML = html;
      document.body.append(overlay);
      document.body.classList.add('modal-open');
      abierta = clave;
      const sh = overlay.querySelector('.sheet');
      mov.montarHoja?.(overlay);
      if (sh) mov.abrirHoja?.(overlay, sh);
      requestAnimationFrame(() => { if (!sh?.dataset.sinFoco) overlay?.querySelector('.sheet [data-iv-in]')?.focus({ preventScroll: true }); });
      return;
    }
    const sh = overlay.querySelector('.sheet'), top = sh ? sh.scrollTop : 0, f = guardaFoco(overlay);
    const tpl = document.createElement('template'); tpl.innerHTML = html.trim();
    const nuevo = tpl.content.firstElementChild;
    if (sh && nuevo) { sh.replaceWith(nuevo); nuevo.scrollTop = abierta === clave ? top : 0; mov.montarHoja?.(overlay); }
    abierta = clave;
    devuelveFoco(overlay, f);
  };
  function pinta() { if (!vivo) return; pintaHost(); pintaOverlay(); programa(); }
  const pintaLista = () => { const s = host.querySelector('[data-slot="lista"]'); if (s) s.innerHTML = ctrl.htmlLista(); };
  const pintaResultados = () => {
    const h = E.hoja, slot = overlay?.querySelector('[data-slot="resultados"]');
    if (!slot || !h) return;
    if (h.tipo === 'registrar') slot.innerHTML = htmlResultados(h.busca);
    else if (h.tipo === 'trabajo' && h.picker) slot.innerHTML = htmlResultados(h.picker, h.ctxProp ? 'ctx-elige' : 'prop-elige', { i: h.picker.i });
    else if (h.tipo === 'conteo-nuevo') slot.innerHTML = htmlResultadosConteo(h.busca);
    else if (h.tipo === 'contexto-ia') slot.innerHTML = htmlResultadosCtx(h.busca, 'ctx-elige-prod-ia');
  };
  // Cambios chicos del conteo (teclado numérico, buscador, progreso): solo se reemplazan esos pedazos, sin repintar la hoja ni mover el foco.
  const pintaParcial = () => {
    const ps = ctrl.parciales();
    if (!ps || !overlay) { pinta(); return; }
    for (const [k, html] of Object.entries(ps)) { const el = overlay.querySelector(`[data-slot="${k}"]`); if (!el) { pinta(); return; } el.innerHTML = html; }
  };
  // Cámara para leer códigos (solo si el teléfono sabe): se apaga siempre al cerrar o al cambiar de hoja.
  let camara = null, capaCam = null;
  const apagaCamara = () => {
    try { camara?.detener(); } catch { /* ya apagada */ }
    camara = null;
    if (capaCam) { capaCam.remove(); capaCam = null; }
  };
  async function abreCamara() {
    const esc_ = deps.escaner;
    if (!esc_?.disponible?.() || !overlay || camara) return;
    capaCam = document.createElement('div');
    capaCam.className = 'inv-escaner';
    capaCam.innerHTML = `<video class="inv-escaner-video" playsinline muted></video><p class="inv-escaner-guia" role="status">Apunte al código de barras</p><p class="inv-escaner-error" role="alert" hidden></p><button class="secondary-btn" type="button" data-iv="escanea-cierra">Cerrar cámara</button>`;
    overlay.append(capaCam);
    const video = capaCam.querySelector('video'), err = capaCam.querySelector('.inv-escaner-error');
    camara = esc_.crea({ video, alCodigo: codigo => { apagaCamara(); hacer('cnt-codigo', { valor: codigo }); }, alError: e => { err.textContent = e.message || 'No se pudo usar la cámara.'; err.hidden = false; } });
    if (!(await camara.iniciar())) { camara = null; }
  }
  // Valores calculados (subtotales, suma, pendientes, botón Confirmar) se cambian en sitio: no se pierde el foco ni un toque en curso.
  const aplicaDerivados = () => {
    const d = ctrl.derivados(); if (!d || !overlay) return;
    if (d.cuenta !== undefined) { const c = overlay.querySelector('[data-slot="ctx-cuenta"]'); if (c) c.textContent = d.cuenta; }
    if (d.envia) { const b = overlay.querySelector('[data-iv="ctx-envia-ia"]'); if (b) b.disabled = d.envia.disabled; }
    if (!d.subs) return;
    overlay.querySelectorAll('[data-slot^="sub:"]').forEach(el => { el.textContent = d.subs[Number(el.dataset.slot.slice(4))] ?? ''; });
    const pon = (sel, html) => { const el = html === null ? null : overlay.querySelector(sel); if (el && el.ivVisto !== html) { el.innerHTML = html; el.ivVisto = html; } };
    pon('[data-slot="cuenta-prop"]', d.cuenta_prop);
    d.zonas.forEach((z, i) => { for (const k of ['caja', 'costo', 'repe']) pon(`[data-slot="${k}:${i}"]`, z[k]); const b = overlay.querySelector(`[data-iv="prop-caja-unidad"][data-i="${i}"]`); if (b) b.disabled = z.sin_cuenta; });
    const suma = overlay.querySelector('[data-slot="suma-prop"]'); if (suma) { suma.textContent = d.suma; suma.classList.toggle('is-warn', d.difiere); }
    const av = overlay.querySelector('[data-slot="suma-aviso"]'); if (av) { av.textContent = d.difiere ? 'La suma no coincide con el total de la factura: revise cantidades y costos.' : ''; av.classList.toggle('is-warn', d.difiere); }
    const pend = overlay.querySelector('[data-slot="pend"]'); if (pend && pend.innerHTML !== d.pend) pend.innerHTML = d.pend;
    const b = overlay.querySelector('[data-slot="btn-confirma"]'); if (b) { b.disabled = d.confirma.disabled; b.textContent = d.confirma.texto; }
  };

  // Seguimiento de lo que sigue vivo (registros por enviar, lectura de foto, aplicación en la Caja).
  function programa() {
    if (tSondeo || !vivo || !ctrl.hayVivo()) return;
    tSondeo = setTimeout(async () => {
      tSondeo = null;
      if (!host.isConnected) { limpia(); return; }
      if (document.visibilityState !== 'hidden') { try { await ctrl.sondea(); } catch { /* se reintenta */ } pinta(); } else programa();
    }, 2800);
  }
  const hacer = async (nombre, valores, d) => {
    const r = await ctrl.accion(nombre, valores, d);
    if (r === false) return;
    if (r === 'todo') pinta(); else if (r === 'lista') pintaLista(); else if (r === 'resultados') pintaResultados(); else if (r === 'derivados') aplicaDerivados(); else if (r === 'parcial') pintaParcial();
  };
  const ejecuta = async (nombre, valores = {}, d = {}) => {
    const k = nombre + '|' + (d.id ?? '') + (d.i ?? '');
    if (enCurso.has(k)) return; // un segundo toque mientras la acción sigue en curso no la repite
    enCurso.add(k);
    try {
      await hacer(nombre, valores, d);
      if (nombre === 'abre-producto') await hacer('carga-movimientos');
    } finally { enCurso.delete(k); }
  };

  const clic = ev => {
    const b = ev.target.closest?.('[data-iv]');
    if (!b || b.disabled || (!host.contains(b) && !(overlay && overlay.contains(b)))) return;
    ev.preventDefault();
    const d = { ...b.dataset }; delete d.iv;
    if (b.dataset.iv === 'escanea') { abreCamara(); return; }
    if (b.dataset.iv === 'escanea-cierra') { apagaCamara(); return; }
    if (b.dataset.iv === 'cierra-hoja') apagaCamara();
    ejecuta(b.dataset.iv, {}, d);
  };
  const entrada = ev => {
    const el = ev.target.closest?.('[data-iv-in]');
    if (!el) return;
    const clave = el.dataset.ivIn, d = { i: el.dataset.i, c: el.dataset.c };
    if (el.type === 'checkbox') { hacer(clave, { valor: el.checked }, d); return; }
    if (clave === 'q') {
      hacer('q', { valor: el.value }, d);
      clearTimeout(tTexto);
      tTexto = setTimeout(async () => { await ctrl.accion('consulta'); pintaLista(); }, 260);
      return;
    }
    if (clave === 'orden') { ejecuta('orden', { valor: el.value }); return; }
    if (['pq', 'prop-pq', 'cnt-pq', 'ctx-pq', 'ctx-ia-pq'].includes(clave)) {
      hacer(clave, { valor: el.value }, d);
      clearTimeout(tBusca);
      tBusca = setTimeout(() => hacer(clave === 'pq' ? 'pq-remoto' : clave + '-remoto'), 240);
      return;
    }
    hacer(clave, { valor: el.value }, d);
  };
  const cambioArchivo = async ev => {
    const el = ev.target.closest?.('[data-iv-file]');
    if (!el || !el.files?.length) return;
    const archivos = [...el.files];
    el.value = '';
    await ejecuta('agrega-fotos', {}, { archivos });
    pinta();
  };
  const tecla = ev => {
    if (ev.key === 'Escape' && overlay && !cerrando && E.hoja && !['preparando', 'subiendo', 'creando'].includes(E.hoja.fase)) { apagaCamara(); ejecuta('cierra-hoja'); return; }
    const t = ev.target, enCampo = t?.closest?.('input, textarea, select');
    if (overlay && E.hoja?.tipo === 'conteo') {
      // Enter en el buscador del conteo (lector de códigos o teclado): abre el producto.
      if (ev.key === 'Enter' && t?.dataset?.ivIn === 'cnt-q') { ev.preventDefault(); hacer('cnt-enter', { valor: t.value }); return; }
      // Teclado físico sobre la tarjeta de un producto: dígitos, punto/coma, borrar y Enter.
      if (E.hoja.vista === 'tarjeta' && !enCampo && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (/^[0-9]$/.test(ev.key)) { ev.preventDefault(); hacer('cnt-tecla', {}, { t: ev.key }); }
        else if (ev.key === '.' || ev.key === ',') { ev.preventDefault(); hacer('cnt-tecla', {}, { t: '.' }); }
        else if (ev.key === 'Backspace') { ev.preventDefault(); hacer('cnt-tecla', {}, { t: 'borrar' }); }
        else if (ev.key === 'Enter') { ev.preventDefault(); ejecuta('cnt-guarda'); }
      }
    }
  };
  // La hoja vive en <body>: sus eventos se atienden desde el documento, limitados a ella.
  const clicDoc = ev => { if (!overlay) return; if (overlay.contains(ev.target)) { if (ev.target === overlay) return; clic(ev); } };
  const fondoDoc = ev => { if (overlay && ev.target === overlay && !cerrando && E.hoja && !['preparando', 'subiendo', 'creando'].includes(E.hoja.fase)) ejecuta('cierra-hoja'); };
  const inputDoc = ev => { if (overlay && overlay.contains(ev.target)) entrada(ev); };
  const changeDoc = ev => { if (overlay && overlay.contains(ev.target)) cambioArchivo(ev); };
  const alVolver = () => { if (!host.isConnected) { limpia(); return; } ctrl.vaciaCola().then(pinta, pinta); };
  const alOcultar = () => { if (document.visibilityState === 'hidden') apagaCamara(); };

  host.addEventListener('click', clic);
  host.addEventListener('input', entrada);
  document.addEventListener('keydown', tecla);
  document.addEventListener('click', clicDoc);
  document.addEventListener('click', fondoDoc);
  document.addEventListener('input', inputDoc);
  document.addEventListener('change', changeDoc);
  window.addEventListener('online', alVolver);
  window.addEventListener('focus', alVolver);
  document.addEventListener('visibilitychange', alOcultar);
  function limpia() {
    vivo = false;
    document.removeEventListener('keydown', tecla); document.removeEventListener('click', clicDoc); document.removeEventListener('click', fondoDoc);
    document.removeEventListener('input', inputDoc); document.removeEventListener('change', changeDoc);
    window.removeEventListener('online', alVolver); window.removeEventListener('focus', alVolver); document.removeEventListener('visibilitychange', alOcultar);
    apagaCamara();
    clearTimeout(tSondeo); clearTimeout(tTexto); clearTimeout(tBusca); quitaOverlay();
  }

  // «Actualizar» de la cabecera de la app: vuelve a leer sin tocar lo que se está escribiendo.
  ctrl.actualiza = async () => { if (E.cargando) return; await ctrl.cargar({ silencioso: true }); await ctrl.cargaTrabajos(); pinta(); };
  ctrl.limpia = limpia;
  ctrl.leeSnapshot(); // lo último visto, mientras llega lo de ahora
  ctrl.cargar().then(() => { pinta(); return ctrl.vaciaCola(); }).then(() => ctrl.cargaTrabajos()).finally(pinta);
  pinta();
  return ctrl;
}

// ============================================================ Resumen: tarjeta rápida

const REPOSO_INICIO = 3 * 60_000;
const inicio = { datos: null, cargando: false, t: 0, sinServicio: false };
export function pintaInicio(host, deps) {
  if (!host) return;
  const ahora = (deps.ahora || Date.now)();
  host.innerHTML = htmlTarjetaInicio(inicio.datos, ahora);
  if (inicio.cargando || ((inicio.datos || inicio.sinServicio) && ahora - inicio.t < REPOSO_INICIO)) return;
  inicio.cargando = true;
  const extra = async () => {
    // Lo del conteo y del reporte es un extra: si falla (Caja vieja, sin red) la tarjeta sigue con lo de existencias.
    const out = { conteo: null, reporte: null };
    try {
      const rc = await deps.pedir(C.cuerpo.conteos({ limite: 5, estado: 'contando' }));
      const c = rc?.ok === true ? (rc.conteos || []).find(x => x.estado === 'contando') : null;
      if (c) { const pr = C.progresoDe(c); out.conteo = { nombre: c.nombre, contados: pr.contados, total: pr.total }; }
    } catch { /* sin conteo en la tarjeta */ }
    try {
      const rr = await deps.pedir(C.cuerpo.reporteSinDescontar());
      if (rr?.ok === true && rr.reporte?.resumen) out.reporte = { ventas_afectadas: rr.reporte.resumen.ventas_afectadas };
    } catch { /* sin reporte en la tarjeta */ }
    return out;
  };
  deps.pedir(C.cuerpo.existencias({ q: '', soloBajos: true, orden: 'faltante', pagina: 0 })).then(async r => {
    if (r?.ok === true) { const ex = await extra(); inicio.datos = { resumen: r.resumen, filas: r.productos || [], instantanea: r.instantanea, recibidoAt: (deps.ahora || Date.now)(), ...ex }; inicio.t = (deps.ahora || Date.now)(); }
  }).catch(e => { if (C.sinServicio(e)) Object.assign(inicio, { sinServicio: true, t: (deps.ahora || Date.now)() }); /* sin tarjeta: el Resumen no se ensucia con errores */ }).finally(() => { inicio.cargando = false; if (host.isConnected) host.innerHTML = htmlTarjetaInicio(inicio.datos, (deps.ahora || Date.now)()); });
}
export const reiniciaInicio = () => { inicio.datos = null; inicio.t = 0; inicio.cargando = false; inicio.sinServicio = false; };
