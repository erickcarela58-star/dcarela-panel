// Único lector de importes escritos a mano o pegados. Devuelve centavos enteros, o null si no está claro: nunca adivina.
// Valen: «1500,75», «12.50», «1,500.75», «1.500,75» y «1,500» (mil quinientos). «1.500» o «0,500» son ambiguos y se rechazan.
const FORMAS = [
  [/^(\d+)(?:[.,](\d{1,2}))?$/, ''],
  [/^([1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d{1,2}))?$/, ','],
  [/^([1-9]\d{0,2}(?:\.\d{3})+),(\d{1,2})$/, '.'],
];

// Los espacios solo se admiten en los extremos, tras el signo y junto a la moneda: «12 50» no es 1250.
const PARTES = /^(-)?\s*(?:(RD|US)\$\s*)?(-)?\s*(\S*)$/i;

export function leeCentavos(texto, { dolares = false } = {}) {
  const partes = PARTES.exec(String(texto ?? '').trim());
  if (!partes) return null;
  const [, antes, moneda, despues, t] = partes;
  if ((antes && despues) || (moneda?.toUpperCase() === 'US' && !dolares)) return null;
  const negativo = Boolean(antes || despues);
  for (const [forma, miles] of FORMAS) {
    const m = forma.exec(t);
    if (!m) continue;
    const centavos = Number(miles ? m[1].split(miles).join('') : m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(centavos)) return null;
    return negativo && centavos ? -centavos : centavos;
  }
  return null;
}
