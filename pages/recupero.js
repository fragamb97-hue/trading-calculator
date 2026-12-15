// Password dimenticata: il cliente riceve un link via email e sceglie una nuova password
import { useEffect, useState } from 'react';
import Head from 'next/head';

const MAX_PASSWORD = 20;
const CLASSE_CAMPO = 'w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 placeholder-gray-300';
const CLASSE_PULSANTE = 'block w-full text-center bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-3 rounded-lg font-medium hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60';

async function chiamaRecupero(corpo) {
  const risposta = await fetch('/api/recupero', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo)
  });
  const esito = await risposta.json().catch(() => ({}));
  return { ...esito, ok: risposta.ok && esito.ok === true };
}

function Riquadro({ titolo, children }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-600 to-indigo-800 flex flex-col items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-8 py-6 rounded-t-xl">
          <h2 className="text-2xl font-bold text-white text-center">{titolo}</h2>
        </div>
        {children}
      </div>
      <p className="mt-4 text-white/70 text-xs">
        <a href="/termini" className="underline hover:text-white">Termini</a> ·{' '}
        <a href="/privacy" className="underline hover:text-white">Privacy</a>
      </p>
    </div>
  );
}

function Errore({ testo }) {
  if (!testo) return null;
  return <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{testo}</div>;
}

export default function Recupero() {
  // avvio → richiesta → inviata   oppure (con il link)   avvio → controllo → nuova → fatto / scaduto
  const [fase, setFase] = useState('avvio');
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [identificativo, setIdentificativo] = useState('');
  const [password, setPassword] = useState('');
  const [conferma, setConferma] = useState('');
  const [errore, setErrore] = useState('');
  const [invio, setInvio] = useState(false);

  // Se la pagina è aperta dal link dell'email, controlla subito che il link sia ancora valido
  useEffect(() => {
    let codice = '';
    try {
      codice = new URLSearchParams(window.location.search).get('token') || '';
    } catch (e) {
      codice = '';
    }
    if (!codice) {
      setFase('richiesta');
      return;
    }
    setToken(codice);
    setFase('controllo');
    chiamaRecupero({ azione: 'controlla', token: codice })
      .then((esito) => {
        if (esito.ok) {
          setUsername(esito.username);
          setFase('nuova');
        } else {
          setFase('scaduto');
        }
      })
      .catch(() => {
        setErrore('Connessione non riuscita: ricarica la pagina.');
        setFase('scaduto');
      });
  }, []);

  const chiediLink = async (e) => {
    e.preventDefault();
    if (invio) return;
    setErrore('');
    if (!identificativo.trim()) return setErrore('Scrivi la tua email o il tuo username.');
    setInvio(true);
    try {
      const esito = await chiamaRecupero({ azione: 'richiedi', identificativo });
      if (esito.ok) setFase('inviata');
      else setErrore(esito.errore || 'Qualcosa non ha funzionato, riprova tra poco.');
    } catch (errore) {
      setErrore('Connessione non riuscita, riprova.');
    } finally {
      setInvio(false);
    }
  };

  const salvaPassword = async (e) => {
    e.preventDefault();
    if (invio) return;
    setErrore('');
    if (!password) return setErrore('Scegli una password.');
    if (password.length > MAX_PASSWORD) return setErrore(`La password può avere al massimo ${MAX_PASSWORD} caratteri.`);
    if (password !== conferma) return setErrore('Le due password non coincidono.');
    setInvio(true);
    try {
      const esito = await chiamaRecupero({ azione: 'imposta', token, password });
      if (esito.ok) {
        setUsername(esito.username || username);
        setFase('fatto');
      } else if (esito.motivo === 'link_non_valido') {
        setFase('scaduto');
      } else {
        setErrore(esito.errore || 'Qualcosa non ha funzionato, riprova tra poco.');
      }
    } catch (errore) {
      setErrore('Connessione non riuscita, riprova.');
    } finally {
      setInvio(false);
    }
  };

  const nuovoLink = () => {
    try {
      window.history.replaceState(null, '', '/recupero');
    } catch (e) {
      /* niente */
    }
    setToken('');
    setErrore('');
    setFase('richiesta');
  };

  const conLink = ['controllo', 'nuova', 'fatto', 'scaduto'].includes(fase);
  let contenuto = null;

  if (fase === 'avvio' || fase === 'controllo') {
    contenuto = <div className="p-8 text-center text-gray-500">Caricamento…</div>;
  } else if (fase === 'richiesta') {
    contenuto = (
      <form onSubmit={chiediLink} className="p-8 space-y-4" noValidate>
        <p className="text-sm text-gray-600 text-center">
          Scrivi l'email con cui ti sei registrato, oppure il tuo username: ti mandiamo un link per scegliere una nuova password.
        </p>
        <div>
          <label htmlFor="campo-identificativo" className="block text-sm font-semibold text-gray-700 mb-1">Email o username</label>
          <input
            id="campo-identificativo"
            type="text"
            value={identificativo}
            onChange={(e) => setIdentificativo(e.target.value)}
            placeholder="nome@esempio.it"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={120}
            className={CLASSE_CAMPO}
          />
        </div>
        <Errore testo={errore} />
        <button type="submit" disabled={invio} className={CLASSE_PULSANTE}>
          {invio ? 'Invio in corso…' : 'Mandami il link'}
        </button>
        <p className="text-sm text-center text-gray-600">
          Ti è tornata in mente?{' '}
          <a href="/" className="font-semibold text-blue-600 hover:text-blue-800">Accedi</a>
        </p>
      </form>
    );
  } else if (fase === 'inviata') {
    contenuto = (
      <div className="p-8 space-y-5 text-center">
        <div className="text-5xl">✉️</div>
        <h3 className="text-xl font-bold text-gray-800">Controlla la tua email</h3>
        <p className="text-gray-600">
          Se c'è un account con questi dati, ti abbiamo mandato un link per scegliere una nuova password. Il link vale 1 ora.
        </p>
        <p className="text-sm text-gray-500">Non la trovi? Guarda anche nella cartella spam. Se non arriva, scrivici.</p>
        <a href="/" className={CLASSE_PULSANTE}>Torna all'accesso</a>
      </div>
    );
  } else if (fase === 'nuova') {
    contenuto = (
      <form onSubmit={salvaPassword} className="p-8 space-y-4" noValidate>
        <p className="text-sm text-gray-600 text-center">
          Scegli la nuova password per <span className="font-semibold text-gray-800">{username}</span>.
        </p>
        {/* Campo nascosto con lo username: aiuta il browser a salvare la nuova password per l'account giusto */}
        <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
        <div>
          <label htmlFor="campo-password" className="block text-sm font-semibold text-gray-700 mb-1">Nuova password</label>
          <input
            id="campo-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            aria-describedby="nota-password"
            className={CLASSE_CAMPO}
          />
          <p id="nota-password" className="mt-1 text-xs text-gray-500">Massimo {MAX_PASSWORD} caratteri</p>
        </div>
        <div>
          <label htmlFor="campo-conferma" className="block text-sm font-semibold text-gray-700 mb-1">Ripeti la password</label>
          <input
            id="campo-conferma"
            type="password"
            value={conferma}
            onChange={(e) => setConferma(e.target.value)}
            autoComplete="new-password"
            className={CLASSE_CAMPO}
          />
        </div>
        <Errore testo={errore} />
        <button type="submit" disabled={invio} className={CLASSE_PULSANTE}>
          {invio ? 'Salvataggio…' : 'Salva la nuova password'}
        </button>
      </form>
    );
  } else if (fase === 'fatto') {
    contenuto = (
      <div className="p-8 space-y-5 text-center">
        <div className="text-5xl">✅</div>
        <h3 className="text-xl font-bold text-gray-800">Password cambiata!</h3>
        <p className="text-gray-600">
          Ora puoi accedere con lo username <span className="font-semibold text-gray-800">{username}</span> e la nuova password.
        </p>
        <a href="/" className={CLASSE_PULSANTE}>Vai all'accesso</a>
      </div>
    );
  } else if (fase === 'scaduto') {
    contenuto = (
      <div className="p-8 space-y-5 text-center">
        <div className="text-5xl">⏰</div>
        <h3 className="text-xl font-bold text-gray-800">Link non più valido</h3>
        <p className="text-gray-600">Il link dura 1 ora e si può usare una volta sola. Chiedine uno nuovo: ci vuole un attimo.</p>
        <Errore testo={errore} />
        <button type="button" onClick={nuovoLink} className={CLASSE_PULSANTE}>Chiedi un nuovo link</button>
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>Password dimenticata · Lot Size Calculator</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, nofollow" />
        <meta name="referrer" content="no-referrer" />
      </Head>
      <Riquadro titolo={conLink ? 'Nuova password' : 'Password dimenticata?'}>{contenuto}</Riquadro>
    </>
  );
}
