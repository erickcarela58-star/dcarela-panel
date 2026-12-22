// Escáner de códigos de barras por la cámara (opcional). Sin dependencias: usa BarcodeDetector + getUserMedia del navegador.
// Si el navegador no los tiene (por ejemplo Safari de algunos iPhone), `escanerDisponible()` da false, el botón no se muestra y queda el
// campo para escribir o pegar el código (también sirve un lector USB/Bluetooth, que escribe como teclado).
// La cámara se apaga siempre al cerrar. No guarda ni envía imágenes: solo lee el texto del código y lo entrega.
// NO verificable en la nube: la cámara real en iPhone/Android se prueba en el teléfono (ver INVENTARIO-PWA.md).

export const FORMATOS = Object.freeze(['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code']);
export const ANTIREBOTE_MS = 1500;   // el mismo código no se repite antes de este tiempo
export const INTERVALO_MS = 250;     // cada cuánto se mira el video

export function escanerDisponible(env = globalThis) {
  try { return typeof env.BarcodeDetector === 'function' && typeof env.navigator?.mediaDevices?.getUserMedia === 'function'; } catch { return false; }
}

// Dobles inyectables: `detectorCtor`, `getUserMedia`, `video` ({srcObject, play, pause}), `programa(fn, ms)` → cancela, `ahora`.
export function creaEscaner({
  detectorCtor = globalThis.BarcodeDetector, getUserMedia = (...a) => globalThis.navigator.mediaDevices.getUserMedia(...a), video, alCodigo, alError = () => {},
  vibra = ms => { try { globalThis.navigator?.vibrate?.(ms); } catch { /* sin vibración */ } }, suena = null, ahora = () => Date.now(),
  programa = (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); }, antirrebote = ANTIREBOTE_MS, intervalo = INTERVALO_MS,
} = {}) {
  let flujo = null, detector = null, cancela = null, activo = false, ultimo = { codigo: null, en: 0 }, mirando = false;
  const apagaFlujo = () => { try { flujo?.getTracks?.().forEach(t => t.stop()); } catch { /* ya detenido */ } flujo = null; };
  async function mira() {
    if (!activo || mirando) return;
    mirando = true;
    try {
      const res = await detector.detect(video);
      const c = Array.isArray(res) && res.find(r => typeof r?.rawValue === 'string' && r.rawValue.trim());
      if (c && activo) {
        const codigo = c.rawValue.trim(), t = ahora();
        if (!(ultimo.codigo === codigo && t - ultimo.en < antirrebote)) {
          ultimo = { codigo, en: t };
          try { vibra(40); suena?.(); } catch { /* opcional */ }
          alCodigo?.(codigo);
        } else ultimo.en = t; // el mismo código sigue a la vista: se ignora, y la espera empieza de nuevo
      }
    } catch (e) { alError(e); } finally { mirando = false; if (activo) cancela = programa(mira, intervalo); }
  }
  return {
    get activo() { return activo; },
    async iniciar() {
      if (activo) return true;
      if (typeof detectorCtor !== 'function') { alError(Object.assign(new Error('Este teléfono no puede leer códigos con la cámara. Escriba el código.'), { codigo: 'sin_detector' })); return false; }
      try {
        detector = new detectorCtor({ formats: FORMATOS });
        flujo = await getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (video) { video.srcObject = flujo; video.muted = true; await video.play?.(); }
      } catch (e) {
        apagaFlujo();
        const negado = e?.name === 'NotAllowedError' || e?.name === 'SecurityError';
        alError(Object.assign(new Error(negado ? 'No se dio permiso para usar la cámara. Puede escribir el código.' : 'No se pudo abrir la cámara. Puede escribir el código.'), { codigo: negado ? 'permiso' : 'camara' }));
        return false;
      }
      activo = true; ultimo = { codigo: null, en: 0 };
      cancela = programa(mira, intervalo);
      return true;
    },
    // Siempre apaga la cámara: se llama al cerrar la hoja, al salir de la pantalla y al ocultarse la app.
    detener() {
      activo = false;
      try { cancela?.(); } catch { /* nada */ }
      cancela = null;
      apagaFlujo();
      try { if (video) { video.pause?.(); video.srcObject = null; } } catch { /* nada */ }
    },
  };
}
