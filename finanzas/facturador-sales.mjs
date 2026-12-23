// Resumen del libro de Hermes: no escribe ni modifica movimientos de Caja.
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const sum=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw new Error('El total supera el rango monetario verificable.');return n;};
const cents=value=>{if(value===null||value===undefined||value===''||typeof value==='boolean')throw new Error('Un e-CF tiene importes no verificables.');const n=Number(value);if(!Number.isSafeInteger(n)||n<0)throw new Error('Un e-CF tiene importes no verificables.');return n;};
export function saleKind(row){return /^E34/i.test(String(row.encf||'').trim())||/nota.*credito/.test(norm(row.tipo_comprobante))?'credito':'venta';}
export function isExcluded(row){return row.descartado_irreal===true||row.anulada===true||row.anulado===true||/anul|rechaz|cancel|descart|irreal|borrador/.test(norm(row.estado));}
export function facturadorCustomerName(row){
 const name=String(row.cliente??'').trim();
 return !name||norm(name)==='por confirmar'?'Cliente por confirmar':name;
}
export function filterFacturadorSales(rows,query){
 const terms=norm(query).split(/\s+/).filter(Boolean);
 if(!terms.length)return rows;
 return rows.filter(row=>{
  const fields=[row.encf,row.encf_modificado,facturadorCustomerName(row),row.rnc,row.forma_pago].map(norm);
  return terms.every(term=>fields.some(field=>field.includes(term)));
 });
}
// Mes (AAAA-MM) de un comprobante en hora de República Dominicana. «fecha» normalmente ya es el día RD (AAAA-MM-DD, o con hora sin zona):
// se respeta tal cual. Solo si trae zona explícita (Z o ±hh:mm) se convierte a America/Santo_Domingo, para que una venta de las 11 p. m. del 31
// (ya 1.º en UTC) no caiga en el mes siguiente.
const RD_MONTH=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit'});
// El instante se calcula a mano con la regex (no con Date.parse), porque Safari es más estricto que V8 con «+00», «-04», «+0000» o fracciones largas.
const ZONED=/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(?:(Z)|([+-])(\d{2})(?::?(\d{2}))?)$/i;
function zonedInstant(text){
 const m=ZONED.exec(text);if(!m)return NaN;
 const [Y,M,D,h,mi,s]=[m[1],m[2],m[3],m[4],m[5],m[6]||'0'].map(Number),oh=Number(m[9]||0),om=Number(m[10]||0);
 if(M<1||M>12||D<1||D>31||h>23||mi>59||s>59||oh>23||om>59)return NaN;
 const day=new Date(Date.UTC(Y,M-1,D));if(day.getUTCMonth()!==M-1)return NaN;
 const offset=m[7]?0:(m[8]==='-'?-1:1)*(oh*60+om);
 return Date.UTC(Y,M-1,D,h,mi,s)-offset*60000;
}
export function facturadorSaleMonth(fecha){
 const text=String(fecha??'').trim();
 const instant=zonedInstant(text);
 if(Number.isFinite(instant)){const p=Object.fromEntries(RD_MONTH.formatToParts(new Date(instant)).map(x=>[x.type,x.value]));return `${p.year}-${p.month}`;}
 return text.slice(0,7);
}
function hasMatchingXmlReview(row){
 const review=row.revision_documental;
 return review?.fuente==='xml_dgii'&&typeof review.sha256==='string'&&/^[a-f0-9]{64}$/.test(review.sha256)
  &&Number.isFinite(Date.parse(review.cotejado_at))
  &&['encf','fecha','total_centavos','itbis_centavos','subtotal_centavos'].every(key=>review[key]===row[key]);
}
export function summarizeFacturadorSales(rows,{month='',businessId}={}){
 if(!Array.isArray(rows))throw new Error('No se pudo verificar la lista del Facturador.');
 if(month&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Elige un mes válido.');
 const unique=new Map();let duplicates=0;
 for(const original of rows){
  if(!original||businessId&&original.business_id!==businessId)throw new Error('Se recibió un comprobante de otra sucursal.');
  const row={...original},total=cents(row.total_centavos),subtotal=cents(row.subtotal_centavos),itbis=cents(row.itbis_centavos);
  if(sum(subtotal,itbis)!==total)throw new Error('El subtotal y el ITBIS no coinciden con el total del e-CF.');
  const currency=String(row.moneda||'DOP').trim().toUpperCase();if(!/^[A-Z]{3}$/.test(currency))throw new Error('Moneda no verificable.');
  const encf=String(row.encf||'').trim().toUpperCase(),id=encf||String(row.id||'');if(!id)throw new Error('Comprobante sin identificador verificable.');
  const verificationStatus=norm(row.estado_verificacion);
  const pendingHermes=row.requiere_verificacion_hermes===true||/pendiente|por.?verificar/.test(verificationStatus);
  const unconfirmedData=!row.verificado_hermes&&/por confirmar/.test(norm(row.forma_pago)+' '+norm(row.cliente));
  const verificationLabel=pendingHermes?'Revisión de Hermes pendiente'
   :unconfirmedData?'Datos por confirmar'
   :verificationStatus==='verificado_propietario'?'Verificado por el propietario'
   :row.verificado_hermes?'Verificado':'';
  Object.assign(row,{total_centavos:total,subtotal_centavos:subtotal,itbis_centavos:itbis,moneda:currency,credit:saleKind(row)==='credito',excluded:isExcluded(row),
   pendingVerification:pendingHermes||unconfirmedData,verificationLabel});
  row.documentalVerified=hasMatchingXmlReview(row);
  const key=String(row.business_id||businessId||'')+'|'+id,prior=unique.get(key);
  if(prior){
   if(['total_centavos','subtotal_centavos','itbis_centavos','moneda','credit','excluded'].some(k=>prior[k]!==row[k]))throw new Error('Hay versiones contradictorias de '+id+'. Pide verificación a Hermes.');
   duplicates++;if(String(row.updated_at||'')>String(prior.updated_at||''))unique.set(key,row);
  }else unique.set(key,row);
 }
 const allRows=[...unique.values()].sort((a,b)=>String(b.fecha||'').localeCompare(String(a.fecha||''))||String(b.encf||'').localeCompare(String(a.encf||'')));
 const selected=allRows.filter(r=>!month||facturadorSaleMonth(r.fecha)===month),groups=new Map();
 for(const row of selected){
  let group=groups.get(row.moneda);if(!group){group={currency:row.moneda,salesCount:0,creditCount:0,excludedCount:0,pendingVerificationCount:0,pendingVerificationTotal:0,pendingVerificationItbis:0,gross:0,credits:0,subtotal:0,itbis:0,total:0};groups.set(row.moneda,group);}
  if(row.excluded){group.excludedCount++;continue;}
  const sign=row.credit?-1:1;
  if(row.pendingVerification){group.pendingVerificationCount++;group.pendingVerificationTotal=sum(group.pendingVerificationTotal,sign*row.total_centavos);group.pendingVerificationItbis=sum(group.pendingVerificationItbis,sign*row.itbis_centavos);}
  if(row.credit){group.creditCount++;group.credits=sum(group.credits,row.total_centavos);}else{group.salesCount++;group.gross=sum(group.gross,row.total_centavos);}
  group.subtotal=sum(group.subtotal,sign*row.subtotal_centavos);group.itbis=sum(group.itbis,sign*row.itbis_centavos);group.total=sum(group.total,sign*row.total_centavos);
 }
 return {rows:selected,groups:[...groups.values()].sort((a,b)=>a.currency==='DOP'?-1:b.currency==='DOP'?1:a.currency.localeCompare(b.currency)),
  totalRecords:allRows.length,selectedRecords:selected.length,duplicates,withoutDate:allRows.filter(r=>!/^\d{4}-\d{2}-\d{2}/.test(String(r.fecha||''))).length};
}

// Resumen del mes para la pantalla de inicio: reutiliza summarizeFacturadorSales (mismas reglas que el Facturador) y solo reordena el resultado.
// Neto = ventas − notas de crédito; anulados, rechazados y descartados no suman. «Por confirmar» son los comprobantes que ya entran en el neto
// pero siguen sin cotejo (Hermes pendiente o datos por confirmar). Cada moneda va aparte: nunca se suman entre sí.
export function facturadoDelMes(rows,{month,businessId}={}){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month||'')))throw new Error('Elige un mes válido.');
 const s=summarizeFacturadorSales(rows,{month,businessId});
 const groups=s.groups.map(g=>({currency:g.currency,net:g.total,itbis:g.itbis,subtotal:g.subtotal,receipts:g.salesCount+g.creditCount,salesCount:g.salesCount,creditCount:g.creditCount,
  credits:g.credits,excludedCount:g.excludedCount,pendingCount:g.pendingVerificationCount,pendingTotal:g.pendingVerificationTotal,pendingItbis:g.pendingVerificationItbis,pendingSubtotal:g.pendingVerificationTotal-g.pendingVerificationItbis}));
 // Sin comprobantes que cuenten: ni ventas, ni notas, ni anulados en el mes.
 const empty=!groups.some(g=>g.receipts>0||g.excludedCount>0);
 // Comprobantes sin fecha legible: no pertenecen a ningún mes, así que no entran en el neto; se cuentan aparte para avisarlo.
 const withoutDate=summarizeFacturadorSales(rows,{businessId}).rows.filter(r=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(facturadorSaleMonth(r.fecha))).length;
 return {month,empty,groups:empty?[]:groups,monthRecords:s.selectedRecords,withoutDate};
}
// Modelo de la tarjeta del Resumen a partir del estado de lectura del Facturador (view). Puro y probado.
// Un fallo de relectura con datos ya verificados no los borra: queda «refreshError» y las cifras del último dato bueno.
export function facturadoHomeModel(view,{month,businessId}={}){
 if(view.error)return {status:'error',message:view.error};
 if(!view.loadedAt)return {status:'loading'};
 try{
  const vm=facturadoDelMes(view.rows,{month,businessId}),extra={withoutDate:vm.withoutDate,refreshError:view.refreshError||''};
  return vm.empty?{status:'empty',...extra}:{status:'ready',groups:vm.groups,...extra};
 }catch(error){return {status:'error',message:error?.message||'No se pudieron sumar los comprobantes.'};}
}
