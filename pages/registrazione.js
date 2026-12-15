// Pagina di registrazione: chi si registra aspetta l'approvazione dell'admin
import { useState } from 'react';
import Head from 'next/head';

// Ogni casella ha il suo nome scritto sopra, che resta visibile anche mentre si scrive.
// Dentro la casella c'è solo un esempio, e sotto, dove serve, una breve nota.
const CAMPI = [
  { nome: 'nome', etichetta: 'Nome e cognome', esempio: 'Mario Rossi', tipo: 'text', autocomplete: 'name' },
  { nome: 'email', etichetta: 'Email', esempio: 'nome@esempio.it', nota: 'Ti scriveremo qui quando il tuo account sarà attivo', tipo: 'email', autocomplete: 'email' },
  { nome: 'telefono', etichetta: 'Telefono', esempio: '+39 333 123 4567', tipo: 'tel', autocomplete: 'tel' },
  { nome: 'username', etichetta: 'Username', esempio: 'mario.rossi', nota: 'Ti servirà per accedere · massimo 20 caratteri', tipo: 'text', autocomplete: 'username' },
  { nome: 'password', etichetta: 'Password', tipo: 'password', autocomplete: 'new-password' },
  { nome: 'conferma', etichetta: 'Ripeti la password', tipo: 'password', autocomplete: 'new-password' }
];
// Username e password: niente blocco sulla casella (taglierebbe in silenzio una password incollata),
// il limite di 20 caratteri viene controllato all'invio con un messaggio chiaro
const MAX_USERNAME_PASSWORD = 20;
const LUNGHEZZA_MASSIMA = { nome: 80, email: 120, telefono: 40 };

export default function Registrazione() {
  const [dati, setDati] = useState({ nome: '', email: '', telefono: '', username: '', password: '', conferma: '', sito: '' });
  const [errore, setErrore] = useState('');
  const [invio, setInvio] = useState(false);
  const [inviata, setInviata] = useState(false);

  const aggiorna = (campo) => (e) => setDati((precedenti) => ({ ...precedenti, [campo]: e.target.value }));

  const invia = async (e) => {
    e.preventDefault();
    if (invio) return;
    setErrore('');
    if (CAMPI.some((campo) => !String(dati[campo.nome]).trim())) return setErrore('Compila tutti i campi.');
    if (dati.username.trim().length > MAX_USERNAME_PASSWORD) return setErrore(`Lo username può avere al massimo ${MAX_USERNAME_PASSWORD} caratteri.`);
    if (dati.password.length > MAX_USERNAME_PASSWORD) return setErrore(`La password può avere al massimo ${MAX_USERNAME_PASSWORD} caratteri.`);
    if (dati.password !== dati.conferma) return setErrore('Le due password non coincidono.');
    setInvio(true);
    try {
      const { conferma, ...daInviare } = dati;
      const risposta = await fetch('/api/registrazione', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(daInviare)
      });
      const esito = await risposta.json().catch(() => ({}));
      if (risposta.ok && esito.ok) setInviata(true);
      else setErrore(esito.errore || 'Qualcosa non ha funzionato, riprova tra poco.');
    } catch (errore) {
      setErrore('Connessione non riuscita, riprova.');
    } finally {
      setInvio(false);
    }
  };

  return (
    <>
      <Head>
        <title>Registrazione · Lot Size Calculator</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="min-h-screen bg-gradient-to-br from-blue-600 to-indigo-800 flex flex-col items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-8 py-6 rounded-t-xl">
            <h2 className="text-2xl font-bold text-white text-center">Registrazione</h2>
          </div>

          {inviata ? (
            <div className="p-8 space-y-5 text-center">
              <div className="text-5xl">✅</div>
              <h3 className="text-xl font-bold text-gray-800">Richiesta inviata!</h3>
              <p className="text-gray-600">
                Controlleremo la tua richiesta e ti scriveremo a <span className="font-semibold">{dati.email.trim()}</span> appena il tuo account sarà attivo.
              </p>
              <a
                href="/"
                className="block w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-3 rounded-lg font-medium hover:from-blue-700 hover:to-indigo-700"
              >
                Torna all'accesso
              </a>
            </div>
          ) : (
            <form onSubmit={invia} className="p-8 space-y-4" noValidate>
              <p className="text-sm text-gray-600 text-center">
                Dopo la registrazione controlleremo la tua richiesta: riceverai un'email quando il tuo account sarà attivo.
              </p>
              {CAMPI.map((campo) => (
                <div key={campo.nome}>
                  <label htmlFor={`campo-${campo.nome}`} className="block text-sm font-semibold text-gray-700 mb-1">
                    {campo.etichetta}
                  </label>
                  <input
                    id={`campo-${campo.nome}`}
                    type={campo.tipo}
                    name={campo.nome}
                    value={dati[campo.nome]}
                    onChange={aggiorna(campo.nome)}
                    placeholder={campo.esempio || ''}
                    aria-describedby={campo.nota ? `nota-${campo.nome}` : undefined}
                    autoComplete={campo.autocomplete}
                    autoCapitalize={campo.nome === 'nome' ? 'words' : 'none'}
                    maxLength={LUNGHEZZA_MASSIMA[campo.nome]}
                    className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500 placeholder-gray-300"
                  />
                  {campo.nota && (
                    <p id={`nota-${campo.nome}`} className="mt-1 text-xs text-gray-500">{campo.nota}</p>
                  )}
                </div>
              ))}
              {/* Campo trappola: invisibile alle persone, lo compilano solo i programmi automatici */}
              <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                <label>
                  Sito web
                  <input type="text" name="sito" tabIndex={-1} autoComplete="off" value={dati.sito} onChange={aggiorna('sito')} />
                </label>
              </div>
              {errore && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">{errore}</div>
              )}
              <p className="text-xs text-center text-gray-500">
                Inviando la richiesta accetti i{' '}
                <a href="/termini" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-600 hover:text-blue-800">
                  termini di utilizzo
                </a>{' '}
                e confermi di aver letto{' '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-600 hover:text-blue-800">
                  l'informativa sulla privacy
                </a>
                .
              </p>
              <button
                type="submit"
                disabled={invio}
                className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-3 rounded-lg font-medium hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
              >
                {invio ? 'Invio in corso…' : 'Invia richiesta'}
              </button>
              <p className="text-sm text-center text-gray-600">
                Hai già un account?{' '}
                <a href="/" className="font-semibold text-blue-600 hover:text-blue-800">Accedi</a>
              </p>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
