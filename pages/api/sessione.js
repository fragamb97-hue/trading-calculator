// Controllo della sessione mentre il calcolatore è aperto:
// dice se questo dispositivo può continuare (account bloccato, dispositivo scollegato, account aperto altrove)
import { leggiCorpo, verificaSessione } from '../../lib/server';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false });
  }
  try {
    const corpo = leggiCorpo(req);
    const { http = 200, ...risposta } = await verificaSessione(corpo.token);
    return res.status(http).json(risposta);
  } catch (errore) {
    // In caso di errore non si butta fuori nessuno
    console.error('Errore nel controllo della sessione:', errore);
    return res.status(200).json({ ok: true });
  }
}
