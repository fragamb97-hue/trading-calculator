// Accesso al calcolatore: controlla username e password sul server
import { contestoAccesso, cookieDispositivo, verificaAccesso, ipRichiesta, leggiCorpo } from '../../lib/server';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  try {
    const corpo = leggiCorpo(req);
    const { http = 200, idDispositivo, ...risposta } = await verificaAccesso(
      corpo.username,
      corpo.password,
      ipRichiesta(req),
      contestoAccesso(req, corpo)
    );
    // Il codice del dispositivo resta nel browser (cookie) per riconoscerlo ai prossimi accessi
    if (idDispositivo) res.setHeader('Set-Cookie', cookieDispositivo(idDispositivo, req));
    return res.status(http).json(risposta);
  } catch (errore) {
    console.error('Errore durante l\'accesso:', errore);
    return res.status(500).json({ ok: false, motivo: 'servizio' });
  }
}
