// =====================================================================
// FUNZIONI DEL SERVER: database, accesso, registrazione, pannello admin, email
// =====================================================================
// Usato solo dalle pagine in pages/api: il browser non riceve questo file.
//
// Variabili da impostare su Vercel (Settings > Environment Variables):
// - DATABASE_URL        la aggiunge da solo Vercel quando colleghi il database Neon
// - ADMIN_PASSWORD      password dell'admin (il nome è in lib/admin.js); senza questa l'admin non entra
// - GMAIL_USER          indirizzo Gmail che invia le email (es. nomesito@gmail.com)
// - GMAIL_APP_PASSWORD  "password per le app" di quell'account Gmail
// - EMAIL_ADMIN         dove ricevi gli avvisi delle nuove richieste (se manca: GMAIL_USER)
// - NOME_SITO           facoltativa, nome del mittente delle email
// - URL_SITO            facoltativa, indirizzo del sito da mettere nelle email

import crypto from 'crypto';
import { neon } from '@neondatabase/serverless';
import nodemailer from 'nodemailer';
import { DEFAULT_CREDENTIALS, USER_LEVEL_PERMISSIONS, SOTTOLIVELLO_3_UTENTI } from './utenti';
import { ADMIN } from './admin';

export { ADMIN };
const LIVELLI_VALIDI = [1, 2, 3, 4, 5];
const SOTTOLIVELLI_3_VALIDI = [3, 2.5, 2.75];
const STATI_VALIDI = ['attivo', 'uscita', 'bloccato'];
const NOMI_LIVELLI = { 1: '$500', 2: '$1000', 3: '$2500', 4: '$5000', 5: '$10000' };
const CAPITALI_LIVELLI = { 1: '5.000$', 2: '10.000$', 3: '25.000$', 4: '50.000$', 5: '100.000$' };
const NOMI_SOTTOLIVELLI_3 = { 3: '$2500', 2.5: '$2000', 2.75: '$2000 Plus' };

// ---------------------------------------------------------------------
// Date (sempre secondo l'ora italiana), nel formato AAAA-MM-GG
// ---------------------------------------------------------------------
export function oggiItalia(adesso = new Date()) {
  const parti = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(adesso);
  const parte = (tipo) => parti.find((p) => p.type === tipo).value;
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}

export function dataValida(testo) {
  if (typeof testo !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(testo)) return false;
  const [anno, mese, giorno] = testo.split('-').map(Number);
  const data = new Date(Date.UTC(anno, mese - 1, giorno));
  return anno >= 2000 && anno <= 2100 && data.getUTCMonth() === mese - 1 && data.getUTCDate() === giorno;
}

const giornoUTC = (testo) => {
  const [anno, mese, giorno] = testo.split('-').map(Number);
  return Date.UTC(anno, mese - 1, giorno);
};
export const differenzaGiorni = (da, a) => Math.round((giornoUTC(a) - giornoUTC(da)) / 86400000);
export const aggiungiGiorni = (data, giorni) => new Date(giornoUTC(data) + giorni * 86400000).toISOString().slice(0, 10);

// Stesso giorno del mese dopo; se non esiste (es. 31 gennaio) usa l'ultimo giorno del mese
export function aggiungiUnMese(data) {
  const [anno, mese, giorno] = data.split('-').map(Number);
  const ultimoGiorno = new Date(Date.UTC(anno, mese + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anno, mese, Math.min(giorno, ultimoGiorno))).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------
// Pulizia dei valori
// ---------------------------------------------------------------------
export function normalizzaLivelli(valore) {
  let lista = valore;
  if (typeof lista === 'string') {
    try { lista = JSON.parse(lista); } catch (errore) { return null; }
  }
  if (!Array.isArray(lista)) return null;
  return [...new Set(lista.map(Number).filter((n) => LIVELLI_VALIDI.includes(n)))].sort((a, b) => a - b);
}

export function normalizzaSottolivello3(valore) {
  if (valore === null || valore === undefined || valore === '') return null;
  const numero = Number(valore);
  return SOTTOLIVELLI_3_VALIDI.includes(numero) ? numero : null;
}

const numeroONull = (valore) => (valore === null || valore === undefined || valore === '' ? null : Number(valore));

export function leggiCorpo(req) {
  const corpo = req.body;
  if (corpo && typeof corpo === 'object') return corpo;
  if (typeof corpo === 'string') {
    try {
      const letto = JSON.parse(corpo);
      return letto && typeof letto === 'object' ? letto : {};
    } catch (errore) {
      return {};
    }
  }
  return {};
}

export function ipRichiesta(req) {
  const intestazioni = req.headers || {};
  const inoltrato = String(intestazioni['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = intestazioni['x-real-ip'] || inoltrato || (req.socket && req.socket.remoteAddress) || 'sconosciuto';
  return String(ip).slice(0, 64);
}

export function urlSito(req) {
  if (process.env.URL_SITO) return process.env.URL_SITO.trim().replace(/\/+$/, '');
  // Dominio di produzione del progetto, messo da Vercel: i link nelle email non dipendono da chi fa la richiesta
  const produzione = String(process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (produzione) return `https://${produzione}`;
  const intestazioni = req.headers || {};
  const host = String(intestazioni['x-forwarded-host'] || intestazioni.host || '').split(',')[0].trim();
  if (!host) return '';
  const locale = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${locale ? 'http' : 'https'}://${host}`;
}

// ---------------------------------------------------------------------
// Database (Neon). Le tabelle si creano da sole al primo utilizzo.
// ---------------------------------------------------------------------
let eseguiQuery = null;
let schemaPronto = null;
let segretoInMemoria = null;

// Solo per le prove: sostituisce Neon con un altro database
export function impostaDatabasePerTest(funzione) {
  eseguiQuery = funzione;
  schemaPronto = null;
  segretoInMemoria = null;
}

const indirizzoDatabase = () =>
  process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL_UNPOOLED || '';

export const databaseConfigurato = () => Boolean(eseguiQuery || indirizzoDatabase());

async function query(testo, parametri = []) {
  if (!eseguiQuery) {
    const sql = neon(indirizzoDatabase());
    // Se il database non risponde entro 8 secondi si rinuncia (i clienti del codice entrano comunque)
    eseguiQuery = (t, p) => sql.query(t, p, { fetchOptions: { signal: AbortSignal.timeout(8000) } });
  }
  return eseguiQuery(testo, parametri);
}

const ISTRUZIONI_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS account (
    username TEXT PRIMARY KEY,
    username_minuscolo TEXT NOT NULL UNIQUE,
    origine TEXT NOT NULL DEFAULT 'registrato',
    password_hash TEXT,
    nome TEXT,
    email TEXT,
    telefono TEXT,
    richiesta TEXT NOT NULL DEFAULT 'in_attesa',
    livelli JSONB,
    sottolivello3 DOUBLE PRECISION,
    stato TEXT NOT NULL DEFAULT 'attivo',
    pagato_fino_al TEXT,
    giorni_congelati INTEGER,
    ip_registrazione TEXT,
    creato_il TIMESTAMPTZ NOT NULL DEFAULT now(),
    aggiornato_il TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS configurazione (
    chiave TEXT PRIMARY KEY,
    valore TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tentativi_accesso (
    chiave TEXT NOT NULL,
    quando TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS tentativi_accesso_chiave_quando ON tentativi_accesso (chiave, quando)`,
  // Dispositivi usati da ogni account (un "dispositivo" = un browser su un telefono o computer)
  `CREATE TABLE IF NOT EXISTS dispositivi (
    username_minuscolo TEXT NOT NULL,
    id_dispositivo TEXT NOT NULL,
    descrizione TEXT,
    citta TEXT,
    paese TEXT,
    impronta TEXT,
    primo_accesso TIMESTAMPTZ NOT NULL DEFAULT now(),
    ultimo_accesso TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (username_minuscolo, id_dispositivo)
  )`,
  // Registro degli accessi (riusciti e bloccati), tenuto per 90 giorni
  `CREATE TABLE IF NOT EXISTS accessi (
    username_minuscolo TEXT NOT NULL,
    id_dispositivo TEXT,
    descrizione TEXT,
    citta TEXT,
    paese TEXT,
    esito TEXT NOT NULL,
    quando TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS accessi_utente_quando ON accessi (username_minuscolo, quando)`,
  // Ultimo dispositivo con cui ogni utente è entrato (per "un dispositivo alla volta")
  `CREATE TABLE IF NOT EXISTS sessioni_attive (
    username_minuscolo TEXT PRIMARY KEY,
    id_dispositivo TEXT NOT NULL,
    dal TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE account ADD COLUMN IF NOT EXISTS limite_dispositivi INTEGER`,
  // Link per scegliere una nuova password (si salva solo l'impronta del codice, mai il codice)
  `CREATE TABLE IF NOT EXISTS recupero_password (
    token_hash TEXT PRIMARY KEY,
    username_minuscolo TEXT NOT NULL,
    scade TIMESTAMPTZ NOT NULL,
    usato_il TIMESTAMPTZ,
    ip TEXT,
    creato_il TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS recupero_password_utente ON recupero_password (username_minuscolo, creato_il)`
];

// Da aumentare ogni volta che cambiano le istruzioni qui sopra: al primo avvio le esegue di nuovo
const VERSIONE_SCHEMA = '3';

async function preparaSchema() {
  if (!schemaPronto) {
    schemaPronto = (async () => {
      // Se le tabelle sono già aggiornate basta una sola domanda al database
      try {
        const righe = await query(`SELECT valore FROM configurazione WHERE chiave = 'versione_schema'`);
        if (righe[0] && righe[0].valore === VERSIONE_SCHEMA) return;
      } catch (errore) {
        if (!/does not exist/i.test(String(errore && errore.message))) throw errore; // database non raggiungibile
      }
      for (const istruzione of ISTRUZIONI_SCHEMA) {
        try {
          await query(istruzione);
        } catch (errore) {
          // Due avvii in contemporanea possono creare la stessa tabella insieme: non è un problema
          if (!/already exists|duplicate key/i.test(String(errore && errore.message))) throw errore;
        }
      }
      await query(
        `INSERT INTO configurazione (chiave, valore) VALUES ('versione_schema', $1::text)
         ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore`,
        [VERSIONE_SCHEMA]
      );
    })().catch((errore) => {
      schemaPronto = null;
      throw errore;
    });
  }
  return schemaPronto;
}

export async function db(testo, parametri = []) {
  await preparaSchema();
  return query(testo, parametri);
}

const COLONNE = `username, username_minuscolo, origine, password_hash, nome, email, telefono, richiesta, livelli, sottolivello3,
  stato, pagato_fino_al, giorni_congelati, limite_dispositivi, extract(epoch from creato_il)::float8 AS creato_s`;

async function leggiAccount(nome) {
  const righe = await db(`SELECT ${COLONNE} FROM account WHERE username_minuscolo = lower($1::text)`, [nome]);
  return righe[0] || null;
}

// ---------------------------------------------------------------------
// Password e sessioni
// ---------------------------------------------------------------------
const scrypt = (password, sale) =>
  new Promise((risolvi, rifiuta) => crypto.scrypt(password, sale, 64, (errore, chiave) => (errore ? rifiuta(errore) : risolvi(chiave))));

export async function creaHashPassword(password) {
  const sale = crypto.randomBytes(16);
  const chiave = await scrypt(password, sale);
  return `scrypt$${sale.toString('hex')}$${chiave.toString('hex')}`;
}

export async function verificaPassword(password, hash) {
  if (typeof hash !== 'string') return false;
  const [tipo, saleHex, chiaveHex] = hash.split('$');
  if (tipo !== 'scrypt' || !saleHex || !chiaveHex) return false;
  const attesa = Buffer.from(chiaveHex, 'hex');
  const calcolata = await scrypt(password, Buffer.from(saleHex, 'hex'));
  return attesa.length === calcolata.length && crypto.timingSafeEqual(attesa, calcolata);
}

const impronta = (testo) => crypto.createHash('sha256').update(String(testo)).digest();
const testiUguali = (a, b) => crypto.timingSafeEqual(impronta(a), impronta(b));

export const passwordAdminImpostata = () => Boolean(process.env.ADMIN_PASSWORD);
// La password dell'admin esiste solo su Vercel: senza ADMIN_PASSWORD l'admin non può entrare
const passwordAdmin = () => process.env.ADMIN_PASSWORD || '';
// Se cambi ADMIN_PASSWORD, le sessioni admin aperte con quella vecchia non valgono più
const versionePasswordAdmin = () => impronta(passwordAdmin()).toString('hex').slice(0, 12);

async function segretoSessioni() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (segretoInMemoria) return segretoInMemoria;
  await db(
    `INSERT INTO configurazione (chiave, valore) VALUES ('segreto_sessioni', $1::text) ON CONFLICT (chiave) DO NOTHING`,
    [crypto.randomBytes(32).toString('hex')]
  );
  const righe = await db(`SELECT valore FROM configurazione WHERE chiave = 'segreto_sessioni'`);
  segretoInMemoria = righe[0].valore;
  return segretoInMemoria;
}

export async function creaToken(username, ore = 12, extra = {}) {
  const dati = { ...extra, u: username, exp: Date.now() + ore * 3600000 };
  if (username === ADMIN) dati.v = versionePasswordAdmin();
  const corpo = Buffer.from(JSON.stringify(dati)).toString('base64url');
  const firma = crypto.createHmac('sha256', await segretoSessioni()).update(corpo).digest('base64url');
  return `${corpo}.${firma}`;
}

export async function utenteDaToken(token) {
  const dati = await leggiToken(token);
  return dati ? dati.u : null;
}

// Restituisce il contenuto della sessione (utente, dispositivo...) se è valida e non scaduta
export async function leggiToken(token) {
  if (typeof token !== 'string' || token.length > 1000 || !token.includes('.')) return null;
  const [corpo, firma] = token.split('.');
  const attesa = crypto.createHmac('sha256', await segretoSessioni()).update(corpo).digest('base64url');
  if (!firma || firma.length !== attesa.length || !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(attesa))) return null;
  let dati;
  try {
    dati = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
  } catch (errore) {
    return null;
  }
  if (!dati || typeof dati.u !== 'string' || !(dati.exp > Date.now())) return null;
  if (dati.u === ADMIN && dati.v !== versionePasswordAdmin()) return null;
  return dati;
}

// ---------------------------------------------------------------------
// Email (Gmail). Se non è configurata, il resto funziona lo stesso.
// ---------------------------------------------------------------------
let inviaEmailPerTest = null;
let trasportoEmail = null;

// Solo per le prove: raccoglie le email invece di spedirle
export function impostaEmailPerTest(funzione) {
  inviaEmailPerTest = funzione;
}

function configurazioneEmail() {
  const utente = String(process.env.GMAIL_USER || '').trim();
  const password = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  return utente && password ? { utente, password } : null;
}

export const emailConfigurata = () => Boolean(inviaEmailPerTest || configurazioneEmail());
const indirizzoAdmin = () => String(process.env.EMAIL_ADMIN || process.env.GMAIL_USER || '').trim();
const nomeSito = () => String(process.env.NOME_SITO || 'Lot Size Calculator').trim();

export async function inviaEmail({ a, oggetto, testo }) {
  if (!a) return false;
  if (inviaEmailPerTest) return inviaEmailPerTest({ a, oggetto, testo });
  const configurazione = configurazioneEmail();
  if (!configurazione) return false;
  try {
    if (!trasportoEmail) {
      trasportoEmail = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: configurazione.utente, pass: configurazione.password },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000
      });
    }
    await trasportoEmail.sendMail({
      from: { name: nomeSito(), address: configurazione.utente },
      to: a,
      subject: oggetto,
      text: testo
    });
    return true;
  } catch (errore) {
    console.error('Invio email non riuscito:', errore && errore.message);
    trasportoEmail = null;
    return false;
  }
}

const descriviLivelli = (livelli, sottolivello3) =>
  livelli
    .map((livello) => `${livello === 3 ? NOMI_SOTTOLIVELLI_3[sottolivello3] || '$2500' : NOMI_LIVELLI[livello]} (${CAPITALI_LIVELLI[livello]})`)
    .join(', ');

// ---------------------------------------------------------------------
// Profili degli utenti
// ---------------------------------------------------------------------
// Utenti "fissi": l'admin e quelli scritti in lib/utenti.js (maiuscole e minuscole non contano)
export function trovaUtenteCodice(nome) {
  if (!nome) return null;
  const minuscolo = String(nome).toLowerCase();
  if (minuscolo === ADMIN.toLowerCase()) return ADMIN;
  if (Object.prototype.hasOwnProperty.call(DEFAULT_CREDENTIALS, nome)) return nome;
  return Object.keys(DEFAULT_CREDENTIALS).find((utente) => utente.toLowerCase() === minuscolo) || null;
}

function abbonamento(pagatoFinoAl, giorniCongelati, oggi) {
  const data = dataValida(pagatoFinoAl) ? pagatoFinoAl : null;
  return {
    pagatoFinoAl: data,
    giorniRimasti: data ? differenzaGiorni(oggi, data) : null,
    giorniCongelati: numeroONull(giorniCongelati)
  };
}

function profiloDaCodice(username, riga, oggi) {
  if (username === ADMIN) {
    return { username, origine: 'codice', livelli: [...LIVELLI_VALIDI], sottolivello3: 3, livelliDalCodice: true, stato: 'attivo', ...abbonamento(null, null, oggi) };
  }
  const livelliPannello = riga ? normalizzaLivelli(riga.livelli) : null;
  const sottolivelloPannello = riga ? normalizzaSottolivello3(riga.sottolivello3) : null;
  return {
    username,
    origine: 'codice',
    livelli: livelliPannello ?? normalizzaLivelli(USER_LEVEL_PERMISSIONS[username] || []) ?? [],
    sottolivello3: sottolivelloPannello ?? normalizzaSottolivello3(SOTTOLIVELLO_3_UTENTI[username]) ?? 3,
    livelliDalCodice: livelliPannello === null && sottolivelloPannello === null,
    stato: riga && STATI_VALIDI.includes(riga.stato) ? riga.stato : 'attivo',
    chiave: riga && riga.username_minuscolo ? riga.username_minuscolo : username.toLowerCase(),
    limiteDispositivi: riga ? limiteValido(riga.limite_dispositivi) : null,
    ...abbonamento(riga && riga.pagato_fino_al, riga && riga.giorni_congelati, oggi)
  };
}

function profiloDaRegistrazione(riga, oggi) {
  return {
    username: riga.username,
    origine: 'registrato',
    nome: riga.nome || '',
    email: riga.email || '',
    telefono: riga.telefono || '',
    richiesta: riga.richiesta,
    creato: numeroONull(riga.creato_s),
    livelli: normalizzaLivelli(riga.livelli) ?? [],
    sottolivello3: normalizzaSottolivello3(riga.sottolivello3) ?? 3,
    livelliDalCodice: false,
    stato: STATI_VALIDI.includes(riga.stato) ? riga.stato : 'attivo',
    chiave: riga.username_minuscolo || String(riga.username).toLowerCase(),
    limiteDispositivi: limiteValido(riga.limite_dispositivi),
    ...abbonamento(riga.pagato_fino_al, riga.giorni_congelati, oggi)
  };
}

// Solo quello che serve al calcolatore
const perIlBrowser = (utente) => ({
  username: utente.username,
  livelli: utente.livelli,
  sottolivello3: utente.sottolivello3,
  stato: utente.stato,
  pagatoFinoAl: utente.pagatoFinoAl,
  giorniRimasti: utente.giorniRimasti,
  giorniCongelati: utente.giorniCongelati
});

// ---------------------------------------------------------------------
// Dispositivi: limite per account, un dispositivo alla volta, registro accessi
// ---------------------------------------------------------------------
// Ogni browser riceve dal server un codice (cookie "dispositivo") che lo riconosce ai login successivi.
// Più browser dello stesso telefono o computer (Safari, Chrome, Instagram, navigazione privata)
// di solito contano come un solo dispositivo: hanno la stessa "impronta" (tipo di dispositivo,
// misure dello schermo, numero di processori, tocco).
export const LIMITE_DISPOSITIVI_PREDEFINITO = 3; // usato se nel pannello non è impostato altro
const GIORNI_DISPOSITIVO_ATTIVO = 30;            // un dispositivo non usato da 30 giorni non conta più nel limite
const ORE_SESSIONE_CLIENTE = 24 * 7;
export const NOME_COOKIE_DISPOSITIVO = 'dispositivo';

const idDispositivoValido = (id) => typeof id === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(id);
export const limiteValido = (valore) => {
  if (valore === null || valore === undefined || valore === '') return null;
  const numero = Number(valore);
  return Number.isInteger(numero) && numero >= 1 && numero <= 20 ? numero : null;
};

function sistemaDispositivo(ua, tocco = 0) {
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android' : 'Tablet Android';
  if (/Windows/i.test(ua)) return 'PC Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return tocco > 1 ? 'iPad' : 'Mac'; // l'iPad si presenta come Mac
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Linux/i.test(ua)) return 'PC Linux';
  return 'Dispositivo';
}

function browserDispositivo(ua) {
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'TikTok';
  if (/GSA\//i.test(ua)) return 'App Google';
  if (/EdgA?\/|EdgiOS/i.test(ua)) return 'Edge';
  if (/OPR\/|OPT\/|Opera/i.test(ua)) return 'Opera';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/Firefox|FxiOS/i.test(ua)) return 'Firefox';
  if (/; wv\)/i.test(ua)) return "browser di un'app";
  if (/CriOS|Chrome/i.test(ua)) return 'Chrome';
  if (/Safari/i.test(ua)) return 'Safari';
  return '';
}

// "iPhone · Safari", "PC Windows · Chrome"... ricavato dal browser
export function descriviDispositivo(userAgent = '', tocco = 0) {
  const ua = String(userAgent || '');
  const browser = browserDispositivo(ua);
  const sistema = sistemaDispositivo(ua, tocco);
  return browser ? `${sistema} · ${browser}` : sistema;
}

function calcolaImpronta(sistema, dati) {
  if (!dati || typeof dati !== 'object') return null;
  const schermo = Array.isArray(dati.schermo) ? dati.schermo.map(Number) : [];
  const core = Number(dati.core);
  const tocco = Number(dati.tocco);
  const intero = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  if (schermo.length !== 2 || !schermo.every((n) => intero(n, 20000) && n > 0) || !intero(core, 1024) || !intero(tocco, 100)) {
    return null;
  }
  const testo = [sistema, Math.min(...schermo), Math.max(...schermo), core, tocco].join('|');
  return crypto.createHash('sha256').update(testo).digest('hex').slice(0, 20);
}

export function leggiCookie(req, nome) {
  const testo = String((req.headers || {}).cookie || '');
  for (const parte of testo.split(';')) {
    const [chiave, ...resto] = parte.trim().split('=');
    if (chiave !== nome) continue;
    try {
      return decodeURIComponent(resto.join('='));
    } catch (errore) {
      return resto.join('=');
    }
  }
  return null;
}

// Il cookie dura 400 giorni (il massimo dei browser) e viene rinnovato a ogni accesso
export function cookieDispositivo(id, req) {
  const protocollo = String((req.headers || {})['x-forwarded-proto'] || '').split(',')[0].trim();
  const sicuro = protocollo === 'https' ? '; Secure' : '';
  return `${NOME_COOKIE_DISPOSITIVO}=${id}; Path=/; Max-Age=${400 * 86400}; HttpOnly; SameSite=Lax${sicuro}`;
}

// Città e paese approssimativi: li aggiunge Vercel a ogni richiesta (in locale non ci sono)
export function luogoRichiesta(req) {
  const intestazioni = req.headers || {};
  const leggi = (nome) => {
    const valore = intestazioni[nome];
    return String(Array.isArray(valore) ? valore[0] : valore || '');
  };
  let citta = leggi('x-vercel-ip-city');
  try {
    citta = decodeURIComponent(citta);
  } catch (errore) {
    /* resta com'è */
  }
  const paese = leggi('x-vercel-ip-country').slice(0, 2).toUpperCase();
  return { citta: citta.trim().slice(0, 80) || null, paese: paese || null };
}

export function contestoAccesso(req, corpo = {}) {
  const intestazioni = req.headers || {};
  const ua = String(intestazioni['user-agent'] || '');
  const impronta = corpo && typeof corpo.impronta === 'object' ? corpo.impronta : null;
  const tocco = impronta && Number.isInteger(Number(impronta.tocco)) ? Number(impronta.tocco) : 0;
  return {
    dalBrowser: true,
    idDispositivo: leggiCookie(req, NOME_COOKIE_DISPOSITIVO),
    descrizione: descriviDispositivo(ua, tocco),
    impronta: calcolaImpronta(sistemaDispositivo(ua, tocco), impronta),
    ...luogoRichiesta(req),
    indirizzoSito: urlSito(req)
  };
}

async function impostazioniDispositivi() {
  const righe = await db(`SELECT chiave, valore FROM configurazione WHERE chiave IN ('sessione_unica', 'limite_dispositivi')`);
  const valori = Object.fromEntries(righe.map((riga) => [riga.chiave, riga.valore]));
  return {
    sessioneUnica: valori.sessione_unica === undefined ? true : valori.sessione_unica === '1',
    limitePredefinito: limiteValido(valori.limite_dispositivi) ?? LIMITE_DISPOSITIVI_PREDEFINITO
  };
}

// Tempi di conservazione (sono quelli scritti nella pagina della privacy: se cambiano qui, aggiornala)
export async function pulisciDatiVecchi() {
  await db(`DELETE FROM accessi WHERE quando < now() - interval '90 days'`);
  await db(`DELETE FROM dispositivi WHERE ultimo_accesso < now() - interval '180 days'`);
  await db(`DELETE FROM recupero_password WHERE creato_il < now() - interval '7 days'`);
  await db(`DELETE FROM tentativi_accesso WHERE quando < now() - interval '1 day'`);
  await db(`DELETE FROM account WHERE origine = 'registrato' AND richiesta = 'rifiutata' AND aggiornato_il < now() - interval '30 days'`);
  // L'indirizzo IP della registrazione serve solo per il limite di 5 registrazioni al giorno
  await db(`UPDATE account SET ip_registrazione = NULL WHERE ip_registrazione IS NOT NULL AND creato_il < now() - interval '1 day'`);
}

let ultimaPulizia = 0;
async function pulisciSeServe() {
  if (Date.now() - ultimaPulizia < 3600000) return; // al massimo una volta l'ora
  ultimaPulizia = Date.now();
  try {
    await pulisciDatiVecchi();
  } catch (errore) {
    console.error('Pulizia dei dati vecchi non riuscita:', errore && errore.message);
  }
}

async function registraAccesso(username, dispositivo, esito) {
  try {
    await db(
      `INSERT INTO accessi (username_minuscolo, id_dispositivo, descrizione, citta, paese, esito)
       VALUES (lower($1::text), $2::text, $3::text, $4::text, $5::text, $6::text)`,
      [username, dispositivo.id, dispositivo.descrizione, dispositivo.citta, dispositivo.paese, esito]
    );
    // Ogni tanto cancella i dati più vecchi dei tempi di conservazione
    if (Math.random() < 0.05) await pulisciDatiVecchi();
  } catch (errore) {
    console.error('Registro degli accessi non disponibile:', errore && errore.message);
  }
}

// Al login di un cliente: riconosce il dispositivo, applica il limite e segna l'ultimo dispositivo usato
async function gestisciDispositivo(username, limitePersonale, contesto = {}) {
  const dispositivo = {
    id: idDispositivoValido(contesto.idDispositivo) ? contesto.idDispositivo : crypto.randomUUID(),
    descrizione: String(contesto.descrizione || '').slice(0, 80) || null,
    impronta: contesto.impronta || null,
    citta: contesto.citta || null,
    paese: contesto.paese || null
  };
  try {
    const impostazioni = await impostazioniDispositivi();
    const limite = limiteValido(limitePersonale) ?? impostazioni.limitePredefinito;
    const attivi = await db(
      `SELECT id_dispositivo, impronta FROM dispositivi
       WHERE username_minuscolo = lower($1::text) AND ultimo_accesso > now() - make_interval(days => $2::int)`,
      [username, GIORNI_DISPOSITIVO_ATTIVO]
    );
    const conosciuto = attivi.some((riga) => riga.id_dispositivo === dispositivo.id);
    const occupati = new Set(attivi.map((riga) => riga.impronta || `id:${riga.id_dispositivo}`));
    const stessoDispositivo = Boolean(dispositivo.impronta) && occupati.has(dispositivo.impronta);

    if (!conosciuto && !stessoDispositivo && occupati.size >= limite) {
      const giaSegnalato = (await db(
        `SELECT 1 FROM accessi WHERE username_minuscolo = lower($1::text) AND esito = 'troppi_dispositivi'
         AND quando > now() - interval '24 hours' LIMIT 1`,
        [username]
      )).length > 0;
      await registraAccesso(username, dispositivo, 'troppi_dispositivi');
      if (!giaSegnalato) {
        await inviaEmail({
          a: indirizzoAdmin(),
          oggetto: `Dispositivo in più bloccato: ${username}`,
          testo: [
            `L'account "${username}" ha provato ad accedere da un dispositivo in più rispetto al limite.`,
            '',
            `Dispositivo: ${dispositivo.descrizione || 'sconosciuto'}`,
            `Città: ${dispositivo.citta || 'sconosciuta'}${dispositivo.paese ? ` (${dispositivo.paese})` : ''}`,
            `Limite: ${limite} dispositivi`,
            '',
            'Se è un dispositivo nuovo del cliente, scollega quello vecchio dal pannello admin:',
            `${contesto.indirizzoSito || ''}/admin`
          ].join('\n')
        });
      }
      return { ok: false, motivo: 'troppi_dispositivi', limite, idDispositivo: dispositivo.id, http: 403 };
    }

    await db(
      `INSERT INTO dispositivi (username_minuscolo, id_dispositivo, descrizione, citta, paese, impronta)
       VALUES (lower($1::text), $2::text, $3::text, $4::text, $5::text, $6::text)
       ON CONFLICT (username_minuscolo, id_dispositivo) DO UPDATE SET ultimo_accesso = now(),
         descrizione = EXCLUDED.descrizione, citta = EXCLUDED.citta, paese = EXCLUDED.paese, impronta = EXCLUDED.impronta`,
      [username, dispositivo.id, dispositivo.descrizione, dispositivo.citta, dispositivo.paese, dispositivo.impronta]
    );
    await registraAccesso(username, dispositivo, 'ok');
    await db(
      `INSERT INTO sessioni_attive (username_minuscolo, id_dispositivo) VALUES (lower($1::text), $2::text)
       ON CONFLICT (username_minuscolo) DO UPDATE SET id_dispositivo = EXCLUDED.id_dispositivo, dal = now()`,
      [username, dispositivo.id]
    );
    const token = await creaToken(username, ORE_SESSIONE_CLIENTE, { d: dispositivo.id });
    return { ok: true, idDispositivo: dispositivo.id, token };
  } catch (errore) {
    // Database giù: non si blocca nessuno
    console.error('Controllo dei dispositivi non disponibile:', errore && errore.message);
    return { ok: true, idDispositivo: dispositivo.id, token: null };
  }
}

// Controllo dal calcolatore mentre è aperto: la sessione di questo dispositivo è ancora valida?
export async function verificaSessione(token) {
  if (!databaseConfigurato()) return { ok: true };
  let dati;
  try {
    dati = await leggiToken(token);
  } catch (errore) {
    return { ok: true }; // database giù: non si butta fuori nessuno
  }
  if (!dati) return { ok: false, motivo: 'sessione_scaduta', http: 401 };
  if (dati.u === ADMIN) return { ok: true };
  try {
    const username = dati.u;
    const riga = await leggiAccount(username);
    const delCodice = trovaUtenteCodice(username) === username;
    if (!delCodice && (!riga || riga.origine !== 'registrato' || riga.richiesta !== 'approvata')) {
      return { ok: false, motivo: 'sessione_scaduta', http: 401 };
    }
    const stato = riga && STATI_VALIDI.includes(riga.stato) ? riga.stato : 'attivo';
    if (stato === 'bloccato') return { ok: false, motivo: 'bloccato', http: 403 };
    if (!dati.d) return { ok: true };
    const presente = await db(
      `SELECT 1 FROM dispositivi WHERE username_minuscolo = lower($1::text) AND id_dispositivo = $2::text`,
      [username, dati.d]
    );
    if (presente.length === 0) return { ok: false, motivo: 'dispositivo_rimosso', http: 403 };
    const { sessioneUnica } = await impostazioniDispositivi();
    if (sessioneUnica) {
      const sessione = await db(`SELECT id_dispositivo FROM sessioni_attive WHERE username_minuscolo = lower($1::text)`, [username]);
      if (sessione.length > 0 && sessione[0].id_dispositivo !== dati.d) {
        // Segna nel registro che l'account era aperto su due dispositivi insieme (una volta ogni 10 minuti)
        await db(
          `INSERT INTO accessi (username_minuscolo, id_dispositivo, descrizione, citta, paese, esito)
           SELECT d.username_minuscolo, d.id_dispositivo, d.descrizione, d.citta, d.paese, 'espulso'
           FROM dispositivi d
           WHERE d.username_minuscolo = lower($1::text) AND d.id_dispositivo = $2::text
             AND NOT EXISTS (SELECT 1 FROM accessi a WHERE a.username_minuscolo = d.username_minuscolo
               AND a.id_dispositivo = d.id_dispositivo AND a.esito = 'espulso' AND a.quando > now() - interval '10 minutes')`,
          [username, dati.d]
        );
        return { ok: false, motivo: 'altro_dispositivo', http: 409 };
      }
    }
    // Tiene aggiornato l'ultimo utilizzo (al massimo una volta l'ora)
    await db(
      `UPDATE dispositivi SET ultimo_accesso = now()
       WHERE username_minuscolo = lower($1::text) AND id_dispositivo = $2::text AND ultimo_accesso < now() - interval '1 hour'`,
      [username, dati.d]
    );
    return { ok: true };
  } catch (errore) {
    console.error('Controllo della sessione non disponibile:', errore && errore.message);
    return { ok: true };
  }
}

// Dati per il pannello admin: dispositivi, ultimi accessi e segnali da controllare
async function datiDispositiviPerPannello() {
  const [dispositivi, sessioni, conteggi, citta, accessi, impostazioni] = await Promise.all([
    db(
      `SELECT username_minuscolo, id_dispositivo, descrizione, citta, paese, impronta,
              extract(epoch from primo_accesso)::float8 AS primo_s, extract(epoch from ultimo_accesso)::float8 AS ultimo_s,
              (ultimo_accesso > now() - make_interval(days => $1::int)) AS attivo
       FROM dispositivi ORDER BY ultimo_accesso DESC`,
      [GIORNI_DISPOSITIVO_ATTIVO]
    ),
    db(`SELECT username_minuscolo, id_dispositivo FROM sessioni_attive`),
    db(
      `SELECT username_minuscolo,
              count(*) FILTER (WHERE esito = 'troppi_dispositivi')::int AS bloccati,
              count(*) FILTER (WHERE esito = 'espulso' AND quando > now() - interval '7 days')::int AS insieme
       FROM accessi WHERE quando > now() - interval '30 days' GROUP BY username_minuscolo`
    ),
    db(
      `SELECT username_minuscolo, citta, paese, count(*)::int AS volte
       FROM accessi WHERE esito = 'ok' AND citta IS NOT NULL AND quando > now() - interval '30 days'
       GROUP BY username_minuscolo, citta, paese ORDER BY volte DESC, citta`
    ),
    db(
      `SELECT username_minuscolo, descrizione, citta, paese, esito, extract(epoch from quando)::float8 AS quando_s
       FROM (SELECT *, row_number() OVER (PARTITION BY username_minuscolo ORDER BY quando DESC) AS n
             FROM accessi WHERE quando > now() - interval '30 days') ultimi
       WHERE n <= 15 ORDER BY quando DESC`
    ),
    impostazioniDispositivi()
  ]);
  const perUtente = new Map();
  const di = (chiave) => {
    if (!perUtente.has(chiave)) {
      perUtente.set(chiave, { righe: [], attivo: null, bloccati: 0, insieme: 0, citta: [], accessi: [] });
    }
    return perUtente.get(chiave);
  };
  dispositivi.forEach((riga) => di(riga.username_minuscolo).righe.push(riga));
  sessioni.forEach((riga) => { di(riga.username_minuscolo).attivo = riga.id_dispositivo; });
  conteggi.forEach((riga) => Object.assign(di(riga.username_minuscolo), { bloccati: Number(riga.bloccati) || 0, insieme: Number(riga.insieme) || 0 }));
  citta.forEach((riga) => di(riga.username_minuscolo).citta.push({ citta: riga.citta, paese: riga.paese, volte: Number(riga.volte) || 0 }));
  accessi.forEach((riga) => di(riga.username_minuscolo).accessi.push({
    descrizione: riga.descrizione, citta: riga.citta, paese: riga.paese, esito: riga.esito, quando: numeroONull(riga.quando_s)
  }));
  return { perUtente, impostazioni };
}

// Raggruppa i browser dello stesso dispositivo (stessa impronta) come li conta il limite
function riepilogoDispositivi(dati, limitePersonale, impostazioni) {
  const gruppi = new Map();
  for (const riga of dati ? dati.righe : []) {
    const chiave = riga.impronta || `id:${riga.id_dispositivo}`;
    if (!gruppi.has(chiave)) {
      gruppi.set(chiave, { chiave, ids: [], descrizioni: [], citta: riga.citta, paese: riga.paese, ultimo: null, primo: null, attivo: false, inUso: false });
    }
    const gruppo = gruppi.get(chiave);
    gruppo.ids.push(riga.id_dispositivo);
    if (riga.descrizione && !gruppo.descrizioni.includes(riga.descrizione)) gruppo.descrizioni.push(riga.descrizione);
    const ultimo = numeroONull(riga.ultimo_s);
    const primo = numeroONull(riga.primo_s);
    if (ultimo !== null && (gruppo.ultimo === null || ultimo > gruppo.ultimo)) gruppo.ultimo = ultimo;
    if (primo !== null && (gruppo.primo === null || primo < gruppo.primo)) gruppo.primo = primo;
    if (riga.attivo === true || riga.attivo === 't') gruppo.attivo = true;
    if (dati.attivo === riga.id_dispositivo) gruppo.inUso = true;
  }
  const elenco = [...gruppi.values()].sort((a, b) => (b.ultimo || 0) - (a.ultimo || 0));
  return {
    limite: limiteValido(limitePersonale),
    limiteEffettivo: limiteValido(limitePersonale) ?? impostazioni.limitePredefinito,
    usati: elenco.filter((gruppo) => gruppo.attivo).length,
    gruppi: elenco,
    bloccati30: dati ? dati.bloccati : 0,
    insieme7: dati ? dati.insieme : 0,
    citta: dati ? dati.citta : [],
    accessi: dati ? dati.accessi : []
  };
}

// ---------------------------------------------------------------------
// Accesso
// ---------------------------------------------------------------------
const MAX_TENTATIVI_IP = 10;      // tentativi sbagliati in 15 minuti dalla stessa connessione
const MAX_TENTATIVI_UTENTE = 20;  // tentativi sbagliati in 15 minuti sullo stesso username
const CREDENZIALI_ERRATE = { ok: false, motivo: 'credenziali', http: 401 };

async function troppiTentativi(ip, nome) {
  const righe = await db(
    `SELECT count(*) FILTER (WHERE chiave = $1::text)::int AS per_ip,
            count(*) FILTER (WHERE chiave = $2::text)::int AS per_utente
     FROM tentativi_accesso
     WHERE quando > now() - interval '15 minutes' AND chiave IN ($1::text, $2::text)`,
    [`ip:${ip}`, `u:${nome.toLowerCase()}`]
  );
  const conteggi = righe[0] || {};
  return Number(conteggi.per_ip) >= MAX_TENTATIVI_IP || Number(conteggi.per_utente) >= MAX_TENTATIVI_UTENTE;
}

async function registraTentativoSbagliato(ip, nome) {
  try {
    await db(`INSERT INTO tentativi_accesso (chiave) VALUES ($1::text), ($2::text)`, [`ip:${ip}`, `u:${nome.toLowerCase()}`]);
    await db(`DELETE FROM tentativi_accesso WHERE quando < now() - interval '1 day'`);
  } catch (errore) {
    console.error('Registro dei tentativi non disponibile:', errore && errore.message);
  }
}

async function tokenAdmin(username, conDatabase) {
  if (username !== ADMIN || (!conDatabase && !process.env.SESSION_SECRET)) return null;
  try {
    return await creaToken(username);
  } catch (errore) {
    console.error('Sessione admin non creata:', errore && errore.message);
    return null;
  }
}

// Cliente entrato: controlla il dispositivo (limite e "uno alla volta") e prepara la sessione
async function accessoCliente(utente, conDatabase, contesto) {
  const risposta = { ok: true, utente: perIlBrowser(utente), token: null };
  if (!conDatabase) return risposta; // database giù: niente controlli, si entra
  // Senza i dati del browser (es. pages/api/login.js non ancora aggiornato) i dispositivi non si contano
  if (!contesto || !contesto.dalBrowser) return risposta;
  const esito = await gestisciDispositivo(utente.username, utente.limiteDispositivi, contesto);
  if (!esito.ok) return esito;
  return { ...risposta, token: esito.token, idDispositivo: esito.idDispositivo };
}

export async function verificaAccesso(usernameInserito, passwordInserita, ip = 'sconosciuto', contesto = {}) {
  const nome = String(usernameInserito ?? '').normalize('NFC').trim();
  const password = String(passwordInserita ?? '');
  if (!nome || !password || nome.length > 60 || password.length > 200) return CREDENZIALI_ERRATE;
  const oggi = oggiItalia();
  let conDatabase = databaseConfigurato();

  if (conDatabase) {
    try {
      if (await troppiTentativi(ip, nome)) return { ok: false, motivo: 'troppi_tentativi', http: 429 };
    } catch (errore) {
      // Database giù: per questa richiesta non si riprova (i clienti del codice entrano lo stesso)
      console.error('Controllo dei tentativi non disponibile:', errore && errore.message);
      if (!trovaUtenteCodice(nome)) return { ok: false, motivo: 'servizio', http: 503 };
      conDatabase = false;
    }
  }

  // 1) L'admin e gli utenti scritti in lib/utenti.js
  const utenteCodice = trovaUtenteCodice(nome);
  if (utenteCodice === ADMIN && !passwordAdminImpostata()) return { ok: false, motivo: 'admin_non_configurato', http: 503 };
  if (utenteCodice) {
    const passwordGiusta = utenteCodice === ADMIN ? passwordAdmin() : DEFAULT_CREDENTIALS[utenteCodice];
    if (!testiUguali(password, passwordGiusta)) {
      if (conDatabase) await registraTentativoSbagliato(ip, nome);
      return CREDENZIALI_ERRATE;
    }
    let riga = null;
    if (conDatabase && utenteCodice !== ADMIN) {
      try {
        riga = await leggiAccount(utenteCodice);
        if (riga && riga.origine !== 'codice') riga = null;
      } catch (errore) {
        // Database irraggiungibile: i clienti già presenti entrano comunque con i valori del codice
        console.error('Database non raggiungibile, uso i valori del codice:', errore && errore.message);
        conDatabase = false;
      }
    }
    const utente = profiloDaCodice(utenteCodice, riga, oggi);
    if (utente.stato === 'bloccato') return { ok: false, motivo: 'bloccato', http: 403 };
    if (utenteCodice === ADMIN) {
      return { ok: true, utente: perIlBrowser(utente), token: await tokenAdmin(utenteCodice, conDatabase) };
    }
    return accessoCliente(utente, conDatabase, contesto);
  }

  // 2) Utenti registrati dal sito
  if (!conDatabase) return CREDENZIALI_ERRATE;
  let riga;
  try {
    riga = await leggiAccount(nome);
  } catch (errore) {
    console.error('Database non raggiungibile:', errore && errore.message);
    return { ok: false, motivo: 'servizio', http: 503 };
  }
  const passwordGiusta = Boolean(riga) && riga.origine === 'registrato' && (await verificaPassword(password, riga.password_hash));
  if (!passwordGiusta) {
    await registraTentativoSbagliato(ip, nome);
    return CREDENZIALI_ERRATE;
  }
  if (riga.richiesta === 'in_attesa') return { ok: false, motivo: 'in_attesa', http: 403 };
  if (riga.richiesta !== 'approvata') return { ok: false, motivo: 'rifiutata', http: 403 };
  const utente = profiloDaRegistrazione(riga, oggi);
  if (utente.stato === 'bloccato') return { ok: false, motivo: 'bloccato', http: 403 };
  return accessoCliente(utente, true, contesto);
}

// ---------------------------------------------------------------------
// Registrazione
// ---------------------------------------------------------------------
// Username e password sono liberi: l'unica regola è che lo username non sia già usato
// (maiuscole e minuscole non contano). Al massimo 20 caratteri per ciascuno.
const MAX_LUNGHEZZA_USERNAME = 20;
const MAX_LUNGHEZZA_PASSWORD = 20;
const MAX_REGISTRAZIONI_IP = 5; // al giorno dalla stessa connessione
const errore400 = (errore) => ({ ok: false, http: 400, errore });
const USERNAME_NON_DISPONIBILE = { ok: false, http: 409, errore: 'Questo username non è disponibile: scegline un altro.' };

export async function registraUtente(dati, ip = 'sconosciuto', indirizzoSito = '') {
  if (!databaseConfigurato()) {
    return { ok: false, http: 503, errore: 'La registrazione non è ancora attiva. Riprova più tardi.' };
  }
  const d = dati || {};
  if (d.sito) return { ok: true }; // campo nascosto: lo compilano solo i programmi automatici

  const username = String(d.username ?? '').normalize('NFC').trim();
  const password = String(d.password ?? '');
  const nome = String(d.nome ?? '').trim().replace(/\s+/g, ' ');
  const email = String(d.email ?? '').trim().toLowerCase();
  const telefono = String(d.telefono ?? '').trim();
  const cifreTelefono = telefono.replace(/\D/g, '');

  if (nome.length < 2 || nome.length > 80) return errore400('Inserisci nome e cognome.');
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return errore400('Inserisci un indirizzo email valido.');
  if (!/^[+\d][\d\s().-]*$/.test(telefono) || cifreTelefono.length < 6 || cifreTelefono.length > 15) {
    return errore400('Inserisci un numero di telefono valido.');
  }
  if (!username) return errore400('Scegli uno username.');
  if (username.length > MAX_LUNGHEZZA_USERNAME) return errore400(`Lo username può avere al massimo ${MAX_LUNGHEZZA_USERNAME} caratteri.`);
  if (!password) return errore400('Scegli una password.');
  if (password.length > MAX_LUNGHEZZA_PASSWORD) return errore400(`La password può avere al massimo ${MAX_LUNGHEZZA_PASSWORD} caratteri.`);
  // Già usato: da un utente del codice, dall'admin o da un altro registrato (controllato dal database)
  if (trovaUtenteCodice(username)) return USERNAME_NON_DISPONIBILE;

  try {
    const recenti = await db(
      `SELECT count(*)::int AS n FROM account WHERE ip_registrazione = $1::text AND creato_il > now() - interval '1 day'`,
      [ip]
    );
    if (Number(recenti[0] && recenti[0].n) >= MAX_REGISTRAZIONI_IP) {
      return { ok: false, http: 429, errore: 'Troppe richieste da questa connessione: riprova domani.' };
    }
    const hash = await creaHashPassword(password);
    const inseriti = await db(
      `INSERT INTO account (username, username_minuscolo, origine, password_hash, nome, email, telefono, richiesta, ip_registrazione)
       VALUES ($1::text, lower($1::text), 'registrato', $2::text, $3::text, $4::text, $5::text, 'in_attesa', $6::text)
       ON CONFLICT DO NOTHING
       RETURNING username`,
      [username, hash, nome, email, telefono, ip]
    );
    if (inseriti.length === 0) return USERNAME_NON_DISPONIBILE;
  } catch (errore) {
    console.error('Registrazione non riuscita:', errore && errore.message);
    return { ok: false, http: 503, errore: 'Servizio momentaneamente non disponibile, riprova tra poco.' };
  }

  await inviaEmail({
    a: indirizzoAdmin(),
    oggetto: `Nuova richiesta di accesso: ${username}`,
    testo: [
      'È arrivata una nuova richiesta di accesso al sito.',
      '',
      `Nome: ${nome}`,
      `Username: ${username}`,
      `Email: ${email}`,
      `Telefono: ${telefono}`,
      '',
      `Per approvarla apri il pannello admin: ${indirizzoSito}/admin`
    ].join('\n')
  });
  return { ok: true };
}

// ---------------------------------------------------------------------
// Recupero password (solo utenti registrati: quelli del codice li gestisce l'admin)
// ---------------------------------------------------------------------
const MINUTI_LINK_RECUPERO = 60;
const MAX_RICHIESTE_RECUPERO_IP = 5;   // richieste all'ora dalla stessa connessione
const MAX_EMAIL_RECUPERO_ACCOUNT = 3;  // email all'ora per lo stesso account
const impronteToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const tokenRecuperoValido = (token) => typeof token === 'string' && /^[A-Za-z0-9_-]{40,60}$/.test(token);
const LINK_NON_VALIDO = {
  ok: false,
  motivo: 'link_non_valido',
  http: 400,
  errore: 'Questo link non è più valido: dura 1 ora e si può usare una volta sola. Chiedine uno nuovo.'
};
const RECUPERO_NON_DISPONIBILE = {
  ok: false,
  motivo: 'non_disponibile',
  http: 503,
  errore: 'Il recupero della password non è disponibile in questo momento: scrivici e ti aiutiamo.'
};

// "Password dimenticata?": manda un link per scegliere una nuova password.
// La risposta è la stessa sia che l'account esista sia che non esista.
export async function richiediRecupero(identificativoInserito, ip = 'sconosciuto', indirizzoSito = '') {
  const identificativo = String(identificativoInserito ?? '').normalize('NFC').trim();
  if (!identificativo) return errore400('Scrivi la tua email o il tuo username.');
  if (identificativo.length > 120) return errore400('Email o username troppo lunghi.');
  if (!databaseConfigurato() || !emailConfigurata()) return RECUPERO_NON_DISPONIBILE;

  const chiaveIp = `recupero-ip:${ip}`;
  const [conteggio] = await db(
    `SELECT count(*)::int AS n FROM tentativi_accesso WHERE chiave = $1::text AND quando > now() - interval '1 hour'`,
    [chiaveIp]
  );
  if (Number(conteggio && conteggio.n) >= MAX_RICHIESTE_RECUPERO_IP) {
    return { ok: false, motivo: 'troppe_richieste', http: 429, errore: 'Troppe richieste: riprova tra un\'ora.' };
  }
  await db(`INSERT INTO tentativi_accesso (chiave) VALUES ($1::text)`, [chiaveIp]);
  await db(`DELETE FROM recupero_password WHERE creato_il < now() - interval '7 days'`);

  const trovati = await db(
    `SELECT username, nome, email FROM account
     WHERE origine = 'registrato' AND richiesta = 'approvata' AND coalesce(email, '') <> ''
       AND (lower(email) = lower($1::text) OR username_minuscolo = lower($1::text))
     ORDER BY creato_il LIMIT 5`,
    [identificativo]
  );
  let nonInviate = 0;
  for (const riga of trovati) {
    const [recenti] = await db(
      `SELECT count(*)::int AS n FROM recupero_password
       WHERE username_minuscolo = lower($1::text) AND creato_il > now() - interval '1 hour'`,
      [riga.username]
    );
    if (Number(recenti && recenti.n) >= MAX_EMAIL_RECUPERO_ACCOUNT) continue; // troppe email: si salta in silenzio
    const token = crypto.randomBytes(32).toString('base64url');
    await db(
      `INSERT INTO recupero_password (token_hash, username_minuscolo, scade, ip)
       VALUES ($1::text, lower($2::text), now() + make_interval(mins => $3::int), $4::text)`,
      [impronteToken(token), riga.username, MINUTI_LINK_RECUPERO, ip]
    );
    const inviata = await inviaEmail({
      a: riga.email,
      oggetto: 'Scegli una nuova password',
      testo: [
        `Ciao ${riga.nome || riga.username},`,
        '',
        'abbiamo ricevuto una richiesta per cambiare la password del tuo account.',
        '',
        `Il tuo username è: ${riga.username}`,
        '',
        'Per scegliere una nuova password apri questo link entro 1 ora:',
        `${indirizzoSito}/recupero?token=${token}`,
        '',
        'Se non sei stato tu, ignora questa email: la tua password resta quella di sempre.'
      ].join('\n')
    });
    if (!inviata) nonInviate += 1;
  }
  if (nonInviate > 0) {
    return { ok: false, motivo: 'email', http: 503, errore: 'Non siamo riusciti a mandare l\'email: riprova tra poco o scrivici.' };
  }
  return { ok: true };
}

// Apertura del link: dice per quale username si sta scegliendo la password (il link resta valido)
export async function controllaRecupero(token) {
  if (!databaseConfigurato() || !tokenRecuperoValido(token)) return LINK_NON_VALIDO;
  const righe = await db(
    `SELECT a.username FROM recupero_password r
     JOIN account a ON a.username_minuscolo = r.username_minuscolo
     WHERE r.token_hash = $1::text AND r.usato_il IS NULL AND r.scade > now()
       AND a.origine = 'registrato' AND a.richiesta = 'approvata'`,
    [impronteToken(token)]
  );
  return righe.length ? { ok: true, username: righe[0].username } : LINK_NON_VALIDO;
}

// Nuova password scelta dal cliente: il link si usa una volta sola
export async function impostaPasswordDaRecupero(token, passwordInserita) {
  const password = String(passwordInserita ?? '');
  if (!password) return errore400('Scegli una password.');
  if (password.length > MAX_LUNGHEZZA_PASSWORD) return errore400(`La password può avere al massimo ${MAX_LUNGHEZZA_PASSWORD} caratteri.`);
  if (!databaseConfigurato() || !tokenRecuperoValido(token)) return LINK_NON_VALIDO;
  const usati = await db(
    `UPDATE recupero_password SET usato_il = now()
     WHERE token_hash = $1::text AND usato_il IS NULL AND scade > now()
     RETURNING username_minuscolo`,
    [impronteToken(token)]
  );
  if (usati.length === 0) return LINK_NON_VALIDO;
  const chiave = usati[0].username_minuscolo;
  const aggiornati = await db(
    `UPDATE account SET password_hash = $2::text, aggiornato_il = now()
     WHERE username_minuscolo = $1::text AND origine = 'registrato' AND richiesta = 'approvata'
     RETURNING username`,
    [chiave, await creaHashPassword(password)]
  );
  if (aggiornati.length === 0) return LINK_NON_VALIDO;
  const { username } = aggiornati[0];
  // Gli altri link ancora aperti non servono più; e se aveva sbagliato troppe volte, può entrare subito
  await db(`UPDATE recupero_password SET usato_il = now() WHERE username_minuscolo = $1::text AND usato_il IS NULL`, [chiave]);
  await db(`DELETE FROM tentativi_accesso WHERE chiave = $1::text`, [`u:${username.toLowerCase()}`]);
  return { ok: true, username };
}

// ---------------------------------------------------------------------
// Pannello admin
// ---------------------------------------------------------------------
const erroreAdmin = (errore, http = 400) => ({ ok: false, http, errore });

async function elencoAdmin() {
  await pulisciSeServe();
  const oggi = oggiItalia();
  const righe = await db(`SELECT ${COLONNE} FROM account ORDER BY creato_il`);
  const righeCodice = new Map(righe.filter((r) => r.origine === 'codice').map((r) => [r.username, r]));
  const registrati = righe.filter((r) => r.origine === 'registrato');
  const utenti = [
    ...Object.keys(DEFAULT_CREDENTIALS)
      .filter((username) => username !== ADMIN)
      .map((username) => profiloDaCodice(username, righeCodice.get(username) || null, oggi)),
    ...registrati.filter((r) => r.richiesta === 'approvata').map((r) => profiloDaRegistrazione(r, oggi))
  ].sort((a, b) => a.username.localeCompare(b.username, 'it', { sensitivity: 'base' }));
  let impostazioniDispositivi = { sessioneUnica: true, limitePredefinito: LIMITE_DISPOSITIVI_PREDEFINITO };
  try {
    const { perUtente, impostazioni } = await datiDispositiviPerPannello();
    impostazioniDispositivi = impostazioni;
    for (const utente of utenti) {
      utente.dispositivi = riepilogoDispositivi(perUtente.get(utente.chiave), utente.limiteDispositivi, impostazioni);
    }
  } catch (errore) {
    console.error('Dati dei dispositivi non disponibili:', errore && errore.message);
  }
  return {
    oggi,
    utenti,
    impostazioniDispositivi,
    richieste: registrati.filter((r) => r.richiesta === 'in_attesa').map((r) => profiloDaRegistrazione(r, oggi)),
    rifiutate: registrati.filter((r) => r.richiesta === 'rifiutata').map((r) => profiloDaRegistrazione(r, oggi)),
    avvisi: { email: emailConfigurata(), passwordAdmin: passwordAdminImpostata() }
  };
}

// Trova l'utente su cui agire. Per quelli del codice crea la riga nel database la prima volta.
async function bersaglio(nome) {
  if (String(nome || '').toLowerCase() === ADMIN.toLowerCase()) return null; // l'admin non si modifica dal pannello
  const utenteCodice = Object.prototype.hasOwnProperty.call(DEFAULT_CREDENTIALS, String(nome)) ? String(nome) : null;
  if (utenteCodice) {
    await db(
      `INSERT INTO account (username, username_minuscolo, origine, richiesta)
       VALUES ($1::text, lower($1::text), 'codice', 'approvata')
       ON CONFLICT DO NOTHING`,
      [utenteCodice]
    );
    const riga = await leggiAccount(utenteCodice);
    return riga && riga.origine === 'codice' ? { tipo: 'codice', riga } : null;
  }
  const riga = await leggiAccount(String(nome || ''));
  return riga && riga.origine === 'registrato' && riga.richiesta === 'approvata' ? { tipo: 'registrato', riga } : null;
}

function generaPassword() {
  const caratteri = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let password = '';
  for (let i = 0; i < 10; i += 1) password += caratteri[crypto.randomInt(caratteri.length)];
  return password;
}

export async function azioneAdmin(azione, dati = {}, indirizzoSito = '') {
  const oggi = oggiItalia();
  const username = String(dati.username ?? '');

  if (azione === 'elenco') return { ok: true, ...(await elencoAdmin()) };

  if (azione === 'impostaDispositivi') {
    // Impostazioni generali: "un dispositivo alla volta" e limite predefinito di dispositivi
    if (dati.sessioneUnica !== undefined) {
      if (typeof dati.sessioneUnica !== 'boolean') return erroreAdmin('Valore non valido.');
      await db(
        `INSERT INTO configurazione (chiave, valore) VALUES ('sessione_unica', $1::text)
         ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore`,
        [dati.sessioneUnica ? '1' : '0']
      );
    }
    if (dati.limitePredefinito !== undefined) {
      const limite = limiteValido(dati.limitePredefinito);
      if (limite === null) return erroreAdmin('Il limite deve essere un numero da 1 a 20.');
      await db(
        `INSERT INTO configurazione (chiave, valore) VALUES ('limite_dispositivi', $1::text)
         ON CONFLICT (chiave) DO UPDATE SET valore = EXCLUDED.valore`,
        [String(limite)]
      );
    }
    return { ok: true };
  }

  if (azione === 'approva') {
    const livelli = normalizzaLivelli(dati.livelli) || [];
    if (livelli.length === 0) return erroreAdmin('Scegli almeno un livello.');
    const sottolivello3 = livelli.includes(3) ? normalizzaSottolivello3(dati.sottolivello3) ?? 3 : null;
    const scadenza = dati.pagatoFinoAl ? dati.pagatoFinoAl : null;
    if (scadenza && !dataValida(scadenza)) return erroreAdmin('La data di scadenza non è valida.');
    const righe = await db(
      `UPDATE account
       SET richiesta = 'approvata', livelli = $2::jsonb, sottolivello3 = $3::float8, pagato_fino_al = $4::text,
           giorni_congelati = NULL, stato = 'attivo', aggiornato_il = now()
       WHERE username_minuscolo = lower($1::text) AND origine = 'registrato' AND richiesta IN ('in_attesa', 'rifiutata')
       RETURNING ${COLONNE}`,
      [username, JSON.stringify(livelli), sottolivello3, scadenza]
    );
    if (righe.length === 0) return erroreAdmin('Richiesta non trovata: forse è già stata gestita.', 404);
    const utente = profiloDaRegistrazione(righe[0], oggi);
    const emailInviata = await inviaEmail({
      a: utente.email,
      oggetto: 'Il tuo accesso è attivo',
      testo: [
        `Ciao ${utente.nome},`,
        '',
        `il tuo account "${utente.username}" è stato attivato.`,
        `Livelli disponibili: ${descriviLivelli(utente.livelli, utente.sottolivello3)}`,
        '',
        `Accedi da qui: ${indirizzoSito}`,
        'Se dimentichi la password, puoi sceglierne una nuova da "Password dimenticata?" nella pagina di accesso.',
        `Termini di utilizzo del servizio: ${indirizzoSito}/termini`,
        '',
        'A presto!'
      ].join('\n')
    });
    return { ok: true, emailInviata };
  }

  if (azione === 'rifiuta') {
    const righe = await db(
      `UPDATE account SET richiesta = 'rifiutata', aggiornato_il = now()
       WHERE username_minuscolo = lower($1::text) AND origine = 'registrato' AND richiesta = 'in_attesa'
       RETURNING username`,
      [username]
    );
    return righe.length ? { ok: true } : erroreAdmin('Richiesta non trovata: forse è già stata gestita.', 404);
  }

  if (azione === 'elimina') {
    // Account registrati dal sito (anche su richiesta del cliente): si cancellano anche i dati collegati
    const righe = await db(
      `DELETE FROM account WHERE username_minuscolo = lower($1::text) AND origine = 'registrato' RETURNING username`,
      [username]
    );
    if (!righe.length) return erroreAdmin('Si possono eliminare solo gli account registrati dal sito.', 404);
    await db(`DELETE FROM dispositivi WHERE username_minuscolo = lower($1::text)`, [username]);
    await db(`DELETE FROM accessi WHERE username_minuscolo = lower($1::text)`, [username]);
    await db(`DELETE FROM sessioni_attive WHERE username_minuscolo = lower($1::text)`, [username]);
    await db(`DELETE FROM recupero_password WHERE username_minuscolo = lower($1::text)`, [username]);
    await db(`DELETE FROM tentativi_accesso WHERE chiave = $1::text`, [`u:${righe[0].username.toLowerCase()}`]);
    return { ok: true };
  }

  // Da qui in poi: azioni su un utente attivo (del codice o registrato e approvato)
  const trovato = await bersaglio(username);
  if (!trovato) return erroreAdmin('Utente non trovato.', 404);
  const { riga } = trovato;
  const statoAttuale = STATI_VALIDI.includes(riga.stato) ? riga.stato : 'attivo';

  if (azione === 'salvaLivelli') {
    const livelli = normalizzaLivelli(dati.livelli) || [];
    if (livelli.length === 0) return erroreAdmin('Scegli almeno un livello.');
    const sottolivello3 = normalizzaSottolivello3(dati.sottolivello3) ?? 3;
    await db(
      `UPDATE account SET livelli = $2::jsonb, sottolivello3 = $3::float8, aggiornato_il = now() WHERE username = $1::text`,
      [riga.username, JSON.stringify(livelli), sottolivello3]
    );
    return { ok: true };
  }

  if (azione === 'ripristinaCodice') {
    if (trovato.tipo !== 'codice') return erroreAdmin('Vale solo per gli utenti scritti nel codice.');
    await db(`UPDATE account SET livelli = NULL, sottolivello3 = NULL, aggiornato_il = now() WHERE username = $1::text`, [riga.username]);
    return { ok: true };
  }

  if (azione === 'impostaStato') {
    const stato = String(dati.stato || '');
    if (!STATI_VALIDI.includes(stato)) return erroreAdmin('Stato non valido.');
    if (stato === statoAttuale) return { ok: true };
    let pagatoFinoAl = dataValida(riga.pagato_fino_al) ? riga.pagato_fino_al : null;
    let giorniCongelati = numeroONull(riga.giorni_congelati);
    if (stato === 'uscita') {
      // In uscita la scadenza si ferma: si tengono da parte i giorni che mancavano
      if (pagatoFinoAl) {
        giorniCongelati = differenzaGiorni(oggi, pagatoFinoAl);
        pagatoFinoAl = null;
      }
    } else if (statoAttuale === 'uscita' && giorniCongelati !== null) {
      // Torna attivo: i giorni tenuti da parte ripartono da oggi
      pagatoFinoAl = aggiungiGiorni(oggi, giorniCongelati);
      giorniCongelati = null;
    }
    await db(
      `UPDATE account SET stato = $2::text, pagato_fino_al = $3::text, giorni_congelati = $4::int, aggiornato_il = now()
       WHERE username = $1::text`,
      [riga.username, stato, pagatoFinoAl, giorniCongelati]
    );
    return { ok: true };
  }

  if (azione === 'impostaScadenza' || azione === 'rinnova') {
    if (statoAttuale === 'uscita') {
      return erroreAdmin("In modalità uscita la scadenza è ferma: rimetti l'utente attivo per cambiarla.");
    }
    let nuovaData = null;
    if (azione === 'rinnova') {
      nuovaData = aggiungiUnMese(dataValida(riga.pagato_fino_al) ? riga.pagato_fino_al : oggi);
    } else if (dati.data) {
      if (!dataValida(dati.data)) return erroreAdmin('La data non è valida.');
      nuovaData = dati.data;
    }
    await db(
      `UPDATE account SET pagato_fino_al = $2::text, giorni_congelati = NULL, aggiornato_il = now() WHERE username = $1::text`,
      [riga.username, nuovaData]
    );
    return { ok: true, pagatoFinoAl: nuovaData };
  }

  if (azione === 'scollegaDispositivi') {
    // ids: i codici dei browser da scollegare; senza ids si scollegano tutti i dispositivi dell'utente
    const tutti = !Array.isArray(dati.ids);
    const ids = tutti ? [] : dati.ids.filter((id) => typeof id === 'string').slice(0, 100);
    if (!tutti && ids.length === 0) return erroreAdmin('Nessun dispositivo indicato.');
    if (tutti) {
      await db(`DELETE FROM dispositivi WHERE username_minuscolo = lower($1::text)`, [riga.username]);
      await db(`DELETE FROM sessioni_attive WHERE username_minuscolo = lower($1::text)`, [riga.username]);
    } else {
      await db(`DELETE FROM dispositivi WHERE username_minuscolo = lower($1::text) AND id_dispositivo = ANY($2::text[])`, [riga.username, ids]);
      await db(`DELETE FROM sessioni_attive WHERE username_minuscolo = lower($1::text) AND id_dispositivo = ANY($2::text[])`, [riga.username, ids]);
    }
    return { ok: true };
  }

  if (azione === 'impostaLimiteDispositivi') {
    const limite = limiteValido(dati.limite);
    if (dati.limite !== null && dati.limite !== '' && dati.limite !== undefined && limite === null) {
      return erroreAdmin('Il limite deve essere un numero da 1 a 20.');
    }
    await db(`UPDATE account SET limite_dispositivi = $2::int, aggiornato_il = now() WHERE username = $1::text`, [riga.username, limite]);
    return { ok: true };
  }

  if (azione === 'resetPassword') {
    if (trovato.tipo !== 'registrato') return erroreAdmin('La password degli utenti del codice si cambia in lib/utenti.js.');
    const nuovaPassword = generaPassword();
    await db(`UPDATE account SET password_hash = $2::text, aggiornato_il = now() WHERE username = $1::text`, [
      riga.username,
      await creaHashPassword(nuovaPassword)
    ]);
    // I link di recupero ancora aperti non servono più
    await db(`UPDATE recupero_password SET usato_il = now() WHERE username_minuscolo = lower($1::text) AND usato_il IS NULL`, [riga.username]);
    const emailInviata = await inviaEmail({
      a: riga.email,
      oggetto: 'La tua nuova password',
      testo: [
        `Ciao ${riga.nome || riga.username},`,
        '',
        'ecco i nuovi dati per accedere al sito:',
        '',
        `Username: ${riga.username}`,
        `Password: ${nuovaPassword}`,
        '',
        `Accedi da qui: ${indirizzoSito}`,
        'Se vuoi sceglierne una tua, usa "Password dimenticata?" nella pagina di accesso.'
      ].join('\n')
    });
    return { ok: true, password: nuovaPassword, emailInviata };
  }

  return erroreAdmin('Azione sconosciuta.');
}
