// Password dimenticata: richiesta del link, controllo del link e nuova password
import { controllaRecupero, impostaPasswordDaRecupero, ipRichiesta, leggiCorpo, richiediRecupero, urlSito } from '../../lib/server';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  try {
    const corpo = leggiCorpo(req);
    let esito;
    if (corpo.azione === 'richiedi') esito = await richiediRecupero(corpo.identificativo, ipRichiesta(req), urlSito(req));
    else if (corpo.azione === 'controlla') esito = await controllaRecupero(corpo.token);
    else if (corpo.azione === 'imposta') esito = await impostaPasswordDaRecupero(corpo.token, corpo.password);
    else esito = { ok: false, http: 400, errore: 'Richiesta non valida.' };
    const { http = 200, ...risposta } = esito;
    return res.status(http).json(risposta);
  } catch (errore) {
    console.error('Errore nel recupero della password:', errore);
    return res.status(500).json({ ok: false, errore: 'Qualcosa non ha funzionato, riprova tra poco.' });
  }
}
