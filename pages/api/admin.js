// Pannello admin: tutte le azioni passano da qui e richiedono la sessione dell'admin "1"
import { ADMIN, azioneAdmin, databaseConfigurato, leggiCorpo, urlSito, utenteDaToken } from '../../lib/server';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  if (!databaseConfigurato()) {
    return res.status(503).json({
      ok: false,
      motivo: 'database',
      errore: 'Il database non è ancora collegato: crealo da Vercel (Storage > Neon) e ripubblica il sito.'
    });
  }
  try {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if ((await utenteDaToken(token)) !== ADMIN) {
      return res.status(401).json({ ok: false, motivo: 'sessione', errore: 'Sessione scaduta: accedi di nuovo.' });
    }
    const corpo = leggiCorpo(req);
    const { http = 200, ...risposta } = await azioneAdmin(corpo.azione, corpo, urlSito(req));
    return res.status(http).json(risposta);
  } catch (errore) {
    console.error('Errore nel pannello admin:', errore);
    return res.status(500).json({ ok: false, errore: 'Errore del server: riprova tra poco.' });
  }
}
