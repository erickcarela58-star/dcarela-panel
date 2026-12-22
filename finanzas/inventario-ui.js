// Piezas de HTML compartidas por las pantallas de Inventario (existencias, conteo, contexto). HTML puro, sin DOM ni red.
// Todo texto que viene de fuera pasa por `esc`. Los botones usan `data-iv` (no choca con `data-do` de la app).
export const esc = x => String(x ?? '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
export const ico = (id, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="#ic-${id}"></use></svg>`;
export const datos = d => Object.entries(d || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
export const boton = (accion, inner, clase = 'secondary-btn', d = {}, extra = '') => `<button class="${clase}" type="button" data-iv="${accion}"${datos(d)}${extra}>${inner}</button>`;
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export const esqueleto = (etiqueta = 'Cargando inventario') => `<div class="skeleton" role="status" aria-label="${esc(etiqueta)}"><i class="t"></i><i></i><i class="m"></i><i class="s"></i></div>`;
// Hoja (sheet) estándar. `sinFoco`: no enfoca el primer campo al abrir (el teclado del teléfono taparía el teclado numérico propio).
export const marcoHoja = (titulo, cuerpoHtml, pie = '', { sinFoco = false } = {}) => `<section class="sheet inv-sheet" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"${sinFoco ? ' data-sin-foco="1"' : ''}>
  <div class="sheet-grab"></div><div class="sheet-header"><h2>${esc(titulo)}</h2><button class="round-button" id="v3526CloseModalBtn" type="button" data-iv="cierra-hoja" aria-label="Cerrar">${ico('x')}</button></div>
  ${cuerpoHtml}${pie ? `<div class="sheet-foot">${pie}</div>` : ''}</section>`;
export const campoTexto = (k, etiqueta, valor, extra = '', accion = 'campo') => `<label class="field-label" for="iv-${k}">${esc(etiqueta)}</label><input class="field-control" id="iv-${k}" data-iv-in="${accion}" data-c="${k}" data-k="${k}" value="${esc(valor)}" ${extra}>`;
export const areaTexto = (k, etiqueta, valor, extra = '', accion = 'campo') => `<label class="field-label" for="iv-${k}">${esc(etiqueta)}</label><textarea class="field-control field-area inv-area" id="iv-${k}" data-iv-in="${accion}" data-c="${k}" data-k="${k}" rows="4" ${extra}>${esc(valor)}</textarea>`;
export const pill = (texto, tono = '') => `<span class="inv-pill"${tono ? ` data-tono="${tono}"` : ''}>${esc(texto)}</span>`;
export const barra = (pct, etiqueta) => `<div class="inv-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.max(0, Math.min(100, Math.round(pct)))}" aria-label="${esc(etiqueta)}"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;
