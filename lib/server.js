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
  `CREATE INDEX IF NOT EXISTS tentativi_accesso_chiave_quando ON tentativi_accesso (chiave, quando)`
];

async function preparaSchema() {
  if (!schemaPronto) {
    schemaPronto = (async () => {
      for (const istruzione of ISTRUZIONI_SCHEMA) {
        try {
          await query(istruzione);
        } catch (errore) {
          // Due avvii in contemporanea possono creare la stessa tabella insieme: non è un problema
          if (!/already exists|duplicate key/i.test(String(errore && errore.message))) throw errore;
        }
      }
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

const COLONNE = `username, origine, password_hash, nome, email, telefono, richiesta, livelli, sottolivello3,
  stato, pagato_fino_al, giorni_congelati, extract(epoch from creato_il)::float8 AS creato_s`;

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

export async function creaToken(username, ore = 12) {
  const dati = { u: username, exp: Date.now() + ore * 3600000 };
  if (username === ADMIN) dati.v = versionePasswordAdmin();
  const corpo = Buffer.from(JSON.stringify(dati)).toString('base64url');
  const firma = crypto.createHmac('sha256', await segretoSessioni()).update(corpo).digest('base64url');
  return `${corpo}.${firma}`;
}

export async function utenteDaToken(token) {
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
  return dati.u;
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

export async function verificaAccesso(usernameInserito, passwordInserita, ip = 'sconosciuto') {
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
      }
    }
    const utente = profiloDaCodice(utenteCodice, riga, oggi);
    if (utente.stato === 'bloccato') return { ok: false, motivo: 'bloccato', http: 403 };
    return { ok: true, utente: perIlBrowser(utente), token: await tokenAdmin(utenteCodice, conDatabase) };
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
  return { ok: true, utente: perIlBrowser(utente), token: null };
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
// Pannello admin
// ---------------------------------------------------------------------
const erroreAdmin = (errore, http = 400) => ({ ok: false, http, errore });

async function elencoAdmin() {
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
  return {
    oggi,
    utenti,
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
    const righe = await db(
      `DELETE FROM account
       WHERE username_minuscolo = lower($1::text) AND origine = 'registrato' AND richiesta = 'rifiutata'
       RETURNING username`,
      [username]
    );
    return righe.length ? { ok: true } : erroreAdmin('Si possono eliminare solo le richieste rifiutate.', 404);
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

  if (azione === 'resetPassword') {
    if (trovato.tipo !== 'registrato') return erroreAdmin('La password degli utenti del codice si cambia in lib/utenti.js.');
    const nuovaPassword = generaPassword();
    await db(`UPDATE account SET password_hash = $2::text, aggiornato_il = now() WHERE username = $1::text`, [
      riga.username,
      await creaHashPassword(nuovaPassword)
    ]);
    return { ok: true, password: nuovaPassword };
  }

  return erroreAdmin('Azione sconosciuta.');
}
