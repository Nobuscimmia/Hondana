// Stima del valore dell'usato dagli annunci eBay Italia.
import { db } from './store.js';
import { ebayPrices } from './platform.js';
import { medianPrice } from './core/model.js';

export const hasEbay = () => !!(db.settings.ebayAppId && db.settings.ebayCertId);

// Restituisce { price, count } oppure lancia un errore leggibile.
export async function estimateFromEbay(query) {
  const prices = await ebayPrices(query, db.settings.ebayAppId, db.settings.ebayCertId);
  const price = medianPrice(prices);
  if (price == null) throw new Error('Nessun annuncio trovato su eBay');
  return { price, count: prices.length };
}
