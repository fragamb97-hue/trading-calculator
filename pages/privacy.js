// Informativa sulla privacy (art. 13 del Regolamento UE 2016/679, "GDPR") e cookie
import Head from 'next/head';
import { TITOLARE } from '../lib/titolare';

const ULTIMO_AGGIORNAMENTO = '15 dicembre 2026';

const daCompletare = (valore) => valore || <span className="bg-red-100 text-red-700 px-1 rounded">[da completare]</span>;

function Sezione({ titolo, children }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold text-gray-800">{titolo}</h2>
      {children}
    </section>
  );
}

const Elenco = ({ children }) => <ul className="list-disc pl-5 space-y-1.5">{children}</ul>;

export default function Privacy() {
  const email = TITOLARE.email ? (
    <a href={`mailto:${TITOLARE.email}`} className="font-semibold text-blue-600 hover:text-blue-800 break-all">{TITOLARE.email}</a>
  ) : (
    daCompletare('')
  );

  return (
    <>
      <Head>
        <title>Privacy · Lot Size Calculator</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="min-h-screen bg-gradient-to-br from-blue-600 to-indigo-800 flex flex-col items-center p-4 sm:py-10">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 sm:px-8 py-6 rounded-t-xl">
            <h1 className="text-2xl font-bold text-white text-center">Informativa sulla privacy</h1>
            <p className="text-blue-100 text-sm text-center mt-1">Ultimo aggiornamento: {ULTIMO_AGGIORNAMENTO}</p>
          </div>

          <div className="p-6 sm:p-8 space-y-6 text-gray-700 text-[15px] leading-relaxed">
            <p>
              Questa pagina spiega quali dati personali raccoglie Lot Size Calculator, perché li usa, per quanto tempo li
              conserva e quali sono i tuoi diritti, come previsto dal Regolamento (UE) 2016/679 (GDPR).
            </p>

            <Sezione titolo="1. Chi tratta i tuoi dati">
              <p>
                Il titolare del trattamento è {daCompletare(TITOLARE.nome)}, partita IVA {TITOLARE.partitaIva}
                {TITOLARE.indirizzo ? `, ${TITOLARE.indirizzo}` : ''}. Per qualsiasi
                domanda o richiesta sulla privacy puoi scrivere a {email}.
              </p>
            </Sezione>

            <Sezione titolo="2. Quali dati raccogliamo">
              <Elenco>
                <li>
                  <strong>Dati della registrazione:</strong> nome e cognome, email, numero di telefono, username e password. La
                  password viene salvata solo in forma cifrata e non reversibile: nessuno può leggerla, nemmeno il titolare.
                </li>
                <li>
                  <strong>Dati dell'account:</strong> livelli abilitati, stato dell'account (per esempio attivo o in pausa) e
                  data di scadenza dell'abbonamento.
                </li>
                <li>
                  <strong>Dati degli accessi:</strong> data e ora di ogni accesso, tipo di dispositivo e browser (per esempio
                  "iPhone · Safari"), città e paese approssimativi ricavati dall'indirizzo IP, e un codice ricavato da alcune
                  caratteristiche tecniche del dispositivo (misure dello schermo, numero di processori, schermo touch). Questo
                  codice serve solo a riconoscere lo stesso dispositivo anche se usi browser diversi.
                </li>
                <li>
                  <strong>Indirizzo IP:</strong> usato per la sicurezza, per esempio per bloccare chi prova troppe password o
                  chiede troppi recuperi della password, e per ricavare la città approssimativa.
                </li>
              </Elenco>
              <p>Non usiamo i tuoi dati per pubblicità o profilazione e non li vendiamo a nessuno.</p>
            </Sezione>

            <Sezione titolo="3. Perché li usiamo">
              <Elenco>
                <li>
                  <strong>Per darti il servizio:</strong> creare e gestire il tuo account, darti accesso al calcolatore e ai
                  livelli del tuo abbonamento, mandarti le email sul tuo account (attivazione, nuova password). Base giuridica:
                  esecuzione del contratto (art. 6, par. 1, lett. b GDPR).
                </li>
                <li>
                  <strong>Per la sicurezza e il corretto uso dell'account:</strong> limite di dispositivi per account, un
                  dispositivo alla volta, blocco dei tentativi ripetuti e controllo degli accessi, per evitare che l'account
                  venga usato da altre persone. Base giuridica: legittimo interesse del titolare a proteggere il servizio (art. 6,
                  par. 1, lett. f GDPR).
                </li>
                <li>
                  <strong>Per obblighi di legge</strong>, quando previsti (art. 6, par. 1, lett. c GDPR).
                </li>
              </Elenco>
              <p>
                I dati della registrazione sono necessari per creare l'account: senza non possiamo attivarlo.
              </p>
            </Sezione>

            <Sezione titolo="4. Cookie e memoria del browser">
              <p>
                Il sito usa solo strumenti tecnici, necessari al suo funzionamento, per i quali non serve il tuo consenso:
              </p>
              <Elenco>
                <li>
                  il cookie <strong>"dispositivo"</strong>: un codice casuale che permette di riconoscere il tuo browser agli
                  accessi successivi, per il limite di dispositivi. Dura 400 giorni e si rinnova a ogni accesso;
                </li>
                <li>
                  la memoria del browser, per ricordare per esempio se hai già visto l'avviso di una nuova versione del sito.
                </li>
              </Elenco>
              <p>Non ci sono cookie di pubblicità, profilazione o statistiche di terze parti.</p>
            </Sezione>

            <Sezione titolo="5. A chi vengono affidati i dati">
              <p>I dati sono gestiti dal titolare con l'aiuto di questi fornitori:</p>
              <Elenco>
                <li><strong>Vercel</strong>: ospita il sito;</li>
                <li><strong>Neon</strong>: database, con i dati conservati a Francoforte (Germania);</li>
                <li><strong>Google (Gmail)</strong>: invio delle email.</li>
              </Elenco>
              <p>
                Per mostrare il prezzo dell'oro il sito consulta un servizio esterno (xaus.com). Di solito lo fa il nostro
                server; solo se non risponde, la richiesta parte dal tuo browser e quel servizio vede il tuo indirizzo IP.
              </p>
              <p>
                Alcuni fornitori hanno sede negli Stati Uniti: eventuali trasferimenti di dati fuori dall'Unione europea avvengono
                con le garanzie previste dal GDPR, come le clausole contrattuali standard o l'EU-U.S. Data Privacy Framework. I dati
                non vengono comunicati ad altri, salvo obblighi di legge.
              </p>
            </Sezione>

            <Sezione titolo="6. Per quanto tempo li conserviamo">
              <Elenco>
                <li>Dati dell'account: finché l'account esiste. Se chiedi di cancellarlo, li cancelliamo con tutti i dati collegati.</li>
                <li>Richieste di registrazione non accettate: 30 giorni.</li>
                <li>Registro degli accessi: 90 giorni.</li>
                <li>Dispositivi: 180 giorni dall'ultimo utilizzo.</li>
                <li>Link per il recupero della password: 7 giorni.</li>
                <li>Indirizzi IP usati per la sicurezza: al massimo 7 giorni.</li>
                <li>Email che ti inviamo: restano nella casella di posta del sito; puoi chiederne la cancellazione.</li>
              </Elenco>
            </Sezione>

            <Sezione titolo="7. I tuoi diritti">
              <p>
                In qualsiasi momento puoi chiedere di accedere ai tuoi dati, correggerli, cancellarli, limitarne l'uso, riceverli
                in un formato leggibile da un computer, oppure opporti all'uso basato sul legittimo interesse. Basta scrivere a{' '}
                {email}: rispondiamo entro un mese.
              </p>
              <p>
                Se ritieni che i tuoi dati siano trattati in modo non corretto, puoi presentare reclamo al Garante per la protezione
                dei dati personali (
                <a href="https://www.garanteprivacy.it" target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800">
                  www.garanteprivacy.it
                </a>
                ).
              </p>
            </Sezione>

            <Sezione titolo="8. Modifiche">
              <p>Se questa informativa cambia, aggiorniamo la data in alto.</p>
            </Sezione>

            <div className="pt-2 text-center">
              <a
                href="/"
                className="inline-block bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-6 py-3 rounded-lg font-medium hover:from-blue-700 hover:to-indigo-700"
              >
                Torna al sito
              </a>
            </div>
          </div>
        </div>
        <p className="mt-4 text-white/60 text-xs text-center">
          P.IVA {TITOLARE.partitaIva} · <a href="/termini" className="underline hover:text-white">Termini di utilizzo</a>
        </p>
      </div>
    </>
  );
}
