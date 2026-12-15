// Termini di utilizzo (versione essenziale)
import Head from 'next/head';
import { TITOLARE } from '../lib/titolare';

const ULTIMO_AGGIORNAMENTO = '15 dicembre 2026';

function Sezione({ titolo, children }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold text-gray-800">{titolo}</h2>
      {children}
    </section>
  );
}

export default function Termini() {
  const email = (
    <a href={`mailto:${TITOLARE.email}`} className="font-semibold text-blue-600 hover:text-blue-800 break-all">{TITOLARE.email}</a>
  );

  return (
    <>
      <Head>
        <title>Termini di utilizzo · Lot Size Calculator</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="min-h-screen bg-gradient-to-br from-blue-600 to-indigo-800 flex flex-col items-center p-4 sm:py-10">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 sm:px-8 py-6 rounded-t-xl">
            <h1 className="text-2xl font-bold text-white text-center">Termini di utilizzo</h1>
            <p className="text-blue-100 text-sm text-center mt-1">Ultimo aggiornamento: {ULTIMO_AGGIORNAMENTO}</p>
          </div>

          <div className="p-6 sm:p-8 space-y-6 text-gray-700 text-[15px] leading-relaxed">
            <Sezione titolo="1. Chi fornisce il servizio">
              <p>
                Lot Size Calculator è un servizio di {TITOLARE.nome}, partita IVA {TITOLARE.partitaIva}
                {TITOLARE.indirizzo ? `, ${TITOLARE.indirizzo}` : ''}. Per qualsiasi comunicazione puoi scrivere a {email}.
              </p>
            </Sezione>

            <Sezione titolo="2. Il servizio">
              <p>
                Lot Size Calculator è un calcolatore online che, in base ai dati che inserisci, calcola la dimensione delle
                posizioni (lotti) per operare con prop firm e broker. Per usarlo serve un account personale, attivato dopo
                l'approvazione della richiesta, con i livelli previsti dal tuo abbonamento.
              </p>
            </Sezione>

            <Sezione titolo="3. Account">
              <p>
                L'account è personale: non può essere ceduto né condiviso con altre persone. Per proteggerlo, il sito può
                limitare il numero di dispositivi collegati (di norma 3) e l'uso contemporaneo su più dispositivi. Sei
                responsabile della tua password. In caso di uso non corretto, per esempio se l'account viene condiviso,
                l'accesso può essere sospeso o chiuso.
              </p>
            </Sezione>

            <Sezione titolo="4. Abbonamento">
              <p>
                Prezzo, durata e modalità di pagamento ti vengono comunicati prima dell'acquisto. L'abbonamento non si
                rinnova da solo: se alla scadenza non viene rinnovato, l'accesso può essere sospeso.
              </p>
            </Sezione>

            <Sezione titolo="5. Diritto di recesso">
              <p>
                Se sei un consumatore puoi recedere entro 14 giorni dall'acquisto, senza dover dare spiegazioni, scrivendo a{' '}
                {email}. Se nel frattempo hai già usato il servizio, ti rimborsiamo la parte di abbonamento non usata, con lo
                stesso metodo di pagamento, entro 14 giorni dalla tua richiesta.
              </p>
            </Sezione>

            <Sezione titolo="6. Nessuna consulenza finanziaria">
              <p>
                Il calcolatore è uno strumento di calcolo: i risultati dipendono solo dai dati che inserisci e non sono consigli
                di investimento né raccomandazioni personalizzate. Le decisioni di trading, il rispetto delle regole delle prop
                firm e dei broker e i relativi rischi restano tuoi. Il trading comporta il rischio di perdere denaro.
              </p>
            </Sezione>

            <Sezione titolo="7. Responsabilità">
              <p>
                Facciamo il possibile perché il servizio funzioni sempre e i calcoli siano corretti, ma non possiamo garantire
                che sia privo di errori o interruzioni. Nei limiti consentiti dalla legge, e salvo dolo o colpa grave, non
                rispondiamo di perdite o mancati guadagni legati all'uso del calcolatore.
              </p>
            </Sezione>

            <Sezione titolo="8. Modifiche">
              <p>
                Possiamo aggiornare questi termini: la data in alto indica la versione in vigore. Le modifiche importanti ti
                verranno comunicate.
              </p>
            </Sezione>

            <Sezione titolo="9. Legge applicabile">
              <p>
                Questi termini sono regolati dalla legge italiana. Per le controversie con i consumatori è competente il giudice
                del luogo di residenza o domicilio del consumatore.
              </p>
            </Sezione>

            <Sezione titolo="10. Privacy">
              <p>
                Come trattiamo i tuoi dati è spiegato nell'
                <a href="/privacy" className="font-semibold text-blue-600 hover:text-blue-800">informativa sulla privacy</a>.
              </p>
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
          P.IVA {TITOLARE.partitaIva} · <a href="/privacy" className="underline hover:text-white">Privacy</a>
        </p>
      </div>
    </>
  );
}
