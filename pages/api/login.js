// Accesso al calcolatore: controlla username e password sul server
import { verificaAccesso, ipRichiesta, leggiCorpo } from '../../lib/server';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  try {
    const corpo = leggiCorpo(req);
    const { http = 200, ...risposta } = await verificaAccesso(corpo.username, corpo.password, ipRichiesta(req));
    return res.status(http).json(risposta);
  } catch (errore) {
    console.error('Errore durante l\'accesso:', errore);
    return res.status(500).json({ ok: false, motivo: 'servizio' });
  }
}
