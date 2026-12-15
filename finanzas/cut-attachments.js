export const CUT_FILE_LIMIT = 5 * 1024 * 1024;
const supported = new Map([['pdf','application/pdf'], ['png','image/png'], ['jpeg','image/jpeg'], ['jpg','image/jpeg']]);
const cutIdFormat = /^[A-Za-z0-9_.:-]{5,160}$/;
const fileIdFormat = /^[a-f0-9]{64}$/;

export async function cutAttachments(branch,cutId,{file,fileId}={}) {
  if (!['dcarela','plaza-artesanal'].includes(branch) || !cutIdFormat.test(cutId) || !cutId.startsWith(branch+':')
      || (fileId && !fileIdFormat.test(fileId)) || (file && fileId)) throw new Error('Seleccione un corte de la sucursal abierta.');
  const base = window.DCARELA_NUBE_URL;
  if (!base) throw new Error('El almacén de adjuntos no está disponible.');
  const user = window.DcarelaFirebase?.getCurrentUser?.();
  if (!user?.getIdToken) throw new Error('Inicie sesión para consultar los adjuntos.');
  const endpoint = new URL(`/v1/finance/cut-attachments/${branch}/${cutId}${fileId?'/'+fileId:''}`,base);
  const headers = {Authorization:`Bearer ${await user.getIdToken()}`};
  if (file) {
    const mime = supported.get(file.name.split('.').at(-1)?.toLowerCase());
    if (!mime) throw new Error('Seleccione un PDF o una imagen JPEG o PNG.');
    if (file.size===0 || file.size>CUT_FILE_LIMIT) throw new Error('El archivo debe tener hasta 5 MB.');
    headers['Content-Type'] = mime;
    headers['X-Dcarela-Filename'] = encodeURIComponent(file.name);
  }
  const response = await fetch(endpoint,{method:file?'POST':'GET',headers,body:file,cache:'no-store',
    redirect:'error',signal:AbortSignal.timeout(30000)});
  if (response.ok && fileId) return response.blob();
  const result = await response.json().catch(()=>null);
  if (!response.ok || result?.ok!==true) throw new Error(result?.error || 'No se pudo consultar el adjunto del corte.');
  if (file) return result;
  if (!Array.isArray(result.files)) throw new Error('No se pudo leer la lista de adjuntos.');
  return {fromCopy:response.headers.get('X-Dcarela-Source')==='finance-copy',files:result.files.filter(item=>
      fileIdFormat.test(item?.id || '') && typeof item.name==='string' && Number.isSafeInteger(item.size))};
}
