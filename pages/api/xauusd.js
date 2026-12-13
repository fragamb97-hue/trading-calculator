// Prezzo XAU/USD in tempo reale per la casella "Prezzo approx" del calcolatore.
// Il calcolatore lo chiede a ogni apertura della pagina e a ogni apertura di un foglio.
// Vercel tiene in cache la risposta per 60 secondi: anche con tanti utenti la fonte
// esterna riceve al massimo circa una richiesta al minuto.

const FONTI = [
  {
    // Gratuita, senza chiave. Il campo spot_usd_oz è sempre in USD per oncia.
    nome: 'xaus.com',
    url: 'https://xaus.com/api/v1/spot?compact=1',
    estrai: (dati) => dati?.spot_usd_oz,
  },
  {
    // Riserva facoltativa: GoldAPI.io (serve una chiave gratuita).
    // Si attiva solo se su Vercel aggiungi la variabile d'ambiente GOLDAPI_KEY.
    nome: 'goldapi.io',
    url: 'https://www.goldapi.io/api/XAU/USD',
    headers: () => (process.env.GOLDAPI_KEY ? { 'x-access-token': process.env.GOLDAPI_KEY } : null),
    estrai: (dati) => dati?.price,
  },
];

async function leggiFonte(fonte) {
  const headersExtra = fonte.headers ? fonte.headers() : {};
  if (headersExtra === null) return null; // fonte non configurata

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const risposta = await fetch(fonte.url, {
      headers: { Accept: 'application/json', ...headersExtra },
      signal: controller.signal,
    });
    if (!risposta.ok) return null;
    const prezzo = Number(fonte.estrai(await risposta.json()));
    // Controllo di sicurezza: scarta valori assurdi
    if (!Number.isFinite(prezzo) || prezzo < 500 || prezzo > 50000) return null;
    return Math.round(prezzo * 100) / 100;
  } catch (errore) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  for (const fonte of FONTI) {
    const prezzo = await leggiFonte(fonte);
    if (prezzo !== null) {
      res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
      return res.status(200).json({ prezzo, fonte: fonte.nome, ora: new Date().toISOString() });
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(503).json({ errore: 'Prezzo XAU/USD non disponibile' });
}
