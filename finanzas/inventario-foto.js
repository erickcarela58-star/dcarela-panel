// Fotos de inventario (factura de proveedor, producto, etiqueta): se reducen en el teléfono y se suben al servidor del CRM.
// Aquí NO hay claves: la subida usa la sesión que ya tiene la PWA (Authorization de la sesión) y el servidor la guarda cifrada.
// Al volver a codificar como JPEG se pierden los metadatos de la foto (ubicación, modelo del teléfono): solo viajan los píxeles.
// La lectura con IA la hace la Caja con SUS claves; la PWA solo sube y luego muestra la propuesta.

export const MAX_FOTOS = 3;
export const MAX_ENTRADA = 25 * 1024 * 1024;        // lo que se acepta del teléfono antes de reducir
export const MAX_SALIDA = 4 * 1024 * 1024;          // el servidor acepta hasta 5 MB: se deja margen
export const LADO_MAX = 2000;                       // suficiente para leer letra pequeña de una factura
export const OBJETIVO = 1_600_000;                  // se busca pesar menos que esto para subir rápido con datos móviles
export const CALIDADES = Object.freeze([0.86, 0.74, 0.62, 0.5]);

// Dimensiones de salida: el lado mayor no pasa de `max`; nunca se agranda.
export function dimensionesObjetivo(ancho, alto, max = LADO_MAX) {
  if (!(ancho > 0) || !(alto > 0)) return null;
  const k = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * k)), alto: Math.max(1, Math.round(alto * k)) };
}

// `decodifica(archivo)` → { ancho, alto, dibuja(ctx,w,h), cierra() };  `codifica(w,h,dibuja,calidad)` → Blob JPEG.
// Ambos se inyectan: en el navegador usan createImageBitmap y canvas; en las pruebas, dobles.
export async function comprimeImagen(archivo, { decodifica, codifica, ladoMax = LADO_MAX, objetivo = OBJETIVO, maxSalida = MAX_SALIDA } = {}) {
  if (!archivo || typeof archivo.size !== 'number' || archivo.size <= 0) throw new Error('La foto está vacía.');
  if (archivo.size > MAX_ENTRADA) throw new Error('La foto es demasiado grande (más de 25 MB). Tome otra con menos resolución.');
  if (archivo.type && !/^image\//i.test(archivo.type)) throw new Error('Elija una foto (JPEG o PNG).');
  let img;
  try { img = await decodifica(archivo); } catch { throw new Error('No se pudo abrir la foto. Pruebe con otra.'); }
  try {
    let lado = ladoMax, mejor = null;
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const d = dimensionesObjetivo(img.ancho, img.alto, lado);
      if (!d) throw new Error('La foto no tiene tamaño válido.');
      for (const q of CALIDADES) {
        const blob = await codifica(d.ancho, d.alto, img.dibuja, q);
        if (!blob || !blob.size) throw new Error('No se pudo preparar la foto.');
        if (!mejor || blob.size < mejor.blob.size) mejor = { blob, ancho: d.ancho, alto: d.alto, calidad: q };
        if (blob.size <= objetivo) return { blob, ancho: d.ancho, alto: d.alto, calidad: q };
      }
      lado = Math.round(lado * 0.8); // sigue pesando de más: se reduce un poco más
    }
    if (mejor && mejor.blob.size <= maxSalida) return mejor;
    throw new Error('La foto sigue siendo demasiado pesada. Tome otra más cerca del documento.');
  } finally { try { img.cierra?.(); } catch { /* nada que cerrar */ } }
}

// ---- implementación para el navegador ----
export function decodificaNavegador(archivo) {
  return (async () => {
    let bmp = null;
    if (typeof createImageBitmap === 'function') {
      try { bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch { bmp = null; }
    }
    if (!bmp) {
      const url = URL.createObjectURL(archivo);
      try {
        bmp = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('decode')); i.src = url; });
      } finally { URL.revokeObjectURL(url); }
    }
    const ancho = bmp.naturalWidth || bmp.width, alto = bmp.naturalHeight || bmp.height;
    return { ancho, alto, dibuja: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h), cierra: () => bmp.close?.() };
  })();
}
export function codificaNavegador(w, h, dibuja, calidad) {
  const lienzo = document.createElement('canvas');
  lienzo.width = w; lienzo.height = h;
  const ctx = lienzo.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // un PNG con transparencia no debe quedar negro
  dibuja(ctx, w, h);
  return new Promise((ok, mal) => lienzo.toBlob(b => (b ? ok(b) : mal(new Error('toBlob'))), 'image/jpeg', calidad));
}
export const comprimeEnNavegador = archivo => comprimeImagen(archivo, { decodifica: decodificaNavegador, codifica: codificaNavegador });

// ---- huella ----
export async function sha256Hex(bytes) {
  const buf = bytes instanceof ArrayBuffer ? bytes : bytes?.buffer instanceof ArrayBuffer && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : await new Blob([bytes]).arrayBuffer();
  const h = await globalThis.crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function huellaDeBlob(blob) { return sha256Hex(await blob.arrayBuffer()); }

// ---- subida ----
export const MENSAJES_SUBIDA = Object.freeze({
  409: 'No se puede subir la foto ahora (el servicio está apagado o ya hay 3 fotos en este envío).',
  413: 'La foto pesa más de 5 MB. Tome otra.',
  415: 'Solo se aceptan fotos JPEG o PNG.',
  429: 'Ya se subió el máximo de fotos de hoy. Registre a mano o intente mañana.',
  401: 'La sesión venció. Entre otra vez.',
  403: 'Su cuenta no puede subir fotos de inventario.',
});
export const RUTA_FOTOS = (requestId, sha) => `/v1/inventario/fotos/dcarela/${encodeURIComponent(requestId)}/${encodeURIComponent(sha)}`;

// Sube UNA foto. Idempotente por contenido: repetirla devuelve la misma ficha. `token()` da el token de la sesión (no es una clave de proveedor).
export async function subeFoto({ base, token, requestId, sha, blob, nombre = 'foto-inventario.jpg', fetchFn = globalThis.fetch }) {
  if (!base) throw Object.assign(new Error('Las fotos necesitan el servidor del CRM (no disponible en este origen).'), { status: 0 });
  const url = String(base).replace(/\/$/, '') + RUTA_FOTOS(requestId, sha);
  let r;
  try {
    r = await fetchFn(url, { method: 'POST', cache: 'no-store', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'image/jpeg', 'X-Dcarela-Filename': encodeURIComponent(nombre) }, body: blob });
  } catch { throw Object.assign(new Error('No hay conexión para subir la foto. Se puede reintentar sin duplicar.'), { status: 0, red: true }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) {
    const delServidor = typeof j.error === 'string' && j.error.length < 200 && !/^[a-z_]+$/.test(j.error) ? j.error : '';
    const e = new Error(delServidor || MENSAJES_SUBIDA[r.status] || 'No se pudo subir la foto. Intente otra vez.');
    e.status = r.status;
    throw e;
  }
  if (j.id !== sha) throw Object.assign(new Error('El servidor devolvió otra huella: no se usa esta foto.'), { status: 500 });
  return j;
}
