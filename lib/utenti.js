// =====================================================================
// UTENTI INSERITI A MANO
// =====================================================================
// Questo file lo legge solo il server: il browser dei clienti non lo vede.
// Si modifica come prima si modificava l'inizio di TradingCalculator.jsx.
//
// - Quello che imposti dal pannello admin (livelli, sotto livello, stato,
//   scadenza) è salvato nel database e ha la precedenza su questi valori.
// - Gli utenti che si registrano dal sito NON vanno aggiunti qui:
//   stanno nel database e si gestiscono dal pannello admin.
// - Admin "1": se su Vercel c'è la variabile ADMIN_PASSWORD, vale quella
//   e la password '1' scritta qui sotto non funziona più.

// Sotto livelli del livello 3 (tutti da 25.000$)
export const LIVELLO_3_RIDOTTO = 2.5;       // "$2000"
export const LIVELLO_3_RIDOTTO_PLUS = 2.75; // "$2000 Plus"

export const DEFAULT_CREDENTIALS = {
  'FPia': '500',
  'AZuc': '1000',
  'GCos': '1000',
  'GAlberati': '500',
  'Nick': '2500',
  'Rini': '2500',
  'Angelo': '2500',
  'Giorgio': '2500',
  '3': '2500',
  'prova': '1',
  '1': '1'
};

export const USER_LEVEL_PERMISSIONS = {
  'FPia': [3],
  'AZuc': [2],
  'GCos': [3],
  'GAlberati': [1],
  'Nick': [3, 4],
  'Rini': [3],
  'Angelo': [3],
  'Giorgio': [3],
  '3': [3, 4],
  'prova': [3], // sotto livello $2000 (vedi SOTTOLIVELLO_3_UTENTI)
  '1': [1, 2, 3, 4, 5]
};

// Sotto livello del livello 3 assegnato a ogni cliente: 3 ($2500), LIVELLO_3_RIDOTTO ($2000)
// oppure LIVELLO_3_RIDOTTO_PLUS ($2000 Plus). Chi non è in lista usa il $2500.
// L'admin "1" li vede sempre tutti. Esempio: 'Giorgio': LIVELLO_3_RIDOTTO_PLUS,
export const SOTTOLIVELLO_3_UTENTI = {
  'prova': LIVELLO_3_RIDOTTO,
};
