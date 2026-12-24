// Los días de Madrid. Las aplicaciones del banco y el tester cuentan los días así, sea cual sea la hora de la máquina, y un
// guion que lleva escrita una fecha solo vale el día en que se hizo.
const madrid = (cuando, opciones) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', ...opciones }).format(cuando);
export const diaDeMadrid = (cuando = Date.now()) => madrid(cuando, { dateStyle: 'short' });      // 2026-12-24
export const horaDeMadrid = (cuando = Date.now()) => madrid(cuando, { timeStyle: 'short' });     // 23:30
// Un momento en mitad de ese día: por mucho que se tarde en corregir, el reloj no llega a la medianoche.
export function mediodiaDe(dia) {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(dia ?? '') ? Date.parse(`${dia}T11:00:00Z`) : NaN;
  if (!Number.isFinite(t) || diaDeMadrid(t) !== dia) throw new Error(`eso no es un día: ${dia}`);
  return t;
}
export function hastaMedianoche(cuando = Date.now()) {
  const [h, m, s] = madrid(cuando, { timeStyle: 'medium' }).split(':').map(Number);
  return ((24 - h) * 3600 - m * 60 - s) * 1000 - (cuando % 1000);
}
