// Pannello admin: richieste di registrazione, livelli, stato (attivo / uscita / bloccato) e scadenze
import { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';

const CHIAVE_TOKEN = 'tokenAdmin';
const LIVELLI = [
  { id: 1, nome: '$500', capitale: '5.000$' },
  { id: 2, nome: '$1000', capitale: '10.000$' },
  { id: 3, nome: '$2500', capitale: '25.000$' },
  { id: 4, nome: '$5000', capitale: '50.000$' },
  { id: 5, nome: '$10000', capitale: '100.000$' }
];
const SOTTOLIVELLI_3 = [
  { id: 3, nome: '$2500' },
  { id: 2.5, nome: '$2000' },
  { id: 2.75, nome: '$2000 Plus' }
];
const STATI = [
  { id: 'attivo', nome: 'Attivo', attivo: 'bg-green-600 text-white', spento: 'bg-green-50 text-green-700 hover:bg-green-100' },
  { id: 'uscita', nome: 'Uscita', attivo: 'bg-indigo-600 text-white', spento: 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100' },
  { id: 'bloccato', nome: 'Bloccato', attivo: 'bg-red-600 text-white', spento: 'bg-red-50 text-red-700 hover:bg-red-100' }
];

const leggiToken = () => {
  try { return window.localStorage.getItem(CHIAVE_TOKEN) || ''; } catch (e) { return ''; }
};
const salvaToken = (token) => {
  try {
    if (token) window.localStorage.setItem(CHIAVE_TOKEN, token);
    else window.localStorage.removeItem(CHIAVE_TOKEN);
  } catch (e) { /* memoria del browser non disponibile */ }
};

const formattaData = (data) => (data ? data.split('-').reverse().join('/') : '');
const formattaMomento = (secondi) =>
  secondi ? new Date(secondi * 1000).toLocaleString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }) : '';
const giorni = (n) => `${n} ${n === 1 ? 'giorno' : 'giorni'}`;
const daRinnovare = (u) => u.stato !== 'uscita' && Boolean(u.pagatoFinoAl) && u.giorniRimasti < 0;

function descriviScadenza(u) {
  if (u.stato === 'uscita') {
    if (u.giorniCongelati === null || u.giorniCongelati === undefined) return { testo: 'Nessuna scadenza', colore: 'text-gray-500' };
    if (u.giorniCongelati >= 0) {
      return { testo: `Scadenza ferma: ${giorni(u.giorniCongelati)} rimasti, ripartono quando torna attivo`, colore: 'text-indigo-700' };
    }
    return { testo: `Scadenza ferma: era scaduto da ${giorni(-u.giorniCongelati)}`, colore: 'text-indigo-700' };
  }
  if (!u.pagatoFinoAl) return { testo: 'Nessuna scadenza', colore: 'text-gray-500' };
  const data = formattaData(u.pagatoFinoAl);
  if (u.giorniRimasti < 0) return { testo: `Da rinnovare: scaduto da ${giorni(-u.giorniRimasti)} (${data})`, colore: 'text-orange-600 font-semibold' };
  if (u.giorniRimasti === 0) return { testo: `Scade oggi (${data})`, colore: 'text-amber-600 font-semibold' };
  if (u.giorniRimasti <= 5) return { testo: `Scade tra ${giorni(u.giorniRimasti)} (${data})`, colore: 'text-amber-600 font-semibold' };
  return { testo: `Pagato fino al ${data}`, colore: 'text-green-700' };
}

function SceltaLivelli({ livelli, onChange }) {
  const cambia = (id) => onChange(livelli.includes(id) ? livelli.filter((l) => l !== id) : [...livelli, id].sort((a, b) => a - b));
  return (
    <div className="flex flex-wrap gap-1.5">
      {LIVELLI.map((livello) => (
        <button
          key={livello.id}
          type="button"
          onClick={() => cambia(livello.id)}
          title={livello.capitale}
          className={`px-2.5 py-1 rounded-lg text-xs sm:text-sm font-semibold border transition ${
            livelli.includes(livello.id)
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-gray-500 border-gray-300 hover:border-blue-400'
          }`}
        >
          {livello.nome}
        </button>
      ))}
    </div>
  );
}

function SceltaSottolivello({ valore, onChange }) {
  return (
    <label className="flex items-center gap-2 text-xs sm:text-sm text-gray-600">
      Sotto livello del 3:
      <select
        value={valore}
        onChange={(e) => onChange(Number(e.target.value))}
        className="px-2 py-1 border rounded-lg text-gray-800 bg-white"
      >
        {SOTTOLIVELLI_3.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
      </select>
    </label>
  );
}

function Contatti({ persona }) {
  if (persona.origine !== 'registrato') return null;
  return (
    <div className="text-xs sm:text-sm text-gray-600 flex flex-wrap gap-x-4 gap-y-1">
      <span>{persona.nome}</span>
      <a href={`mailto:${persona.email}`} className="text-blue-600 hover:underline break-all">{persona.email}</a>
      <a href={`tel:${persona.telefono.replace(/\s+/g, '')}`} className="text-blue-600 hover:underline">{persona.telefono}</a>
    </div>
  );
}

function SchedaRichiesta({ richiesta, azione, occupato }) {
  const [livelli, setLivelli] = useState([]);
  const [sottolivello3, setSottolivello3] = useState(3);
  const [scadenza, setScadenza] = useState('');
  return (
    <div className="bg-white border border-amber-200 rounded-xl p-4 space-y-3 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="font-bold text-gray-800">{richiesta.username}</div>
        <div className="text-xs text-gray-500">Richiesta del {formattaMomento(richiesta.creato)}</div>
      </div>
      <Contatti persona={richiesta} />
      <div className="space-y-2">
        <div className="text-xs font-semibold text-gray-500 uppercase">Livelli da dare</div>
        <SceltaLivelli livelli={livelli} onChange={setLivelli} />
        {livelli.includes(3) && <SceltaSottolivello valore={sottolivello3} onChange={setSottolivello3} />}
        <label className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-gray-600">
          Pagato fino al (facoltativo):
          <input type="date" value={scadenza} onChange={(e) => setScadenza(e.target.value)} className="px-2 py-1 border rounded-lg text-gray-800" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={occupato || livelli.length === 0}
          onClick={() => azione('approva', { username: richiesta.username, livelli, sottolivello3, pagatoFinoAl: scadenza || null })}
          className="px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
        >
          Approva e invia email
        </button>
        <button
          type="button"
          disabled={occupato}
          onClick={() => window.confirm(`Rifiutare la richiesta di ${richiesta.username}?`) && azione('rifiuta', { username: richiesta.username })}
          className="px-4 py-2 rounded-lg bg-gray-100 text-gray-700 text-sm font-semibold hover:bg-gray-200 disabled:opacity-50"
        >
          Rifiuta
        </button>
      </div>
      {livelli.length === 0 && <div className="text-xs text-gray-500">Scegli almeno un livello per approvare.</div>}
    </div>
  );
}

function SchedaUtente({ utente, azione, occupato }) {
  const [livelli, setLivelli] = useState(utente.livelli);
  const [sottolivello3, setSottolivello3] = useState(utente.sottolivello3);
  const [data, setData] = useState(utente.pagatoFinoAl || '');
  const [nuovaPassword, setNuovaPassword] = useState('');

  // Quando arrivano dati nuovi dal server riparte da quelli
  useEffect(() => {
    setLivelli(utente.livelli);
    setSottolivello3(utente.sottolivello3);
    setData(utente.pagatoFinoAl || '');
  }, [utente]);

  const livelliCambiati = livelli.join(',') !== utente.livelli.join(',') || sottolivello3 !== utente.sottolivello3;
  const scadenza = descriviScadenza(utente);
  const inUscita = utente.stato === 'uscita';

  const cambiaStato = (stato) => {
    if (stato === utente.stato) return;
    const conferme = {
      bloccato: `Bloccare ${utente.username}? Non potrà entrare finché non lo sblocchi.`,
      uscita: `Mettere ${utente.username} in modalità uscita? Vedrà solo i fogli Real e la scadenza si ferma.`,
      attivo: `Rimettere ${utente.username} attivo?`
    };
    if (window.confirm(conferme[stato])) azione('impostaStato', { username: utente.username, stato });
  };

  const resetPassword = async () => {
    if (!window.confirm(`Creare una nuova password per ${utente.username}? Quella attuale smetterà di funzionare.`)) return;
    const esito = await azione('resetPassword', { username: utente.username });
    if (esito && esito.password) setNuovaPassword(esito.password);
  };

  return (
    <div className={`bg-white border rounded-xl p-4 space-y-3 shadow-sm ${utente.stato === 'bloccato' ? 'border-red-200 opacity-80' : inUscita ? 'border-indigo-200' : 'border-gray-200'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-bold text-gray-800">{utente.username}</span>
          <span className={`text-[10px] sm:text-xs px-2 py-0.5 rounded-full ${utente.origine === 'codice' ? 'bg-gray-100 text-gray-600' : 'bg-blue-50 text-blue-700'}`}>
            {utente.origine === 'codice' ? 'dal codice' : 'registrato'}
          </span>
        </div>
        <div className="flex gap-1">
          {STATI.map((stato) => (
            <button
              key={stato.id}
              type="button"
              disabled={occupato}
              onClick={() => cambiaStato(stato.id)}
              className={`px-2.5 py-1 rounded-lg text-xs sm:text-sm font-semibold transition disabled:opacity-50 ${utente.stato === stato.id ? stato.attivo : stato.spento}`}
            >
              {stato.nome}
            </button>
          ))}
        </div>
      </div>

      <Contatti persona={utente} />

      <div className="space-y-2">
        <div className="text-xs font-semibold text-gray-500 uppercase">
          Livelli {utente.origine === 'codice' && utente.livelliDalCodice && <span className="normal-case font-normal">(presi dal codice)</span>}
        </div>
        <SceltaLivelli livelli={livelli} onChange={setLivelli} />
        {livelli.includes(3) && <SceltaSottolivello valore={sottolivello3} onChange={setSottolivello3} />}
        <div className="flex flex-wrap gap-2">
          {livelliCambiati && (
            <button
              type="button"
              disabled={occupato || livelli.length === 0}
              onClick={() => azione('salvaLivelli', { username: utente.username, livelli, sottolivello3 })}
              className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              Salva livelli
            </button>
          )}
          {utente.origine === 'codice' && !utente.livelliDalCodice && (
            <button
              type="button"
              disabled={occupato}
              onClick={() => azione('ripristinaCodice', { username: utente.username })}
              className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs sm:text-sm font-semibold hover:bg-gray-200 disabled:opacity-50"
            >
              Usa i livelli del codice
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-semibold text-gray-500 uppercase">Scadenza</div>
        <div className={`text-sm ${scadenza.colore}`}>{scadenza.testo}</div>
        {!inUscita && (
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="px-2 py-1 border rounded-lg text-sm text-gray-800" />
            {data !== (utente.pagatoFinoAl || '') && data && (
              <button
                type="button"
                disabled={occupato}
                onClick={() => azione('impostaScadenza', { username: utente.username, data })}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                Salva data
              </button>
            )}
            <button
              type="button"
              disabled={occupato}
              onClick={() => azione('rinnova', { username: utente.username })}
              title={utente.pagatoFinoAl ? 'Aggiunge un mese alla scadenza attuale' : 'Un mese da oggi'}
              className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs sm:text-sm font-semibold hover:bg-green-700 disabled:opacity-50"
            >
              +1 mese
            </button>
            {utente.pagatoFinoAl && (
              <button
                type="button"
                disabled={occupato}
                onClick={() => window.confirm(`Togliere la scadenza a ${utente.username}?`) && azione('impostaScadenza', { username: utente.username, data: null })}
                className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs sm:text-sm font-semibold hover:bg-gray-200 disabled:opacity-50"
              >
                Togli scadenza
              </button>
            )}
          </div>
        )}
      </div>

      {utente.origine === 'registrato' && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={occupato}
            onClick={resetPassword}
            className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs sm:text-sm font-semibold hover:bg-gray-200 disabled:opacity-50"
          >
            Nuova password
          </button>
          {nuovaPassword && (
            <span className="text-sm bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-1.5">
              Nuova password: <span className="font-mono font-bold select-all">{nuovaPassword}</span> (comunicala al cliente)
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function AccessoAdmin({ onEntrato, messaggioIniziale }) {
  const [password, setPassword] = useState('');
  const [messaggio, setMessaggio] = useState(messaggioIniziale || '');
  const [invio, setInvio] = useState(false);

  const entra = async (e) => {
    e.preventDefault();
    if (invio || !password) return;
    setInvio(true);
    setMessaggio('');
    try {
      const risposta = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: '1', password })
      });
      const esito = await risposta.json().catch(() => ({}));
      if (risposta.ok && esito.ok && esito.token) {
        salvaToken(esito.token);
        onEntrato(esito.token);
      } else if (risposta.ok && esito.ok) {
        setMessaggio('Il database non è ancora collegato: crealo da Vercel (Storage > Neon) e ripubblica il sito.');
      } else if (esito.motivo === 'troppi_tentativi') {
        setMessaggio('Troppi tentativi: riprova tra qualche minuto.');
      } else {
        setMessaggio('Password errata.');
      }
    } catch (errore) {
      setMessaggio('Connessione non riuscita, riprova.');
    } finally {
      setInvio(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-600 to-indigo-800 flex items-center justify-center p-4">
      <form onSubmit={entra} className="bg-white rounded-xl shadow-2xl w-full max-w-sm">
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-8 py-5 rounded-t-xl">
          <h2 className="text-xl font-bold text-white text-center">Pannello admin</h2>
        </div>
        <div className="p-6 space-y-4">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password admin"
            autoComplete="current-password"
            className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500"
          />
          {messaggio && <div className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">{messaggio}</div>}
          <button
            type="submit"
            disabled={invio}
            className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-3 rounded-lg font-medium disabled:opacity-60"
          >
            {invio ? 'Accesso…' : 'Entra'}
          </button>
          <a href="/" className="block text-center text-sm text-blue-600 hover:text-blue-800">Torna al calcolatore</a>
        </div>
      </form>
    </div>
  );
}

export default function PannelloAdmin() {
  const [token, setToken] = useState(null); // null = non ancora letto dal browser
  const [dati, setDati] = useState(null);
  const [problema, setProblema] = useState('');
  const [messaggioAccesso, setMessaggioAccesso] = useState('');
  const [avviso, setAvviso] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [filtro, setFiltro] = useState('tutti');
  const [ricerca, setRicerca] = useState('');

  useEffect(() => { setToken(leggiToken()); }, []);

  useEffect(() => {
    if (!avviso) return undefined;
    const timer = setTimeout(() => setAvviso(null), 6000);
    return () => clearTimeout(timer);
  }, [avviso]);

  const esci = useCallback((messaggio = '') => {
    salvaToken('');
    setToken('');
    setDati(null);
    setMessaggioAccesso(messaggio);
  }, []);

  const chiamaApi = useCallback(async (corpo) => {
    const risposta = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo)
    });
    const esito = await risposta.json().catch(() => ({ ok: false, errore: 'Risposta non valida dal server.' }));
    if (risposta.status === 401) {
      esci('Sessione scaduta: accedi di nuovo.');
      return null;
    }
    return { ...esito, stato: risposta.status };
  }, [token, esci]);

  const carica = useCallback(async () => {
    if (!token) return;
    try {
      const esito = await chiamaApi({ azione: 'elenco' });
      if (!esito) return;
      if (esito.ok) {
        setDati(esito);
        setProblema('');
      } else {
        setProblema(esito.errore || 'Impossibile caricare i dati.');
      }
    } catch (errore) {
      setProblema('Connessione non riuscita, riprova.');
    }
  }, [token, chiamaApi]);

  useEffect(() => { carica(); }, [carica]);

  const azione = useCallback(async (nome, parametri) => {
    setOccupato(true);
    try {
      const esito = await chiamaApi({ azione: nome, ...parametri });
      if (!esito) return null;
      if (!esito.ok) {
        setAvviso({ tipo: 'errore', testo: esito.errore || 'Operazione non riuscita.' });
        return esito;
      }
      const messaggi = {
        approva: esito.emailInviata
          ? `${parametri.username} approvato: email di attivazione inviata ✅`
          : `${parametri.username} approvato, ma l'email non è partita: avvisalo tu (controlla GMAIL_USER e GMAIL_APP_PASSWORD su Vercel).`,
        rifiuta: `Richiesta di ${parametri.username} rifiutata.`,
        elimina: `Richiesta di ${parametri.username} eliminata.`,
        salvaLivelli: `Livelli di ${parametri.username} salvati.`,
        ripristinaCodice: `${parametri.username} usa di nuovo i livelli del codice.`,
        impostaStato: `${parametri.username}: stato cambiato in "${parametri.stato}".`,
        impostaScadenza: esito.pagatoFinoAl ? `${parametri.username}: pagato fino al ${formattaData(esito.pagatoFinoAl)}.` : `${parametri.username}: scadenza tolta.`,
        rinnova: `${parametri.username}: pagato fino al ${formattaData(esito.pagatoFinoAl)}.`,
        resetPassword: `Nuova password creata per ${parametri.username}.`
      };
      setAvviso({ tipo: nome === 'approva' && !esito.emailInviata ? 'attenzione' : 'ok', testo: messaggi[nome] || 'Fatto.' });
      await carica();
      return esito;
    } catch (errore) {
      setAvviso({ tipo: 'errore', testo: 'Connessione non riuscita, riprova.' });
      return null;
    } finally {
      setOccupato(false);
    }
  }, [chiamaApi, carica]);

  const conteggi = useMemo(() => {
    const utenti = dati ? dati.utenti : [];
    return {
      tutti: utenti.length,
      rinnovo: utenti.filter(daRinnovare).length,
      uscita: utenti.filter((u) => u.stato === 'uscita').length,
      bloccato: utenti.filter((u) => u.stato === 'bloccato').length
    };
  }, [dati]);

  const utentiVisibili = useMemo(() => {
    if (!dati) return [];
    const testo = ricerca.trim().toLowerCase();
    return dati.utenti
      .filter((u) => filtro === 'tutti'
        || (filtro === 'rinnovo' && daRinnovare(u))
        || (filtro === 'uscita' && u.stato === 'uscita')
        || (filtro === 'bloccato' && u.stato === 'bloccato'))
      .filter((u) => !testo || [u.username, u.nome, u.email, u.telefono].some((v) => String(v || '').toLowerCase().includes(testo)));
  }, [dati, filtro, ricerca]);

  const testa = (
    <Head>
      <title>Pannello admin · Lot Size Calculator</title>
      <meta name="robots" content="noindex, nofollow" />
    </Head>
  );

  if (token === null) return testa;
  if (!token) return (<>{testa}<AccessoAdmin onEntrato={(nuovo) => { setMessaggioAccesso(''); setToken(nuovo); }} messaggioIniziale={messaggioAccesso} /></>);

  const coloriAvviso = {
    ok: 'bg-green-600 text-white',
    attenzione: 'bg-amber-500 text-white',
    errore: 'bg-red-600 text-white'
  };
  const filtri = [
    { id: 'tutti', nome: 'Tutti', n: conteggi.tutti },
    { id: 'rinnovo', nome: 'Da rinnovare', n: conteggi.rinnovo },
    { id: 'uscita', nome: 'In uscita', n: conteggi.uscita },
    { id: 'bloccato', nome: 'Bloccati', n: conteggi.bloccato }
  ];

  return (
    <>
      {testa}
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 p-3 sm:p-6">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 rounded-xl px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
            <h1 className="text-xl sm:text-2xl font-bold text-white">Pannello admin</h1>
            <div className="flex gap-2">
              <button type="button" onClick={carica} className="px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-sm font-medium">Aggiorna</button>
              <a href="/" className="px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-sm font-medium">Calcolatore</a>
              <button type="button" onClick={() => esci('')} className="px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white text-sm font-medium">Esci</button>
            </div>
          </div>

          {problema && <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">{problema}</div>}

          {!dati && !problema && <div className="text-center text-gray-500 py-10">Caricamento…</div>}

          {dati && (
            <>
              {!dati.avvisi.passwordAdmin && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm">
                  ⚠️ La password admin è ancora "1". Impostala su Vercel con la variabile <b>ADMIN_PASSWORD</b> e ripubblica il sito.
                </div>
              )}
              {!dati.avvisi.email && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm">
                  ✉️ Le email non sono ancora attive: imposta <b>GMAIL_USER</b> e <b>GMAIL_APP_PASSWORD</b> su Vercel e ripubblica il sito.
                </div>
              )}

              <section className="space-y-3">
                <h2 className="text-lg font-bold text-gray-800">
                  Richieste in attesa {dati.richieste.length > 0 && <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-sm">{dati.richieste.length}</span>}
                </h2>
                {dati.richieste.length === 0 && <div className="text-sm text-gray-500">Nessuna richiesta da controllare.</div>}
                {dati.richieste.map((richiesta) => (
                  <SchedaRichiesta key={richiesta.username} richiesta={richiesta} azione={azione} occupato={occupato} />
                ))}
              </section>

              <section className="space-y-3">
                <h2 className="text-lg font-bold text-gray-800">Utenti</h2>
                <div className="flex flex-wrap gap-2">
                  {filtri.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFiltro(f.id)}
                      className={`px-3 py-1.5 rounded-full text-sm font-semibold transition ${filtro === f.id ? 'bg-indigo-600 text-white shadow' : 'bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-50'}`}
                    >
                      {f.nome} ({f.n})
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  value={ricerca}
                  onChange={(e) => setRicerca(e.target.value)}
                  placeholder="Cerca per nome, email o telefono"
                  className="w-full px-4 py-2 border rounded-lg bg-white"
                />
                {utentiVisibili.length === 0 && <div className="text-sm text-gray-500">Nessun utente in questa lista.</div>}
                {utentiVisibili.map((utente) => (
                  <SchedaUtente key={utente.username} utente={utente} azione={azione} occupato={occupato} />
                ))}
              </section>

              {dati.rifiutate.length > 0 && (
                <details className="bg-white border border-gray-200 rounded-xl p-4">
                  <summary className="cursor-pointer font-semibold text-gray-700">Richieste rifiutate ({dati.rifiutate.length})</summary>
                  <div className="mt-3 space-y-3">
                    {dati.rifiutate.map((r) => (
                      <div key={r.username} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                        <div>
                          <div className="font-semibold text-gray-800">{r.username}</div>
                          <Contatti persona={r} />
                        </div>
                        <button
                          type="button"
                          disabled={occupato}
                          onClick={() => window.confirm(`Eliminare definitivamente la richiesta di ${r.username}?`) && azione('elimina', { username: r.username })}
                          className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 text-sm font-semibold hover:bg-red-100 disabled:opacity-50"
                        >
                          Elimina
                        </button>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </>
          )}
        </div>

        {avviso && (
          <div className={`fixed bottom-4 left-1/2 -translate-x-1/2 max-w-md w-[calc(100%-2rem)] px-4 py-3 rounded-xl shadow-lg text-sm ${coloriAvviso[avviso.tipo]}`}>
            {avviso.testo}
          </div>
        )}
      </div>
    </>
  );
}
