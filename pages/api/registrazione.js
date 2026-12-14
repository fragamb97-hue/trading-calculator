// Registrazione dal sito: salva la richiesta nel database e avvisa l'admin per email
import { registraUtente, ipRichiesta, urlSito, leggiCorpo } from '../../lib/server';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  try {
    const { http = 200, ...risposta } = await registraUtente(leggiCorpo(req), ipRichiesta(req), urlSito(req));
    return res.status(http).json(risposta);
  } catch (errore) {
    console.error('Errore durante la registrazione:', errore);
    return res.status(500).json({ ok: false, errore: 'Servizio momentaneamente non disponibile, riprova tra poco.' });
  }
}
