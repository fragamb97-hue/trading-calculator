import React, { useState, useEffect, useRef } from 'react';
import { ADMIN } from '../lib/admin';
import { TITOLARE } from '../lib/titolare';

// UTENTI: username, password, livelli e sotto livelli ora stanno in lib/utenti.js
// (li legge solo il server, così non sono più visibili nel browser).
// Gli utenti registrati dal sito stanno nel database e si gestiscono dal pannello admin (/admin).

// Livelli intermedi da 25.000$ (varianti del livello 3). Nei permessi si indicano con queste costanti.
// Nei calcoli valgono in tutto come il livello 3, tranne: l8_base, adjustments (dove indicati) e fogli disattivati.
const LIVELLO_3_RIDOTTO = 2.5;       // "$2000"
const LIVELLO_3_RIDOTTO_PLUS = 2.75; // "$2000 Plus"

const VARIANTI_LIVELLO_3 = {
  [LIVELLO_3_RIDOTTO]: {
    nome: '$2000',
    // l8_base per foglio e fase (i fogli non elencati usano quelli del livello 3)
    l8_base: {
      'FundedNext':       { fase1: 0.15, fase2: 0.3 },
      'FundingPips':      { fase1: 0.14, fase2: 0.24 },
      'The5ers':          { fase1: 0.14, fase2: 0.24 },
      'Audacity Capital': { fase1: 0.11, fase2: 0.25 }
    },
    // Adjustments ridotti nella stessa proporzione degli l8_base
    // (con quelli del livello 3 i lotti quasi si annullerebbero)
    adjustments: {
      'FundingPips': { fase1: { adj1: 0.11, adj2: 0.05 }, fase2: { adj1: 0.18, adj2: 0.08 } }
    },
    fogliDisattivati: ['Alpha Capital']
  },
  [LIVELLO_3_RIDOTTO_PLUS]: {
    nome: '$2000 Plus',
    l8_base: {
      'FundedNext':       { fase1: 0.17, fase2: 0.33 },
      'FundingPips':      { fase1: 0.16, fase2: 0.27 },
      'The5ers':          { fase1: 0.16, fase2: 0.27 },
      'Audacity Capital': { fase1: 0.14, fase2: 0.27 },
      'Alpha Capital':    { fase1: 0.13, fase2: 0.27 }
    },
    adjustments: {
      'FundingPips':   { fase1: { adj1: 0.12, adj2: 0.06 }, fase2: { adj1: 0.21, adj2: 0.09 } },
      'Alpha Capital': { fase1: { adj1: 0.10, adj2: 0.05 }, fase2: { adj1: 0.21, adj2: 0.09 } }
    },
    fogliDisattivati: []
  }
};

// Sotto livelli del livello 3 (tutti da 25.000$): $2500 (standard), $2000 e $2000 Plus.
const SOTTOLIVELLI_3 = [3, LIVELLO_3_RIDOTTO, LIVELLO_3_RIDOTTO_PLUS];
const nomeSottolivello3 = (id) => (VARIANTI_LIVELLO_3[id] ? VARIANTI_LIVELLO_3[id].nome : '$2500');
// Il sotto livello assegnato a ogni cliente arriva dal server al momento del login (vedi lib/utenti.js e il pannello admin)

// Corrispondenza tra le prop del foglio Real e i fogli principali (per disattivarle insieme)
const FOGLIO_DA_PROP_REAL = {
  fundednext: 'FundedNext', fundingpips: 'FundingPips', the5ers: 'The5ers',
  dragon: 'Audacity Capital', alphacapital: 'Alpha Capital', fundingtraders: 'FundingTraders', fintokei: 'Fintokei'
};

// Testi dei messaggi di accesso (il motivo arriva da /api/login)
const MESSAGGI_ACCESSO = {
  credenziali: { tipo: 'errore', testo: 'Username o password errati' },
  in_attesa: { tipo: 'info', testo: 'La tua richiesta è in attesa di approvazione: ti scriveremo appena il tuo account sarà attivo.' },
  bloccato: { tipo: 'info', testo: 'Il tuo accesso è in pausa. Scrivici e lo riattiviamo insieme.' },
  rifiutata: { tipo: 'info', testo: 'La tua richiesta non è stata approvata. Per informazioni scrivici.' },
  troppi_tentativi: { tipo: 'errore', testo: 'Troppi tentativi: riprova tra qualche minuto.' },
  admin_non_configurato: { tipo: 'errore', testo: 'Password admin non impostata: aggiungi ADMIN_PASSWORD su Vercel.' },
  servizio: { tipo: 'errore', testo: 'Servizio momentaneamente non disponibile, riprova tra poco.' },
  // Dispositivi
  troppi_dispositivi: { tipo: 'info', testo: 'Hai raggiunto il numero massimo di dispositivi per questo account. Se hai cambiato telefono o computer, scrivici e scolleghiamo quello vecchio.' },
  altro_dispositivo: { tipo: 'info', testo: 'Il tuo account è stato aperto su un altro dispositivo o browser, quindi qui è stato chiuso. Se rientri qui, verrà chiuso sull\'altro.' },
  dispositivo_rimosso: { tipo: 'info', testo: 'Questo dispositivo è stato scollegato dal tuo account. Accedi di nuovo per continuare.' },
  sessione_scaduta: { tipo: 'info', testo: 'La sessione è scaduta: accedi di nuovo.' }
};
// Motivi per cui il controllo della sessione chiude il calcolatore su questo dispositivo
const USCITE_SESSIONE = ['altro_dispositivo', 'dispositivo_rimosso', 'sessione_scaduta', 'bloccato'];

// Caratteristiche del dispositivo (misure dello schermo, processori, tocco): servono al server
// per capire se due browser sono sullo stesso telefono o computer. Nessun dato personale.
const improntaDispositivo = () => {
  try {
    return {
      schermo: [window.screen.width, window.screen.height],
      core: window.navigator.hardwareConcurrency || 0,
      tocco: window.navigator.maxTouchPoints || 0
    };
  } catch (errore) {
    return null;
  }
};
const formattaDataItaliana = (data) => (data ? data.split('-').reverse().join('/') : '');

// 5ers Real (solo Angelo): valori fissi
const REAL_5ERS = {
  lottiProp: 0.4,
  lottiBroker: 0.26,
  takeProfitProp: 1100,
  stopLossProp: 1000,
  capBase: 30000, // cap prop di partenza (e valore dopo il Reset)
  capMinimo: 27010 // il cap prop non può mai scendere sotto questo valore
};

// SL Prop di 5ers Real: 850 $, ridotto se cap - SL andrebbe sotto il capitale minimo
const getStopLossProp5ersReal = (capitale) => {
  const sl = Math.min(REAL_5ERS.stopLossProp, capitale - REAL_5ERS.capMinimo);
  return Math.max(0, Math.round(sl * 100) / 100);
};

// TP/SL Broker di 5ers Real: stesse regole degli altri fogli
// - prezzo broker = prezzo prop opposto ± offset spread, offset = (spread oro the5ers + spread oro broker) / 200
// - dollari TP broker = SL prop x rapporto lotti - commissioni; dollari SL broker = TP prop x rapporto lotti + commissioni
// - rapporto lotti = lotti broker / lotti prop; commissioni = lotti broker x 40 (XAUUSD)
const getBroker5ersReal = (capitale, prezzoIngresso, direzione) => {
  const rapportoLotti = REAL_5ERS.lottiBroker / REAL_5ERS.lottiProp;
  const commissioni = REAL_5ERS.lottiBroker * 40;
  const spreadOffset = (SPREAD_CONSTANTS.the5ers.oro + SPREAD_CONSTANTS.broker.oro) / 200;
  const slProp = getStopLossProp5ersReal(capitale);
  const tpProp = REAL_5ERS.takeProfitProp;
  const segno = direzione === 'BUY' ? 1 : -1;
  const ingresso = Number(prezzoIngresso);
  const prezzoTpProp = ingresso + segno * tpProp / (REAL_5ERS.lottiProp * 100);
  const prezzoSlProp = ingresso - segno * slProp / (REAL_5ERS.lottiProp * 100);
  return {
    takeProfitPrezzo: prezzoSlProp + segno * spreadOffset,
    stopLossPrezzo: prezzoTpProp + segno * spreadOffset,
    takeProfitDollari: slProp * rapportoLotti - commissioni,
    stopLossDollari: tpProp * rapportoLotti + commissioni
  };
};

const PROP_WEIGHTS = {
  'the5ers': 1.0,
  'masterfunders': 1.0,
  'fundingtraders': 1.0,
  'fundednext': 1.0,
  'onefunded': 1.0,
  'fundingpips': 1.0,
  'fintokei': 1.0,
  'alphacapital': 1.0,
  'dragon': 1.0
};

const CAPITAL_TIERS = {
  'default': [5000, 10000, 25000, 50000, 100000],
  'dragon': [5000, 10000, 25000, 50000, 100000]
};

// Helper function to get capital tiers based on sheet/provider
const getCapitalTiers = (sheet) => {
  const sheetKey = sheet === 'Audacity Capital' ? 'dragon' : 'default';
  return CAPITAL_TIERS[sheetKey] || CAPITAL_TIERS['default'];
};


// Maggiorazione usata SOLO nella formula dei lotti: k8 si calcola con (Valore XAUUSD + 100).
// Il riquadro "Valore XAUUSD" continua a mostrare il prezzo vero.
const MAGGIORAZIONE_PREZZO_LOTTI = 100;

const SOGLIA_MIN = {
  'fundingtraders': [4502, 9004, 22510, 45020, 90040],
  'the5ers': [4502, 9004, 22510, 45020, 90040],
  'masterfunders': [4505, 9010, 22525, 45050, 90100],
  'fundednext': [4602, 9204, 23010, 46020, 92040],
  'onefunded': [4602, 9204, 23010, 46020, 92040],
  'fundingpips': [4502, 9004, 22508, 45020, 90040],
  'alphacapital': [4502, 9004, 22508, 45020, 90040], // Fase Real: per ora come FundingPips
  'fintokei': [4502, 9004, 18006, 45020, 90040],
  'dragon': {
    fase1: [4252, 8504, 21260, 42520, 85040],
    fase2: [4502, 9004, 22510, 45020, 90040]
  }
};

const PERDITA_MAX = {
  'fundingtraders': [80, 160, 400, 800, 1600],
  'the5ers': [200, 400, 1000, 2000, 4000],
  'masterfunders': [130, 260, 650, 1300, 2600],
  'fundednext': [160, 320, 800, 1600, 3200],
  'onefunded': [160, 320, 800, 1600, 3200],
  'fundingpips': [130, 260, 650, 1300, 2600],
  'alphacapital': [130, 260, 650, 1300, 2600], // Fase Real: per ora come FundingPips
  'fintokei': [130, 260, 520, 1300, 2600],
  'dragon': [250, 500, 1250, 2500, 5000]
};

const SHEET_CONSTANTS = {
  'fundednext': 0.97,
  'onefunded': 0.97,
  'fundingpips': 0.96,
  'fundingtraders': 0.96,
  'masterfunders': 0.96,
  'the5ers': 0.96,
  'fintokei': 0.96,
  'alpha capital': 0.96,
  'dragon': 1.0
};

const SPREAD_CONSTANTS = {
  broker: {
    oro: 14,
    eurusd: 7
  },
  fundednext: {
    oro: 56,
    eurusd: 3
  },
  onefunded: {
    oro: 32,
    eurusd: 5
  },
  masterfunders: {
    oro: 18,
    eurusd: 5
  },
  fundingtraders: {
    oro: 32,
    eurusd: 4
  },
  fundingpips: {
    oro: 30,
    eurusd: 1
  },
  alphacapital: { // usato dal foglio Real, per ora come FundingPips
    oro: 30,
    eurusd: 1
  },
  the5ers: {
    oro: 60,
    eurusd: 1
  },
  fintokei: {
    oro: 110,
    eurusd: 3
  },
  dragon: {
    oro: 22
  }
};

// Funzione helper per ottenere l8_base dinamici per FundingTraders in base alla percentuale
const getFundingTradersL8Base = (percentage, fase) => {
  const l8_base_config = {
    '20': {
      fase1: [0, 0, 0, 0.16, 0.17],
      fase2: [0, 0, 0, 0.3, 0.31]
    },
    '30': {
      fase1: [0, 0, 0.15, 0.16, 0.18],
      fase2: [0, 0, 0.31, 0.31, 0.3]
    },
    '40': {
      fase1: [0, 0, 0.16, 0.17, 0.18],
      fase2: [0, 0, 0.3, 0.31, 0.31]
    },
    '50': {
      fase1: [0, 0, 0.17, 0.18, 0.19],
      fase2: [0, 0, 0.3, 0.3, 0.3]
    }
  };
  
  return l8_base_config[percentage]?.[`fase${fase}`] || l8_base_config['50'][`fase${fase}`];
};

// Funzione helper per ottenere il prezzo FundingTraders in base alla percentuale e livello
const getFundingTradersPrice = (percentage, livelloUtente) => {
  const prices = {
    '20': [null, null, null, 319, 479],
    '30': [null, null, 174, 279, 419],
    '40': [null, null, 149, 239, 359],
    '50': [null, null, 125, 200, 300]
  };
  
  return prices[percentage]?.[livelloUtente - 1] ?? null;
};

const TradingCalculator = () => {
  // Stati principali
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginError, setShowLoginError] = useState(false);
  const [avvisoLogin, setAvvisoLogin] = useState(null); // { tipo: 'errore' | 'info', testo }
  const [loginInCorso, setLoginInCorso] = useState(false);
  // Sessione del cliente per i controlli sui dispositivi: resta solo in memoria (si perde ricaricando la pagina)
  const tokenSessioneRef = useRef(null);
  const ultimoControlloRef = useRef(0);
  // Dati dell'account arrivati dal server al login: stato (attivo / uscita) e abbonamento
  const [account, setAccount] = useState({ stato: 'attivo', pagatoFinoAl: null, giorniRimasti: null, giorniCongelati: null });
  const [sottolivello3Assegnato, setSottolivello3Assegnato] = useState(3);
  const inUscita = account.stato === 'uscita'; // modalità uscita: si usano solo i fogli con "Real" nel nome
  const [currentSheet, setCurrentSheet] = useState('FundedNext');
  const [livelloUtente, setLivelloUtente] = useState(1);
  // Variante del livello 3 attiva: null oppure LIVELLO_3_RIDOTTO / LIVELLO_3_RIDOTTO_PLUS
  const [livelloVariante, setLivelloVariante] = useState(null);
  const varianteCorrente = livelloVariante ? VARIANTI_LIVELLO_3[livelloVariante] : null;
  const fogliDisattivati = varianteCorrente ? varianteCorrente.fogliDisattivati : [];

  // Livello mostrato a schermo: 1-5 oppure una variante del livello 3.
  // Nei calcoli le varianti usano livelloUtente = 3, quindi tutte le regole del livello 3.
  const livelloSelezionato = livelloVariante ?? livelloUtente;
  const selezionaLivello = (id) => {
    if (VARIANTI_LIVELLO_3[id]) {
      setLivelloUtente(3);
      setLivelloVariante(id);
    } else {
      setLivelloUtente(id);
      setLivelloVariante(null);
    }
  };

  // Con una variante del livello 3 sostituisce, negli l8_base, il valore del livello 3 con quello della variante
  const applicaL8Base3Ridotto = (arrayL8Base, nomeFoglio, faseCorrente) => {
    const valore = varianteCorrente ? varianteCorrente.l8_base[nomeFoglio]?.[`fase${faseCorrente}`] : undefined;
    if (!Array.isArray(arrayL8Base) || valore === undefined) return arrayL8Base;
    const copia = [...arrayL8Base];
    copia[2] = valore;
    return copia;
  };
  const [showWelcome, setShowWelcome] = useState(false);
  const [mostraAggiornamento, setMostraAggiornamento] = useState(false); // Avviso "Versione aggiornata"

  // Avviso "Versione aggiornata": ogni pubblicazione su Vercel crea una nuova build (buildId di Next.js).
  // Dopo il login confronta la build attuale con l'ultima vista da questo utente su questo dispositivo:
  // se è cambiata mostra l'avviso una sola volta. Al primo accesso in assoluto non mostra nulla.
  useEffect(() => {
    if (!isLoggedIn || !username) return;
    try {
      const versione = window.__NEXT_DATA__ && window.__NEXT_DATA__.buildId;
      if (!versione || versione === 'development') return;
      const chiave = `versioneVista_${username}`;
      const vista = window.localStorage.getItem(chiave);
      if (vista && vista !== versione) setMostraAggiornamento(true);
      window.localStorage.setItem(chiave, versione);
    } catch (errore) {
      // Memoria del browser non disponibile: nessun avviso
    }
  }, [isLoggedIn, username]);

  // L'avviso sparisce da solo dopo 10 secondi
  useEffect(() => {
    if (!mostraAggiornamento) return;
    const timer = setTimeout(() => setMostraAggiornamento(false), 10000);
    return () => clearTimeout(timer);
  }, [mostraAggiornamento]);

  const [showCalcolatorePopup, setShowCalcolatorePopup] = useState(false);
  const [propCalcolatore, setPropCalcolatore] = useState('fundednext');
  const [capitaleCalc, setCapitaleCalc] = useState('');
  const [prezzoEurusdCalc, setPrezzoEurusdCalc] = useState('1.10000');
  const [perditaDesiderata, setPerditaDesiderata] = useState('');
  const [profittoDesiderato, setProfittoDesiderato] = useState('');
  const [prezzoIngressoPropCalc, setPrezzoIngressoPropCalc] = useState('');
  const [direzioneCalc, setDirezioneCalc] = useState('BUY');
  
  // Risultati calcolatore (fissi a 0 per ora)
  const [lottiPropCalc, setLottiPropCalc] = useState(0);
  const [lottiBrokerCalc, setLottiBrokerCalc] = useState(0);
  const [takeProfitPropCalc, setTakeProfitPropCalc] = useState(0);
  const [takeProfitBrokerCalc, setTakeProfitBrokerCalc] = useState(0);
  const [stopLossPropCalc, setStopLossPropCalc] = useState(0);
  const [stopLossBrokerCalc, setStopLossBrokerCalc] = useState(0);
  
  // Parametri trading
  const [capitaleFungina, setCapitaleFungina] = useState(5000);
  const [fase, setFase] = useState(1);
  const [operazione, setOperazione] = useState(1);
  const [capitaleSuProp, setCapitaleSuProp] = useState(5000);
  const [profittoOggi, setProfittoOggi] = useState(0);
  const [prezzoApprox, setPrezzoApprox] = useState(5000);
  const [prezzoOroLive, setPrezzoOroLive] = useState(null); // Prezzo XAU/USD in tempo reale
  const [prezzoOroStato, setPrezzoOroStato] = useState(''); // Es. "live 22:14" oppure "live non disponibile"
  const [prezzoIngresso, setPrezzoIngresso] = useState('');

  // Prezzo XAU/USD in tempo reale: prima dal nostro server (/api/xauusd, con cache),
  // se non risponde direttamente da xaus.com. Se fallisce tutto resta il valore attuale.
  const caricaPrezzoOro = async () => {
    const fonti = [
      { url: '/api/xauusd', estrai: (dati) => dati?.prezzo },
      { url: 'https://xaus.com/api/v1/spot?compact=1', estrai: (dati) => dati?.spot_usd_oz },
    ];
    for (const fonte of fonti) {
      try {
        const risposta = await fetch(fonte.url, { cache: 'no-store' });
        if (!risposta.ok) continue;
        const prezzo = Number(fonte.estrai(await risposta.json()));
        if (Number.isFinite(prezzo) && prezzo > 500 && prezzo < 50000) {
          const arrotondato = Math.round(prezzo * 100) / 100;
          setPrezzoOroLive(arrotondato);
          setPrezzoOroStato('live ' + new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }));
          return arrotondato;
        }
      } catch (errore) {
        // prova la fonte successiva
      }
    }
    setPrezzoOroStato('live non disponibile');
    return null;
  };

  // Carica il prezzo dell'oro all'apertura della pagina
  useEffect(() => {
    caricaPrezzoOro();
  }, []);

  // Quando arriva un nuovo prezzo live lo mette in "Prezzo approx",
  // ma solo se la casella contiene un prezzo dell'oro (non tocca l'EURUSD, che vale circa 1.1)
  useEffect(() => {
    if (prezzoOroLive === null) return;
    setPrezzoApprox(prev => (prev > 100 ? prezzoOroLive : prev));
  }, [prezzoOroLive]);
  const [tipoOperazione, setTipoOperazione] = useState('BUY');
  const [hasTakeProfit, setHasTakeProfit] = useState(false);
  const [fundingTradersPair, setFundingTradersPair] = useState('XAUUSD'); // Nuovo stato per la coppia di FundingTraders
  const [fundingTradersPercentage, setFundingTradersPercentage] = useState('50'); // Stato per la percentuale di FundingTraders
  
  // Stati per Fase Real
  const [prop1, setProp1] = useState('');
  const [prop2, setProp2] = useState('');
  const [capitale1, setCapitale1] = useState('');
  const [capitale2, setCapitale2] = useState('');
  const [prezzoIngressoReal, setPrezzoIngressoReal] = useState('');
  const [direzioneReal, setDirezioneReal] = useState('BUY');
  const [stopLossProp1Dollari, setStopLossProp1Dollari] = useState(0);
  const [stopLossProp2Dollari, setStopLossProp2Dollari] = useState(0);
  const [takeProfitProp1Dollari, setTakeProfitProp1Dollari] = useState(0);
  const [takeProfitProp2Dollari, setTakeProfitProp2Dollari] = useState(0);
  // ======== INIZIO DIMEZZA RISCHIO - MODIFICA 1 ========
  const [dimezzaRischio, setDimezzaRischio] = useState(false);
  // ======== FINE DIMEZZA RISCHIO - MODIFICA 1 ========
  const [lottiProp1Dollari, setLottiProp1Dollari] = useState(0);
  const [lottiProp2Dollari, setLottiProp2Dollari] = useState(0);
  const [stopLossPrezzoProp1, setStopLossPrezzoProp1] = useState(0);
  const [stopLossPrezzoProp2, setStopLossPrezzoProp2] = useState(0);
  const [takeProfitPrezzoProp1, setTakeProfitPrezzoProp1] = useState(0);
  const [takeProfitPrezzoProp2, setTakeProfitPrezzoProp2] = useState(0);
  
  // Popup stati
  const [showProfittoPopup, setShowProfittoPopup] = useState(false);
  const [tempProfitto, setTempProfitto] = useState(0);
  const [showRisultatiPopup, setShowRisultatiPopup] = useState(false);
  const [risultatoSelezionato, setRisultatoSelezionato] = useState('');
  const [profittoRisultato, setProfittoRisultato] = useState('');
  const [capitalePropRisultato, setCapitalePropRisultato] = useState('');
  const [userPermissions, setUserPermissions] = useState([]);
  const [accessoNegato, setAccessoNegato] = useState(null); // Livello bloccato cliccato nella pagina di benvenuto

  // Sotto livelli del livello 3 visibili all'utente: l'admin tutti, gli altri solo quello assegnato
  const sottolivelli3Utente = !userPermissions.includes(3)
    ? []
    : (username === ADMIN ? SOTTOLIVELLI_3 : [sottolivello3Assegnato]);

  // Il messaggio sul prossimo traguardo sparisce da solo dopo 6 secondi
  useEffect(() => {
    if (!accessoNegato) return;
    const timer = setTimeout(() => setAccessoNegato(null), 6000);
    return () => clearTimeout(timer);
  }, [accessoNegato]);

  const [showInfoPopup, setShowInfoPopup] = useState(false);
  const [showFintokeiConfermaPopup, setShowFintokeiConfermaPopup] = useState(false);
  const [fintokeiConfermaMessage, setFintokeiConfermaMessage] = useState('');

  const [risultati, setRisultati] = useState({
    lottiProp: 0, lottiAxi: 0, stopLossPips: 0, stopLossPrezzo: 0,
    stopLossAxiPrezzo: 0, takeProfitPips: 0, takeProfitPrezzo: 0, takeProfitAxiPrezzo: 0,
    l8_base_current: 0.2
  });

  // Previene l'uso di fogli disabilitati
  useEffect(() => {
    // Previene l'uso di MasterFunders (disponibile solo per GCos)
    if (currentSheet === 'MasterFunders' && username !== 'GCos') {
      setCurrentSheet('FundedNext');
    }
    // Previene l'uso di Fintokei per livelli inferiori a 3
    if (currentSheet === 'Fintokei' && livelloUtente < 3) {
      setCurrentSheet('FundedNext');
    }
    // Previene l'uso di FundingTraders per livelli inferiori a 3
    if (currentSheet === 'FundingTraders' && livelloUtente < 3) {
      setCurrentSheet('FundedNext');
    }
    // Rimuove Fintokei dalle selezioni di Fase Real per livelli < 3
    if (livelloUtente < 3) {
      if (prop1 === 'fintokei') setProp1('');
      if (prop2 === 'fintokei') setProp2('');
    }
    // Fogli disattivati dalla variante del livello 3 (foglio principale e Fase Real)
    if (fogliDisattivati.length > 0) {
      if (fogliDisattivati.includes(currentSheet)) setCurrentSheet('FundedNext');
      if (fogliDisattivati.includes(FOGLIO_DA_PROP_REAL[prop1])) setProp1('');
      if (fogliDisattivati.includes(FOGLIO_DA_PROP_REAL[prop2])) setProp2('');
    }
    // Modalità uscita: solo i fogli con "Real" nel nome
    if (inUscita && !currentSheet.includes('Real')) setCurrentSheet('Fase Real');
  }, [livelloUtente, livelloVariante, currentSheet, prop1, prop2, username, inUscita]);

  // Aggiorna prezzo approx per MasterFunders, FundingTraders e Fintokei quando cambia operazione o take profit
  useEffect(() => {
    if (currentSheet === 'MasterFunders') {
      const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
      if (operazione === 2 && capitaleSuProp < capitaleDefault) {
        setPrezzoApprox(1.10000);
      } else {
        setPrezzoApprox(prezzoOroLive ?? 5000);
      }
    } else if (currentSheet === 'FundingTraders') {
      if (operazione === 2) {
        setPrezzoApprox(1.10000);
      } else {
        // In operazione 1, usa sempre XAUUSD
        setPrezzoApprox(prezzoOroLive ?? 5000);
      }
    } else if (currentSheet === 'The5ers') {
      // The5ers usa solo XAUUSD
      setPrezzoApprox(prezzoOroLive ?? 5000);
    }
    // Reset prezzo ingresso quando cambia operazione per tutti i fogli
    setPrezzoIngresso('');
  }, [operazione, currentSheet, hasTakeProfit, capitaleSuProp, livelloUtente, fundingTradersPair]);

  // Gestisce il reset e l'adattamento della percentuale FundingTraders in base al livello
  useEffect(() => {
    if (currentSheet === 'FundingTraders') {
      // Se livello 3 e percentuale è 20%, resetta a 30%
      if (livelloUtente === 3 && fundingTradersPercentage === '20') {
        setFundingTradersPercentage('30');
      }
    }
  }, [livelloUtente, currentSheet]);

  // Aggiorna capitale di default quando cambia livello
  useEffect(() => {
    const getCapitaleDefault = () => {
      if (currentSheet === '5ers Real') return REAL_5ERS.capBase;
      return currentSheet === 'The5ers' 
        ? [5000, 10000, 25000, 50000, 100000][livelloUtente - 1]
        : currentSheet === 'Fintokei'
        ? [5000, 10000, 20000, 50000, 100000][livelloUtente - 1]
        : getCapitalTiers(currentSheet)[livelloUtente - 1];
    };
    
    const capitaleDefault = getCapitaleDefault();
    
    // Aggiorna sempre i capitali quando cambia livello
    setCapitaleFungina(capitaleDefault);
    setCapitaleSuProp(capitaleDefault);
    setCapitale1(capitaleDefault.toString());
    setCapitale2(capitaleDefault.toString());
    
    // Reset altri parametri correlati
    setOperazione(1);
    setProfittoOggi(0);
    setPrezzoIngresso('');
  }, [livelloUtente, currentSheet]);

  // Configurazione centralizzata dei provider
  const PROVIDER_CONFIG = {
    FundingPips: {
      key: 'fundingpips',
      factor: 0.75,
      k8Calc: (prezzo) => prezzo / 30,
      l8_base: {
        fase1: [0.18, 0.19, 0.18, 0.2, 0.21],
        fase2: [0.31, 0.3, 0.3, 0.31, 0.3]
      },
      soglie: [250, 500, 1250, 2500, 5000],
      soglie2: [420, 840, 2100, 4200, 8400],
      adjustments: {
        fase1: { adj1: [0.02, 0.05, 0.14, 0.3, 0.58], adj2: [0.01, 0.03, 0.07, 0.15, 0.32] },
        fase2: { adj1: [0.04, 0.07, 0.23, 0.42, 0.88], adj2: [0.02, 0.04, 0.1, 0.22, 0.45] }
      },
      targets: [4500, 9000, 22500, 45000, 90000],
      soglie180: [250, 500, 1250, 2500, 5000],
      thresholds: [4502, 9004, 22510, 45020, 90040]
    },
    'Alpha Capital': {
      // Per ora identico a FundingPips - stessa configurazione completa
      key: 'fundingpips',
      factor: 0.75,
      k8Calc: (prezzo) => prezzo / 30,
      l8_base: {
        fase1: [0.18, 0.19, 0.19, 0.16, 0.21],
        fase2: [0.31, 0.3, 0.3, 0.3, 0.3]
      },
      soglie: [250, 500, 1250, 2500, 5000],
      soglie2: [420, 840, 2100, 4200, 8400],
      adjustments: {
        // Fase 1: livelli 3, 4 e 5 alzati di 0,01 (livello 4 partito dalla via di mezzo 0,27 / 0,13).
        // Fase 2 livello 4: 0,41 e 0,21 (proporzionali ai nuovi l8_base).
        fase1: { adj1: [0.02, 0.05, 0.15, 0.28, 0.59], adj2: [0.01, 0.03, 0.08, 0.14, 0.33] },
        fase2: { adj1: [0.04, 0.07, 0.23, 0.41, 0.88], adj2: [0.02, 0.04, 0.1, 0.21, 0.45] }
      },
      targets: [4500, 9000, 22500, 45000, 90000],
      soglie180: [250, 500, 1250, 2500, 5000],
      thresholds: [4502, 9004, 22510, 45020, 90040]
    },
    FundingTraders: {
      key: 'fundingtraders',
      factor: 0.29,
      k8Calc: (prezzo) => prezzo / 20,
      l8_base: {
        fase1: [0, 0, 0.1, 0.13, 0.16],
        fase2: [0, 0, 0.2, 0.2, 0.2]
      },
      soglie: [250, 500, 1250, 2500, 5000],
      soglie2: [420, 840, 2100, 4200, 8400],
      adjustments: {
        fase1: { adj1: [0, 0, 0, 0, 0], adj2: [0, 0, 0, 0, 0] },
        fase2: { adj1: [0, 0, 0, 0, 0], adj2: [0, 0, 0, 0, 0] }
      },
      targets: [4500, 9000, 22500, 45000, 90000],
      soglie180: [250, 500, 1250, 2500, 5000],
      thresholds: [4502, 9004, 22510, 45020, 90040]
    },
    MasterFunders: {
      key: 'masterfunders',
      factor: username === 'GCos' ? 0.36 : 0.46,
      k8Calc: (prezzo, operazione, capitaleSuProp, livelloUtente) => {
        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
        return (operazione === 2 && capitaleSuProp < capitaleDefault) ? prezzo * 10 : prezzo / 24;
      },
      l8_base: {
        fase1: [0.18, 0.2, 0.2, 0.21, 0.22],
        fase2: [0.3, 0.3, 0.3, 0.29, 0.29]
      },
      soglie: [250, 500, 1250, 2500, 5000],
      soglie2: [420, 840, 2100, 4200, 8400],
      adjustments: {
        fase1: { adj1: [0, 0, 0, 0, 0], adj2: [0, 0, 0, 0, 0] },
        fase2: { adj1: [0, 0, 0, 0, 0], adj2: [0, 0, 0, 0, 0] }
      },
      targets: [4500, 9000, 22500, 45000, 90000],
      soglie180: [250, 500, 1250, 2500, 5000],
      getThreshold: (operazione, livello, capitaleSuProp) => {
        const base = [4502, 9004, 22510, 45020, 90040];
        const operazione2 = [4515, 9030, 22575, 45150, 90300];
        const capitaleDefault = getCapitalTiers(currentSheet)[livello - 1];
        return (operazione === 1 || capitaleSuProp >= capitaleDefault) ? base[livello - 1] : operazione2[livello - 1];
      }
    },
    Fintokei: {
      key: 'fintokei',
      factor: 0.75,
      k8Calc: (prezzo) => prezzo / 30,
      l8_base: {
        fase1: [0, 0, 0.22, 0.17, 0.18],
        fase2: [0, 0, 0.35, 0.28, 0.28]
      },
      soglie: [250, 500, 1000, 2500, 5000],
      soglie2: [420, 840, 1680, 4200, 8400],
      adjustments: {
        fase1: { adj1: [0.02, 0.05, 0.14, 0.3, 0.58], adj2: [0.01, 0.03, 0.07, 0.15, 0.32] },
        fase2: { adj1: [0.04, 0.07, 0.23, 0.42, 0.88], adj2: [0.02, 0.04, 0.1, 0.22, 0.45] }
      },
      targets: [4500, 9000, 18000, 45000, 90000],
      soglie180: [250, 500, 1000, 2500, 5000],
      thresholds: [4502, 9004, 18008, 45020, 90040]
    },
    The5ers: {
      key: 'the5ers',
      factor: 0.8,
      k8Calc: (prezzo, livello, operazione, hasTakeProfit) => {
        // Per livelli 4 e 5: usa EURUSD (prezzo * 8) se operazione = successiva e hasTakeProfit = true
        if ((livello === 4 || livello === 5) && operazione === 2 && hasTakeProfit) {
          return prezzo * 8;
        }
        // Altrimenti: Livelli 1, 2, 3: prezzo/15; Livelli 4, 5: prezzo/10
        return (livello >= 4) ? prezzo / 10 : prezzo / 15;
      },
      l8_base: {
        fase1: [0.18, 0.18, 0.19, 0.2, 0.21],
        fase2: [0.3, 0.3, 0.3, 0.3, 0.3]
      },
      soglie: [250, 500, 1000, 3000, 5000],
      soglie2: [420, 840, 1680, 5040, 8400],
      adjustments: {
        fase1: { adj1: [0.01, 0.02, 0.04, 0, 0], adj2: [0, 0, 0.02, 0, 0] },
        fase2: { adj1: [0.02, 0.04, 0.06, 0, 0], adj2: [0, 0.01, 0.04, 0, 0] }
      },
      targets: [4500, 9000, 18000, 54000, 90000],
      soglie180: [250, 500, 1000, 3000, 5000],
      thresholds: [4502, 9004, 18008, 54024, 90040]
    },
    FundedNext: {
      key: 'fundednext',
      factor: 0.67,
      k8Calc: (prezzo) => prezzo / 10,
      l8_base: {
        fase1: [0.18, 0.19, 0.2, 0.21, 0.22],
        fase2: [0.38, 0.38, 0.37, 0.37, 0.37]
      },
      soglie: [200, 400, 1000, 2000, 4000],
      soglie2: [350, 700, 1750, 3500, 7000],
      adjustments: {
        fase1: { adj1: [0, 0, 0, 0, 0], adj2: [0, 0, 0, 0, 0] },
        fase2: { adj1: [0, 0, 0, 0, 0], adj2: [0, 0, 0, 0, 0] }
      },
      // Lotti broker in più (+) o in meno (-) SOLO in operazione Seconda
      // (livelli 1-5; i sotto livelli $2000 e $2000 Plus non sono toccati)
      lottiExtraOperazione2: {
        fase1: [0, 0, 0.01, 0, 0],
        fase2: [0, 0, 0, 0, 0]
      },
      targets: [4600, 9200, 23000, 46000, 92000],
      soglie180: [200, 400, 1000, 2000, 4000],
      thresholds: [4602, 9204, 23010, 46020, 92040]
    },
    OneFunded: {
      key: 'onefunded',
      factor: {
        fase1: 0.4,
        fase2: 0.3
      },
      k8Calc: (prezzo) => prezzo / 30,
      l8_base: {
        fase1: [0.2, 0.21, 0.27, 0.29, 0.3],
        fase2: [0.35, 0.33, 0.33, 0.32, 0.31]
      },
      soglie: [200, 400, 1000, 2000, 4000],
      soglie2: [350, 700, 1750, 3500, 7000],
      adjustments: {
        fase1: { adj1: [0, 0, 0, 0, 0], adj2: [0, 0, 0, 0, 0] },
        fase2: { adj1: [0, 0, 0, 0, 0], adj2: [0, 0, 0, 0, 0] }
      },
      targets: [4600, 9200, 23000, 46000, 92000],
      soglie180: [200, 400, 1000, 2000, 4000],
      thresholds: [4602, 9204, 23010, 46020, 92040]
    },
    // ===== DRAGON CONFIGURATION =====
    // Provider Info:
    // - Challenge Phases: 2 (rimossa fase 3)
    // - Nome Challenge: Audacity Capital
    // - Piattaforma: Platform 5
    // - Dimensione Challenge: $5,000 (Liv1), $10,000 (Liv2), $25,000 (Liv3), $50,000 (Liv4), $100,000 (Liv5)
    // - Prezzo: $49 (Liv1), $90 (Liv2), $168 (Liv3), $320 (Liv4), $540 (Liv5)
    'Audacity Capital': {
      key: 'dragon',
      factor: 0.45,
      k8Calc: (prezzo) => prezzo / 30,
      l8_base: {
        fase1: [0.13, 0.13, 0.16, 0.17, 0.18], // Livelli 1,2,3,4,5
        fase2: [0.3, 0.31, 0.3, 0.3, 0.3]   // Livelli 1,2,3,4,5
      },
      soglie: [250, 500, 1250, 2500, 5000],
      soglie2: [420, 840, 2100, 4200, 8400],
      adjustments: {
        fase1: { adj1: [0.01, 0.03, 0.10, 0.18, 0.35], adj2: [0, 0.02, 0.06, 0.11, 0.2] },
        fase2: { adj1: [0.02, 0.05, 0.13, 0.28, 0.55], adj2: [0.01, 0.03, 0.06, 0.13, 0.28] }
      },
      targets: {
        fase1: [4250, 8500, 21250, 42500, 85000],
        fase2: [4500, 9000, 22500, 45000, 90000]
      },
      soglie180: [250, 500, 1250, 2500, 5000],
      thresholds: {
        fase1: [4252, 8504, 21260, 42520, 85040],
        fase2: [4502, 9004, 22510, 45020, 90040]
      }
    }
  };

  // Calcoli principali ottimizzati
  useEffect(() => {
    // Prezzo usato nella formula dei lotti: Valore XAUUSD + 100 (vedi MAGGIORAZIONE_PREZZO_LOTTI).
    // L'EURUSD (circa 1.1) resta com'è.
    const prezzoPerLotti = prezzoApprox > 100 ? prezzoApprox + MAGGIORAZIONE_PREZZO_LOTTI : prezzoApprox;

    // Audacity Capital: usa la stessa formula completa degli altri fogli
    if (currentSheet === 'Audacity Capital') {
      const config = PROVIDER_CONFIG['Audacity Capital'];
      
      // Calcolo k8 per Audacity Capital
      const k8 = config.k8Calc(prezzoPerLotti);
      
      // Ottieni l8_base per la fase corrente
      const l8_base = applicaL8Base3Ridotto(config.l8_base[`fase${fase}`] || config.l8_base.fase1, 'Audacity Capital', fase);
      const l8_base_current = l8_base[livelloUtente - 1];
      
      // Factor per Dragon
      const factor = config.factor;
      
      // Calcolo l8 e m8
      const l8_value = (capitaleSuProp * factor / k8) * l8_base_current;
      const m8 = Math.floor(l8_value) / 100;
      
      // Calcolo stop loss con formula completa degli altri fogli
      const getStopLoss = () => {
        // Moltiplicatori per Audacity Capital (stessi di FundingPips: standard)
        const multipliers = [1, 2, 5, 10, 20];
        const multiplier = multipliers[livelloUtente - 1];
        
        // Valori base per Audacity Capital (solo fase1 e fase2)
        const values = {
          fase1: 5405,
          fase2: 5255,
          thresholdFase2: 4800
        };
        
        const targetValue = (fase === 1 ? values.fase1 : (fase === 2 ? values.fase2 : values.fase3)) * multiplier;
        const thresholdValue = values.thresholdFase2 * multiplier;
        
        // Tetto massimo dello Stop Loss Prop in fase 1: 1400 al livello 3 (25.000), proporzionale al capitale degli altri livelli (5,6%)
        // Capitali Audacity: 5.000 / 10.000 / 25.000 / 50.000 / 100.000
        const tettoStopLossFase1 = [280, 560, 1400, 2800, 5600][livelloUtente - 1];
        
        if (fase === 1) {
          if (operazione === 1) {
            // Nuova formula per Audacity Capital fase 1 operazione prima:
            // (baseValue - capitaleSuProp) / 2.5
            // Livello 1: (5500 - cap) / 2.5
            // Livello 2: (11000 - cap) / 2.5
            // Livello 3: (27500 - cap) / 2.5
            // Livello 4: (55000 - cap) / 2.5
            // Livello 5: (110000 - cap) / 2.5
            const baseValues = [5500, 11000, 27500, 55000, 110000];
            const baseValue = baseValues[livelloUtente - 1];
            return Math.min((baseValue - capitaleSuProp) / 2.5, tettoStopLossFase1);
          } else {
            // Nuova formula per Audacity Capital fase 1 operazione successiva:
            // baseValue - capitaleSuProp
            // Livello 1: 5504 - cap
            // Livello 2: 11008 - cap
            // Livello 3: 27520 - cap
            // Livello 4: 55040 - cap
            // Livello 5: 110080 - cap
            const baseValuesSuccessiva = [5504, 11008, 27520, 55040, 110080];
            const baseValue = baseValuesSuccessiva[livelloUtente - 1];
            return profittoOggi === 0 ? 0 : Math.min(baseValue - capitaleSuProp, tettoStopLossFase1);
          }
        } else { // fase === 2
          if (operazione === 1) {
            // Nuova formula per Audacity Capital fase 2 operazione prima:
            // (baseValue - capitaleSuProp) / 2
            // Livello 1: (5250 - cap) / 2
            // Livello 2: (10500 - cap) / 2
            // Livello 3: (26250 - cap) / 2
            // Livello 4: (52500 - cap) / 2
            // Livello 5: (105000 - cap) / 2
            const baseValuesFase2 = [5250, 10500, 26250, 52500, 105000];
            const baseValue = baseValuesFase2[livelloUtente - 1];
            return (baseValue - capitaleSuProp) / 2;
          } else {
            // Nuova formula per Audacity Capital fase 2 operazione successiva:
            // baseValue - capitaleSuProp
            // Livello 1: 5254 - cap
            // Livello 2: 10508 - cap
            // Livello 3: 26270 - cap
            // Livello 4: 52540 - cap
            // Livello 5: 105080 - cap
            const baseValuesSuccessivaFase2 = [5254, 10508, 26270, 52540, 105080];
            const baseValue = baseValuesSuccessivaFase2[livelloUtente - 1];
            return profittoOggi === 0 ? 0 : baseValue - capitaleSuProp;
          }
        }
      };
      
      const stopLossPips = getStopLoss();
      
      // Calcolo take profit con formula completa degli altri fogli
      const getTakeProfit = () => {
        // LOGICA SPECIALE PER AUDACITY CAPITAL FASE 1
        if (fase === 1) {
          // Take profit proporzionale per livello: [360, 720, 1700, 3500, 7000]
          const takeProfitBaseValues = [360, 720, 1700, 3500, 7000];
          const takeProfitBase = takeProfitBaseValues[livelloUtente - 1];
          
          // Soglie minime per livello: [4250, 8500, 21250, 42500, 85000]
          const currentTargets = config.targets.fase1;
          const sogliaMinima = currentTargets[livelloUtente - 1];
          
          // Thresholds per livello: [4252, 8504, 21260, 42520, 85040]
          const currentThresholds = config.thresholds.fase1;
          const threshold = currentThresholds[livelloUtente - 1];
          
          let takeProfitResult;
          
          // Condizione di sicurezza: non scendere sotto la soglia minima
          if (capitaleSuProp - takeProfitBase < sogliaMinima) {
            takeProfitResult = capitaleSuProp - threshold;
          } else {
            takeProfitResult = takeProfitBase;
          }
          
          // Per operazione successiva: SOMMA profittoOggi al take profit
          if (operazione === 2) {
            takeProfitResult = takeProfitResult + profittoOggi;
          }
          
          return takeProfitResult;
        }
        
        // LOGICA NORMALE PER FASE 2 (come gli altri provider)
        // Calcolo capitale di default e costanti per il livello corrente
        const currentTargets = config.targets.fase2;
        const capitaliDefault = currentTargets; // Targets Audacity Capital fase 2
        const capitaleDefault = capitaliDefault[livelloUtente - 1];
        const sheetConstant = 0.96; // Sheet constant per Audacity Capital
        const sogliaCostante = capitaleDefault * sheetConstant;
        
        // Configurazione parametrizzata per Take Profit Audacity Capital fase 2
        const currentThresholds = config.thresholds.fase2;
        
        const takeProfitConfig = {
          targets: currentTargets, // Fase 2 targets
          soglie180: config.soglie180, // [250, 500, 1250, 2500, 5000]
          thresholds: currentThresholds, // Fase 2 thresholds
          getThreshold: (operazione, livello) => {
            return currentThresholds[livello - 1];
          },
          getValore130: (isSogliaExceeded, operazione, capitaleSuProp, livelloUtente) => {
            // Valori per Audacity Capital (simili a FundingPips)
            const audacityMultipliers = isSogliaExceeded ? 
              [236, 472, 1100, 2300, 4600] : 
              [245, 490, 1225, 2450, 4900];
            return audacityMultipliers[livelloUtente - 1];
          }
        };
        
        const target = takeProfitConfig.targets[livelloUtente - 1];
        const soglia180 = takeProfitConfig.soglie180[livelloUtente - 1];
        const threshold = takeProfitConfig.getThreshold(operazione, livelloUtente, capitaleSuProp);
        const isSogliaExceeded = capitaleSuProp > sogliaCostante;
        let valore130 = takeProfitConfig.getValore130(isSogliaExceeded, operazione, capitaleSuProp, livelloUtente);
        
        // Solo per FundingPips in operazione successiva: riduzione 5%
        if (config.key === 'fundingpips' && operazione === 2) {
          valore130 = Math.round(valore130 * 0.95);
        }
        
        // Logica unificata per fase 2
        if (operazione === 1) {
          if (capitaleSuProp - target < soglia180) {
            return capitaleSuProp - threshold;
          } else {
            return valore130;
          }
        } else {
          // Per operazione successiva: SOMMA profittoOggi al take profit
          if (capitaleSuProp - profittoOggi - target < soglia180) {
            return capitaleSuProp - threshold + profittoOggi;
          } else {
            return valore130 + profittoOggi;
          }
        }
      };
      
      let takeProfitPips = getTakeProfit();
      
      // Calcolo final pips per broker (come negli altri fogli)
      // Audacity Capital non ha logiche speciali di modifica, quindi final = base
      let finalStopLossPips = stopLossPips;
      let finalTakeProfitPips = takeProfitPips;
      
      // Se "Primo giorno completato?" = No, usa formula fissa basata su soglie (come FundingPips)
      if (!hasTakeProfit) {
        const soglieAudacity = {
          1: { alto: 4950, medio: 4900, base: 5000, stopAlto: 30, stopMedio: 50, minCapitale: 4502, sogliaSpeciale: 4725 },
          2: { alto: 9900, medio: 9800, base: 10000, stopAlto: 60, stopMedio: 100, minCapitale: 9004, sogliaSpeciale: 9450 },
          3: { alto: 24750, medio: 24500, base: 25000, stopAlto: 150, stopMedio: 250, minCapitale: 22510, sogliaSpeciale: 23625 },
          4: { alto: 49500, medio: 49000, base: 50000, stopAlto: 300, stopMedio: 500, minCapitale: 45020, sogliaSpeciale: 47250 },
          5: { alto: 99000, medio: 98000, base: 100000, stopAlto: 600, stopMedio: 1000, minCapitale: 90040, sogliaSpeciale: 94500 }
        };
        const sogliaLivello = soglieAudacity[livelloUtente];
        
        if (capitaleSuProp < sogliaLivello.sogliaSpeciale) {
          finalStopLossPips = capitaleSuProp - sogliaLivello.minCapitale;
          finalTakeProfitPips = finalStopLossPips * 1.2;
        } else {
          if (capitaleSuProp > sogliaLivello.alto) {
            finalStopLossPips = sogliaLivello.stopAlto;
            finalTakeProfitPips = finalStopLossPips * (40/30);
          } else if (capitaleSuProp > sogliaLivello.medio && capitaleSuProp <= sogliaLivello.alto) {
            finalStopLossPips = sogliaLivello.stopMedio;
            finalTakeProfitPips = finalStopLossPips * 1.2;
          } else {
            finalStopLossPips = (sogliaLivello.base - capitaleSuProp) / 2;
            finalTakeProfitPips = finalStopLossPips * 1.2;
          }
        }
        
        // Protezione minCapitale: il capitale meno il take profit non deve scendere sotto minCapitale
        const capitaleDopoTakeProfit = capitaleSuProp - finalTakeProfitPips;
        if (capitaleDopoTakeProfit < sogliaLivello.minCapitale) {
          finalTakeProfitPips = capitaleSuProp - sogliaLivello.minCapitale;
          if (capitaleSuProp > sogliaLivello.alto) {
            finalStopLossPips = finalTakeProfitPips * (30/40);
          } else {
            finalStopLossPips = finalTakeProfitPips / 1.2;
          }
        }
      }
      
      // Limite MINIMO Take Profit per MasterFunders: non può essere più negativo di -80$ × moltiplicatore (PRIORITARIO, si applica DOPO tutte le altre modifiche)
      // NOTA: a causa di uno swap nell'interfaccia, finalStopLossPips è quello mostrato come "TAKE PROFIT PROP"
      if (config.key === 'masterfunders') {
        const minTakeProfit = [-80, -160, -400, -800, -1600][livelloUtente - 1];
        
        // Se è più negativo del minimo, limita al minimo
        if (finalStopLossPips < minTakeProfit) {
          finalStopLossPips = minTakeProfit;
        }
        if (finalTakeProfitPips < minTakeProfit) {
          finalTakeProfitPips = minTakeProfit;
        }
      }
      
      // Calcolo adjustments
      const adj = config.adjustments[`fase${fase}`] || config.adjustments.fase1;
      const adj1 = adj.adj1[livelloUtente - 1];
      const adj2 = adj.adj2[livelloUtente - 1];
      
      // Calcolo lotti - CALCOLO CLASSICO per Audacity Capital
      // Usa m8 che è già stato calcolato con k8
      let lottiAxi = m8;
      let lottiProp = m8 / l8_base_current;
      
      // Se "Primo giorno completato?" = No, usa soglie fisse per i lotti (come FundingPips)
      if (!hasTakeProfit) {
        const soglieLottiAudacity = fase === 1 ? {
          1: { soglia1: 70, soglia2: 140, soglia3: 200, lotto1: 0.01, lotto2: 0.02, lotto3: 0.03, lotto4: 0.04 },
          2: { soglia0: 70, soglia1: 140, soglia2: 280, soglia3: 400, lotto0: 0.01, lotto1: 0.02, lotto2: 0.04, lotto3: 0.06, lotto4: 0.08 },
          3: { soglia0: 140, soglia1: 280, soglia2: 560, soglia3: 800, lotto0: 0.02, lotto1: 0.04, lotto2: 0.08, lotto3: 0.12, lotto4: 0.16 },
          4: { soglia0: 420, soglia1: 840, soglia2: 1680, soglia3: 2400, lotto0: 0.06, lotto1: 0.12, lotto2: 0.24, lotto3: 0.36, lotto4: 0.48 },
          5: { soglia0: 700, soglia1: 1400, soglia2: 2800, soglia3: 4000, lotto0: 0.10, lotto1: 0.20, lotto2: 0.40, lotto3: 0.60, lotto4: 0.80 }
        } : {
          1: { soglia1: 70, soglia2: 140, soglia3: 200, lotto1: 0.02, lotto2: 0.03, lotto3: 0.04, lotto4: 0.06 },
          2: { soglia0: 70, soglia1: 140, soglia2: 280, soglia3: 400, lotto0: 0.02, lotto1: 0.04, lotto2: 0.06, lotto3: 0.08, lotto4: 0.12 },
          3: { soglia0: 140, soglia1: 280, soglia2: 560, soglia3: 800, lotto0: 0.04, lotto1: 0.08, lotto2: 0.12, lotto3: 0.16, lotto4: 0.24 },
          4: { soglia0: 420, soglia1: 840, soglia2: 1680, soglia3: 2400, lotto0: 0.12, lotto1: 0.24, lotto2: 0.36, lotto3: 0.48, lotto4: 0.72 },
          5: { soglia0: 700, soglia1: 1400, soglia2: 2800, soglia3: 4000, lotto0: 0.20, lotto1: 0.40, lotto2: 0.60, lotto3: 0.80, lotto4: 1.20 }
        };
        
        const livelloLotti = soglieLottiAudacity[livelloUtente];
        
        if (livelloUtente === 1) {
          if (finalStopLossPips < livelloLotti.soglia1) {
            lottiAxi = livelloLotti.lotto1;
          } else if (finalStopLossPips >= livelloLotti.soglia1 && finalStopLossPips < livelloLotti.soglia2) {
            lottiAxi = livelloLotti.lotto2;
          } else if (finalStopLossPips >= livelloLotti.soglia2 && finalStopLossPips < livelloLotti.soglia3) {
            lottiAxi = livelloLotti.lotto3;
          } else if (finalStopLossPips >= livelloLotti.soglia3) {
            lottiAxi = livelloLotti.lotto4;
          }
        } else {
          if (finalStopLossPips < livelloLotti.soglia0) {
            lottiAxi = livelloLotti.lotto0;
          } else if (finalStopLossPips >= livelloLotti.soglia0 && finalStopLossPips < livelloLotti.soglia1) {
            lottiAxi = livelloLotti.lotto1;
          } else if (finalStopLossPips >= livelloLotti.soglia1 && finalStopLossPips < livelloLotti.soglia2) {
            lottiAxi = livelloLotti.lotto2;
          } else if (finalStopLossPips >= livelloLotti.soglia2 && finalStopLossPips < livelloLotti.soglia3) {
            lottiAxi = livelloLotti.lotto3;
          } else if (finalStopLossPips >= livelloLotti.soglia3) {
            lottiAxi = livelloLotti.lotto4;
          }
        }
        
        lottiProp = lottiAxi / l8_base_current;
      }
      
      // Calcolo stop loss prezzo usando final pips E lotti prop
      const moltiplicatore = 100; // XAUUSD
      const stopLossPrezzo = tipoOperazione === 'BUY' ? 
        prezzoIngresso + finalStopLossPips / (lottiProp * moltiplicatore) :
        prezzoIngresso - finalStopLossPips / (lottiProp * moltiplicatore);
      
      // Calcolo take profit prezzo usando final pips E lotti prop
      const takeProfitPrezzo = tipoOperazione === 'BUY' ?
        prezzoIngresso - finalTakeProfitPips / (lottiProp * moltiplicatore) :
        prezzoIngresso + finalTakeProfitPips / (lottiProp * moltiplicatore);
      
      // Calcolo spread offset per Audacity Capital (XAUUSD)
      const spreadOroProp = SPREAD_CONSTANTS.dragon.oro;
      const spreadOroBroker = SPREAD_CONSTANTS.broker.oro;
      const spreadOffset = (spreadOroProp + spreadOroBroker) / 200;
      
      // Stop loss broker - take profit prezzo ± spread offset
      const stopLossAxiPrezzo = tipoOperazione === 'BUY' ?
        takeProfitPrezzo + spreadOffset :
        takeProfitPrezzo - spreadOffset;
      
      // Take profit broker - stop loss prezzo ± spread offset  
      const takeProfitAxiPrezzo = tipoOperazione === 'BUY' ?
        stopLossPrezzo + spreadOffset :
        stopLossPrezzo - spreadOffset;
      
      // Calcolo dollari usando final pips
      const commissioni = 40; // Commissioni standard per Audacity Capital
      
      // Stop Loss Prop dollari = semplicemente i final pips
      const stopLossPropDollari = finalStopLossPips;
      
      // Stop Loss Broker dollari = final pips * l8_base + (lotti broker * commissioni)
      const stopLossBrokerDollari = finalStopLossPips * l8_base_current + (lottiAxi * commissioni);
      
      // Take Profit Prop dollari = semplicemente i final pips
      const takeProfitPropDollari = finalTakeProfitPips;
      
      // Take Profit Broker dollari = final pips * l8_base - (lotti broker * commissioni)
      const takeProfitBrokerDollari = finalTakeProfitPips * l8_base_current - (lottiAxi * commissioni);
      
      // Imposta tutti i valori calcolati inclusi dollari usando final pips
      setRisultati({
        lottiProp: Math.round(lottiProp * 100) / 100,
        lottiAxi: Math.round(lottiAxi * 100) / 100,
        stopLossPips: Math.round(finalStopLossPips),
        stopLossPrezzo: Math.round(stopLossPrezzo * 100) / 100,
        stopLossAxiPrezzo: Math.round(stopLossAxiPrezzo * 100) / 100,
        takeProfitPips: Math.round(finalTakeProfitPips),
        takeProfitPrezzo: Math.round(takeProfitPrezzo * 100) / 100,
        takeProfitAxiPrezzo: Math.round(takeProfitAxiPrezzo * 100) / 100,
        l8_base_current: l8_base_current,
        // Dollari (aggiunti per visualizzazione)
        stopLossPropDollari: Math.round(stopLossPropDollari * 100) / 100,
        stopLossBrokerDollari: Math.round(stopLossBrokerDollari * 100) / 100,
        takeProfitPropDollari: Math.round(takeProfitPropDollari * 100) / 100,
        takeProfitBrokerDollari: Math.round(takeProfitBrokerDollari * 100) / 100
      });
      return;
    }
    
    const config = PROVIDER_CONFIG[currentSheet] || PROVIDER_CONFIG.FundedNext;
    const isFundingPips = currentSheet === 'FundingPips' || currentSheet === 'Alpha Capital';
    const isFundingTraders = currentSheet === 'FundingTraders';
    const isMasterFunders = currentSheet === 'MasterFunders';
    const isFintokei = currentSheet === 'Fintokei';
    const isThe5ers = currentSheet === 'The5ers';
    const isAudacityCapital = currentSheet === 'Audacity Capital';
    const isOneFunded = currentSheet === 'OneFunded';
    
    // Calcolo k8 usando la configurazione
    let k8;
    if (config.key === 'masterfunders') {
      k8 = config.k8Calc(prezzoPerLotti, operazione, capitaleSuProp, livelloUtente);
    } else if (config.key === 'fundingtraders') {
      // k8 per FundingTraders
      if (operazione === 2) {
        k8 = prezzoPerLotti * 20; // Operazione successiva (EURUSD): prezzo × 20
      } else {
        k8 = config.k8Calc(prezzoPerLotti); // Operazione prima (XAUUSD): usa config (prezzo / 20)
      }
    } else if (config.key === 'fintokei') {
      k8 = config.k8Calc(prezzoPerLotti);
    } else if (config.key === 'the5ers') {
      k8 = config.k8Calc(prezzoPerLotti, livelloUtente, operazione, hasTakeProfit);
    } else {
      k8 = config.k8Calc(prezzoPerLotti);
    }
    
    // Factor - per OneFunded dipende dalla fase
    const factor = isOneFunded 
      ? config.factor[`fase${fase}`] 
      : config.factor;
    
    // Per FundingTraders usa l8_base dinamici in base alla percentuale selezionata
    const l8_base = isFundingTraders
      ? getFundingTradersL8Base(fundingTradersPercentage, fase)
      : applicaL8Base3Ridotto(config.l8_base[`fase${fase}`], currentSheet, fase);
    
    // Modifica speciale per MasterFunders: factor = 0.3 se fase=2, operazione=successiva e cap.prop > capitale default × 1.02
    let finalFactor = factor;
    
    // Modifica speciale per The5ers livelli 4 e 5
    if (config.key === 'the5ers' && (livelloUtente === 4 || livelloUtente === 5)) {
      // Quando usa EURUSD (operazione successiva + hasTakeProfit = true): factor = 0.4
      if (operazione === 2 && hasTakeProfit) {
        finalFactor = 0.4;
      } else {
        // Altrimenti: factor = 0.75
        finalFactor = 0.75;
      }
    }
    
    // if (config.key === 'masterfunders' && fase === 2 && operazione === 2) {
    //   const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
    //   if (capitaleSuProp > capitaleDefault * 1.02) {
    //     finalFactor = 0.3;
    //   }
    // }

    const l8 = (capitaleSuProp * finalFactor / k8) * l8_base[livelloUtente - 1];
    const m8 = Math.floor(l8) / 100;
    
    // Calcolo Stop Loss ottimizzato con logica unificata per livelli
    const getStopLoss = () => {
      // Moltiplicatori per livelli: standard [1, 2, 5, 10, 20], The5ers [1, 2, 4, 12, 20], Fintokei [1, 2, 4, 10, 20]
      const standardMultipliers = [1, 2, 5, 10, 20];
      const the5ersMultipliers = [1, 2, 4, 12, 20];
      const fintokeiMultipliers = [1, 2, 4, 10, 20];
      const multipliers = isThe5ers ? the5ersMultipliers : (isFintokei ? fintokeiMultipliers : standardMultipliers);
      const multiplier = multipliers[livelloUtente - 1];
      
      // Valori base per livello 1
      const getBaseValues = () => {
        const standardValues = {
          fundingpips: { fase1: 5405, fase2: 5255, thresholdFase2: 4800 },
          alphacapital: { fase1: 5505, fase2: 5255, thresholdFase2: 4800 },
          fundingtraders: { fase1: 5505, fase2: 5255, thresholdFase2: 4800 },
          fintokei: { fase1: 5405, fase2: 5305, thresholdFase2: 4800 },
          the5ers: { fase1: 5402, fase2: 5252, thresholdFase2: 4000 }, // Valori specifici per The5ers
          fundednext: { fase1: 5402, fase2: 5202, thresholdFase2: 4900 },
          onefunded: { fase1: 5402, fase2: 5202, thresholdFase2: 4900 }
        };

        // Logica speciale per MasterFunders
        if (isMasterFunders) {
          const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
          if (operazione === 2 && capitaleSuProp < capitaleDefault) {
            return { masterfunders: { fase1: 5440, fase2: 5290, thresholdFase2: 5100 } };
          } else {
            return { masterfunders: { fase1: 5415, fase2: 5265, thresholdFase2: 5100 } };
          }
        }

        return standardValues;
      };

      const baseValues = getBaseValues();
      
      // The5ers ha valori hardcoded diversi per alcuni livelli
      if (isThe5ers) {
        const the5ersValues = {
          1: { fase1: 5402, fase2: 5252, thresholdFase2: 4000 },
          2: { fase1: 10804, fase2: 10504, thresholdFase2: 8000 },
          3: { fase1: 27010, fase2: 26260, thresholdFase2: 20000 },
          4: { fase1: 54020, fase2: 52520, thresholdFase2: 40000 },
          5: { fase1: 108040, fase2: 105040, thresholdFase2: 80000 }
        };
        
        const values = the5ersValues[livelloUtente];
        
        // Logica speciale per livelli 3 e 4 con "2 Take Profit" = Sì, Operazione Prima
        if ((livelloUtente === 3 || livelloUtente === 4) && hasTakeProfit && operazione === 1) {
          if (livelloUtente === 3) {
            if (fase === 1) {
              return (27000 - capitaleSuProp) / 2.5;
            } else {
              return (26250 - capitaleSuProp) / 2.2;
            }
          } else { // livello 4
            if (fase === 1) {
              return (54000 - capitaleSuProp) / 2.5;
            } else {
              return (52500 - capitaleSuProp) / 2.2;
            }
          }
        }
        
        if (fase === 1) {
          if (operazione === 1) {
            return (values.fase1 - capitaleSuProp) / 3;
          } else {
            return profittoOggi === 0 ? 0 : values.fase1 - capitaleSuProp;
          }
        } else {
          if (operazione === 1) {
            if (capitaleSuProp < values.thresholdFase2) {
              return (values.fase2 - capitaleSuProp) / 3;
            } else {
              return (values.fase2 - capitaleSuProp) / 2;
            }
          } else {
            return profittoOggi === 0 ? 0 : values.fase2 - capitaleSuProp;
          }
        }
      }
      
      // Logica speciale per Fintokei in operazione = prima: stop loss fisso proporzionale
      if (isFintokei && operazione === 1) {
        const fintokeiStopLossValues = [100, 200, 400, 1000, 2000]; // Moltiplicatori [1, 2, 4, 10, 20]
        const stopLossFisso = fintokeiStopLossValues[livelloUtente - 1];
        
        // Se "Primo giorno completato?" = SÌ, aggiungi componente variabile
        if (hasTakeProfit) {
          const capPropBase = [5000, 10000, 20000, 50000, 100000][livelloUtente - 1];
          
          if (capPropBase > capitaleSuProp) {
            // stopLoss = fisso + (capPropBase - capPropInserito) / 2
            return stopLossFisso + (capPropBase - capitaleSuProp) / 2;
          } else {
            // Se capPropBase <= capPropInserito, rimane solo il fisso
            return stopLossFisso;
          }
        } else {
          // Se "Primo giorno completato?" = NO, solo fisso
          return stopLossFisso;
        }
      }
      
      // Logica speciale per Fintokei in operazione = successiva con "Primo giorno completato?" = Si
      if (isFintokei && operazione === 2 && hasTakeProfit) {
        const moltiplicatori = [1, 2, 4, 10, 20];
        const moltiplicatore = moltiplicatori[livelloUtente - 1];
        
        const soglia1 = 4950 * moltiplicatore; // [4950, 9900, 19800, 49500, 99000]
        const soglia2 = 4800 * moltiplicatore; // [4800, 9600, 19200, 48000, 96000]
        const valore1 = 5110 * moltiplicatore; // [5110, 10220, 20440, 51100, 102200]
        const valore2 = 5010 * moltiplicatore; // [5010, 10020, 20040, 50100, 100200]
        
        if (capitaleSuProp <= soglia2) {
          // cap <= 4800: stop loss = 5010 - cap
          return valore2 - capitaleSuProp;
        } else if (capitaleSuProp <= soglia1) {
          // cap <= 4950: stop loss = 5110 - cap
          return valore1 - capitaleSuProp;
        }
        // Altrimenti continua con la logica normale (cap > 4950)
      }
      
      // Logica speciale per FundingTraders in operazione = successiva
      if (isFundingTraders && operazione === 2) {
        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
        const sogliaSup = capitaleDefault * 1.02;
        const sogliaInf = capitaleDefault * 0.98;
        
        // CASO 1: capitaleSuProp > sogliaSup → continua con logica normale
        if (capitaleSuProp > sogliaSup) {
          // Continua con la logica normale sotto
        }
        // CASO 2: sogliaInf < capitaleSuProp ≤ sogliaSup → formule fisse
        else if (capitaleSuProp > sogliaInf && capitaleSuProp <= sogliaSup) {
          if (fase === 1) {
            // Fase 1: stopLoss = (capitaleDefault × 1.04) - capitaleSuProp
            return (capitaleDefault * 1.04) - capitaleSuProp;
          } else {
            // Fase 2: stopLoss = capitaleDefault × 0.025
            return capitaleDefault * 0.025;
          }
        }
        // CASO 3: capitaleSuProp ≤ sogliaInf → formule dinamiche
        else {
          if (fase === 1) {
            // Fase 1: stopLoss = (capitaleDefault × 1.04) - capitaleSuProp
            return (capitaleDefault * 1.04) - capitaleSuProp;
          } else {
            // Fase 2: stopLoss = (capitaleDefault × 1.02) - capitaleSuProp
            return (capitaleDefault * 1.02) - capitaleSuProp;
          }
        }
      }
      
      // Logica speciale per FundingTraders in operazione = prima (XAUUSD)
      if (isFundingTraders && operazione === 1) {
        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
        
        if (fase === 1) {
          const soglia = capitaleDefault * 1.04; // Soglie: 5200, 10400, 26000, 52000, 104000
          const target = capitaleDefault * 1.10; // Targets: 5500, 11000, 27500, 55000, 110000
          
          if (capitaleSuProp > soglia) {
            // Stop Loss = target - capitaleSuProp
            return target - capitaleSuProp;
          }
        } else if (fase === 2) {
          const soglia = capitaleDefault * 1.02; // Soglie: 5100, 10200, 25500, 51000, 102000
          const target = capitaleDefault * 1.051; // Targets: 5255, 10510, 26275, 52550, 105100
          
          if (capitaleSuProp > soglia) {
            // Stop Loss = target - capitaleSuProp
            return target - capitaleSuProp;
          }
        }
      }
      
      // Logica speciale per OneFunded in operazione = prima
      if (isOneFunded && operazione === 1) {
        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
        
        if (fase === 1) {
          // FASE 1: Formule proporzionali per tutti i livelli
          // Moltiplicatori: [1, 2, 5, 10, 20]
          const moltiplicatori = [1, 2, 5, 10, 20];
          const moltiplicatore = moltiplicatori[livelloUtente - 1];
          
          // Soglia per take profit: [4660, 9320, 23300, 46600, 93200]
          const sogliaTP = 4660 * moltiplicatore;
          
          // Take profit fisso: [160, 320, 800, 1600, 3200]
          const takeProfitFisso = 160 * moltiplicatore;
          
          // Threshold minimo: [4502, 9004, 22510, 45020, 90040]
          const thresholdMinimo = 4502 * moltiplicatore;
          
          // Valore per stop loss: [5350, 10700, 26750, 53500, 107000]
          const valoreStopLoss = 5350 * moltiplicatore;
          
          // Take Profit Prop: Se cap prop > soglia → fisso, altrimenti → cap prop - threshold
          const takeProfitProp = capitaleSuProp > sogliaTP ? takeProfitFisso : capitaleSuProp - thresholdMinimo;
          
          // Stop Loss Prop: (valore - cap prop) / 3
          const stopLossProp = (valoreStopLoss - capitaleSuProp) / 3;
          
          return stopLossProp;
        } else {
          // Fase 2: Formule proporzionali
          // Moltiplicatori: [1, 2, 5, 10, 20]
          const moltiplicatori = [1, 2, 5, 10, 20];
          const moltiplicatore = moltiplicatori[livelloUtente - 1];
          
          // Valore per stop loss fase 2: [5200, 10400, 26000, 52000, 104000]
          const valoreStopLossFase2 = 5200 * moltiplicatore;
          
          // Stop Loss Prop Fase 2 Operazione Prima: (valore - cap prop) / 2.5
          return (valoreStopLossFase2 - capitaleSuProp) / 2.5;
        }
      }
      
      // Logica speciale per OneFunded in operazione = successiva
      if (isOneFunded && operazione === 2) {
        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
        
        if (fase === 1) {
          // FASE 1: Formule proporzionali per tutti i livelli
          // Moltiplicatori: [1, 2, 5, 10, 20]
          const moltiplicatori = [1, 2, 5, 10, 20];
          const moltiplicatore = moltiplicatori[livelloUtente - 1];
          
          // Valore per stop loss successiva: [5352, 10704, 26760, 53520, 107040]
          const valoreStopLossSuccessiva = 5352 * moltiplicatore;
          
          // Stop Loss Prop: valore - cap prop
          return valoreStopLossSuccessiva - capitaleSuProp;
        }
        
        // Fase 2: Formule proporzionali
        // Moltiplicatori: [1, 2, 5, 10, 20]
        const moltiplicatori = [1, 2, 5, 10, 20];
        const moltiplicatore = moltiplicatori[livelloUtente - 1];
        
        // Valore per stop loss successiva fase 2: [5202, 10404, 26010, 52020, 104040]
        const valoreStopLossSuccessivaFase2 = 5202 * moltiplicatore;
        
        // Stop Loss Prop Fase 2 Operazione Successiva: valore - cap prop
        return valoreStopLossSuccessivaFase2 - capitaleSuProp;
      }
      
      // Logica unificata per gli altri provider
      const providerKey = currentSheet === 'Alpha Capital' ? 'alphacapital' :
                         isFundingPips ? 'fundingpips' :
                         isFundingTraders ? 'fundingtraders' :
                         isMasterFunders ? 'masterfunders' :
                         isFintokei ? 'fintokei' : 'fundednext';
      
      const values = baseValues[providerKey];
      const targetValue = (fase === 1 ? values.fase1 : values.fase2) * multiplier;
      const thresholdValue = values.thresholdFase2 * multiplier;
      
      if (fase === 1) {
        if (operazione === 1) {
          return (targetValue - capitaleSuProp) / 3;
        } else {
          return profittoOggi === 0 ? 0 : targetValue - capitaleSuProp;
        }
      } else {
        if (operazione === 1) {
          // Gestione soglie specifiche per Fase 2
          const threshold = isFundingPips ? (livelloUtente <= 2 ? thresholdValue + (targetValue - values.fase2 * multiplier) : thresholdValue) :
                           thresholdValue;
          
          if (capitaleSuProp < threshold) {
            return (targetValue - capitaleSuProp) / 3;
          } else {
            return (targetValue - capitaleSuProp) / 2;
          }
        } else {
          return profittoOggi === 0 ? 0 : targetValue - capitaleSuProp;
        }
      }
    };

    // Calcolo Take Profit ottimizzato con soglie parametrizzabili
    const getTakeProfit = () => {
      // Logica speciale per The5ers livelli 3 e 4 (solo con 2 Take Profit = Sì)
      if (isThe5ers && (livelloUtente === 3 || livelloUtente === 4) && hasTakeProfit) {
        let takeProfitResult;
        if (livelloUtente === 3) {
          const differenza = capitaleSuProp - 22500;
          takeProfitResult = differenza < 1050 ? capitaleSuProp - 22510 : 1050;
        } else { // livello 4
          const differenza = capitaleSuProp - 45000;
          takeProfitResult = differenza < 2100 ? capitaleSuProp - 45020 : 2100;
        }
        // Operazione successiva: prende lo stesso valore di operazione prima e sottrae il profitto
        if (operazione === 2) {
          takeProfitResult = takeProfitResult + profittoOggi;
        }
        return takeProfitResult;
      }
      
      
      // Logica speciale per Fintokei in operazione = successiva
      if (isFintokei && operazione === 2) {
        const moltiplicatori = [1, 2, 4, 10, 20];
        const moltiplicatore = moltiplicatori[livelloUtente - 1];
        
        const baseValue = 235 * moltiplicatore; // [235, 470, 940, 2350, 4700]
        const capValue = 130 * moltiplicatore;  // [130, 260, 520, 1300, 2600]
        
        let takeProfit;
        if (baseValue + profittoOggi <= capValue) {
          takeProfit = baseValue + profittoOggi;
        } else {
          takeProfit = capValue;
        }
        
        return takeProfit;
      }
      
      // Logica speciale per OneFunded in operazione = prima
      if (isOneFunded && operazione === 1) {
        if (fase === 1) {
          // FASE 1: Formule proporzionali per tutti i livelli
          // Moltiplicatori: [1, 2, 5, 10, 20]
          const moltiplicatori = [1, 2, 5, 10, 20];
          const moltiplicatore = moltiplicatori[livelloUtente - 1];
          
          // Soglia per take profit: [4660, 9320, 23300, 46600, 93200]
          const sogliaTP = 4660 * moltiplicatore;
          
          // Take profit fisso: [160, 320, 800, 1600, 3200]
          const takeProfitFisso = 160 * moltiplicatore;
          
          // Threshold minimo: [4502, 9004, 22510, 45020, 90040]
          const thresholdMinimo = 4502 * moltiplicatore;
          
          // Take Profit Prop: Se cap prop > soglia → fisso, altrimenti → cap prop - threshold
          if (capitaleSuProp > sogliaTP) {
            return takeProfitFisso;
          } else {
            return capitaleSuProp - thresholdMinimo;
          }
        } else {
          // Fase 2: Formule proporzionali (uguale per operazione prima e successiva)
          // Moltiplicatori: [1, 2, 5, 10, 20]
          const moltiplicatori = [1, 2, 5, 10, 20];
          const moltiplicatore = moltiplicatori[livelloUtente - 1];
          
          // Soglia per take profit fase 2 (stessa della fase 1): [4660, 9320, 23300, 46600, 93200]
          const sogliaTP = 4660 * moltiplicatore;
          
          // Take profit fisso fase 2 (stesso della fase 1): [160, 320, 800, 1600, 3200]
          const takeProfitFisso = 160 * moltiplicatore;
          
          // Threshold minimo fase 2 (stesso della fase 1): [4502, 9004, 22510, 45020, 90040]
          const thresholdMinimo = 4502 * moltiplicatore;
          
          // Take Profit Prop Fase 2: Se cap prop > soglia → fisso, altrimenti → cap prop - threshold
          // NOTA: NON include profitto (uguale per op prima e successiva)
          if (capitaleSuProp > sogliaTP) {
            return takeProfitFisso;
          } else {
            return capitaleSuProp - thresholdMinimo;
          }
        }
      }
      
      // Logica speciale per OneFunded in operazione = successiva
      if (isOneFunded && operazione === 2) {
        if (fase === 1) {
          // FASE 1: Formule proporzionali per tutti i livelli
          // Moltiplicatori: [1, 2, 5, 10, 20]
          const moltiplicatori = [1, 2, 5, 10, 20];
          const moltiplicatore = moltiplicatori[livelloUtente - 1];
          
          // Soglia per take profit: [4660, 9320, 23300, 46600, 93200]
          const sogliaTP = 4660 * moltiplicatore;
          
          // Take profit fisso: [160, 320, 800, 1600, 3200]
          const takeProfitFisso = 160 * moltiplicatore;
          
          // Threshold minimo: [4502, 9004, 22510, 45020, 90040]
          const thresholdMinimo = 4502 * moltiplicatore;
          
          // Take Profit Prop: Se cap prop > soglia + profitto → fisso + profitto, altrimenti → cap prop + profitto - threshold
          if (capitaleSuProp > sogliaTP + profittoOggi) {
            return takeProfitFisso + profittoOggi;
          } else {
            return capitaleSuProp + profittoOggi - thresholdMinimo;
          }
        }
        
        // Fase 2: Formule proporzionali (uguale per operazione prima e successiva)
        // Moltiplicatori: [1, 2, 5, 10, 20]
        const moltiplicatori = [1, 2, 5, 10, 20];
        const moltiplicatore = moltiplicatori[livelloUtente - 1];
        
        // Soglia per take profit fase 2 (stessa della fase 1): [4660, 9320, 23300, 46600, 93200]
        const sogliaTP = 4660 * moltiplicatore;
        
        // Take profit fisso fase 2 (stesso della fase 1): [160, 320, 800, 1600, 3200]
        const takeProfitFisso = 160 * moltiplicatore;
        
        // Threshold minimo fase 2 (stesso della fase 1): [4502, 9004, 22510, 45020, 90040]
        const thresholdMinimo = 4502 * moltiplicatore;
        
        // Take Profit Prop Fase 2: Se cap prop > soglia → fisso, altrimenti → cap prop - threshold
        // NOTA: NON include profitto (uguale per op prima e successiva)
        if (capitaleSuProp > sogliaTP) {
          return takeProfitFisso;
        } else {
          return capitaleSuProp - thresholdMinimo;
        }
      }
      
      // Calcolo capitale di default e costanti per il livello corrente
      const capitaliDefault = currentSheet === 'The5ers' 
        ? [5000, 10000, 25000, 50000, 100000]
        : currentSheet === 'Fintokei'
        ? [5000, 10000, 20000, 50000, 100000]
        : getCapitalTiers(currentSheet);
      const capitaleDefault = capitaliDefault[livelloUtente - 1];
      const sheetConstant = SHEET_CONSTANTS[currentSheet.toLowerCase()] || 1;
      const sogliaCostante = capitaleDefault * sheetConstant;
      
      // Configurazione parametrizzata per Take Profit
      const takeProfitConfig = {
        targets: config.targets || [4600, 9200, 23000, 46000, 92000],
        soglie180: config.soglie180 || [200, 400, 1000, 2000, 4000],
        getThreshold: config.getThreshold || ((operazione, livello) => {
          const base = config.thresholds || [4602, 9204, 23010, 46020, 92040];
          return base[livello - 1];
        }),
        getValore130: (isSogliaExceeded, operazione, capitaleSuProp, livelloUtente) => {
          // Calcolo parametrizzato del valore130 basato su provider e condizioni
          const baseMultiplier = livelloUtente === 1 ? 1 : 
                                livelloUtente === 2 ? 2 : 
                                livelloUtente === 3 ? 5 : 
                                livelloUtente === 4 ? 10 : 20;
          
          const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
          
          const providerMultipliers = {
            fundingpips: isSogliaExceeded ? (fase === 1 ? [230, 460, 1170, 2340, 4680] : [225, 450, 1150, 2300, 4600]) : [245, 490, 1225, 2450, 4900],
            fundingtraders: isSogliaExceeded ? 
              (fase === 1 ? [230, 460, 1170, 2340, 4680] : [225, 450, 1150, 2300, 4600]) : 
              [245, 490, 1225, 2450, 4900],
            masterfunders: (operazione === 1 || capitaleSuProp >= capitaleDefault) ? 
              (isSogliaExceeded ? [237, 474, 1185, 2370, 4740] : [245, 490, 1225, 2450, 4900]) :
              (isSogliaExceeded ? [210, 420, 1050, 2100, 4200] : [245, 490, 1225, 2450, 4900]),
            the5ers: isSogliaExceeded ? (fase === 1 ? [235, 470, 1488, 2976, 4760] : [230, 460, 1463, 2926, 4680]) : [245, 490, 1225, 2450, 4900],
            fintokei: isSogliaExceeded ? [135, 270, 540, 1350, 2700] : [135, 270, 540, 1350, 2700],
            fundednext: isSogliaExceeded ? (fase === 1 ? [190, 380, 950, 1900, 3800] : [185, 370, 925, 1850, 3700]) : [198, 396, 990, 1980, 3960],
            onefunded: isSogliaExceeded ? (fase === 1 ? [190, 380, 950, 1900, 3800] : [185, 370, 925, 1850, 3700]) : [198, 396, 990, 1980, 3960]
          };
          
          return providerMultipliers[config.key][livelloUtente - 1];
        }
      };
      
      const target = takeProfitConfig.targets[livelloUtente - 1];
      const soglia180 = takeProfitConfig.soglie180[livelloUtente - 1];
      const threshold = takeProfitConfig.getThreshold(operazione, livelloUtente, capitaleSuProp);
      const isSogliaExceeded = capitaleSuProp > sogliaCostante;
      let valore130 = takeProfitConfig.getValore130(isSogliaExceeded, operazione, capitaleSuProp, livelloUtente);
      
      // Solo per FundingPips in operazione successiva: riduzione 5%
      if (config.key === 'fundingpips' && operazione === 2) {
        valore130 = Math.round(valore130 * 0.95);
      }
      
      // Logica unificata per tutti i provider
      if (operazione === 1) {
        if (capitaleSuProp - target < soglia180) {
          return capitaleSuProp - threshold;
        } else {
          return valore130;
        }
      } else {
        if (capitaleSuProp - profittoOggi - target < soglia180) {
          return capitaleSuProp - threshold;
        } else {
          return valore130 + profittoOggi;
        }
      }
    };

    const stopLossPips = getStopLoss();
    let takeProfitPips = getTakeProfit();
    
    // Logica speciale per The5ers, Fintokei e FundingPips quando "2 Take Profit?" è su "No" - SOVRASCRIVE i calcoli normali
    let finalStopLossPips = stopLossPips;
    let finalTakeProfitPips = takeProfitPips;
    
    // Modifica speciale per FundingTraders operazione "Prima": dividi take profit per 2.2
    if (currentSheet === 'FundingTraders' && operazione === 1) {
      // Condizione speciale Fase 1: se capitaleSuProp > soglia, take profit fisso
      if (fase === 1) {
        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
        const soglia = capitaleDefault * 1.04;
        
        if (capitaleSuProp > soglia) {
          // Take profit fisso proporzionale per livello
          const takeProfitFisso = [175, 350, 875, 1750, 3500];
          finalTakeProfitPips = takeProfitFisso[livelloUtente - 1];
        } else {
          // Altrimenti dividi per 2.2
          finalTakeProfitPips = finalTakeProfitPips / 2.2;
        }
      } else if (fase === 2) {
        // Condizione speciale Fase 2: se capitaleSuProp > soglia, take profit fisso
        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
        const soglia = capitaleDefault * 1.02;
        
        if (capitaleSuProp > soglia) {
          // Take profit fisso proporzionale per livello (stesso di Fase 1)
          const takeProfitFisso = [175, 350, 875, 1750, 3500];
          finalTakeProfitPips = takeProfitFisso[livelloUtente - 1];
        } else {
          // Altrimenti dividi per 2.2
          finalTakeProfitPips = finalTakeProfitPips / 2.2;
        }
      } else {
        // Altre fasi: dividi per 2.2
        finalTakeProfitPips = finalTakeProfitPips / 2.2;
      }
    }
    
    if ((isThe5ers || isFintokei || isFundingPips || isFundingTraders) && !hasTakeProfit) {
      // Condizione speciale per The5ers tutti i livelli, operazione successiva
      if (isThe5ers && operazione === 2) {
        const valoriBase = [30, 60, 120, 240, 600]; // Valori base proporzionali: Cap/Valore costante per liv 3-4
        const valoreLivello = valoriBase[livelloUtente - 1];
        const sogliaMin = SOGLIA_MIN['the5ers'][livelloUtente - 1];
        
        finalStopLossPips = valoreLivello - profittoOggi;
        // Calcola take profit provvisorio
        const takeProfitProvvisorio = finalStopLossPips * 1.2;
        
        // Verifica se capitale prop - take profit > soglia_min
        if (capitaleSuProp - takeProfitProvvisorio > sogliaMin) {
          // Take Profit = Stop Loss × 1.2
          finalTakeProfitPips = takeProfitProvvisorio;
        } else {
          // Take Profit = capitale prop - soglia_min
          finalTakeProfitPips = capitaleSuProp - sogliaMin;
        }
      } else {
        // Logica normale per altri casi
        const soglie = isFintokei ? {
          // Soglie per Fintokei (livello 3 adattato per capitale 20000)
          1: { alto: 4950, medio: 4900, base: 5000, stopAlto: 30, stopMedio: 50, minCapitale: 4502, sogliaSpeciale: 4725 },
          2: { alto: 9900, medio: 9800, base: 10000, stopAlto: 60, stopMedio: 100, minCapitale: 9004, sogliaSpeciale: 9450 },
          3: { alto: 19800, medio: 19600, base: 20000, stopAlto: 120, stopMedio: 200, minCapitale: 18006, sogliaSpeciale: 18900 },
          4: { alto: 49500, medio: 49000, base: 50000, stopAlto: 300, stopMedio: 500, minCapitale: 45020, sogliaSpeciale: 47250 },
          5: { alto: 99000, medio: 98000, base: 100000, stopAlto: 600, stopMedio: 1000, minCapitale: 90040, sogliaSpeciale: 94500 }
        } : {
          // Soglie The5ers (usate anche da FundingPips)
          1: { alto: 4950, medio: 4900, base: 5000, stopAlto: 30, stopMedio: 50, minCapitale: 4502, sogliaSpeciale: 4725 },
          2: { alto: 9900, medio: 9800, base: 10000, stopAlto: 60, stopMedio: 100, minCapitale: 9004, sogliaSpeciale: 9450 },
          3: { alto: 24750, medio: 24500, base: 25000, stopAlto: 150, stopMedio: 250, minCapitale: 22510, sogliaSpeciale: 23625 },
          4: { alto: 49500, medio: 49000, base: 50000, stopAlto: 300, stopMedio: 500, minCapitale: 45020, sogliaSpeciale: 47250 },
          5: { alto: 99000, medio: 98000, base: 100000, stopAlto: 600, stopMedio: 1000, minCapitale: 90040, sogliaSpeciale: 94500 }
        };
        
        const livello = soglie[livelloUtente];
        
        // Condizione speciale: se capitale < sogliaSpeciale, Stop Loss = capitale - minCapitale
        if (capitaleSuProp < livello.sogliaSpeciale) {
          finalStopLossPips = capitaleSuProp - livello.minCapitale;
          // Take Profit = Stop Loss × 1.2
          finalTakeProfitPips = finalStopLossPips * 1.2;
        } else {
          // Logica normale
          if (capitaleSuProp > livello.alto) {
            finalStopLossPips = livello.stopAlto;
            // Take Profit = Stop Loss × 40/30
            finalTakeProfitPips = finalStopLossPips * (40/30);
          } else if (capitaleSuProp > livello.medio && capitaleSuProp <= livello.alto) {
            finalStopLossPips = livello.stopMedio;
            // Take Profit = Stop Loss × 1.2
            finalTakeProfitPips = finalStopLossPips * 1.2;
          } else {
            finalStopLossPips = (livello.base - capitaleSuProp) / 2;
            // Take Profit = Stop Loss × 1.2
            finalTakeProfitPips = finalStopLossPips * 1.2;
          }
        }
        
        // PROTEZIONE minCapitale: Verifica che il capitale meno il take profit non scenda sotto minCapitale
        const capitaleDopoTakeProfit = capitaleSuProp - finalTakeProfitPips;
        
        if (capitaleDopoTakeProfit < livello.minCapitale) {
          // Ricalcola il take profit per mantenere il capitale a minCapitale
          finalTakeProfitPips = capitaleSuProp - livello.minCapitale;
          
          // Ricalcola lo stop loss in proporzione inversa
          if (capitaleSuProp > livello.alto) {
            finalStopLossPips = finalTakeProfitPips * (30/40); // Inverso di 40/30
          } else {
            finalStopLossPips = finalTakeProfitPips / 1.2; // Inverso di 1.2
          }
        }
      }
    }
    
    // Regola aggiuntiva per Fintokei: se cap prop - take profit prop < soglia, modifica stop loss
    if (isFintokei) {
      const soglieFintokei = [4500, 9000, 18000, 45000, 90000]; // Moltiplicatori [1, 2, 4, 10, 20]
      const sogliaMinimaFintokei = SOGLIA_MIN['fintokei'][livelloUtente - 1]; // [4502, 9004, 18006, 45020, 90040]
      
      if (capitaleSuProp - finalTakeProfitPips < soglieFintokei[livelloUtente - 1]) {
        finalStopLossPips = capitaleSuProp - sogliaMinimaFintokei;
      }
    }
    
    // Limite MINIMO Take Profit per MasterFunders: non può essere più negativo di -80$ × moltiplicatore (PRIORITARIO, si applica DOPO tutte le altre modifiche)
    // NOTA: a causa di uno swap nell'interfaccia, finalStopLossPips è quello mostrato come "TAKE PROFIT PROP"
    if (config.key === 'masterfunders') {
      const minTakeProfit = [-80, -160, -400, -800, -1600][livelloUtente - 1];
      
      // Se è più negativo del minimo, limita al minimo
      if (finalStopLossPips < minTakeProfit) {
        finalStopLossPips = minTakeProfit;
      }
      if (finalTakeProfitPips < minTakeProfit) {
        finalTakeProfitPips = minTakeProfit;
      }
    }
    
    const maxPips = Math.max(finalStopLossPips, finalTakeProfitPips);
    
    // Calcolo lotti finali con aggiustamenti usando configurazione centralizzata
    let lottiAxi = m8;
    const soglie = config.soglie || [200, 400, 1000, 2000, 4000];
    const soglie2 = config.soglie2 || [350, 700, 1750, 3500, 7000];
    
    // Adjustments basati su fase e foglio usando configurazione
    const adjustments = config.adjustments[`fase${fase}`];
    let adjustments1 = adjustments.adj1;
    let adjustments2 = adjustments.adj2;

    // Livello 3 ridotto: dove previsto usa adjustments propri al posto di quelli del livello 3
    const adjRidotto = varianteCorrente ? varianteCorrente.adjustments?.[currentSheet]?.[`fase${fase}`] : undefined;
    if (adjRidotto) {
      adjustments1 = [...adjustments1];
      adjustments2 = [...adjustments2];
      adjustments1[2] = adjRidotto.adj1;
      adjustments2[2] = adjRidotto.adj2;
    }
    
    // Applicazione degli aggiustamenti (The5ers salta gli adjustments e usa solo m8)
    if (!isThe5ers) {
      if (maxPips < soglie[livelloUtente - 1]) {
        lottiAxi = m8 - adjustments1[livelloUtente - 1];
      } else if (maxPips < soglie2[livelloUtente - 1]) {
        lottiAxi = m8 - adjustments2[livelloUtente - 1];
      }
    }

    // Lotti in più o in meno solo per l'operazione Seconda, dove previsti (es. FundedNext livello 3 fase 1)
    const lottiExtraOp2 = operazione === 2 && !livelloVariante
      ? (config.lottiExtraOperazione2?.[`fase${fase}`]?.[livelloUtente - 1] || 0)
      : 0;
    if (lottiExtraOp2 !== 0 && !isThe5ers) {
      lottiAxi = Math.max(0, lottiAxi + lottiExtraOp2);
    }

    const lottiProp = lottiAxi / l8_base[livelloUtente - 1];
    
    // Logica speciale per Lotti Axi su The5ers, Fintokei, FundingPips e FundingTraders quando "Primo giorno completato?" è su "No"
    let finalLottiAxi = lottiAxi;
    let finalLottiProp = lottiProp;
    
    if ((isThe5ers && (!hasTakeProfit || operazione === 2)) || ((isFintokei || isFundingPips || isFundingTraders) && !hasTakeProfit)) {
      // The5ers usa formula basata su Take Profit (solo operazione prima con hasTakeProfit=false)
      if (isThe5ers) {
        // Nuova logica per The5ers: Lotti Broker basati su Take Profit Prop
        // Livello 4 usa gli STESSI divisori del livello 3
        const divisoriFase1 = [7500, 15000, 18750, 18750, 75000];
        const divisoriFase2 = [5000, 10000, 12500, 12500, 50000];
        
        if (fase === 1) {
          // Fase 1: take profit prop / divisore livello, arrotondato per eccesso al secondo decimale
          finalLottiAxi = Math.ceil((finalTakeProfitPips / divisoriFase1[livelloUtente - 1]) * 100) / 100;
        } else {
          // Fase 2: take profit prop / divisore livello, arrotondato per eccesso al secondo decimale
          finalLottiAxi = Math.ceil((finalTakeProfitPips / divisoriFase2[livelloUtente - 1]) * 100) / 100;
        }
        
        // Calcolo Lotti Prop speciale: Lotti Axi / l8_base
        finalLottiProp = finalLottiAxi / l8_base[livelloUtente - 1];
      } else {
        // Logica originale per Fintokei, FundingPips e FundingTraders
        // Soglie aggiornate per ogni livello basate sui moltiplicatori [1, 2, 4, 12, 20]
        // Valori diversi per Fase 1 e Fase 2
        const soglieLotti = isFintokei ? 
          // Fintokei - Livello 3 adattato per capitale 20000
          (fase === 1 ? {
            1: { soglia1: 70, soglia2: 140, soglia3: 200, lotto1: 0.01, lotto2: 0.02, lotto3: 0.03, lotto4: 0.04 },
            2: { soglia0: 70, soglia1: 140, soglia2: 280, soglia3: 400, lotto0: 0.01, lotto1: 0.02, lotto2: 0.04, lotto3: 0.06, lotto4: 0.08 },
            3: { soglia0: 112, soglia1: 224, soglia2: 448, soglia3: 640, lotto0: 0.016, lotto1: 0.032, lotto2: 0.064, lotto3: 0.096, lotto4: 0.128 },
            4: { soglia0: 420, soglia1: 840, soglia2: 1680, soglia3: 2400, lotto0: 0.06, lotto1: 0.12, lotto2: 0.24, lotto3: 0.36, lotto4: 0.48 },
            5: { soglia0: 700, soglia1: 1400, soglia2: 2800, soglia3: 4000, lotto0: 0.10, lotto1: 0.20, lotto2: 0.40, lotto3: 0.60, lotto4: 0.80 }
          } : {
            1: { soglia1: 70, soglia2: 140, soglia3: 200, lotto1: 0.02, lotto2: 0.03, lotto3: 0.04, lotto4: 0.06 },
            2: { soglia0: 70, soglia1: 140, soglia2: 280, soglia3: 400, lotto0: 0.02, lotto1: 0.04, lotto2: 0.06, lotto3: 0.08, lotto4: 0.12 },
            3: { soglia0: 112, soglia1: 224, soglia2: 448, soglia3: 640, lotto0: 0.032, lotto1: 0.064, lotto2: 0.096, lotto3: 0.128, lotto4: 0.192 },
            4: { soglia0: 420, soglia1: 840, soglia2: 1680, soglia3: 2400, lotto0: 0.12, lotto1: 0.24, lotto2: 0.36, lotto3: 0.48, lotto4: 0.72 },
            5: { soglia0: 700, soglia1: 1400, soglia2: 2800, soglia3: 4000, lotto0: 0.20, lotto1: 0.40, lotto2: 0.60, lotto3: 0.80, lotto4: 1.20 }
          })
          :
          // FundingPips - Valori originali (non usati più per The5ers)
          (fase === 1 ? {
            1: { soglia1: 70, soglia2: 140, soglia3: 200, lotto1: 0.01, lotto2: 0.02, lotto3: 0.03, lotto4: 0.04 },
            2: { soglia0: 70, soglia1: 140, soglia2: 280, soglia3: 400, lotto0: 0.01, lotto1: 0.02, lotto2: 0.04, lotto3: 0.06, lotto4: 0.08 },
            3: { soglia0: 140, soglia1: 280, soglia2: 560, soglia3: 800, lotto0: 0.02, lotto1: 0.04, lotto2: 0.08, lotto3: 0.12, lotto4: 0.16 },
            4: { soglia0: 420, soglia1: 840, soglia2: 1680, soglia3: 2400, lotto0: 0.06, lotto1: 0.12, lotto2: 0.24, lotto3: 0.36, lotto4: 0.48 },
            5: { soglia0: 700, soglia1: 1400, soglia2: 2800, soglia3: 4000, lotto0: 0.10, lotto1: 0.20, lotto2: 0.40, lotto3: 0.60, lotto4: 0.80 }
          } : {
            1: { soglia1: 70, soglia2: 140, soglia3: 200, lotto1: 0.02, lotto2: 0.03, lotto3: 0.04, lotto4: 0.06 },
            2: { soglia0: 70, soglia1: 140, soglia2: 280, soglia3: 400, lotto0: 0.02, lotto1: 0.04, lotto2: 0.06, lotto3: 0.08, lotto4: 0.12 },
            3: { soglia0: 140, soglia1: 280, soglia2: 560, soglia3: 800, lotto0: 0.04, lotto1: 0.08, lotto2: 0.12, lotto3: 0.16, lotto4: 0.24 },
            4: { soglia0: 420, soglia1: 840, soglia2: 1680, soglia3: 2400, lotto0: 0.12, lotto1: 0.24, lotto2: 0.36, lotto3: 0.48, lotto4: 0.72 },
            5: { soglia0: 700, soglia1: 1400, soglia2: 2800, soglia3: 4000, lotto0: 0.20, lotto1: 0.40, lotto2: 0.60, lotto3: 0.80, lotto4: 1.20 }
          });
        
        const livello = soglieLotti[livelloUtente];
        
        // Gestione per tutti i livelli con soglia aggiuntiva (tranne livello 1)
        if (livelloUtente === 1) {
          // Livello 1 mantiene 4 soglie
          if (finalStopLossPips < livello.soglia1) {
            finalLottiAxi = livello.lotto1;
          } else if (finalStopLossPips >= livello.soglia1 && finalStopLossPips < livello.soglia2) {
            finalLottiAxi = livello.lotto2;
          } else if (finalStopLossPips >= livello.soglia2 && finalStopLossPips < livello.soglia3) {
            finalLottiAxi = livello.lotto3;
          } else if (finalStopLossPips >= livello.soglia3) {
            finalLottiAxi = livello.lotto4;
          }
        } else {
          // Livelli 2-5 hanno 5 soglie con soglia0
          if (finalStopLossPips < livello.soglia0) {
            finalLottiAxi = livello.lotto0;
          } else if (finalStopLossPips >= livello.soglia0 && finalStopLossPips < livello.soglia1) {
            finalLottiAxi = livello.lotto1;
          } else if (finalStopLossPips >= livello.soglia1 && finalStopLossPips < livello.soglia2) {
            finalLottiAxi = livello.lotto2;
          } else if (finalStopLossPips >= livello.soglia2 && finalStopLossPips < livello.soglia3) {
            finalLottiAxi = livello.lotto3;
          } else if (finalStopLossPips >= livello.soglia3) {
            finalLottiAxi = livello.lotto4;
          }
        }
        
        // Calcolo Lotti Prop speciale: Lotti Axi / l8_base
        finalLottiProp = finalLottiAxi / l8_base[livelloUtente - 1];
      }
    }
    
    // Calcolo commissioni in base al simbolo
    const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
    const isEURUSD = (isMasterFunders && operazione === 2 && capitaleSuProp < capitaleDefault) 
                  || (isFundingTraders && operazione === 2);
    const commissioni = finalLottiAxi * (isEURUSD ? 10 : 40);
    
    const moltiplicatore = ((isMasterFunders && operazione === 2 && capitaleSuProp < capitaleDefault) 
                         || (isFundingTraders && operazione === 2)) ? 100000 : 100; // XAUUSD per tutti gli altri
    
    const stopLossPrezzo = tipoOperazione === 'BUY' ? 
      prezzoIngresso + finalStopLossPips / (finalLottiProp * moltiplicatore) :
      prezzoIngresso - finalStopLossPips / (finalLottiProp * moltiplicatore);
    
    const takeProfitPrezzo = tipoOperazione === 'BUY' ?
      prezzoIngresso - finalTakeProfitPips / (finalLottiProp * moltiplicatore) :
      prezzoIngresso + finalTakeProfitPips / (finalLottiProp * moltiplicatore);

    const stopLossAxiPrezzo = tipoOperazione === 'BUY'
      ? takeProfitPrezzo + (() => {
          const isEURUSD = (isMasterFunders && operazione === 2 && capitaleSuProp < capitaleDefault) 
                        || (isFundingTraders && operazione === 2);
          if (isEURUSD) {
            // EURUSD: offset = (spread eurusd prop + spread eurusd broker) / 200000
            const providerKey = currentSheet.toLowerCase();
            const spreadEurusdProp = SPREAD_CONSTANTS[providerKey]?.eurusd || 0;
            const spreadEurusdBroker = SPREAD_CONSTANTS.broker.eurusd;
            return (spreadEurusdProp + spreadEurusdBroker) / 200000;
          } else {
            // XAUUSD: offset = (spread oro prop + spread oro broker) / 200
            const providerKey = currentSheet.toLowerCase();
            const spreadOroProp = SPREAD_CONSTANTS[providerKey]?.oro || 0;
            const spreadOroBroker = SPREAD_CONSTANTS.broker.oro;
            return (spreadOroProp + spreadOroBroker) / 200;
          }
        })()
      : takeProfitPrezzo - (() => {
          const isEURUSD = (isMasterFunders && operazione === 2 && capitaleSuProp < capitaleDefault) 
                        || (isFundingTraders && operazione === 2);
          if (isEURUSD) {
            // EURUSD: offset = (spread eurusd prop + spread eurusd broker) / 200000
            const providerKey = currentSheet.toLowerCase();
            const spreadEurusdProp = SPREAD_CONSTANTS[providerKey]?.eurusd || 0;
            const spreadEurusdBroker = SPREAD_CONSTANTS.broker.eurusd;
            return (spreadEurusdProp + spreadEurusdBroker) / 200000;
          } else {
            // XAUUSD: offset = (spread oro prop + spread oro broker) / 200
            const providerKey = currentSheet.toLowerCase();
            const spreadOroProp = SPREAD_CONSTANTS[providerKey]?.oro || 0;
            const spreadOroBroker = SPREAD_CONSTANTS.broker.oro;
            return (spreadOroProp + spreadOroBroker) / 200;
          }
        })();

    const takeProfitAxiPrezzo = tipoOperazione === 'BUY'
      ? stopLossPrezzo + (() => {
          const isEURUSD = (isMasterFunders && operazione === 2 && capitaleSuProp < capitaleDefault) 
                        || (isFundingTraders && operazione === 2);
          if (isEURUSD) {
            // EURUSD: offset = (spread eurusd prop + spread eurusd broker) / 200000
            const providerKey = currentSheet.toLowerCase();
            const spreadEurusdProp = SPREAD_CONSTANTS[providerKey]?.eurusd || 0;
            const spreadEurusdBroker = SPREAD_CONSTANTS.broker.eurusd;
            return (spreadEurusdProp + spreadEurusdBroker) / 200000;
          } else {
            // XAUUSD: offset = (spread oro prop + spread oro broker) / 200
            const providerKey = currentSheet.toLowerCase();
            const spreadOroProp = SPREAD_CONSTANTS[providerKey]?.oro || 0;
            const spreadOroBroker = SPREAD_CONSTANTS.broker.oro;
            return (spreadOroProp + spreadOroBroker) / 200;
          }
        })()
      : stopLossPrezzo - (() => {
          const isEURUSD = (isMasterFunders && operazione === 2 && capitaleSuProp < capitaleDefault) 
                        || (isFundingTraders && operazione === 2);
          if (isEURUSD) {
            // EURUSD: offset = (spread eurusd prop + spread eurusd broker) / 200000
            const providerKey = currentSheet.toLowerCase();
            const spreadEurusdProp = SPREAD_CONSTANTS[providerKey]?.eurusd || 0;
            const spreadEurusdBroker = SPREAD_CONSTANTS.broker.eurusd;
            return (spreadEurusdProp + spreadEurusdBroker) / 200000;
          } else {
            // XAUUSD: offset = (spread oro prop + spread oro broker) / 200
            const providerKey = currentSheet.toLowerCase();
            const spreadOroProp = SPREAD_CONSTANTS[providerKey]?.oro || 0;
            const spreadOroBroker = SPREAD_CONSTANTS.broker.oro;
            return (spreadOroProp + spreadOroBroker) / 200;
          }
        })();

    // Calcolo Stop Loss Broker Dollari e Take Profit Broker Dollari per OneFunded
    let stopLossBrokerDollari, takeProfitBrokerDollari, stopLossPropDollari, takeProfitPropDollari;
    
    if (currentSheet === 'OneFunded') {
      // Per OneFunded, usa spread oro broker + OneFunded per calcolare commissioni
      const spreadOroBroker = SPREAD_CONSTANTS.broker.oro; // 13
      const spreadOroOneFunded = SPREAD_CONSTANTS.onefunded.oro; // 22
      const commissioni = spreadOroBroker + spreadOroOneFunded; // 13 + 22 = 35
      
      // Stop Loss Prop dollari = semplicemente i final pips
      stopLossPropDollari = finalStopLossPips;
      
      // Stop Loss Broker dollari = final pips * l8_base + (lotti broker * commissioni spread)
      stopLossBrokerDollari = finalStopLossPips * l8_base[livelloUtente - 1] + (finalLottiAxi * commissioni);
      
      // Take Profit Prop dollari = semplicemente i final pips
      takeProfitPropDollari = finalTakeProfitPips;
      
      // Take Profit Broker dollari = final pips * l8_base - (lotti broker * commissioni spread)
      takeProfitBrokerDollari = finalTakeProfitPips * l8_base[livelloUtente - 1] - (finalLottiAxi * commissioni);
    }

    setRisultati({
      lottiProp: Math.round(finalLottiProp * 100) / 100,
      lottiAxi: Math.round(finalLottiAxi * 100) / 100,
      stopLossPips: Math.round(finalStopLossPips),
      stopLossPrezzo: ((currentSheet === 'MasterFunders' && operazione === 2 && capitaleSuProp < capitaleDefault) 
                    || (currentSheet === 'FundingTraders' && operazione === 2)) 
                    ? Math.round(stopLossPrezzo * 100000) / 100000 : Math.round(stopLossPrezzo * 100) / 100,
      stopLossAxiPrezzo: ((currentSheet === 'MasterFunders' && operazione === 2 && capitaleSuProp < capitaleDefault) 
                       || (currentSheet === 'FundingTraders' && operazione === 2)) 
                       ? Math.round(stopLossAxiPrezzo * 100000) / 100000 : Math.round(stopLossAxiPrezzo * 100) / 100,
      takeProfitPips: Math.round(finalTakeProfitPips),
      takeProfitPrezzo: ((currentSheet === 'MasterFunders' && operazione === 2 && capitaleSuProp < capitaleDefault) 
                      || (currentSheet === 'FundingTraders' && operazione === 2)) 
                      ? Math.round(takeProfitPrezzo * 100000) / 100000 : Math.round(takeProfitPrezzo * 100) / 100,
      takeProfitAxiPrezzo: ((currentSheet === 'MasterFunders' && operazione === 2 && capitaleSuProp < capitaleDefault) 
                         || (currentSheet === 'FundingTraders' && operazione === 2)) 
                         ? Math.round(takeProfitAxiPrezzo * 100000) / 100000 : Math.round(takeProfitAxiPrezzo * 100) / 100,
      l8_base_current: l8_base[livelloUtente - 1],
      // Dollari per OneFunded (se applicabile)
      ...(currentSheet === 'OneFunded' && {
        stopLossPropDollari: Math.round(stopLossPropDollari * 100) / 100,
        stopLossBrokerDollari: Math.round(stopLossBrokerDollari * 100) / 100,
        takeProfitPropDollari: Math.round(takeProfitPropDollari * 100) / 100,
        takeProfitBrokerDollari: Math.round(takeProfitBrokerDollari * 100) / 100
      })
    });
  }, [capitaleFungina, fase, operazione, capitaleSuProp, profittoOggi, prezzoApprox, prezzoIngresso, tipoOperazione, livelloUtente, livelloVariante, currentSheet, hasTakeProfit, fundingTradersPercentage]);

  // Calcoli per Calcolatore Popup
  useEffect(() => {
    if (!capitaleCalc || !propCalcolatore || !prezzoEurusdCalc) {
      setLottiPropCalc(0);
      setLottiBrokerCalc(0);
      return;
    }

    const capitale = Number(capitaleCalc);
    const prezzoEurusd = Number(prezzoEurusdCalc);
    
    // Calcolo Lotti Prop = Capitale / (Prezzo Approx × 2000)
    const lottiProp = capitale / (prezzoEurusd * 2000);
    
    // Recupera l8_base per la prop selezionata (usa fase1 e livelloUtente corrente)
    const voceProvider = Object.entries(PROVIDER_CONFIG).find(
      ([, config]) => config.key === propCalcolatore
    );
    const providerConfig = voceProvider ? voceProvider[1] : undefined;
    const nomeProvider = voceProvider ? voceProvider[0] : undefined;
    
    if (!providerConfig) {
      setLottiPropCalc(0);
      setLottiBrokerCalc(0);
      return;
    }
    
    // Usa fase1 e livello utente corrente
    // Per FundingTraders usa l8_base dinamici in base alla percentuale selezionata
    const l8_base = propCalcolatore === 'fundingtraders'
      ? getFundingTradersL8Base(fundingTradersPercentage, 1)[livelloUtente - 1]
      : applicaL8Base3Ridotto(providerConfig.l8_base.fase1, nomeProvider, 1)[livelloUtente - 1];
    
    // Calcolo Lotti Broker (Axi) = Lotti Prop × l8_base
    const lottiBroker = lottiProp * l8_base;
    
    // Arrotonda a 2 decimali
    setLottiPropCalc(Math.round(lottiProp * 100) / 100);
    setLottiBrokerCalc(Math.round(lottiBroker * 100) / 100);
    
    // Calcola Take Profit Prop e Stop Loss Prop in base alla direzione
    if (profittoDesiderato && lottiProp > 0 && prezzoIngressoPropCalc) {
      const profitto = Number(profittoDesiderato);
      const prezzoIngresso = Number(prezzoIngressoPropCalc);
      const deltaProfitto = (profitto / 100000) / lottiProp;
      
      // Se BUY: aggiungi, se SELL: sottrai
      const takeProfitProp = direzioneCalc === 'BUY' 
        ? prezzoIngresso + deltaProfitto 
        : prezzoIngresso - deltaProfitto;
      
      setTakeProfitPropCalc(takeProfitProp);
      
      // Calcola Stop Loss Broker usando Take Profit Prop e spread
      // Recupera spread EURUSD dalla prop selezionata e dal broker
      const spreadProp = SPREAD_CONSTANTS[propCalcolatore]?.eurusd || 0;
      const spreadBroker = SPREAD_CONSTANTS.broker.eurusd;
      
      // Converti spread da pips a prezzo (dividi per 10000 per EURUSD con 5 decimali)
      const spreadCombinato = ((spreadProp + spreadBroker) / 20) / 10000;
      
      // Se BUY: aggiungi spread, se SELL: sottrai spread
      const stopLossBroker = direzioneCalc === 'BUY'
        ? takeProfitProp + spreadCombinato
        : takeProfitProp - spreadCombinato;
      
      setStopLossBrokerCalc(stopLossBroker);
    } else {
      setTakeProfitPropCalc(0);
      setStopLossBrokerCalc(0);
    }
    
    if (perditaDesiderata && lottiProp > 0 && prezzoIngressoPropCalc) {
      const perdita = Number(perditaDesiderata);
      const prezzoIngresso = Number(prezzoIngressoPropCalc);
      const deltaPerdita = (perdita / 100000) / lottiProp;
      
      // Se BUY: aggiungi, se SELL: sottrai
      const stopLossProp = direzioneCalc === 'BUY' 
        ? prezzoIngresso + deltaPerdita 
        : prezzoIngresso - deltaPerdita;
      
      setStopLossPropCalc(stopLossProp);
      
      // Calcola Take Profit Broker usando Stop Loss Prop e spread
      // Recupera spread EURUSD dalla prop selezionata e dal broker
      const spreadProp = SPREAD_CONSTANTS[propCalcolatore]?.eurusd || 0;
      const spreadBroker = SPREAD_CONSTANTS.broker.eurusd;
      
      // Converti spread da pips a prezzo (dividi per 10000 per EURUSD con 5 decimali)
      const spreadCombinato = ((spreadProp + spreadBroker) / 20) / 10000;
      
      // Se BUY: aggiungi spread, se SELL: sottrai spread
      const takeProfitBroker = direzioneCalc === 'BUY'
        ? stopLossProp + spreadCombinato
        : stopLossProp - spreadCombinato;
      
      setTakeProfitBrokerCalc(takeProfitBroker);
    } else {
      setStopLossPropCalc(0);
      setTakeProfitBrokerCalc(0);
    }
    
  }, [capitaleCalc, propCalcolatore, livelloUtente, livelloVariante, profittoDesiderato, perditaDesiderata, prezzoIngressoPropCalc, direzioneCalc, prezzoEurusdCalc, fundingTradersPercentage]);

  // Calcoli per Fase Real - Stop Loss Prop 1 e 2
  useEffect(() => {
    if (currentSheet !== 'Fase Real' || !prop1 || !prop2 || !capitale1 || !capitale2) return;

    const cap1 = Number(capitale1);
    const cap2 = Number(capitale2);
    
    // Moltiplicatori per livelli: [x1, x2, x5, x10, x20]
    const moltiplicatoriLivello = [1, 2, 5, 10, 20];
    const moltiplicatore = moltiplicatoriLivello[livelloUtente - 1];
    
    // Ottieni i valori dalle costanti (indice = livello - 1)
    // Per dragon, usa fase2 come default nella Fase Real
    const getSogliaMin = (prop) => {
      const sogliaData = SOGLIA_MIN[prop];
      if (!sogliaData) return 0;
      if (prop === 'dragon' && sogliaData.fase1 && sogliaData.fase2) {
        return sogliaData.fase2[livelloUtente - 1];
      }
      return sogliaData[livelloUtente - 1] || 0;
    };
    
    const sogliaMin1 = getSogliaMin(prop1);
    const sogliaMin2 = getSogliaMin(prop2);
    let perditaMax1 = PERDITA_MAX[prop1]?.[livelloUtente - 1] || 0;
    let perditaMax2 = PERDITA_MAX[prop2]?.[livelloUtente - 1] || 0;
    const pesoProp1 = PROP_WEIGHTS[prop1] || 1;
    const pesoProp2 = PROP_WEIGHTS[prop2] || 1;
    // Calcola capitali base specifici per ogni prop
    const getCapitaleBase = (propKey) => {
      if (propKey === 'the5ers') {
        // The5ers ha capitali specifici: [5000, 10000, 25000, 50000, 100000]
        return [5000, 10000, 25000, 50000, 100000][livelloUtente - 1];
      } else if (propKey === 'fintokei') {
        // Fintokei ha capitali specifici: [5000, 10000, 20000, 50000, 100000]
        return [5000, 10000, 20000, 50000, 100000][livelloUtente - 1];
      } else {
        // Altri provider: getCapitalTiers(currentSheet)
        return getCapitalTiers(currentSheet)[livelloUtente - 1];
      }
    };
    
    const capitaleBaseProp1 = getCapitaleBase(prop1);
    const capitaleBaseProp2 = getCapitaleBase(prop2);

    // Calcola Stop Loss Prop 1 - NUOVA LOGICA SEMPLIFICATA
    let sl1 = 0;
    const diff1 = cap1 - sogliaMin1;
    const diff2 = cap2 - sogliaMin2;
    
    // LOGICA PER SL1
    if (prop1 === 'masterfunders' || prop1 === 'fundingpips' || prop1 === 'fundednext' || prop1 === 'onefunded' || prop1 === 'fintokei' || prop1 === 'fundingtraders' || prop1 === 'alphacapital') {
      // FundedNext usa sempre 120
      // FundingPips usa 120 per livelli 1-3, 80 per livelli 4-5
      // FundingTraders per utente "3": baseValue = 40
      // Altre prop usano sempre 80
      const baseValue = prop1 === 'fundednext' ? 120 : 
                        ((prop1 === 'fundingpips' || prop1 === 'alphacapital') && livelloUtente <= 3) ? 120 :
                        (prop1 === 'fundingtraders' && username === '3') ? 40 : 80;
      // sl1 = min(baseValue × moltiplicatore × pesoProp1, diff1)
      sl1 = Math.min(baseValue * moltiplicatore * pesoProp1, diff1);
    }
    else {
      // Se non è stata selezionata nessuna delle 2 prop delle condizioni sopra
      if (diff1 <= perditaMax1) {
        sl1 = diff1;
      }
      else if (diff2 <= perditaMax2) {
        sl1 = diff2 * (pesoProp1 / pesoProp2);
      }
      else if (cap1 > cap2) {
        // Calcolo sl2base per questa condizione
        // A questo punto diff2 > perditaMax2, quindi usiamo sempre la formula 0.40
        const sl2Base = (capitaleBaseProp2 - sogliaMin2) * 0.40;
        sl1 = sl2Base * (pesoProp1 / pesoProp2);
      }
      else {
        // default
        sl1 = (capitaleBaseProp1 - sogliaMin1) * 0.40;
      }
    }

    // Calcola Stop Loss Prop 2 - NUOVA LOGICA SEMPLIFICATA
    let sl2 = 0;
    // diff1 e diff2 già dichiarati sopra
    
    // LOGICA PER SL2
    if (prop2 === 'masterfunders' || prop2 === 'fundingpips' || prop2 === 'fundednext' || prop2 === 'onefunded' || prop2 === 'fintokei' || prop2 === 'fundingtraders' || prop2 === 'alphacapital') {
      // FundedNext usa sempre 120
      // FundingPips usa 120 per livelli 1-3, 80 per livelli 4-5
      // FundingTraders per utente "3": baseValue = 40
      // Altre prop usano sempre 80
      const baseValue = prop2 === 'fundednext' ? 120 : 
                        ((prop2 === 'fundingpips' || prop2 === 'alphacapital') && livelloUtente <= 3) ? 120 :
                        (prop2 === 'fundingtraders' && username === '3') ? 40 : 80;
      // sl2 = min(baseValue × moltiplicatore × pesoProp2, diff2)
      sl2 = Math.min(baseValue * moltiplicatore * pesoProp2, diff2);
    }
    else {
      // Se non è stata selezionata nessuna delle 2 prop delle condizioni sopra
      if (diff2 <= perditaMax2) {
        sl2 = diff2;
      }
      else if (diff1 <= perditaMax1) {
        sl2 = diff1 * (pesoProp2 / pesoProp1);
      }
      else if (cap1 <= cap2) {
        // Calcolo sl1base per questa condizione
        // A questo punto diff1 > perditaMax1, quindi usiamo sempre la formula 0.40
        const sl1Base = (capitaleBaseProp1 - sogliaMin1) * 0.40;
        sl2 = sl1Base * (pesoProp2 / pesoProp1);
      }
      else {
        // default
        sl2 = (capitaleBaseProp2 - sogliaMin2) * 0.40;
      }
    }

    // REGOLA SPECIALE PER ONEFUNDED - Stop loss prop opposta = 140 × moltiplicatore
    // Solo se la prop opposta NON ha già una restrizione
    if (prop1 === 'onefunded' || prop2 === 'onefunded') {
      const propsConRestrizioni = ['masterfunders', 'fundingpips', 'fundednext', 'onefunded', 'fintokei', 'fundingtraders', 'alphacapital'];
      
      if (prop1 === 'onefunded') {
        // OneFunded è prop1, controlla se prop2 NON ha restrizioni
        if (!propsConRestrizioni.includes(prop2)) {
          // Applica regola 140 × moltiplicatore per sl2
          sl2 = 140 * moltiplicatore * pesoProp2;
        }
      } else {
        // OneFunded è prop2, controlla se prop1 NON ha restrizioni
        if (!propsConRestrizioni.includes(prop1)) {
          // Applica regola 140 × moltiplicatore per sl1
          sl1 = 140 * moltiplicatore * pesoProp1;
        }
      }
    }

    // Regola speciale: per Angelo e FPia con Fintokei in Fase Real, SL fisso = $180
    if ((username === 'Angelo' || username === '3' || username === 'FPia') && prop1 === 'fintokei') sl1 = 180;
    if ((username === 'Angelo' || username === '3' || username === 'FPia') && prop2 === 'fintokei') sl2 = 180;

    // ======== INIZIO DIMEZZA RISCHIO - MODIFICA 3 ========
    // Applica dimezzamento rischio se attivo
    if (dimezzaRischio) {
      sl1 = sl1 / 2;
      sl2 = sl2 / 2;
    }
    // ======== FINE DIMEZZA RISCHIO - MODIFICA 3 ========

    setStopLossProp1Dollari(Math.round(sl1));
    setStopLossProp2Dollari(Math.round(sl2));

    // Calcola Take Profit usando le formule fornite
    const tp1 = sl2 * (pesoProp1 / pesoProp2);
    const tp2 = sl1 * (pesoProp2 / pesoProp1);
    
    setTakeProfitProp1Dollari(Math.round(tp1));
    setTakeProfitProp2Dollari(Math.round(tp2));

    // Calcola Lotti Prop 1 e 2 usando il valore assoluto più grande tra SL e TP
    const maxValue1 = Math.max(Math.abs(Math.round(sl1)), Math.abs(Math.round(tp1)));
    const maxValue2 = Math.max(Math.abs(Math.round(sl2)), Math.abs(Math.round(tp2)));
    
    // Divisore base per la fase Real
    // Regola speciale: per utente '3' con FundingTraders, aumenta del 50%
    const divisoreBase = (username === '3' && (prop1 === 'fundingtraders' || prop2 === 'fundingtraders')) ? 67.5 : 30;
    
    // Calcola Lotti Prop 1 con la nuova formula
    const calc_lotti_1 = maxValue1 / divisoreBase;
    const divisore1 = pesoProp1 * 5;
    const calc_lotti_2_prop1 = Math.round(calc_lotti_1 / divisore1) * divisore1;
    const lottiProp1 = calc_lotti_2_prop1 / 100;
    
    // Calcola Lotti Prop 2 con la nuova formula
    const calc_lotti_1_prop2 = maxValue2 / divisoreBase;
    const divisore2 = pesoProp2 * 5;
    const calc_lotti_2_prop2 = Math.round(calc_lotti_1_prop2 / divisore2) * divisore2;
    const lottiProp2 = calc_lotti_2_prop2 / 100;
    
    // ======== INIZIO DIMEZZA RISCHIO - MODIFICA 4 ========
    // Raddoppia i lotti quando il rischio è dimezzato (per mantenere i lotti costanti)
    let finalLottiProp1 = lottiProp1;
    let finalLottiProp2 = lottiProp2;
    if (dimezzaRischio) {
      finalLottiProp1 = lottiProp1 * 2;
      finalLottiProp2 = lottiProp2 * 2;
    }
    // ======== FINE DIMEZZA RISCHIO - MODIFICA 4 ========
    
    // ======== INIZIO TETTO LOTTI FUNDED NEXT ========
    // Se tra le due prop c'è FundedNext, i lotti di entrambe non superano il tetto del livello
    // (0.25 al livello 3, proporzionale agli altri livelli: x1, x2, x5, x10, x20)
    // Il tetto è lo stesso con e senza Dimezza Rischio (si applica ai lotti finali)
    if (prop1 === 'fundednext' || prop2 === 'fundednext') {
      const tettoLotti = [0.05, 0.1, 0.25, 0.5, 1][livelloUtente - 1];
      finalLottiProp1 = Math.min(finalLottiProp1, tettoLotti);
      finalLottiProp2 = Math.min(finalLottiProp2, tettoLotti);
    }
    // ======== FINE TETTO LOTTI FUNDED NEXT ========
    
    // Salva i risultati negli stati
    setLottiProp1Dollari(Math.round(finalLottiProp1 * 100) / 100);
    setLottiProp2Dollari(Math.round(finalLottiProp2 * 100) / 100);

    // Calcola Stop Loss e Take Profit in termini di prezzo (solo se prezzo ingresso è inserito)
    if (prezzoIngressoReal && prezzoIngressoReal !== '') {
      const prezzoIngresso = Number(prezzoIngressoReal);
      const moltiplicatore = 100; // Moltiplicatore per l'oro
      
      // Determina qual è la prop principale
      let propPrincipaleE1 = false; // true se prop1 è principale, false se prop2 è principale
      
      if (prop1 === 'masterfunders' || prop2 === 'masterfunders') {
        propPrincipaleE1 = prop1 === 'masterfunders';
      } else {
        const cap1 = Number(capitale1) || 0;
        const cap2 = Number(capitale2) || 0;
        if (cap1 <= cap2) {
          propPrincipaleE1 = true;
        } else if (cap2 < cap1) {
          propPrincipaleE1 = false;
        } else {
          propPrincipaleE1 = true; // Se uguali, prop1
        }
      }
      
      // Calcola prezzi per la prop principale con formule normali
      let stopLossPrincipale, takeProfitPrincipale;
      
      if (propPrincipaleE1) {
        // Prop 1 è principale
        if (lottiProp1Dollari > 0) {
          if (direzioneReal === 'BUY') {
            stopLossPrincipale = prezzoIngresso - Math.abs(Math.round(sl1)) / (lottiProp1Dollari * moltiplicatore);
            takeProfitPrincipale = prezzoIngresso + Math.abs(Math.round(tp1)) / (lottiProp1Dollari * moltiplicatore);
          } else { // SELL
            stopLossPrincipale = prezzoIngresso + Math.abs(Math.round(sl1)) / (lottiProp1Dollari * moltiplicatore);
            takeProfitPrincipale = prezzoIngresso - Math.abs(Math.round(tp1)) / (lottiProp1Dollari * moltiplicatore);
          }
          setStopLossPrezzoProp1(Math.round(stopLossPrincipale * 100) / 100);
          setTakeProfitPrezzoProp1(Math.round(takeProfitPrincipale * 100) / 100);
        } else {
          setStopLossPrezzoProp1(0);
          setTakeProfitPrezzoProp1(0);
          stopLossPrincipale = 0;
          takeProfitPrincipale = 0;
        }
        
        // Prop 2 è secondaria - calcola basandosi sui prezzi della prop principale
        if (stopLossPrincipale && takeProfitPrincipale) {
          let stopLossSecondaria, takeProfitSecondaria;
          
          // Calcola offset basato sugli spread oro delle due prop
          const spreadOro1 = SPREAD_CONSTANTS[prop1]?.oro || 0;
          const spreadOro2 = SPREAD_CONSTANTS[prop2]?.oro || 0;
          const offset = (spreadOro1 + spreadOro2) / 200;
          
          if (direzioneReal === 'BUY') {
            stopLossSecondaria = takeProfitPrincipale + offset;
            takeProfitSecondaria = stopLossPrincipale + offset;
          } else { // SELL
            stopLossSecondaria = takeProfitPrincipale - offset;
            takeProfitSecondaria = stopLossPrincipale - offset;
          }
          
          setStopLossPrezzoProp2(Math.round(stopLossSecondaria * 100) / 100);
          setTakeProfitPrezzoProp2(Math.round(takeProfitSecondaria * 100) / 100);
        } else {
          setStopLossPrezzoProp2(0);
          setTakeProfitPrezzoProp2(0);
        }
        
      } else {
        // Prop 2 è principale
        if (lottiProp2Dollari > 0) {
          if (direzioneReal === 'BUY') {
            stopLossPrincipale = prezzoIngresso - Math.abs(Math.round(sl2)) / (lottiProp2Dollari * moltiplicatore);
            takeProfitPrincipale = prezzoIngresso + Math.abs(Math.round(tp2)) / (lottiProp2Dollari * moltiplicatore);
          } else { // SELL
            stopLossPrincipale = prezzoIngresso + Math.abs(Math.round(sl2)) / (lottiProp2Dollari * moltiplicatore);
            takeProfitPrincipale = prezzoIngresso - Math.abs(Math.round(tp2)) / (lottiProp2Dollari * moltiplicatore);
          }
          setStopLossPrezzoProp2(Math.round(stopLossPrincipale * 100) / 100);
          setTakeProfitPrezzoProp2(Math.round(takeProfitPrincipale * 100) / 100);
        } else {
          setStopLossPrezzoProp2(0);
          setTakeProfitPrezzoProp2(0);
          stopLossPrincipale = 0;
          takeProfitPrincipale = 0;
        }
        
        // Prop 1 è secondaria - calcola basandosi sui prezzi della prop principale
        if (stopLossPrincipale && takeProfitPrincipale) {
          let stopLossSecondaria, takeProfitSecondaria;
          
          // Calcola offset basato sugli spread oro delle due prop
          const spreadOro1 = SPREAD_CONSTANTS[prop1]?.oro || 0;
          const spreadOro2 = SPREAD_CONSTANTS[prop2]?.oro || 0;
          const offset = (spreadOro1 + spreadOro2) / 200;
          
          if (direzioneReal === 'BUY') {
            stopLossSecondaria = takeProfitPrincipale + offset;
            takeProfitSecondaria = stopLossPrincipale + offset;
          } else { // SELL
            stopLossSecondaria = takeProfitPrincipale - offset;
            takeProfitSecondaria = stopLossPrincipale - offset;
          }
          
          setStopLossPrezzoProp1(Math.round(stopLossSecondaria * 100) / 100);
          setTakeProfitPrezzoProp1(Math.round(takeProfitSecondaria * 100) / 100);
        } else {
          setStopLossPrezzoProp1(0);
          setTakeProfitPrezzoProp1(0);
        }
      }
      
    } else {
      // Reset prezzi se non c'è prezzo di ingresso
      setStopLossPrezzoProp1(0);
      setTakeProfitPrezzoProp1(0);
      setStopLossPrezzoProp2(0);
      setTakeProfitPrezzoProp2(0);
    }

  }, [prop1, prop2, capitale1, capitale2, livelloUtente, currentSheet, prezzoIngressoReal, direzioneReal, dimezzaRischio]); // DIMEZZA RISCHIO: aggiunta dipendenza

  // Handlers
  // Errori (es. password sbagliata): riquadro rosso in alto per 3 secondi.
  // Avvisi (es. richiesta in attesa, accesso in pausa): restano sotto il pulsante.
  const mostraAvvisoLogin = (motivo) => {
    const avviso = MESSAGGI_ACCESSO[motivo] || MESSAGGI_ACCESSO.servizio;
    setAvvisoLogin(avviso);
    if (avviso.tipo === 'errore') {
      setShowLoginError(true);
      setTimeout(() => setShowLoginError(false), 3000);
    }
  };

  // Login: username e password li controlla il server (/api/login)
  const handleLogin = async () => {
    if (loginInCorso) return;
    setLoginInCorso(true);
    setAvvisoLogin(null);
    try {
      const risposta = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, impronta: improntaDispositivo() })
      });
      const esito = await risposta.json().catch(() => ({}));
      if (!risposta.ok || !esito.ok || !esito.utente) {
        mostraAvvisoLogin(esito.motivo);
        return;
      }
      const utente = esito.utente;
      // Sessione del pannello admin (solo per l'admin)
      if (esito.token && utente.username === ADMIN) {
        try { window.localStorage.setItem('tokenAdmin', esito.token); } catch (errore) { /* memoria non disponibile */ }
      }
      // Sessione del cliente: serve ai controlli sui dispositivi mentre il calcolatore è aperto
      tokenSessioneRef.current = utente.username === ADMIN ? null : esito.token || null;
      ultimoControlloRef.current = Date.now();
      setUsername(utente.username); // scritto come nel sistema (es. "Angelo" anche se digitato "angelo")
      setAccount({
        stato: utente.stato || 'attivo',
        pagatoFinoAl: utente.pagatoFinoAl ?? null,
        giorniRimasti: utente.giorniRimasti ?? null,
        giorniCongelati: utente.giorniCongelati ?? null
      });
      setSottolivello3Assegnato(utente.sottolivello3 ?? 3);
      setIsLoggedIn(true);
      setShowWelcome(true); // Mostra pagina intermedia
      setShowLoginError(false);
      const permissions = Array.isArray(utente.livelli) ? utente.livelli : [];
      setUserPermissions(permissions);
      // Imposta automaticamente il livello più alto disponibile
      if (permissions.length > 0) {
        const maxLevel = Math.max(...permissions);
        // Se il livello più alto è il 3, parte dal sotto livello assegnato all'utente
        const sottolivello3 = utente.username === ADMIN ? 3 : (utente.sottolivello3 ?? 3);
        selezionaLivello(maxLevel === 3 ? sottolivello3 : maxLevel);
      }
    } catch (errore) {
      setAvvisoLogin({ tipo: 'errore', testo: 'Connessione non riuscita, riprova.' });
      setShowLoginError(true);
      setTimeout(() => setShowLoginError(false), 3000);
    } finally {
      setLoginInCorso(false);
    }
  };

  // Chiude il calcolatore su questo dispositivo e torna al login spiegando il motivo
  const chiudiSessione = (motivo) => {
    tokenSessioneRef.current = null;
    setIsLoggedIn(false);
    setShowWelcome(false);
    setPassword('');
    setShowLoginError(false);
    setMostraAggiornamento(false);
    setAvvisoLogin(MESSAGGI_ACCESSO[motivo] || MESSAGGI_ACCESSO.sessione_scaduta);
  };

  // Mentre il calcolatore è aperto controlla che questo dispositivo possa continuare
  // (account aperto su un altro dispositivo, dispositivo scollegato dal pannello, accesso in pausa).
  // Il controllo parte solo quando il sito si usa: quando si torna sulla pagina (al massimo ogni 5 minuti)
  // e mentre si tocca o si scrive (al massimo ogni 15 minuti). Così il database gratuito resta acceso poco.
  useEffect(() => {
    if (!isLoggedIn) return undefined;
    let attivo = true;
    let inCorso = false;
    const controlla = async (attesaMinima) => {
      const token = tokenSessioneRef.current;
      if (!token || inCorso || document.hidden) return;
      if (Date.now() - ultimoControlloRef.current < attesaMinima) return;
      inCorso = true;
      ultimoControlloRef.current = Date.now();
      try {
        const risposta = await fetch('/api/sessione', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token })
        });
        const esito = await risposta.json().catch(() => ({}));
        if (attivo && esito && esito.ok === false && USCITE_SESSIONE.includes(esito.motivo) && tokenSessioneRef.current === token) {
          chiudiSessione(esito.motivo);
        }
      } catch (errore) {
        // Senza connessione non si fa nulla: si riprova più tardi
      } finally {
        inCorso = false;
      }
    };
    const alRitorno = () => { if (!document.hidden) controlla(5 * 60 * 1000); };
    const allUso = () => controlla(15 * 60 * 1000);
    document.addEventListener('visibilitychange', alRitorno);
    window.addEventListener('focus', alRitorno);
    window.addEventListener('pointerdown', allUso, { passive: true });
    window.addEventListener('keydown', allUso);
    return () => {
      attivo = false;
      document.removeEventListener('visibilitychange', alRitorno);
      window.removeEventListener('focus', alRitorno);
      window.removeEventListener('pointerdown', allUso);
      window.removeEventListener('keydown', allUso);
    };
  }, [isLoggedIn]);

  const handleReset = () => {
    const capitali = currentSheet === 'The5ers' 
      ? [5000, 10000, 25000, 50000, 100000]
      : getCapitalTiers(currentSheet);
    const capitale = currentSheet === '5ers Real' ? REAL_5ERS.capBase : capitali[livelloUtente - 1];
    setCapitaleFungina(capitale);
    setCapitaleSuProp(capitale);
    setFase(1);
    setOperazione(1);
    setProfittoOggi(0);
    setPrezzoApprox(prezzoOroLive ?? 5000);
    caricaPrezzoOro(); // Aggiorna il prezzo dell'oro ogni volta che si apre o resetta un foglio
    setPrezzoIngresso('');
    setTipoOperazione('BUY');
    setHasTakeProfit(false);
    setFundingTradersPair('XAUUSD'); // Reset della coppia per FundingTraders
    setFundingTradersPercentage('50'); // Reset della percentuale per FundingTraders
  };

  const getSheetTitle = () => {
    const livelli = ['$500', '$1000', '$2500', '$5000', '$10000'];
    return `${currentSheet} Calculator ${varianteCorrente ? varianteCorrente.nome : livelli[livelloUtente - 1]}`;
  };

  // Login screen
  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-600 to-indigo-800 flex flex-col items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-8 py-6 rounded-t-xl">
            <h2 className="text-2xl font-bold text-white text-center">Lot Size Calculator</h2>
          </div>
          <div className="p-8 space-y-6">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500"
              placeholder="Username"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-blue-500"
              placeholder="Password"
              onKeyPress={(e) => e.key === 'Enter' && handleLogin()}
            />
            <button
              onClick={handleLogin}
              disabled={loginInCorso}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-3 rounded-lg font-medium hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
            >
              {loginInCorso ? 'Accesso…' : 'Accedi'}
            </button>
            {avvisoLogin && avvisoLogin.tipo === 'info' && (
              <div className="bg-indigo-50 border border-indigo-200 text-indigo-700 text-sm rounded-lg px-4 py-3 text-center">
                {avvisoLogin.testo}
              </div>
            )}
            <div className="text-sm text-center text-gray-600 space-y-2">
              <p>
                <a href="/recupero" className="font-semibold text-blue-600 hover:text-blue-800">Password dimenticata?</a>
              </p>
              <p>
                Non hai un account?{' '}
                <a href="/registrazione" className="font-semibold text-blue-600 hover:text-blue-800">Registrati</a>
              </p>
            </div>
          </div>
        </div>
        
        {/* Footer Disclaimer */}
        <div className="mt-4 w-full max-w-md px-4">
          <p className="text-white/60 text-[9px] leading-tight text-center">
            This tool is a mathematical calculation utility. It does not provide financial, investment, trading, or risk management advice. All results are generated solely from user-defined inputs. The developer assumes no liability for any financial losses resulting from the use of this tool.
          </p>
          <p className="mt-2 text-white/70 text-[11px] text-center">
            P.IVA {TITOLARE.partitaIva} · <a href="/termini" className="underline hover:text-white">Termini</a> ·{' '}
            <a href="/privacy" className="underline hover:text-white">Privacy</a>
          </p>
        </div>
        
        {showLoginError && (
          <div className="fixed top-4 right-4 bg-red-500 text-white px-6 py-4 rounded-lg shadow-lg z-50">
            {avvisoLogin && avvisoLogin.tipo === 'errore' ? avvisoLogin.testo : 'Username o password errati'}
          </div>
        )}
      </div>
    );
  }

  // Pagina intermedia di benvenuto
  if (showWelcome) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 flex flex-col items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl">
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-4 sm:px-8 py-4 sm:py-6 rounded-t-xl">
            <div className="flex items-center justify-between">
              <div className="flex-1"></div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white text-center flex-1">Benvenuto!</h2>
              <div className="flex-1 flex justify-end">
                {/* Pulsante Calcolatore: visibile solo all'admin */}
                {username === ADMIN && (
                  <button
                    onClick={() => setShowCalcolatorePopup(true)}
                    className="bg-white/20 hover:bg-white/30 transition-all duration-200 rounded-lg p-2 sm:p-3 backdrop-blur-sm"
                    title="Apri Calcolatore"
                  >
                    <div className="grid grid-cols-2 gap-0.5 text-white font-bold text-base sm:text-lg">
                      <span>+</span>
                      <span>−</span>
                      <span>×</span>
                      <span>÷</span>
                    </div>
                  </button>
                )}
              </div>
            </div>
          </div>
          
          <div className="p-2 sm:p-8">
            {/* Pannello admin (si apre in una nuova scheda): visibile solo all'admin */}
            {username === ADMIN && (
              <a
                href="/admin"
                target="_blank"
                rel="noopener"
                className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 rounded-lg px-4 py-3 transition-colors"
              >
                <span className="text-sm sm:text-base font-semibold">🛠️ Pannello admin</span>
                <span className="text-xs sm:text-sm">richieste, livelli, stati e scadenze →</span>
              </a>
            )}
            {mostraAggiornamento && (
              <div className="mb-4 flex items-center justify-between gap-3 bg-green-50 border border-green-200 text-green-800 rounded-lg px-4 py-3">
                <span className="text-sm sm:text-base font-semibold">✨ Versione aggiornata</span>
                <button
                  onClick={() => setMostraAggiornamento(false)}
                  className="text-xs sm:text-sm font-semibold text-green-700 hover:text-green-900 px-2 py-1 rounded hover:bg-green-100"
                >
                  OK
                </button>
              </div>
            )}
            {/* Abbonamento: avviso gentile qualche giorno prima della scadenza e dopo (il sito resta attivo) */}
            {!inUscita && account.pagatoFinoAl && account.giorniRimasti !== null && account.giorniRimasti <= 5 && (
              <div className={`mb-4 rounded-lg px-4 py-3 text-sm sm:text-base text-center border ${
                account.giorniRimasti < 0 ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-blue-50 border-blue-200 text-blue-800'
              }`}>
                {account.giorniRimasti < 0
                  ? <>📅 Il tuo abbonamento è da rinnovare (scaduto il {formattaDataItaliana(account.pagatoFinoAl)}). Scrivici quando vuoi: intanto puoi continuare a usare il sito.</>
                  : account.giorniRimasti === 0
                    ? <>📅 Il tuo abbonamento scade oggi. Scrivici quando vuoi per rinnovarlo.</>
                    : <>📅 Il tuo abbonamento è attivo fino al {formattaDataItaliana(account.pagatoFinoAl)}. Scrivici quando vuoi per rinnovarlo.</>}
              </div>
            )}
            <div className="bg-gray-50 rounded-lg p-2 sm:p-8 mb-4 sm:mb-10">
              <h4 className="font-bold text-gray-800 mb-3 sm:mb-6 flex items-center justify-center text-base sm:text-lg">
                Seleziona il tuo livello:
              </h4>
              <div className="flex flex-wrap justify-center gap-4">
                {/* Livelli autorizzati + anteprima bloccata dei livelli superiori (cliccandoli: accesso negato).
                    In modalità uscita solo i livelli sbloccati, senza anteprime. */}
                {[1, 2, 3, 4, 5]
                  .filter(level => userPermissions.includes(level) || (!inUscita && userPermissions.length > 0 && level > Math.max(...userPermissions)))
                  .map(level => {
                  const levelNames = { 1: '$500', 2: '$1000', 3: '$2500', 4: '$5000', 5: '$10000' };
                  const levelCapitals = { 1: '5.000$', 2: '10.000$', 3: '25.000$', 4: '50.000$', 5: '100.000$' };
                  const autorizzato = userPermissions.includes(level);
                  // Livello 3: mostra il sotto livello scelto (o, se non si è sul 3, quello assegnato all'utente)
                  const idLivello = level === 3 && autorizzato
                    ? (livelloUtente === 3 ? livelloSelezionato : sottolivelli3Utente[0])
                    : level;
                  const nomeLivello = level === 3 && autorizzato ? nomeSottolivello3(idLivello) : levelNames[level];
                  return (
                    <button
                      key={level}
                      onClick={() => autorizzato
                        ? selezionaLivello(idLivello)
                        : setAccessoNegato({ livello: level, capitale: levelCapitals[level], quando: Date.now() })}
                      title={autorizzato ? undefined : 'Il tuo prossimo traguardo'}
                      className={`px-8 py-3 rounded-2xl font-semibold transition-all duration-200 flex flex-col items-center leading-tight ${
                        !autorizzato
                          ? 'bg-gray-100 text-gray-400 border-2 border-dashed border-gray-300 cursor-pointer hover:border-indigo-300 hover:text-indigo-400'
                          : livelloUtente === level
                            ? 'bg-blue-500 text-white shadow-xl transform scale-110'
                            : 'bg-blue-100 text-blue-800 hover:bg-blue-200 hover:shadow-lg'
                      }`}
                    >
                      <span className="text-base">{!autorizzato && '🔒 '}{nomeLivello}</span>
                      <span className="text-2xl sm:text-3xl font-bold mt-1">{levelCapitals[level]}</span>
                    </button>
                  );
                })}
              </div>
              {/* Sotto livelli del livello 3: compaiono solo a chi ne vede più di uno (l'admin) */}
              {livelloUtente === 3 && sottolivelli3Utente.length > 1 && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <span className="text-xs sm:text-sm text-gray-500">Sotto livelli del livello 3:</span>
                  {sottolivelli3Utente.map(id => (
                    <button
                      key={id}
                      onClick={() => selezionaLivello(id)}
                      className={`px-4 py-1.5 rounded-full text-sm font-semibold transition-all duration-200 ${
                        livelloSelezionato === id
                          ? 'bg-indigo-500 text-white shadow'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      }`}
                    >
                      {nomeSottolivello3(id)}
                    </button>
                  ))}
                </div>
              )}
              {accessoNegato && (
                <div className="mt-4 mx-auto max-w-md bg-indigo-50 border border-indigo-200 text-indigo-700 text-sm rounded-lg px-4 py-3 text-center">
                  🎯 Il livello da <span className="font-bold">{accessoNegato.capitale}</span> è il tuo prossimo traguardo!
                  <br />
                  Quando ti sentirai pronto a salire, scrivici e lo sbloccheremo insieme.
                </div>
              )}
            </div>

            {(() => {
              const fogliGriglia = ['FundedNext', /* 'OneFunded', 'MasterFunders', */ 'FundingPips', 'The5ers', /* 'Fintokei', (nascosto: regole ancora nel codice) */ 'Audacity Capital', 'FundingTraders', 'Alpha Capital']
                .filter(sheet => sheet !== 'Fintokei' || livelloUtente >= 3) // Nascondi Fintokei se livello < 3
                .filter(sheet => sheet !== 'FundingTraders' || (username === '3' && livelloUtente >= 3)) // FundingTraders visibile solo all'utente '3' (e dal livello 3)
                .filter(sheet => !fogliDisattivati.includes(sheet)) // Fogli disattivati dalla variante del livello 3 (es. Alpha con $2000)
                .filter(sheet => !inUscita || sheet.includes('Real')); // Modalità uscita: solo i fogli con "Real" nel nome
              if (fogliGriglia.length === 0) return null;
              return (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 mb-3 sm:mb-4">
              {fogliGriglia
                .map((sheet) => {
                const isMasterFundersDisabled = sheet === 'MasterFunders' && username !== 'GCos'; // Disponibile solo per GCos
                const isDisabled = isMasterFundersDisabled;
                
                return (
                  <button
                    key={sheet}
                    onClick={() => {
                      if (!isDisabled) {
                        setCurrentSheet(sheet);
                        setShowWelcome(false);
                        handleReset();
                      }
                    }}
                    disabled={isDisabled}
                    className={`bg-gradient-to-br from-white via-blue-50 to-blue-100 border-2 border-blue-200 rounded-2xl p-8 sm:p-6 shadow-lg shadow-blue-100/50 text-center group relative overflow-hidden backdrop-blur-sm min-h-[80px] sm:min-h-auto ${isDisabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                  >
                    {/* Bordo interno luminoso */}
                    <div className="absolute inset-1 rounded-xl border border-blue-50/60"></div>
                    
                    {/* Pattern decorativo sottile */}
                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50/20 to-transparent opacity-50"></div>
                    
                    <h4 className="font-bold text-blue-700 text-xs relative z-10 drop-shadow-sm">
                      {sheet}
                      {isMasterFundersDisabled && <span className="block text-[10px] mt-1 text-red-600">Disabilitato</span>}
                    </h4>
                  </button>
                );
              })}
            </div>
              );
            })()}

            {/* Fase Real - Casella separata a tutta larghezza */}
            <div className="w-full">
              <button
                onClick={() => {
                  setCurrentSheet('Fase Real');
                  setShowWelcome(false);
                  handleReset();
                }}
                className="w-full bg-gradient-to-br from-white via-blue-50 to-blue-100 border-2 border-blue-200 rounded-2xl p-8 sm:p-6 shadow-lg shadow-blue-100/50 text-center group relative overflow-hidden backdrop-blur-sm min-h-[80px] sm:min-h-auto"
              >
                {/* Bordo interno luminoso */}
                <div className="absolute inset-1 rounded-xl border border-blue-50/60"></div>
                
                {/* Pattern decorativo sottile */}
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50/20 to-transparent opacity-50"></div>
                
                <h4 className="font-bold text-blue-700 text-xs relative z-10 drop-shadow-sm">
                  Fase Real
                </h4>
              </button>
            </div>

            {/* ======== INIZIO 5ERS REAL (solo Angelo) ======== */}
            {username === 'Angelo' && (
              <div className="w-full mt-3 sm:mt-4">
                <button
                  onClick={() => {
                    setCurrentSheet('5ers Real');
                    setShowWelcome(false);
                    handleReset();
                  }}
                  className="w-full bg-gradient-to-br from-white via-blue-50 to-blue-100 border-2 border-blue-200 rounded-2xl p-8 sm:p-6 shadow-lg shadow-blue-100/50 text-center group relative overflow-hidden backdrop-blur-sm min-h-[80px] sm:min-h-auto"
                >
                  <div className="absolute inset-1 rounded-xl border border-blue-50/60"></div>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-blue-50/20 to-transparent opacity-50"></div>
                  <h4 className="font-bold text-blue-700 text-xs relative z-10 drop-shadow-sm">
                    5ers Real
                  </h4>
                </button>
              </div>
            )}
            {/* ======== FINE 5ERS REAL ======== */}
          </div>
        </div>
        
        {/* Footer Disclaimer */}
        <div className="mt-4 w-full max-w-4xl px-4">
          <p className="text-gray-500 text-[9px] leading-tight text-center">
            This tool is a mathematical calculation utility. It does not provide financial, investment, trading, or risk management advice. All results are generated solely from user-defined inputs. The developer assumes no liability for any financial losses resulting from the use of this tool.
          </p>
          <p className="mt-1 text-gray-500 text-[10px] text-center">
            P.IVA {TITOLARE.partitaIva} · <a href="/termini" className="underline hover:text-gray-700">Termini</a> ·{' '}
            <a href="/privacy" className="underline hover:text-gray-700">Privacy</a>
          </p>
        </div>
        
        {/* Popup Calcolatore */}
        {showCalcolatorePopup && (
          <div 
            className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-50"
            onClick={() => setShowCalcolatorePopup(false)}
          >
            <div 
              className="bg-white rounded-lg sm:rounded-xl shadow-2xl w-full max-w-2xl max-h-[95vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header Popup */}
              <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-2 sm:px-6 sm:py-4 rounded-t-lg sm:rounded-t-xl flex items-center justify-between sticky top-0 z-10">
                <h3 className="text-lg sm:text-2xl font-bold text-white">Calcolatore</h3>
                <div className="flex items-center gap-2 sm:gap-3">
                  {/* Dropdown Prop */}
                  <select
                    value={propCalcolatore}
                    onChange={(e) => setPropCalcolatore(e.target.value)}
                    className="px-2 py-1 sm:px-3 sm:py-1.5 border-0 rounded-lg bg-white/20 backdrop-blur-sm text-white text-xs sm:text-sm font-medium focus:ring-2 focus:ring-white/50 focus:outline-none"
                  >
                    <option value="fundednext" className="text-gray-900">Funded Next</option>
                    {/* <option value="onefunded" className="text-gray-900">One Funded</option> */}
                    <option value="fundingpips" className="text-gray-900">Funding Pips</option>
                    <option value="the5ers" className="text-gray-900">The5ers</option>
                    {/* <option value="fintokei" className="text-gray-900">Fintokei</option> */}
                    <option value="dragon" className="text-gray-900">Audacity Capital</option>
                  </select>
                  
                  {/* Pulsante Chiudi */}
                  <button
                    onClick={() => setShowCalcolatorePopup(false)}
                    className="text-white hover:bg-white/20 rounded-lg p-1.5 sm:p-2 transition-all duration-200"
                    title="Chiudi"
                  >
                    <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
              
              {/* Contenuto Popup */}
              <div className="p-3 sm:p-6">
                {/* Input Fields Grid 2x2 */}
                <div className="grid grid-cols-2 gap-2 sm:gap-4 mb-3 sm:mb-6">
                  {/* Prima riga: Capitale e Prezzo EURUSD */}
                  
                  {/* Campo Capitale */}
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                      Capitale ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={capitaleCalc}
                      onChange={(e) => setCapitaleCalc(e.target.value)}
                      className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                      placeholder="Capitale"
                    />
                  </div>

                  {/* Campo Prezzo EURUSD */}
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                      Prezzo EURUSD
                    </label>
                    <input
                      type="number"
                      step="0.00001"
                      value={prezzoEurusdCalc}
                      onChange={(e) => setPrezzoEurusdCalc(e.target.value)}
                      className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                      placeholder="1.10000"
                    />
                  </div>

                  {/* Seconda riga: Perdita e Profitto Desiderati */}

                  {/* Campo Perdita Desiderata */}
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                      Perdita ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={perditaDesiderata}
                      onChange={(e) => setPerditaDesiderata(e.target.value)}
                      className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                      placeholder="Perdita"
                    />
                  </div>

                  {/* Campo Profitto Desiderato */}
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                      Profitto ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={profittoDesiderato}
                      onChange={(e) => setProfittoDesiderato(e.target.value)}
                      className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                      placeholder="Profitto"
                    />
                  </div>
                </div>

                {/* Lotti Result Boxes 2x1 */}
                <div className="grid grid-cols-2 gap-2 sm:gap-3 mb-2 sm:mb-4">
                  <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-blue-500">
                    <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">LOTTI PROP</div>
                    <div className="text-base sm:text-xl font-bold text-blue-700">{lottiPropCalc}</div>
                  </div>
                  <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-indigo-500">
                    <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">LOTTI BROKER</div>
                    <div className="text-base sm:text-xl font-bold text-indigo-700">{lottiBrokerCalc}</div>
                  </div>
                </div>

                {/* Prezzo Ingresso e Direzione 2x1 */}
                <div className="grid grid-cols-2 gap-2 sm:gap-4 mb-2 sm:mb-4">
                  {/* Campo Prezzo Ingresso Prop */}
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                      Prezzo Ingresso
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={prezzoIngressoPropCalc}
                      onChange={(e) => setPrezzoIngressoPropCalc(e.target.value)}
                      className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                      placeholder="Prezzo"
                    />
                  </div>

                  {/* Campo Direzione */}
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                      Direzione
                    </label>
                    <select
                      value={direzioneCalc}
                      onChange={(e) => setDirezioneCalc(e.target.value)}
                      className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                    >
                      <option value="BUY">Buy</option>
                      <option value="SELL">Sell</option>
                    </select>
                  </div>
                </div>

                {/* Take Profit e Stop Loss Result Boxes 2x2 */}
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  {/* Riga 1: Take Profit */}
                  <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-green-500">
                    <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">TAKE PROFIT PROP</div>
                    <div className="text-sm sm:text-xl font-bold text-green-700">{takeProfitPropCalc.toFixed(5)}</div>
                  </div>
                  <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-green-400">
                    <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">TAKE PROFIT BROKER</div>
                    <div className="text-sm sm:text-xl font-bold text-green-600">{takeProfitBrokerCalc.toFixed(5)}</div>
                  </div>

                  {/* Riga 2: Stop Loss */}
                  <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-red-500">
                    <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">STOP LOSS PROP</div>
                    <div className="text-sm sm:text-xl font-bold text-red-700">{stopLossPropCalc.toFixed(5)}</div>
                  </div>
                  <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-red-400">
                    <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">STOP LOSS BROKER</div>
                    <div className="text-sm sm:text-xl font-bold text-red-600">{stopLossBrokerCalc.toFixed(5)}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {/* Popup Calcolatore */}
      {showCalcolatorePopup && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-2 sm:p-4 z-50"
          onClick={() => setShowCalcolatorePopup(false)}
        >
          <div 
            className="bg-white rounded-lg sm:rounded-xl shadow-2xl w-full max-w-2xl max-h-[95vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Popup */}
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-2 sm:px-6 sm:py-4 rounded-t-lg sm:rounded-t-xl flex items-center justify-between sticky top-0 z-10">
              <h3 className="text-lg sm:text-2xl font-bold text-white">Calcolatore</h3>
              <div className="flex items-center gap-2 sm:gap-3">
                {/* Dropdown Prop */}
                <select
                  value={propCalcolatore}
                  onChange={(e) => setPropCalcolatore(e.target.value)}
                  className="px-2 py-1 sm:px-3 sm:py-1.5 border-0 rounded-lg bg-white/20 backdrop-blur-sm text-white text-xs sm:text-sm font-medium focus:ring-2 focus:ring-white/50 focus:outline-none"
                >
                  <option value="fundednext" className="text-gray-900">Funded Next</option>
                  {/* <option value="onefunded" className="text-gray-900">One Funded</option> */}
                  <option value="fundingpips" className="text-gray-900">Funding Pips</option>
                  <option value="the5ers" className="text-gray-900">The5ers</option>
                  {/* <option value="fintokei" className="text-gray-900">Fintokei</option> */}
                  <option value="dragon" className="text-gray-900">Audacity Capital</option>
                </select>
                
                {/* Pulsante Chiudi */}
                <button
                  onClick={() => setShowCalcolatorePopup(false)}
                  className="text-white hover:bg-white/20 rounded-lg p-1.5 sm:p-2 transition-all duration-200"
                  title="Chiudi"
                >
                  <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            
            {/* Contenuto Popup */}
            <div className="p-3 sm:p-6">
              {/* Input Fields Grid 2x2 */}
              <div className="grid grid-cols-2 gap-2 sm:gap-4 mb-3 sm:mb-6">
                {/* Prima riga: Capitale e Prezzo EURUSD */}
                
                {/* Campo Capitale */}
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Capitale ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={capitaleCalc}
                    onChange={(e) => setCapitaleCalc(e.target.value)}
                    className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                    placeholder="Capitale"
                  />
                </div>

                {/* Campo Prezzo EURUSD */}
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Prezzo EURUSD
                  </label>
                  <input
                    type="number"
                    step="0.00001"
                    value={prezzoEurusdCalc}
                    onChange={(e) => setPrezzoEurusdCalc(e.target.value)}
                    className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                    placeholder="1.10000"
                  />
                </div>

                {/* Seconda riga: Perdita e Profitto Desiderati */}

                {/* Campo Perdita Desiderata */}
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Perdita ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={perditaDesiderata}
                    onChange={(e) => setPerditaDesiderata(e.target.value)}
                    className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                    placeholder="Perdita"
                  />
                </div>

                {/* Campo Profitto Desiderato */}
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Profitto ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={profittoDesiderato}
                    onChange={(e) => setProfittoDesiderato(e.target.value)}
                    className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                    placeholder="Profitto"
                  />
                </div>
              </div>

              {/* Lotti Result Boxes 2x1 */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3 mb-2 sm:mb-4">
                <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-blue-500">
                  <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">LOTTI PROP</div>
                  <div className="text-base sm:text-xl font-bold text-blue-700">{lottiPropCalc}</div>
                </div>
                <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-indigo-500">
                  <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">LOTTI BROKER</div>
                  <div className="text-base sm:text-xl font-bold text-indigo-700">{lottiBrokerCalc}</div>
                </div>
              </div>

              {/* Prezzo Ingresso e Direzione 2x1 */}
              <div className="grid grid-cols-2 gap-2 sm:gap-4 mb-2 sm:mb-4">
                {/* Campo Prezzo Ingresso Prop */}
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Prezzo Ingresso
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={prezzoIngressoPropCalc}
                    onChange={(e) => setPrezzoIngressoPropCalc(e.target.value)}
                    className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                    placeholder="Prezzo"
                  />
                </div>

                {/* Campo Direzione */}
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">
                    Direzione
                  </label>
                  <select
                    value={direzioneCalc}
                    onChange={(e) => setDirezioneCalc(e.target.value)}
                    className="w-full px-2 py-1.5 sm:px-3 sm:py-2 border-2 border-gray-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 transition-all text-sm sm:text-base font-medium"
                  >
                    <option value="BUY">Buy</option>
                    <option value="SELL">Sell</option>
                  </select>
                </div>
              </div>

              {/* Take Profit e Stop Loss Result Boxes 2x2 */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {/* Riga 1: Take Profit */}
                <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-green-500">
                  <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">TAKE PROFIT PROP</div>
                  <div className="text-sm sm:text-xl font-bold text-green-700">{takeProfitPropCalc.toFixed(5)}</div>
                </div>
                <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-green-400">
                  <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">TAKE PROFIT BROKER</div>
                  <div className="text-sm sm:text-xl font-bold text-green-600">{takeProfitBrokerCalc.toFixed(5)}</div>
                </div>

                {/* Riga 2: Stop Loss */}
                <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-red-500">
                  <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">STOP LOSS PROP</div>
                  <div className="text-sm sm:text-xl font-bold text-red-700">{stopLossPropCalc.toFixed(5)}</div>
                </div>
                <div className="bg-white rounded-lg p-2 sm:p-3 text-center border-l-4 border-red-400">
                  <div className="text-[10px] sm:text-xs text-gray-500 mb-0.5 sm:mb-1">STOP LOSS BROKER</div>
                  <div className="text-sm sm:text-xl font-bold text-red-600">{stopLossBrokerCalc.toFixed(5)}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 p-4">
      <div className="max-w-5xl mx-auto">
        <div className="bg-white rounded-lg shadow-lg overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-3 sm:px-6 py-3 sm:py-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => {
                    setShowWelcome(true);
                    handleReset();
                  }}
                  className="text-white hover:bg-white hover:bg-opacity-20 p-1.5 sm:p-2 rounded-lg transition-all duration-200 flex-shrink-0"
                  title="Torna alla selezione"
                >
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                  </svg>
                </button>
                <h1 className="text-lg sm:text-2xl font-bold text-white truncate">{getSheetTitle()}</h1>
                
                {/* Dropdown percentuale per FundingTraders */}
                {currentSheet === 'FundingTraders' && livelloUtente >= 3 && (
                  <select
                    value={fundingTradersPercentage}
                    onChange={(e) => setFundingTradersPercentage(e.target.value)}
                    className="px-2 sm:px-3 py-1 rounded-lg bg-white bg-opacity-20 backdrop-blur-sm text-white font-medium text-xs sm:text-sm border-0 focus:ring-2 focus:ring-white focus:ring-opacity-50"
                  >
                    {livelloUtente >= 4 && <option value="20" className="text-gray-900">20%</option>}
                    <option value="30" className="text-gray-900">30%</option>
                    <option value="40" className="text-gray-900">40%</option>
                    <option value="50" className="text-gray-900">50%</option>
                  </select>
                )}
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <select
                  value={livelloSelezionato}
                  onChange={(e) => selezionaLivello(Number(e.target.value))}
                  className="px-2 sm:px-3 py-1 rounded-lg bg-white text-blue-700 font-medium text-xs sm:text-sm border-0 focus:ring-2 focus:ring-blue-200"
                >
                  {userPermissions.includes(1) && <option value={1}>$500</option>}
                  {userPermissions.includes(2) && <option value={2}>$1000</option>}
                  {(() => {
                    // Livello 3 con i suoi sotto livelli (esclusi quelli che disattivano il foglio aperto)
                    const sotto = sottolivelli3Utente.filter(id => !VARIANTI_LIVELLO_3[id]?.fogliDisattivati.includes(currentSheet));
                    if (sotto.length === 0) return null;
                    if (sotto.length === 1) return <option value={sotto[0]}>{nomeSottolivello3(sotto[0])}</option>;
                    return (
                      <optgroup label="Livello 3 · 25.000$">
                        {sotto.map(id => <option key={id} value={id}>{nomeSottolivello3(id)}</option>)}
                      </optgroup>
                    );
                  })()}
                  {userPermissions.includes(4) && <option value={4}>$5000</option>}
                  {userPermissions.includes(5) && <option value={5}>$10000</option>}
                </select>
                {currentSheet !== 'Fase Real' && currentSheet !== '5ers Real' && (
                  <button 
                    onClick={() => {
                      if (currentSheet === 'FundedNext' || currentSheet === 'OneFunded' || currentSheet === 'MasterFunders' || currentSheet === 'FundingTraders' || currentSheet === 'FundingPips' || currentSheet === 'The5ers' || currentSheet === 'Fintokei' || currentSheet === 'Audacity Capital' || currentSheet === 'Alpha Capital') {
                        setShowInfoPopup(true);
                      }
                    }}
                    className={`px-3 sm:px-4 py-1 sm:py-2 rounded-lg font-medium transition-all duration-200 text-xs sm:text-base ${
                      (currentSheet === 'FundedNext' || currentSheet === 'OneFunded' || currentSheet === 'MasterFunders' || currentSheet === 'FundingTraders' || currentSheet === 'FundingPips' || currentSheet === 'The5ers' || currentSheet === 'Fintokei' || currentSheet === 'Audacity Capital' || currentSheet === 'Alpha Capital')
                        ? 'bg-white bg-opacity-20 hover:bg-opacity-30 text-white cursor-pointer' 
                        : 'bg-gray-400 bg-opacity-50 text-gray-200 cursor-not-allowed'
                    }`}
                  >
                    Info
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="p-6">
            {/* Paragrafo speciale per MasterFunders */}
            {currentSheet === 'MasterFunders' && (
              <div className="bg-gradient-to-r from-orange-50 to-amber-50 rounded-xl p-6 mb-6 border border-orange-200 shadow-sm">
                <div className="text-center">
                  <div className="text-4xl font-bold text-orange-700 mb-2">
                    {(operazione === 1 || capitaleSuProp >= getCapitalTiers(currentSheet)[livelloUtente - 1]) ? 'XAUUSD' : 'EURUSD'}
                  </div>
                  <div className="text-sm text-orange-600 font-medium">
                    {(operazione === 1 || capitaleSuProp >= getCapitalTiers(currentSheet)[livelloUtente - 1]) ? 'Gold Trading' : 'EUR/USD Trading'}
                  </div>
                </div>
              </div>
            )}

            {/* Paragrafo speciale per FundingTraders */}
            {currentSheet === 'FundingTraders' && (
              <div className="bg-gradient-to-r from-orange-50 to-amber-50 rounded-xl p-6 mb-6 border border-orange-200 shadow-sm">
                <div className="text-center">
                  <div className="text-4xl font-bold text-orange-700 mb-2">
                    {operazione === 2 ? 'EURUSD' : 'XAUUSD'}
                  </div>
                  <div className="text-sm text-orange-600 font-medium">
                    {operazione === 2 ? 'EUR/USD Trading' : 'Gold Trading'}
                  </div>
                </div>
              </div>
            )}

            {/* Main Calculator per FundedNext, OneFunded, FundingPips, FundingTraders, MasterFunders, Fintokei, The5ers e Dragon */}
            {(currentSheet === 'FundedNext' || currentSheet === 'OneFunded' || currentSheet === 'FundingPips' || currentSheet === 'FundingTraders' || currentSheet === 'MasterFunders' || currentSheet === 'Fintokei' || currentSheet === 'The5ers' || currentSheet === 'Audacity Capital' || currentSheet === 'Alpha Capital') ? (
              <>
                {/* Controlli */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Fase</label>
                    <select value={fase} onChange={(e) => {
                      setFase(Number(e.target.value));
                      // Reset completo dei valori quando cambia la fase
                      const capitali = currentSheet === 'The5ers' 
                        ? [5000, 10000, 25000, 50000, 100000]
                        : currentSheet === 'Fintokei'
                        ? [5000, 10000, 20000, 50000, 100000]
                        : getCapitalTiers(currentSheet);
                      const capitale = capitali[livelloUtente - 1];
                      setCapitaleSuProp(capitale);
                      setOperazione(1);
                      setProfittoOggi(0);
                      setTempProfitto(0);
                      setPrezzoIngresso(''); // Reset anche prezzo ingresso
                      setRisultatoSelezionato('');
                      setProfittoRisultato('');
                      setCapitalePropRisultato('');
                      setHasTakeProfit(false); // Reset take profit per The5ers
                    }} className="w-full px-2 py-1 text-sm border rounded">
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Operazione Giornaliera</label>
                    <select 
                      value={operazione} 
                      className="w-full px-2 py-1 text-sm border rounded"
                    >
                      <option value={1}>Prima</option>
                      <option value={2}>Seconda</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Cap. Prop $</label>
                    <input type="number" value={capitaleSuProp} onChange={(e) => setCapitaleSuProp(Number(e.target.value))} className="w-full px-2 py-1 text-sm border rounded" />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      {/* Etichetta: EURUSD quando la casella contiene l'EURUSD (circa 1.1), altrimenti XAUUSD */}
                      <label className="text-xs font-medium text-gray-600">{prezzoApprox > 100 ? 'Valore XAUUSD' : 'Valore EURUSD'}</label>
                      {prezzoApprox > 100 && (
                        <button
                          type="button"
                          onClick={async () => {
                            const prezzo = await caricaPrezzoOro();
                            if (prezzo !== null) setPrezzoApprox(prev => (prev > 100 ? prezzo : prev));
                          }}
                          className="text-[10px] text-blue-600 hover:underline whitespace-nowrap"
                          title="Aggiorna il prezzo XAU/USD in tempo reale"
                        >
                          ↻ {prezzoOroStato}
                        </button>
                      )}
                    </div>
                    <input type="number" step="0.1" value={prezzoApprox} onChange={(e) => setPrezzoApprox(Number(e.target.value))} className="w-full px-2 py-1 text-sm border rounded" />
                  </div>
                  {operazione === 2 && (
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Profitto $</label>
                      <input type="number" value={profittoOggi} className="w-full px-2 py-1 text-sm border rounded bg-green-50" readOnly />
                    </div>
                  )}
                </div>

                {/* Parametro aggiuntivo per The5ers, Fintokei, FundingPips, FundingTraders e Audacity Capital */}
                {(currentSheet === 'The5ers' || currentSheet === 'Fintokei' || currentSheet === 'FundingPips' || currentSheet === 'FundingTraders' || currentSheet === 'Audacity Capital' || currentSheet === 'Alpha Capital') && (
                  <div className="bg-blue-50 rounded-lg p-4 mb-6 border border-blue-200">
                    <div className="max-w-xs">
                      <label className="block text-sm font-semibold text-blue-800 mb-2">
                        {currentSheet === 'Audacity Capital' ? 'Primi 2 giorni completati?' :
                         (currentSheet === 'FundingPips' || currentSheet === 'Fintokei' || currentSheet === 'FundingTraders' || currentSheet === 'Alpha Capital') ? 'Primo giorno completato?' : 'Hai già preso 2 take profit?'}
                      </label>
                      <select 
                        value={hasTakeProfit ? 'Si' : 'No'} 
                        onChange={(e) => {
                          const newValue = e.target.value === 'Si';
                          setHasTakeProfit(newValue);
                          // Se cambia da "Si" a "No", forza operazione a "Prima"
                          if (!newValue && operazione === 2) {
                            setOperazione(1);
                            setProfittoOggi(0);
                          }
                        }} 
                        className="w-full px-3 py-2 text-sm border-2 border-blue-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 bg-white font-medium"
                      >
                        <option value="No">No</option>
                        <option value="Si">Si</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Lotti */}
                <div className="bg-gray-50 rounded-lg p-4 mb-6">
                  <h3 className="text-lg font-semibold mb-4">Parametri Lotti</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-blue-500">
                      <div className="text-xs text-gray-500 mb-1">LOTTI PROP</div>
                      <div className="text-2xl font-bold text-blue-700">{risultati.lottiProp}</div>
                    </div>
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-indigo-500">
                      <div className="text-xs text-gray-500 mb-1">LOTTI BROKER</div>
                      <div className="text-2xl font-bold text-indigo-700">{risultati.lottiAxi}</div>
                    </div>
                  </div>
                </div>

                {/* Parametri Operazioni */}
                <div className="bg-gradient-to-r from-slate-50 to-blue-50 rounded-xl p-4 mb-6 border border-slate-200 shadow-sm">
                  <div className="flex items-center mb-3">
                    <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-indigo-500 rounded-lg flex items-center justify-center mr-3 shadow-sm">
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                    </div>
                    <h3 className="text-lg font-bold text-slate-700">Parametri Operazione Prop</h3>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-white rounded-lg p-3 shadow-sm border border-slate-100 hover:shadow-md transition-shadow">
                      <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                        Prezzo Ingresso
                      </label>
                      <input 
                        type="number" 
                        step="0.1" 
                        value={prezzoIngresso || ''} 
                        onChange={(e) => setPrezzoIngresso(e.target.value === '' ? '' : Number(e.target.value))} 
                        className="w-full px-3 py-2 text-lg font-semibold border-2 border-slate-200 rounded-lg focus:border-blue-400 focus:ring-2 focus:ring-blue-100 transition-all" 
                      />
                    </div>
                    
                    <div className="bg-white rounded-lg p-3 shadow-sm border border-slate-100 hover:shadow-md transition-shadow">
                      <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                        Direzione
                      </label>
                      <select 
                        value={tipoOperazione} 
                        onChange={(e) => setTipoOperazione(e.target.value)} 
                        className="w-full px-3 py-2 text-lg font-semibold border-2 border-slate-200 rounded-lg focus:border-blue-400 focus:ring-2 focus:ring-blue-100 transition-all bg-white"
                      >
                        <option value="BUY">BUY</option>
                        <option value="SELL">SELL</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Take Profit & Stop Loss */}
                <div className="bg-gray-50 rounded-lg p-4 mb-6">
                  <h3 className="text-lg font-semibold mb-4">Take Profit & Stop Loss</h3>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-green-500">
                      <div className="text-xs text-gray-500 mb-1">TAKE PROFIT PROP</div>
                      <div className="text-lg font-bold text-green-600">{risultati.stopLossPrezzo}</div>
                      <div className="text-xs text-gray-500">{risultati.stopLossPips} $</div>
                    </div>
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-green-400">
                      <div className="text-xs text-gray-500 mb-1">TAKE PROFIT BROKER</div>
                      <div className="text-lg font-bold text-green-600">{risultati.stopLossAxiPrezzo}</div>
                      <div className="text-xs text-gray-500">{(risultati.takeProfitPips * risultati.l8_base_current - (risultati.lottiAxi * ((currentSheet === 'MasterFunders' && operazione === 2) ? 10 : 40))).toFixed(2)} $</div>
                    </div>
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-red-500">
                      <div className="text-xs text-gray-500 mb-1">STOP LOSS PROP</div>
                      <div className="text-lg font-bold text-red-600">{risultati.takeProfitPrezzo}</div>
                      <div className="text-xs text-gray-500">-{risultati.takeProfitPips} $</div>
                    </div>
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-red-400">
                      <div className="text-xs text-gray-500 mb-1">STOP LOSS BROKER</div>
                      <div className="text-lg font-bold text-red-600">{risultati.takeProfitAxiPrezzo}</div>
                      <div className="text-xs text-gray-500">-{(risultati.stopLossPips * risultati.l8_base_current + (risultati.lottiAxi * ((currentSheet === 'MasterFunders' && operazione === 2) ? 10 : 40))).toFixed(2)} $</div>
                    </div>
                  </div>
                </div>

                {/* Buttons */}
                <div className="flex justify-center gap-4">
                  <button onClick={() => {
                    setRisultatoSelezionato(''); // Reset per mostrare sempre il popup di selezione
                    setShowRisultatiPopup(true);
                  }} className="bg-green-500 text-white px-8 py-3 rounded-lg font-medium hover:bg-green-600">
                    Risultati
                  </button>
                  <button onClick={handleReset} className="bg-orange-500 text-white px-8 py-3 rounded-lg font-medium hover:bg-orange-600">
                    Reset
                  </button>
                </div>
              </>
            ) : currentSheet === 'Fase Real' ? (
              <>
                {/* Due riquadri con VS in mezzo */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 mb-6">
                  {/* Riquadro Sinistro */}
                  <div className="bg-blue-50 rounded-lg p-4 sm:p-6 border border-blue-200 shadow-sm w-full sm:flex-1 max-w-xs">
                    <div className="text-center">
                      <h3 className="text-base sm:text-lg font-semibold text-blue-800 mb-3 sm:mb-4">Prop 1</h3>
                      <select 
                        value={prop1} 
                        onChange={(e) => setProp1(e.target.value)}
                        className="w-full px-3 sm:px-4 py-2 border-2 border-blue-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 bg-white font-medium text-sm sm:text-base"
                      >
                        <option value="">Seleziona...</option>
                        {/* <option value="masterfunders" disabled={prop2 === 'masterfunders'}>Master Funders</option> */}
                        {/* {livelloUtente >= 3 && <option value="fintokei" disabled={prop2 === 'fintokei'}>Fintokei</option>} */}
                        <option value="fundednext" disabled={prop2 === 'fundednext'}>Funded Next</option>
                        {/* <option value="onefunded" disabled={prop2 === 'onefunded'}>One Funded</option> */}
                        <option value="fundingpips" disabled={prop2 === 'fundingpips'}>Funding Pips</option>
                        {username === '3' && livelloUtente >= 3 && <option value="fundingtraders" disabled={prop2 === 'fundingtraders'}>Funding Traders</option>}
                        <option value="the5ers" disabled={prop2 === 'the5ers'}>The5ers</option>
                        <option value="dragon" disabled={prop2 === 'dragon'}>Audacity Capital</option>
                        {!fogliDisattivati.includes('Alpha Capital') && <option value="alphacapital" disabled={prop2 === 'alphacapital'}>Alpha Capital</option>}
                      </select>
                    </div>
                  </div>

                  {/* VS in mezzo */}
                  <div className="text-3xl sm:text-4xl font-bold text-blue-600 px-4">
                    VS
                  </div>

                  {/* Riquadro Destro */}
                  <div className="bg-blue-50 rounded-lg p-4 sm:p-6 border border-blue-200 shadow-sm w-full sm:flex-1 max-w-xs">
                    <div className="text-center">
                      <h3 className="text-base sm:text-lg font-semibold text-blue-800 mb-3 sm:mb-4">Prop 2</h3>
                      <select 
                        value={prop2} 
                        onChange={(e) => setProp2(e.target.value)}
                        className="w-full px-3 sm:px-4 py-2 border-2 border-blue-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 bg-white font-medium text-sm sm:text-base"
                      >
                        <option value="">Seleziona...</option>
                        {/* <option value="masterfunders" disabled={prop1 === 'masterfunders'}>Master Funders</option> */}
                        {/* {livelloUtente >= 3 && <option value="fintokei" disabled={prop1 === 'fintokei'}>Fintokei</option>} */}
                        <option value="fundednext" disabled={prop1 === 'fundednext'}>Funded Next</option>
                        {/* <option value="onefunded" disabled={prop1 === 'onefunded'}>One Funded</option> */}
                        <option value="fundingpips" disabled={prop1 === 'fundingpips'}>Funding Pips</option>
                        {username === '3' && livelloUtente >= 3 && <option value="fundingtraders" disabled={prop1 === 'fundingtraders'}>Funding Traders</option>}
                        <option value="the5ers" disabled={prop1 === 'the5ers'}>The5ers</option>
                        <option value="dragon" disabled={prop1 === 'dragon'}>Audacity Capital</option>
                        {!fogliDisattivati.includes('Alpha Capital') && <option value="alphacapital" disabled={prop1 === 'alphacapital'}>Alpha Capital</option>}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Sezione Capitali */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 mb-6">
                  {/* Capitale Prop 1 */}
                  <div className="bg-blue-50 rounded-lg p-4 sm:p-6 border border-blue-200 shadow-sm w-full sm:flex-1 max-w-xs">
                    <div className="text-center">
                      <h3 className="text-base sm:text-lg font-semibold text-blue-800 mb-3 sm:mb-4">Capitale Prop 1</h3>
                      <input
                        type="number"
                        value={capitale1}
                        onChange={(e) => setCapitale1(e.target.value)}
                        placeholder="Inserisci capitale..."
                        className="w-full px-3 sm:px-4 py-2 border-2 border-blue-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 bg-white font-medium text-center text-sm sm:text-base"
                      />
                    </div>
                  </div>

                  {/* Spazio vuoto */}
                  <div className="text-3xl sm:text-4xl font-bold text-transparent px-4">
                    &nbsp;
                  </div>

                  {/* Capitale Prop 2 */}
                  <div className="bg-blue-50 rounded-lg p-4 sm:p-6 border border-blue-200 shadow-sm w-full sm:flex-1 max-w-xs">
                    <div className="text-center">
                      <h3 className="text-base sm:text-lg font-semibold text-blue-800 mb-3 sm:mb-4">Capitale Prop 2</h3>
                      <input
                        type="number"
                        value={capitale2}
                        onChange={(e) => setCapitale2(e.target.value)}
                        placeholder="Inserisci capitale..."
                        className="w-full px-3 sm:px-4 py-2 border-2 border-blue-300 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 bg-white font-medium text-center text-sm sm:text-base"
                      />
                    </div>
                  </div>
                </div>

                {/* ======== INIZIO DIMEZZA RISCHIO - MODIFICA 2 ======== */}
                {/* Pulsante Dimezza Rischio */}
                <div className="flex justify-center mb-6">
                  <button
                    onClick={() => setDimezzaRischio(!dimezzaRischio)}
                    className={`px-6 py-3 rounded-lg font-semibold text-sm transition-all shadow-md ${
                      dimezzaRischio 
                        ? 'bg-red-500 text-white hover:bg-red-600' 
                        : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                    }`}
                  >
                    {dimezzaRischio ? '✓ Rischio Dimezzato' : 'Dimezza Rischio'}
                  </button>
                </div>
                {/* ======== FINE DIMEZZA RISCHIO - MODIFICA 2 ======== */}

                {/* Sezione Lotti */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 mb-6">
                  {/* Lotti Prop 1 */}
                  <div className="bg-blue-50 rounded-lg p-4 sm:p-6 border border-blue-200 shadow-sm w-full sm:flex-1 max-w-xs">
                    <div className="text-center">
                      <h3 className="text-base sm:text-lg font-semibold text-blue-800 mb-3 sm:mb-4">Lotti Prop 1</h3>
                      <div className="text-xl sm:text-2xl font-bold text-blue-600">
                        {lottiProp1Dollari}
                      </div>
                    </div>
                  </div>

                  {/* Spazio vuoto */}
                  <div className="text-3xl sm:text-4xl font-bold text-transparent px-4">
                    &nbsp;
                  </div>

                  {/* Lotti Prop 2 */}
                  <div className="bg-blue-50 rounded-lg p-4 sm:p-6 border border-blue-200 shadow-sm w-full sm:flex-1 max-w-xs">
                    <div className="text-center">
                      <h3 className="text-base sm:text-lg font-semibold text-blue-800 mb-3 sm:mb-4">Lotti Prop 2</h3>
                      <div className="text-xl sm:text-2xl font-bold text-blue-600">
                        {lottiProp2Dollari}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sezione Prezzo Ingresso e Direzione */}
                <div className="flex justify-center mb-6">
                  <div className="bg-gradient-to-r from-slate-50 to-blue-50 rounded-xl p-4 sm:p-5 border border-slate-200 shadow-sm w-full max-w-4xl">
                    <div className="flex flex-col lg:flex-row items-center gap-4 mb-4">
                      <h3 className="text-base sm:text-lg font-semibold text-slate-700">Parametri Operazione</h3>
                      
                      {/* Prop Principale */}
                      {(prop1 && prop2) && (
                        <div className="bg-blue-600 text-white px-4 py-2 rounded-full text-sm font-semibold shadow-md">
                          {(() => {
                            // Determina prop principale
                            let propPrincipale = '';
                            if (prop1 === 'masterfunders' || prop2 === 'masterfunders') {
                              propPrincipale = prop1 === 'masterfunders' ? prop1 : prop2;
                            } else {
                              const cap1 = Number(capitale1) || 0;
                              const cap2 = Number(capitale2) || 0;
                              if (cap1 <= cap2) {
                                propPrincipale = prop1;
                              } else if (cap2 < cap1) {
                                propPrincipale = prop2;
                              } else {
                                propPrincipale = prop1; // Se uguali, prop1
                              }
                            }
                            
                            // Mappa nome per visualizzazione
                            const nomiProp = {
                              'masterfunders': 'Master Funders',
                              'fintokei': 'Fintokei',
                              'fundednext': 'Funded Next',
                              'onefunded': 'One Funded',
                              'fundingpips': 'Funding Pips',
                              'fundingtraders': 'Funding Traders',
                              'the5ers': 'The5ers',
                              'dragon': 'Audacity Capital',
                              'alphacapital': 'Alpha Capital'
                            };
                            
                            return nomiProp[propPrincipale] || '';
                          })()}
                        </div>
                      )}
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-white rounded-lg p-3 shadow-sm border border-slate-100">
                        <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                          Prezzo Ingresso
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={prezzoIngressoReal}
                          onChange={(e) => setPrezzoIngressoReal(e.target.value)}
                          placeholder="Inserisci prezzo..."
                          className="w-full px-3 py-2.5 border-2 border-slate-200 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 bg-white font-medium text-center text-base sm:text-lg"
                        />
                      </div>
                      
                      <div className="bg-white rounded-lg p-3 shadow-sm border border-slate-100">
                        <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                          Direzione
                        </label>
                        <select 
                          value={direzioneReal} 
                          onChange={(e) => setDirezioneReal(e.target.value)} 
                          className="w-full px-3 py-2.5 border-2 border-slate-200 rounded-lg focus:border-blue-500 focus:ring-2 focus:ring-blue-200 bg-white font-medium text-center text-base sm:text-lg"
                        >
                          <option value="BUY">BUY</option>
                          <option value="SELL">SELL</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sezione Stop Loss e Take Profit unificata */}
                <div className="bg-blue-50/50 rounded-lg p-4 sm:p-6 border border-blue-100 shadow-sm mb-6">
                  <h3 className="text-lg sm:text-xl font-semibold text-blue-900 text-center mb-4 sm:mb-6">Take Profit & Stop Loss</h3>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                    {/* Stop Loss Prop 1 */}
                    <div className="bg-white rounded-lg p-3 sm:p-4 border border-blue-100">
                      <h4 className="text-sm sm:text-base font-medium text-gray-600 mb-2 text-center">
                        Stop Loss Prop 1
                      </h4>
                      <div className="text-lg sm:text-xl font-bold text-red-600 text-center">
                        {stopLossPrezzoProp1 || '0.00'}
                      </div>
                      <div className="text-xs sm:text-sm text-gray-500 text-center mt-1">
                        -{stopLossProp1Dollari} $
                      </div>
                    </div>

                    {/* Stop Loss Prop 2 */}
                    <div className="bg-white rounded-lg p-3 sm:p-4 border border-blue-100">
                      <h4 className="text-sm sm:text-base font-medium text-gray-600 mb-2 text-center">
                        Stop Loss Prop 2
                      </h4>
                      <div className="text-lg sm:text-xl font-bold text-red-600 text-center">
                        {stopLossPrezzoProp2 || '0.00'}
                      </div>
                      <div className="text-xs sm:text-sm text-gray-500 text-center mt-1">
                        -{stopLossProp2Dollari} $
                      </div>
                    </div>

                    {/* Take Profit Prop 1 */}
                    <div className="bg-white rounded-lg p-3 sm:p-4 border border-blue-100">
                      <h4 className="text-sm sm:text-base font-medium text-gray-600 mb-2 text-center">
                        Take Profit Prop 1
                      </h4>
                      <div className="text-lg sm:text-xl font-bold text-green-600 text-center">
                        {takeProfitPrezzoProp1 || '0.00'}
                      </div>
                      <div className="text-xs sm:text-sm text-gray-500 text-center mt-1">
                        {takeProfitProp1Dollari} $
                      </div>
                    </div>

                    {/* Take Profit Prop 2 */}
                    <div className="bg-white rounded-lg p-3 sm:p-4 border border-blue-100">
                      <h4 className="text-sm sm:text-base font-medium text-gray-600 mb-2 text-center">
                        Take Profit Prop 2
                      </h4>
                      <div className="text-lg sm:text-xl font-bold text-green-600 text-center">
                        {takeProfitPrezzoProp2 || '0.00'}
                      </div>
                      <div className="text-xs sm:text-sm text-gray-500 text-center mt-1">
                        {takeProfitProp2Dollari} $
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : currentSheet === '5ers Real' ? (
              <>
                {/* ======== INIZIO 5ERS REAL (solo Angelo) ======== */}
                {/* Cap. Prop */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Cap. Prop $</label>
                    <input type="number" value={capitaleSuProp} onChange={(e) => setCapitaleSuProp(Number(e.target.value))} className="w-full px-2 py-1 text-sm border rounded" />
                  </div>
                </div>

                {/* Lotti fissi */}
                <div className="bg-gray-50 rounded-lg p-4 mb-6">
                  <h3 className="text-lg font-semibold mb-4">Parametri Lotti</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-blue-500">
                      <div className="text-xs text-gray-500 mb-1">LOTTI 5ERS</div>
                      <div className="text-2xl font-bold text-blue-700">{REAL_5ERS.lottiProp}</div>
                    </div>
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-indigo-500">
                      <div className="text-xs text-gray-500 mb-1">LOTTI BROKER</div>
                      <div className="text-2xl font-bold text-indigo-700">{REAL_5ERS.lottiBroker}</div>
                    </div>
                  </div>
                </div>

                {/* Parametri Operazione */}
                <div className="bg-gradient-to-r from-slate-50 to-blue-50 rounded-xl p-4 mb-6 border border-slate-200 shadow-sm">
                  <div className="flex items-center mb-3">
                    <h3 className="text-lg font-bold text-slate-700">Parametri Operazione Prop</h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-white rounded-lg p-3 shadow-sm border border-slate-100">
                      <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                        Prezzo Ingresso
                      </label>
                      <input 
                        type="number" 
                        step="0.1" 
                        value={prezzoIngresso || ''} 
                        onChange={(e) => setPrezzoIngresso(e.target.value === '' ? '' : Number(e.target.value))} 
                        className="w-full px-3 py-2 text-lg font-semibold border-2 border-slate-200 rounded-lg focus:border-blue-400 focus:ring-2 focus:ring-blue-100 transition-all" 
                      />
                    </div>
                    <div className="bg-white rounded-lg p-3 shadow-sm border border-slate-100">
                      <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                        Direzione
                      </label>
                      <select 
                        value={tipoOperazione} 
                        onChange={(e) => setTipoOperazione(e.target.value)} 
                        className="w-full px-3 py-2 text-lg font-semibold border-2 border-slate-200 rounded-lg focus:border-blue-400 focus:ring-2 focus:ring-blue-100 transition-all bg-white"
                      >
                        <option value="BUY">BUY</option>
                        <option value="SELL">SELL</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Take Profit & Stop Loss (valori in attesa delle regole) */}
                <div className="bg-gray-50 rounded-lg p-4 mb-6">
                  <h3 className="text-lg font-semibold mb-4">Take Profit & Stop Loss</h3>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-green-500">
                      <div className="text-xs text-gray-500 mb-1">TAKE PROFIT PROP</div>
                      <div className="text-lg font-bold text-green-600">
                        {prezzoIngresso
                          ? (Number(prezzoIngresso) + (tipoOperazione === 'BUY' ? 1 : -1) * REAL_5ERS.takeProfitProp / (REAL_5ERS.lottiProp * 100)).toFixed(2)
                          : '0.00'}
                      </div>
                      <div className="text-xs text-gray-500">{REAL_5ERS.takeProfitProp} $</div>
                    </div>
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-green-400">
                      <div className="text-xs text-gray-500 mb-1">TAKE PROFIT BROKER</div>
                      <div className="text-lg font-bold text-green-600">
                        {prezzoIngresso ? getBroker5ersReal(capitaleSuProp, prezzoIngresso, tipoOperazione).takeProfitPrezzo.toFixed(2) : '0.00'}
                      </div>
                      <div className="text-xs text-gray-500">{getBroker5ersReal(capitaleSuProp, prezzoIngresso, tipoOperazione).takeProfitDollari.toFixed(2)} $</div>
                    </div>
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-red-500">
                      <div className="text-xs text-gray-500 mb-1">STOP LOSS PROP</div>
                      <div className="text-lg font-bold text-red-600">
                        {prezzoIngresso
                          ? (Number(prezzoIngresso) + (tipoOperazione === 'BUY' ? -1 : 1) * getStopLossProp5ersReal(capitaleSuProp) / (REAL_5ERS.lottiProp * 100)).toFixed(2)
                          : '0.00'}
                      </div>
                      <div className="text-xs text-gray-500">-{getStopLossProp5ersReal(capitaleSuProp)} $</div>
                    </div>
                    <div className="bg-white rounded-lg p-4 text-center border-l-4 border-red-400">
                      <div className="text-xs text-gray-500 mb-1">STOP LOSS BROKER</div>
                      <div className="text-lg font-bold text-red-600">
                        {prezzoIngresso ? getBroker5ersReal(capitaleSuProp, prezzoIngresso, tipoOperazione).stopLossPrezzo.toFixed(2) : '0.00'}
                      </div>
                      <div className="text-xs text-gray-500">-{getBroker5ersReal(capitaleSuProp, prezzoIngresso, tipoOperazione).stopLossDollari.toFixed(2)} $</div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-center gap-4">
                  <button onClick={handleReset} className="bg-orange-500 text-white px-8 py-3 rounded-lg font-medium hover:bg-orange-600">
                    Reset
                  </button>
                </div>
                {/* ======== FINE 5ERS REAL ======== */}
              </>
            ) : (
              <div className="flex items-center justify-center h-96">
                <div className="text-center">
                  <div className="text-6xl mb-4">🚧</div>
                  <h3 className="text-xl font-semibold mb-2">{getSheetTitle()}</h3>
                  <p className="text-gray-600">Questa sezione è in fase di sviluppo</p>
                </div>
              </div>
            )}
          </div>

          {/* Popup Profitto */}
          {showProfittoPopup && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg p-4 sm:p-6 w-full max-w-sm mx-auto">
                <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">Inserisci Profitto</h3>
                <p className="text-xs sm:text-sm text-gray-600 mb-3 sm:mb-4">Inserisci il profitto di oggi:</p>
                <input
                  type="number"
                  value={tempProfitto || ''}
                  onChange={(e) => setTempProfitto(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-2 border rounded-md mb-3 sm:mb-4 text-sm sm:text-base"
                  autoFocus
                />
                <div className="flex gap-2 sm:gap-3">
                  <button onClick={() => {setProfittoOggi(tempProfitto); setShowProfittoPopup(false);}} className="flex-1 bg-blue-600 text-white px-3 sm:px-4 py-2 rounded-md text-sm sm:text-base">
                    Conferma
                  </button>
                  <button onClick={() => {setOperazione(1); setProfittoOggi(0); setShowProfittoPopup(false);}} className="flex-1 bg-gray-300 text-gray-700 px-3 sm:px-4 py-2 rounded-md text-sm sm:text-base">
                    Annulla
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Popup Risultati */}
          {showRisultatiPopup && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg p-4 sm:p-6 w-full max-w-md mx-auto">
                <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">Inserisci qui solo i risultati ottenuti sulla prop</h3>
                
                {/* Per OneFunded, mostra direttamente i campi input */}
                {currentSheet === 'OneFunded' ? (
                  <div className="space-y-3 sm:space-y-4">
                    <input
                      type="number"
                      value={profittoRisultato || ''}
                      onChange={(e) => setProfittoRisultato(e.target.value)}
                      className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                      placeholder="Profitto..."
                    />
                    <input
                      type="number"
                      value={capitalePropRisultato || ''}
                      onChange={(e) => setCapitalePropRisultato(e.target.value)}
                      className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                      placeholder="Capitale prop..."
                    />
                  </div>
                ) : (currentSheet === 'Fintokei' || currentSheet === 'FundingPips' || currentSheet === 'FundingTraders' || currentSheet === 'Audacity Capital' || currentSheet === 'Alpha Capital') && !hasTakeProfit ? (
                  <div className="text-center">
                    <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🎉</div>
                    <p className="text-base sm:text-lg font-semibold mb-2">Ben fatto!</p>
                    <p className="text-sm sm:text-base text-gray-600">Ci vediamo domani.</p>
                  </div>
                ) : (currentSheet === 'Fintokei' || currentSheet === 'FundingPips' || currentSheet === 'FundingTraders' || currentSheet === 'Alpha Capital') && hasTakeProfit ? (
                  /* Per Fintokei, FundingPips e FundingTraders con "Primo giorno completato?" = Si, mostra direttamente i campi input */
                  <div className="space-y-3 sm:space-y-4">
                    <input
                      type="number"
                      value={profittoRisultato || ''}
                      onChange={(e) => setProfittoRisultato(e.target.value)}
                      className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                      placeholder="Profitto..."
                    />
                    <input
                      type="number"
                      value={capitalePropRisultato || ''}
                      onChange={(e) => setCapitalePropRisultato(e.target.value)}
                      className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                      placeholder="Capitale prop..."
                    />
                  </div>
                ) : risultatoSelezionato === '' && (
                  <>
                    <p className="text-xs sm:text-sm text-gray-600 mb-3 sm:mb-4">Seleziona il risultato:</p>
                    <div className="space-y-2 sm:space-y-3">
                      <button onClick={() => setRisultatoSelezionato('Stop loss')} className="w-full bg-red-500 text-white px-3 sm:px-4 py-2 sm:py-3 rounded-md text-sm sm:text-base">
                        Stop loss
                      </button>
                      <button onClick={() => setRisultatoSelezionato('Take profit')} className="w-full bg-green-500 text-white px-3 sm:px-4 py-2 sm:py-3 rounded-md text-sm sm:text-base">
                        Take profit
                      </button>
                    </div>
                  </>
                )}

                {risultatoSelezionato === 'Stop loss' && (
                  <>
                    {currentSheet === 'FundingTraders' ? (
                      // Per FundingTraders, comportamento specifico per operazione
                      <>
                        {operazione === 2 ? (
                          // Operazione "Successiva": Stop loss mostra congratulazioni
                          <div className="text-center">
                            <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🎉</div>
                            <p className="text-base sm:text-lg font-semibold mb-2">Ben fatto!</p>
                            <p className="text-sm sm:text-base text-gray-600">Ci vediamo domani.</p>
                          </div>
                        ) : (
                          // Operazione "Prima": Stop loss permette inserimento dati
                          <div className="space-y-3 sm:space-y-4">
                            <input
                              type="number"
                              value={profittoRisultato || ''}
                              onChange={(e) => setProfittoRisultato(e.target.value)}
                              className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                              placeholder="Profitto..."
                            />
                            <input
                              type="number"
                              value={capitalePropRisultato || ''}
                              onChange={(e) => setCapitalePropRisultato(e.target.value)}
                              className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                              placeholder="Capitale prop..."
                            />
                          </div>
                        )}
                      </>
                    ) : (currentSheet === 'FundedNext' || currentSheet === 'OneFunded' || currentSheet === 'MasterFunders' || currentSheet === 'FundingPips' || currentSheet === 'Audacity Capital' || currentSheet === 'Alpha Capital') ? (
                      // Per FundedNext, OneFunded, MasterFunders, FundingPips e Dragon: Stop loss mostra sempre congratulazioni
                      <div className="text-center">
                        <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🎉</div>
                        <p className="text-base sm:text-lg font-semibold mb-2">Ben fatto!</p>
                        <p className="text-sm sm:text-base text-gray-600">Ci vediamo domani.</p>
                      </div>
                    ) : (currentSheet === 'The5ers' && hasTakeProfit) ? (
                      // Per The5ers con "2 take profit" = "Si": Stop loss mostra congratulazioni
                      <div className="text-center">
                        <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🎉</div>
                        <p className="text-base sm:text-lg font-semibold mb-2">Ben fatto!</p>
                        <p className="text-sm sm:text-base text-gray-600">Ci vediamo domani.</p>
                      </div>
                    ) : operazione === 2 ? (
                      // Per tutti gli altri fogli: operazione "Successiva" mostra congratulazioni
                      <div className="text-center">
                        <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🎉</div>
                        <p className="text-base sm:text-lg font-semibold mb-2">Ben fatto!</p>
                        <p className="text-sm sm:text-base text-gray-600">Ci vediamo domani.</p>
                      </div>
                    ) : (
                      // Operazione "Prima" o The5ers con !hasTakeProfit: permette inserimento dati
                      <div className="space-y-3 sm:space-y-4">
                        <input
                          type="number"
                          value={profittoRisultato || ''}
                          onChange={(e) => setProfittoRisultato(e.target.value)}
                          className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                          placeholder="Profitto..."
                        />
                        <input
                          type="number"
                          value={capitalePropRisultato || ''}
                          onChange={(e) => setCapitalePropRisultato(e.target.value)}
                          className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                          placeholder="Capitale prop..."
                        />
                      </div>
                    )}
                  </>
                )}

                {risultatoSelezionato === 'Take profit' && (
                  <>
                    {operazione === 2 || ((currentSheet === 'The5ers' || currentSheet === 'Fintokei' || currentSheet === 'FundingPips' || currentSheet === 'FundingTraders' || currentSheet === 'Alpha Capital') && !hasTakeProfit) ? (
                      <div className="text-center">
                        <div className="text-5xl sm:text-6xl mb-3 sm:mb-4">🎉</div>
                        <p className="text-base sm:text-lg font-semibold mb-2">Ben fatto!</p>
                        <p className="text-sm sm:text-base text-gray-600">Ci vediamo domani.</p>
                      </div>
                    ) : (
                      <div className="space-y-3 sm:space-y-4">
                        <input
                          type="number"
                          value={profittoRisultato || ''}
                          onChange={(e) => setProfittoRisultato(e.target.value)}
                          className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                          placeholder="Profitto..."
                        />
                        <input
                          type="number"
                          value={capitalePropRisultato || ''}
                          onChange={(e) => setCapitalePropRisultato(e.target.value)}
                          className="w-full px-3 py-2 border rounded-md text-sm sm:text-base"
                          placeholder="Capitale prop..."
                        />
                      </div>
                    )}
                  </>
                )}

                <div className="flex gap-2 sm:gap-3 mt-4 sm:mt-6">
                  {(risultatoSelezionato !== '' || currentSheet === 'OneFunded' || (currentSheet === 'Fintokei' && hasTakeProfit) || (currentSheet === 'FundingTraders' && hasTakeProfit) || (currentSheet === 'FundingPips' && hasTakeProfit) || (currentSheet === 'Alpha Capital' && hasTakeProfit)) && (
                    <button onClick={() => {
                      if (currentSheet === 'OneFunded' || (currentSheet === 'Fintokei' && hasTakeProfit) || (currentSheet === 'FundingTraders' && hasTakeProfit) || (currentSheet === 'FundingPips' && hasTakeProfit) || (currentSheet === 'Alpha Capital' && hasTakeProfit)) {
                        // Per OneFunded, Fintokei, FundingTraders, FundingPips e Alpha Capital con hasTakeProfit, Annulla chiude il popup
                        setShowRisultatiPopup(false);
                      }
                      setRisultatoSelezionato(''); 
                      setProfittoRisultato(''); 
                      setCapitalePropRisultato('');
                    }} className="flex-1 bg-gray-300 text-gray-700 px-3 sm:px-4 py-2 rounded-md text-sm sm:text-base">
                      {(currentSheet === 'OneFunded' || (currentSheet === 'Fintokei' && hasTakeProfit) || (currentSheet === 'FundingTraders' && hasTakeProfit) || (currentSheet === 'FundingPips' && hasTakeProfit) || (currentSheet === 'Alpha Capital' && hasTakeProfit)) ? 'Annulla' : '← Indietro'}
                    </button>
                  )}
                  <button
                    onClick={() => {
                      let waitingForConfirmation = false;
                      
                      // Logica per OneFunded
                      if (currentSheet === 'OneFunded') {
                        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
                        const sogliaBassa = capitaleDefault * (-0.03);
                        const profitto = Number(profittoRisultato) || 0;
                        
                        // Soglia alta diversa per Fase 1 e Fase 2
                        const sogliaAlta = fase === 1 ? capitaleDefault * 0.03 : capitaleDefault * 0.015;
                        
                        // Controlla se profitto è fuori range
                        if (profitto > sogliaAlta || profitto <= sogliaBassa) {
                          // Mostra "Ben fatto ci vediamo domani" senza implementare dati
                          setFintokeiConfermaMessage('onefunded-domani');
                          setShowFintokeiConfermaPopup(true);
                          waitingForConfirmation = true;
                        } else {
                          // Implementa normalmente
                          setOperazione(2);
                          setProfittoOggi(profitto);
                          if (capitalePropRisultato) setCapitaleSuProp(Number(capitalePropRisultato));
                          setShowRisultatiPopup(false);
                          setRisultatoSelezionato('');
                          setProfittoRisultato('');
                          setCapitalePropRisultato('');
                        }
                      }
                      // Logica specifica per Fintokei Fase 1 o Fase 2 con "Primo giorno completato?" = Si
                      else if (currentSheet === 'Fintokei' && hasTakeProfit && (fase === 1 || fase === 2)) {
                        const moltiplicatori = [1, 2, 4, 10, 20];
                        const moltiplicatore = moltiplicatori[livelloUtente - 1];
                        
                        const profitto = Number(profittoRisultato) || 0;
                        const capitale = Number(capitalePropRisultato) || 0;
                        
                        // Soglie proporzionali per livello
                        const sogliaProfittoNegativo = -200 * moltiplicatore;
                        const sogliaCapitaleBasso = 4550 * moltiplicatore;
                        // Soglia capitale alto diversa per fase 1 e fase 2
                        const sogliaCapitaleAlto = fase === 1 ? 5400 * moltiplicatore : 5300 * moltiplicatore;
                        
                        // Controlla le condizioni
                        if (profitto <= sogliaProfittoNegativo || capitale <= sogliaCapitaleBasso) {
                          // Mostra "Ben fatto ci vediamo domani"
                          setFintokeiConfermaMessage('domani');
                          setShowFintokeiConfermaPopup(true);
                        } else if (capitale >= sogliaCapitaleAlto) {
                          // Mostra "Ben fatto sei in fase 2!" o "Ben fatto sei in fase real!"
                          setFintokeiConfermaMessage(fase === 1 ? 'fase2' : 'fasereal');
                          setShowFintokeiConfermaPopup(true);
                        } else {
                          // Caso normale: aggiorna i valori, passa a operazione successiva e chiudi
                          setOperazione(2);
                          setProfittoOggi(profitto);
                          if (capitalePropRisultato) setCapitaleSuProp(capitale);
                          setShowRisultatiPopup(false);
                          setRisultatoSelezionato('');
                          setProfittoRisultato('');
                          setCapitalePropRisultato('');
                        }
                      }
                      // Logica per Fintokei altre fasi o hasTakeProfit = false
                      else if (currentSheet === 'Fintokei' && hasTakeProfit) {
                        // Aggiorna profitto e capitale prop e passa a operazione successiva
                        setOperazione(2);
                        setProfittoOggi(Number(profittoRisultato) || 0);
                        if (capitalePropRisultato) setCapitaleSuProp(Number(capitalePropRisultato));
                        setShowRisultatiPopup(false);
                        setRisultatoSelezionato('');
                        setProfittoRisultato('');
                        setCapitalePropRisultato('');
                      }
                      // Logica per FundingTraders con hasTakeProfit
                      else if (currentSheet === 'FundingTraders' && hasTakeProfit) {
                        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
                        const sogliaProfitto = capitaleDefault * (-0.03);
                        const sogliaCapitale = capitaleDefault * 1.1;
                        
                        const profitto = Number(profittoRisultato) || 0;
                        const capitale = Number(capitalePropRisultato) || capitaleDefault;
                        
                        // Controlli
                        if (profitto < sogliaProfitto || capitale >= sogliaCapitale) {
                          // Mostra "Ben fatto ci vediamo domani" senza implementare dati
                          setFintokeiConfermaMessage('fundingtraders-domani');
                          setShowFintokeiConfermaPopup(true);
                          waitingForConfirmation = true;
                        } else {
                          // Implementa normalmente
                          setOperazione(2);
                          setProfittoOggi(profitto);
                          if (capitalePropRisultato) setCapitaleSuProp(capitale);
                          setShowRisultatiPopup(false);
                          setRisultatoSelezionato('');
                          setProfittoRisultato('');
                          setCapitalePropRisultato('');
                        }
                      }
                      // Logica per FundingPips e Alpha Capital con hasTakeProfit
                      else if ((currentSheet === 'FundingPips' || currentSheet === 'Alpha Capital') && hasTakeProfit) {
                        const capitaleDefault = getCapitalTiers(currentSheet)[livelloUtente - 1];
                        const sogliaProfitto = capitaleDefault * (-0.03);
                        const sogliaCapitale = capitaleDefault * 1.1;
                        
                        const profitto = Number(profittoRisultato) || 0;
                        const capitale = Number(capitalePropRisultato) || capitaleDefault;
                        
                        // Controlli
                        if (profitto < sogliaProfitto || capitale >= sogliaCapitale) {
                          // Mostra "Ben fatto ci vediamo domani" senza implementare dati
                          setFintokeiConfermaMessage('fundingpips-domani');
                          setShowFintokeiConfermaPopup(true);
                          waitingForConfirmation = true;
                        } else {
                          // Implementa normalmente
                          setOperazione(2);
                          setProfittoOggi(profitto);
                          if (capitalePropRisultato) setCapitaleSuProp(capitale);
                          setShowRisultatiPopup(false);
                          setRisultatoSelezionato('');
                          setProfittoRisultato('');
                          setCapitalePropRisultato('');
                        }
                      }
                      // Logica specifica per FundingTraders
                      else if (currentSheet === 'FundingTraders' && operazione === 1) {
                        if (risultatoSelezionato === 'Take profit') {
                          // Take profit → Operazione "Successiva" (2)
                          setOperazione(2);
                          setProfittoOggi(Number(profittoRisultato) || 133);
                          if (capitalePropRisultato) setCapitaleSuProp(Number(capitalePropRisultato));
                        } else if (risultatoSelezionato === 'Stop loss') {
                          // Stop loss → Operazione "Successiva" (2)
                          setOperazione(2);
                          setProfittoOggi(Number(profittoRisultato) || 133);
                          if (capitalePropRisultato) setCapitaleSuProp(Number(capitalePropRisultato));
                        }
                      }
                      // Logica per The5ers con Stop loss quando !hasTakeProfit
                      else if (currentSheet === 'The5ers' && risultatoSelezionato === 'Stop loss' && !hasTakeProfit) {
                        // Aggiorna i valori e sposta su operazione "Successiva"
                        setOperazione(2);
                        setProfittoOggi(Number(profittoRisultato) || 0);
                        if (capitalePropRisultato) setCapitaleSuProp(Number(capitalePropRisultato));
                      }
                      // Logica per altri provider (comportamento originale)
                      else if (risultatoSelezionato === 'Take profit' && operazione === 1 && !((currentSheet === 'The5ers' || currentSheet === 'Fintokei') && !hasTakeProfit)) {
                        setOperazione(2);
                        setProfittoOggi(Number(profittoRisultato) || 133);
                        if (capitalePropRisultato) setCapitaleSuProp(Number(capitalePropRisultato));
                      }
                      // Chiudi popup solo se non siamo in attesa del popup di conferma Fintokei o OneFunded
                      if (!(currentSheet === 'Fintokei' && hasTakeProfit && (fase === 1 || fase === 2)) && !waitingForConfirmation) {
                        setShowRisultatiPopup(false);
                        setRisultatoSelezionato('');
                        setProfittoRisultato('');
                        setCapitalePropRisultato('');
                      }
                    }}
                    className="flex-1 bg-blue-600 text-white px-3 sm:px-4 py-2 rounded-md text-sm sm:text-base"
                  >
                    {(currentSheet === 'OneFunded' || (risultatoSelezionato === 'Take profit' && operazione === 1) || (risultatoSelezionato === 'Stop loss' && currentSheet === 'FundingTraders' && operazione === 1) || (risultatoSelezionato === 'Stop loss' && currentSheet === 'The5ers' && !hasTakeProfit) || ((currentSheet === 'Fintokei' || currentSheet === 'FundingPips' || currentSheet === 'FundingTraders' || currentSheet === 'Alpha Capital') && hasTakeProfit)) && !((currentSheet === 'Fintokei' || currentSheet === 'FundingPips' || currentSheet === 'FundingTraders' || currentSheet === 'Alpha Capital') && !hasTakeProfit) ? 'Conferma' : 'Chiudi'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Popup Conferma Fintokei Fase 1 e Fase 2 */}
          {showFintokeiConfermaPopup && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto text-center">
                <div className="text-5xl sm:text-6xl mb-4">🎉</div>
                <p className="text-lg sm:text-xl font-semibold mb-2">Ben fatto!</p>
                <p className="text-base sm:text-lg text-gray-600">
                  {fintokeiConfermaMessage === 'domani' ? 'Ci vediamo domani.' :
                   fintokeiConfermaMessage === 'onefunded-domani' ? 'Ci vediamo domani.' :
                   fintokeiConfermaMessage === 'fundingtraders-domani' ? 'Ci vediamo domani.' :
                   fintokeiConfermaMessage === 'fundingpips-domani' ? 'Ci vediamo domani.' : 
                   fintokeiConfermaMessage === 'fase2' ? 'Sei in fase 2!' : 
                   'Sei in fase real!'}
                </p>
                <button
                  onClick={() => {
                    // Comportamento diverso per OneFunded, FundingTraders e FundingPips quando profitto/capitale è fuori range
                    if (fintokeiConfermaMessage === 'onefunded-domani' || 
                        fintokeiConfermaMessage === 'fundingtraders-domani' || 
                        fintokeiConfermaMessage === 'fundingpips-domani') {
                      // NON implementare i dati, solo chiudere i popup
                      setShowFintokeiConfermaPopup(false);
                      setShowRisultatiPopup(false);
                      setRisultatoSelezionato('');
                      setProfittoRisultato('');
                      setCapitalePropRisultato('');
                      setFintokeiConfermaMessage('');
                    } else {
                      // Comportamento normale per Fintokei
                      // Aggiorna i valori
                      setProfittoOggi(Number(profittoRisultato) || 0);
                      if (capitalePropRisultato) setCapitaleSuProp(Number(capitalePropRisultato));
                      
                      // Passa a operazione successiva
                      setOperazione(2);
                      
                      // Cambia fase solo se il messaggio è fase2
                      if (fintokeiConfermaMessage === 'fase2') {
                        setFase(2);
                      }
                      // Per fasereal non cambiamo fase, è solo un messaggio di congratulazioni
                      
                      // Chiudi tutti i popup
                      setShowFintokeiConfermaPopup(false);
                      setShowRisultatiPopup(false);
                      setRisultatoSelezionato('');
                      setProfittoRisultato('');
                      setCapitalePropRisultato('');
                      setFintokeiConfermaMessage('');
                    }
                  }}
                  className="w-full mt-6 bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
                >
                  Chiudi
                </button>
              </div>
            </div>
          )}

          {/* Popup Info FundedNext, MasterFunders, FundingTraders, FundingPips e The5ers */}
          {showInfoPopup && (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg p-4 sm:p-5 w-full max-w-sm mx-auto shadow-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-4 sticky top-0 bg-white">
                  <h3 className="text-lg sm:text-xl font-bold text-blue-700">Info Challenge</h3>
                  <button 
                    onClick={() => setShowInfoPopup(false)}
                    className="text-gray-400 hover:text-gray-600 text-xl font-bold p-1"
                  >
                    ×
                  </button>
                </div>
                
                <div className="space-y-3">
                  <div className="bg-blue-50 rounded-lg p-3">
                    <h4 className="font-semibold text-blue-800 mb-1 text-sm">Nome Challenge</h4>
                    <p className="text-blue-700 font-medium text-sm">
                      {currentSheet === 'FundedNext' ? 'Stellar Lite' : 
                       currentSheet === 'OneFunded' ? 'flex 2 step' : 
                       currentSheet === 'MasterFunders' ? 'Core Challenge' : 
                       currentSheet === 'FundingTraders' ? 'PRO10' : 
                       currentSheet === 'FundingPips' ? 'Funding Pips' : 
                       currentSheet === 'Alpha Capital' ? 'Alpha Pro 10%' : 
                       currentSheet === 'Fintokei' ? 'Pro Trader' : 
                       currentSheet === 'Audacity Capital' ? 'Ability challenge' : 'High Stakes'}
                    </p>
                  </div>

                  {/* Riquadro Tipo Conto - solo per The5ers */}
                  {currentSheet === 'The5ers' && (
                    <div className="bg-blue-50 rounded-lg p-3">
                      <h4 className="font-semibold text-blue-800 mb-1 text-sm">Tipo conto</h4>
                      <p className="text-blue-700 font-medium text-sm">Classic</p>
                    </div>
                  )}
                  
                  {(currentSheet === 'FundedNext' || currentSheet === 'OneFunded' || currentSheet === 'MasterFunders' || currentSheet === 'FundingPips' || currentSheet === 'FundingTraders' || currentSheet === 'The5ers' || currentSheet === 'Fintokei' || currentSheet === 'Audacity Capital' || currentSheet === 'Alpha Capital') && (
                    <div className="bg-blue-50 rounded-lg p-3">
                      <h4 className="font-semibold text-blue-800 mb-1 text-sm">Dimensione challenge</h4>
                      <p className="text-blue-700 font-medium text-sm">
                        ${currentSheet === 'The5ers' 
                          ? [5000, 10000, 25000, 60000, 100000][livelloUtente - 1].toLocaleString()
                          : currentSheet === 'Fintokei'
                          ? [5000, 10000, 20000, 50000, 100000][livelloUtente - 1].toLocaleString()
                          : getCapitalTiers(currentSheet)[livelloUtente - 1].toLocaleString()
                        }
                      </p>
                    </div>
                  )}
                  
                  {(currentSheet === 'FundingPips' || currentSheet === 'Alpha Capital') ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-blue-50 rounded-lg p-2.5">
                          <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Step</h4>
                          <p className="text-blue-700 text-sm">2</p>
                        </div>
                        <div className="bg-blue-50 rounded-lg p-2.5">
                          <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Piattaforma</h4>
                          <p className="text-blue-700 text-sm">MT5</p>
                        </div>
                      </div>
                    </>
                  ) : currentSheet === 'MasterFunders' ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-blue-50 rounded-lg p-2.5">
                          <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Piattaforma</h4>
                          <p className="text-blue-700 text-sm">Piattaforma interna</p>
                        </div>
                        <div className="bg-blue-50 rounded-lg p-2.5">
                          <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Add-on</h4>
                          <p className="text-blue-700 text-sm">No</p>
                        </div>
                      </div>
                    </>
                  ) : currentSheet === 'The5ers' ? (
                    <>
                      <div className="bg-blue-50 rounded-lg p-3">
                        <h4 className="font-semibold text-blue-800 mb-1 text-sm">Piattaforma</h4>
                        <p className="text-blue-700 text-sm">MT5</p>
                      </div>
                    </>
                  ) : currentSheet === 'Fintokei' ? (
                    <>
                      <div className="bg-blue-50 rounded-lg p-3">
                        <h4 className="font-semibold text-blue-800 mb-1 text-sm">Piattaforma</h4>
                        <p className="text-blue-700 text-sm">MT5</p>
                      </div>
                    </>
                  ) : currentSheet === 'Audacity Capital' ? (
                    <>
                      <div className="bg-blue-50 rounded-lg p-3">
                        <h4 className="font-semibold text-blue-800 mb-1 text-sm">Piattaforma</h4>
                        <p className="text-blue-700 text-sm">MT5</p>
                      </div>
                    </>
                  ) : currentSheet === 'FundingTraders' ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-blue-50 rounded-lg p-2.5">
                          <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Step</h4>
                          <p className="text-blue-700 text-sm">2</p>
                        </div>
                        <div className="bg-blue-50 rounded-lg p-2.5">
                          <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Piattaforma</h4>
                          <p className="text-blue-700 text-sm">MT5</p>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-blue-50 rounded-lg p-2.5">
                          <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Profit Split</h4>
                          <p className="text-blue-700 text-sm">80%</p>
                        </div>
                        <div className="bg-blue-50 rounded-lg p-2.5">
                          <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Payout</h4>
                          <p className="text-blue-700 text-sm">14 days</p>
                        </div>
                      </div>
                      
                      <div className="bg-blue-50 rounded-lg p-2.5">
                        <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Trading Conditions</h4>
                        <p className="text-blue-700 text-sm">Only no commissions</p>
                      </div>
                      
                      <div className="bg-blue-50 rounded-lg p-2.5">
                        <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Add-on</h4>
                        <p className="text-blue-700 text-sm">No</p>
                      </div>
                      
                      {/* Prezzo dinamico in base alla percentuale selezionata */}
                      {(() => {
                        const price = getFundingTradersPrice(fundingTradersPercentage, livelloUtente);
                        return price !== null ? (
                          <div className="bg-blue-50 rounded-lg p-2.5">
                            <h4 className="font-semibold text-blue-800 mb-0.5 text-sm">Prezzo</h4>
                            <p className="text-blue-700 text-sm font-bold">${price}</p>
                          </div>
                        ) : null;
                      })()}
                    </>
                  ) : (currentSheet === 'FundedNext' || currentSheet === 'OneFunded') ? (
                    <>
                      <div className="bg-blue-50 rounded-lg p-3">
                        <h4 className="font-semibold text-blue-800 mb-1 text-sm">Piattaforma</h4>
                        <p className="text-blue-700 text-sm">MT5</p>
                      </div>
                      
                      <div className="bg-blue-50 rounded-lg p-3">
                        <h4 className="font-semibold text-blue-800 mb-1 text-sm">Add-on</h4>
                        <p className="text-blue-700 text-sm">
                          {currentSheet === 'OneFunded' 
                            ? 'Nessun giorno minimo di negoziazione + Sconto 10%' 
                            : 'Nessun giorno minimo di negoziazione'}
                        </p>
                      </div>
                    </>
                  ) : null}
                  
                  {/* Prezzo generico (nascosto per FundingTraders che ha prezzo dinamico) */}
                  {currentSheet !== 'FundingTraders' && (
                    <div className="bg-blue-50 rounded-lg p-3">
                      <h4 className="font-semibold text-blue-800 mb-1 text-sm">Prezzo</h4>
                      <p className="text-blue-700 font-bold text-lg">
                        {currentSheet === 'FundedNext' 
                          ? ['$39.59', '$71.99', '$167.99', '$275.99', '$479.99'][livelloUtente - 1]
                          : currentSheet === 'OneFunded'
                          ? ['$49', '$96', '$135', '$211', '$390'][livelloUtente - 1]
                          : currentSheet === 'MasterFunders'
                          ? ['$40', '$75', '$170', '$319', '$549'][livelloUtente - 1]
                          : currentSheet === 'FundingPips'
                          ? ['$36', '$66', '$177', '$299', '$529'][livelloUtente - 1]
                          : currentSheet === 'Alpha Capital'
                          ? ['$33', '$77', '$177', '$267', '$447'][livelloUtente - 1]
                          : currentSheet === 'Fintokei'
                          ? ['-', '-', '$159', '$319', '$529'][livelloUtente - 1]
                          : currentSheet === 'Audacity Capital'
                          ? ['$49', '$90', '$168', '$320', '$540'][livelloUtente - 1]
                          : currentSheet === 'The5ers'
                          ? ['$39', '$78', '$195', '$309', '$545'][livelloUtente - 1]
                          : ['$39', '$78', '$176', '$309', '$545'][livelloUtente - 1]
                        }
                      </p>
                    </div>
                  )}
                </div>
                
                <button 
                  onClick={() => setShowInfoPopup(false)}
                  className="w-full mt-4 bg-blue-600 text-white py-2 rounded-lg font-medium hover:bg-blue-700 transition-colors text-sm"
                >
                  Chiudi
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  );
};

export default TradingCalculator;