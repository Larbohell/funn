import { BRAND } from '../brand';
import type { Locale, Settings } from './types';

/** Each entry: [Norwegian bokmål, English]. Use {name} for variables. */
const STRINGS = {
  // General
  appName: [BRAND.name, BRAND.name],
  openBook: ['Åpne boken', 'Open the book'],
  tuckAway: ['Legg bort', 'Tuck away'],
  openPanel: ['Åpne {app}', 'Open {app}'],
  save: ['Lagre', 'Save'],
  saved: ['Lagret', 'Saved'],
  cancel: ['Avbryt', 'Cancel'],
  undo: ['Angre', 'Undo'],
  edit: ['Endre', 'Edit'],
  remove: ['Fjern', 'Remove'],
  close: ['Lukk', 'Close'],
  add: ['Legg til', 'Add'],
  reset: ['Tilbakestill', 'Reset'],
  perMonth: ['/mnd.', '/mo'],
  months: ['mnd.', 'months'],
  years: ['år', 'years'],
  none: ['Ingen', 'None'],
  yes: ['Ja', 'Yes'],
  no: ['Nei', 'No'],
  buy: ['Kjøp', 'Buy'],
  rent: ['Leie', 'Rent'],

  // Book membership
  inBook: ['I boken', 'In your book'],
  addToBook: ['Legg i boken', 'Add to book'],
  removeFromBook: ['Fjern fra boken', 'Remove from book'],
  removedFromBook: ['Fjernet fra boken', 'Removed from your book'],
  notInBookYet: [
    'Merk den, skriv et notat eller velg den bort, så husker {app} boligen. Alt blir i denne nettleseren.',
    'Tag it, write a note or rule it out, and {app} keeps it in your book. Nothing leaves this browser.',
  ],

  // Tags
  tags: ['Merkelapper', 'Tags'],
  tagStrong: ['Sterk kandidat', 'Strong candidate'],
  tagMaybe: ['Kanskje', 'Maybe'],
  newTag: ['Ny merkelapp', 'New tag'],
  newTagPlaceholder: ['F.eks. «Nær skolen»', 'E.g. “Near the school”'],
  tagColor: ['Farge', 'Colour'],
  deleteTag: ['Slett merkelapp', 'Delete tag'],
  deleteTagConfirm: ['Slette «{tag}»? Den fjernes fra {n} boliger.', 'Delete “{tag}”? It will be removed from {n} homes.'],

  // Notes
  note: ['Notat', 'Note'],
  notePlaceholder: [
    'Hva la du merke til? Lys, lyd, naboer, spørsmål til megleren …',
    'What did you notice? Light, noise, neighbours, questions for the agent…',
  ],
  noteShort: ['Skriv et notat', 'Write a note'],

  // Rejection
  notInterested: ['Velg bort', 'Rule out'],
  strikeHint: ['Du ser den ikke i søkene dine lenger. Du kan alltid ta den tilbake.', 'You won’t see it in your searches any more. You can always bring it back.'],
  struck: ['Du har valgt bort denne', 'You ruled this out'],
  struckOn: ['Du valgte bort denne {date}', 'You ruled this out on {date}'],
  why: ['Hvorfor? (valgfritt)', 'Why? (optional)'],
  reasonPlaceholder: ['Skriv en grunn', 'Write a reason'],
  reasonLocation: ['Beliggenhet', 'Location'],
  reasonPrice: ['Pris', 'Price'],
  reasonLayout: ['Planløsning', 'Layout'],
  reasonLight: ['Lite lys', 'Too dark'],
  reasonNoise: ['Støy', 'Noise'],
  reasonCondition: ['Standard', 'Condition'],
  strikeIt: ['Velg bort boligen', 'Rule it out'],
  restore: ['Ta tilbake', 'Bring back'],
  hiddenCount: ['{n} du har valgt bort, på denne siden', '{n} you ruled out on this page'],
  hiddenCountOne: ['1 du har valgt bort, på denne siden', '1 you ruled out on this page'],
  showStruck: ['Vis', 'Show'],
  hideStruck: ['Skjul', 'Hide'],

  // Cost
  monthlyCost: ['Månedskostnad', 'Monthly cost'],
  monthlyShort: ['Per måned', 'Per month'],
  approxPerMonth: ['≈ {amount}/mnd.', '≈ {amount}/mo'],
  expectedPrice: ['Pris du regner med', 'Price you expect'],
  askingPrice: ['Prisantydning', 'Asking price'],
  totalPrice: ['Totalpris', 'Total price'],
  salesCosts: ['Omkostninger', 'Purchase costs'],
  loan: ['Lån', 'Loan'],
  loanPayment: ['Renter og avdrag', 'Interest and repayment'],
  loanFee: ['Termingebyr', 'Loan fee'],
  sharedCost: ['Felleskostnader', 'Shared costs'],
  sharedDebt: ['Fellesgjeld', 'Shared debt'],
  extras: ['Andre utgifter', 'Other costs'],
  extrasHintBuy: ['strøm, forsikring', 'power, insurance'],
  municipal: ['Kommunale avgifter', 'Municipal fees'],
  municipalHint: ['inkl. eiendomsskatt', 'incl. property tax'],
  extrasHintRent: ['strøm, internett', 'power, internet'],
  afterTax: ['Etter rentefradrag', 'After interest deduction'],
  afterTaxHint: ['22 % av rentene første måned', '22 % of the first month’s interest'],
  incomeShare: ['{pct} av inntekten din', '{pct} of your income'],
  equityRule: ['Egenkapitalkrav (10 %)', 'Equity required (10 %)'],
  equityShort: ['Du mangler {amount} i egenkapital', 'You are {amount} short on equity'],
  equityOk: ['Egenkapitalen din holder', 'Your equity covers it'],
  rentLine: ['Husleie', 'Rent'],
  deposit: ['Depositum', 'Deposit'],
  depositMonths: ['{n} mnd. husleie', '{n} months of rent'],
  upfront: ['Ved innflytting', 'When moving in'],
  upfrontHint: ['depositum og første måned', 'deposit and first month'],
  rentIncludes: ['Inkludert i leien', 'Included in rent'],
  assumptions: ['Forutsetninger', 'Assumptions'],
  assumptionsHint: ['Gjelder alle boliger. Klikk for å endre.', 'Applies to all homes. Click to change.'],
  equity: ['Egenkapital', 'Equity'],
  rate: ['Rente', 'Interest rate'],
  term: ['Nedbetaling', 'Repayment'],
  sourceFinn: ['fra annonsen', 'from the listing'],
  sourceYou: ['ditt tall', 'your number'],
  sourceEstimate: ['vårt anslag', 'our estimate'],
  sourceDefault: ['standard', 'default'],
  sourceMissing: ['mangler', 'missing'],
  clickToSet: ['Klikk for å fylle inn', 'Click to fill in'],
  useListingValue: ['Bruk annonsens tall', 'Use the listing’s number'],
  missingPrice: ['Annonsen mangler pris. Fyll inn det du regner med å betale.', 'The listing has no price. Fill in what you expect to pay.'],
  missingRent: ['Annonsen mangler husleie. Fyll inn beløpet.', 'The listing has no rent. Fill it in.'],

  // Facts
  facts: ['Fakta', 'Facts'],
  area: ['Bruksareal', 'Usable area'],
  rooms: ['Rom', 'Rooms'],
  bedrooms: ['Soverom', 'Bedrooms'],
  floor: ['Etasje', 'Floor'],
  built: ['Byggeår', 'Built'],
  ownership: ['Eieform', 'Ownership'],
  propertyType: ['Boligtype', 'Type'],
  energy: ['Energimerke', 'Energy label'],
  pricePerSqm: ['Pris per m²', 'Price per m²'],
  rentPerSqm: ['Leie per m²', 'Rent per m²'],
  nextViewing: ['Neste visning', 'Next viewing'],
  availableFrom: ['Ledig fra', 'Available from'],
  addToCalendar: ['Legg i kalenderen', 'Add to calendar'],

  // Calendar and viewing plan
  calTitleIcs: ['Last ned visningen {when} som kalenderfil', 'Download the viewing on {when} as a calendar file'],
  calTitleGoogle: ['Legg visningen {when} i Google Kalender', 'Add the viewing on {when} to Google Calendar'],
  calTitleOutlook: ['Legg visningen {when} i Outlook', 'Add the viewing on {when} to Outlook'],
  calAddedIcs: [
    'Kalenderfilen er lastet ned. Åpne den, så legger kalenderen din inn visningen.',
    'Calendar file downloaded. Open it and your calendar adds the viewing.',
  ],
  calAddedIcsMany: [
    'Kalenderfilen med {n} visninger er lastet ned. Åpne den, så legger kalenderen din inn alle.',
    'Calendar file with {n} viewings downloaded. Open it and your calendar adds them all.',
  ],
  calAddedWeb: ['Kalenderen din er åpnet i en ny fane. Lagre visningen der.', 'Your calendar opened in a new tab. Save the viewing there.'],
  calPickViewing: ['Hvilken visning vil du legge i kalenderen?', 'Which viewing do you want in your calendar?'],
  calViewingsOnCard: ['Visninger', 'Viewings'],
  viewings: ['Visninger', 'Viewings'],
  planIntro: [
    'Visningene for boligene i boken din, dag for dag. Boliger du har valgt bort er ikke med.',
    'Viewings for the homes in your book, day by day. Homes you have ruled out are left out.',
  ],
  planExportAll: ['Last ned alle som én kalenderfil', 'Download all as one calendar file'],
  planExportHint: [
    'Åpne filen, så legger kalenderen inn alle {n} visningene på en gang. Virker med Apple Kalender, Google Kalender og Outlook.',
    'Open the file and your calendar adds all {n} viewings at once. Works with Apple Calendar, Google Calendar and Outlook.',
  ],
  planEmptyTitle: ['Ingen visninger de neste ukene', 'No viewings in the coming weeks'],
  planEmptyBody: [
    'Når en bolig i boken din får visning på Finn, kommer den her. Trykk på kalenderknappen på et søkeresultat, så havner boligen i boken og visningen i kalenderen din.',
    'When a home in your book gets a viewing on Finn, it shows up here. Press the calendar button on a search result to put the home in your book and the viewing in your calendar.',
  ],
  planClash: ['Samtidig med {home}', 'Same time as {home}'],
  planTight: ['Bare {n} min til visningen i {home}', 'Only {n} min until the viewing at {home}'],
  planEndGuessed: ['Finn oppgir ikke når visningen slutter, så {app} regner med én time.', 'Finn doesn’t say when the viewing ends, so {app} assumes one hour.'],
  planInCalendar: ['Du har lagt den i kalenderen', 'You added it to your calendar'],
  planNoViewingOne: ['1 bolig i boken har ingen visning satt opp ennå.', '1 home in your book has no viewing scheduled yet.'],
  planNoViewing: ['{n} boliger i boken har ingen visning satt opp ennå.', '{n} homes in your book have no viewing scheduled yet.'],
  planClashCount: ['{n} visninger samtidig', '{n} viewings at the same time'],
  calendar: ['Kalender', 'Calendar'],
  calendarHow: ['Når du trykker «Legg i kalenderen»', 'When you press “Add to calendar”'],
  calIcs: ['Last ned en kalenderfil (.ics). Virker med Apple Kalender, Outlook og de fleste kalenderapper.', 'Download a calendar file (.ics). Works with Apple Calendar, Outlook and most calendar apps.'],
  calGoogle: ['Åpne Google Kalender', 'Open Google Calendar'],
  calOutlook: ['Åpne Outlook.com (privat konto)', 'Open Outlook.com (personal account)'],
  calOffice: ['Åpne Outlook for jobb eller skole (Microsoft 365)', 'Open Outlook for work or school (Microsoft 365)'],
  calHint: [
    'Kalenderen åpnes i en ny fane med visningen fylt ut, og du lagrer den selv. {app} sender ingenting til kalenderen.',
    'Your calendar opens in a new tab with the viewing filled in, and you save it there. {app} sends nothing to your calendar.',
  ],
  map: ['Kart', 'Map'],
  openOnFinn: ['Åpne annonsen', 'Open listing'],

  // Status and changes
  statusActive: ['Til salgs', 'For sale'],
  statusActiveRent: ['Til leie', 'For rent'],
  statusSold: ['Solgt', 'Sold'],
  statusRented: ['Utleid', 'Rented out'],
  statusInactive: ['Fjernet fra Finn', 'Removed from Finn'],
  priceDown: ['{field} satt ned {amount} siden {date}', '{field} down {amount} since {date}'],
  priceUp: ['{field} satt opp {amount} siden {date}', '{field} up {amount} since {date}'],
  changes: ['Endringer', 'Changes'],
  changeLine: ['{field}: {from} → {to}', '{field}: {from} → {to}'],
  checked: ['Sist sjekket {date}', 'Last checked {date}'],

  // Dashboard
  homes: ['Boliger', 'Homes'],
  compare: ['Sammenlign', 'Compare'],
  offers: ['Lånetilbud', 'Loan offers'],
  settings: ['Innstillinger', 'Settings'],
  tagline: ['Din private notatbok for boligjakten', 'Your private notebook for the home hunt'],
  emptyTitle: ['Boken er tom', 'Your book is empty'],
  welcomeTitle: ['Velkommen til {app}', 'Welcome to {app}'],
  pinTip: [
    'Tips: fest {app} til verktøylinjen via utvidelsesknappen (puslespillbiten) øverst i nettleseren, så er boken ett klikk unna.',
    'Tip: pin {app} to the toolbar from the extensions button (the puzzle piece) at the top of the browser, so the book is one click away.',
  ],
  emptyBody: [
    'Gå til en bolig på finn.no og merk den, skriv et notat eller velg den bort. Den havner her, med pris, månedskostnad og notatene dine.',
    'Open a home on finn.no and tag it, write a note or rule it out. It lands here, with price, monthly cost and your notes.',
  ],
  goToFinnBuy: ['Boliger til salgs', 'Homes for sale'],
  goToFinnRent: ['Boliger til leie', 'Homes for rent'],
  search: ['Søk i adresse, notat …', 'Search address, notes…'],
  filterAllTags: ['Alle', 'All'],
  untagged: ['Uten merkelapp', 'Untagged'],
  showStruckOut: ['Vis boliger du har valgt bort', 'Show homes you ruled out'],
  gone: ['Solgt og borte', 'Sold and gone'],
  current: ['Du vurderer', 'Considering'],
  colHome: ['Bolig', 'Home'],
  colPrice: ['Pris', 'Price'],
  colRent: ['Leie', 'Rent'],
  colArea: ['Areal', 'Area'],
  colPerSqm: ['kr/m²', 'NOK/m²'],
  colMonthly: ['Per mnd.', 'Monthly'],
  colTags: ['Merkelapper', 'Tags'],
  colNote: ['Notat', 'Note'],
  colViewing: ['Visning', 'Viewing'],
  colAdded: ['Lagt til', 'Added'],
  selectToCompare: ['Velg 2–5 boliger for å sammenligne', 'Pick 2–5 homes to compare'],
  compareN: ['Sammenlign {n}', 'Compare {n}'],
  clearSelection: ['Fjern valg', 'Clear selection'],
  maxCompare: ['Du kan sammenligne opptil 5', 'You can compare up to 5'],
  compareEmpty: [
    'Huk av 2–5 boliger i listen, så stiller vi dem opp side om side her.',
    'Tick 2–5 homes in the list and they line up side by side here.',
  ],
  best: ['best', 'best'],
  noMatches: ['Ingen boliger passer filteret.', 'No homes match the filter.'],
  countHomes: ['{n} boliger', '{n} homes'],
  countHomesOne: ['1 bolig', '1 home'],

  // Offers
  offersIntro: [
    'Legg inn tilbudene du har fått fra bankene. Vi regner ut hva hvert lån faktisk koster, med gebyrer.',
    'Enter the offers you got from banks. We work out what each loan really costs, fees included.',
  ],
  loanAmount: ['Lånebeløp', 'Loan amount'],
  bank: ['Bank', 'Bank'],
  nominalRate: ['Nominell rente', 'Nominal rate'],
  effectiveRate: ['Effektiv rente', 'Effective rate'],
  setupFee: ['Etableringsgebyr', 'Setup fee'],
  monthlyPayment: ['Per måned', 'Per month'],
  totalCredit: ['Kostnad over lånetiden', 'Cost over the loan'],
  vsBest: ['mot billigste', 'vs. cheapest'],
  cheapest: ['Billigst', 'Cheapest'],
  addOffer: ['Legg til tilbud', 'Add offer'],
  noOffers: [
    'Ingen lånetilbud ennå. Har du ikke snakket med banken, legg inn et anslag, for eksempel 5 % over 30 år, og bytt det ut når tilbudene kommer.',
    'No loan offers yet. If you haven’t talked to a bank, add a guess, say 5 % over 30 years, and swap it for the real thing when offers come in.',
  ],
  myEstimate: ['Mitt anslag', 'My estimate'],
  needsOffer: [
    'Legg inn et lånetilbud for å se hva boligen koster i måneden. Har du ikke fått noe ennå, holder det med et anslag.',
    'Add a loan offer to see what the home costs a month. No offer yet? A rough guess will do.',
  ],
  addOfferCta: ['Legg inn lånetilbud', 'Add a loan offer'],
  changeOffer: ['Endre i Økonomi', 'Change in Finances'],
  onlyOfferInUse: ['Brukes i alle månedskostnader', 'Used in every monthly cost'],
  bankPlaceholder: ['Navn på banken', 'Bank name'],
  amountFromSettings: ['Beregnet fra egenkapitalen din og en typisk pris', 'Based on your equity and a typical price'],

  // Settings
  language: ['Språk', 'Language'],
  languageAuto: ['Som nettleseren', 'Same as browser'],
  financing: ['Finansiering', 'Financing'],
  financingHint: [
    'Det du selv har å legge i kjøpet. Renten, nedbetalingstiden og termingebyret kommer fra lånetilbudet du bruker.',
    'What you bring to the purchase yourself. Interest, repayment period and loan fee come from the loan offer you use.',
  ],
  livingCosts: ['Utgifter og inntekt', 'Costs and income'],
  buyExtras: ['Når du eier, per måned', 'When owning, per month'],
  rentExtras: ['Når du leier, per måned', 'When renting, per month'],
  income: ['Netto inntekt per måned', 'Net income per month'],
  incomeHint: ['Valgfritt. Viser hvor stor del av inntekten boligen tar.', 'Optional. Shows how much of your income the home takes.'],
  searchResults: ['Søkeresultater', 'Search results'],
  struckInResults: ['Boliger du har valgt bort', 'Homes you ruled out'],
  struckCollapse: ['Vis som en tynn linje', 'Show as a thin line'],
  struckHide: ['Skjul helt', 'Hide completely'],
  showCardCost: ['Vis månedskostnad på kortene', 'Show monthly cost on cards'],
  yourData: ['Dataene dine', 'Your data'],
  yourDataHint: [
    'Alt ligger bare i denne nettleseren. Ta en sikkerhetskopi før du bytter maskin.',
    'Everything lives only in this browser. Make a backup before switching computers.',
  ],
  exportData: ['Last ned sikkerhetskopi', 'Download backup'],
  importData: ['Hent fra sikkerhetskopi', 'Restore from backup'],
  importDone: ['Hentet {n} boliger.', 'Restored {n} homes.'],
  importFailed: ['Filen kunne ikke leses.', 'The file could not be read.'],
  clearData: ['Slett alt', 'Delete everything'],
  clearConfirm: ['Slette alle boliger, notater og innstillinger? Dette kan ikke angres.', 'Delete all homes, notes and settings? This cannot be undone.'],
  about: ['Om {app}', 'About {app}'],
  aboutBody: [
    '{app} er ikke tilknyttet FINN.no. Utvidelsen leser boligannonsene du ser på, og lagrer notatene dine lokalt. Ingenting sendes til noen server, med mindre du slår på reisetid, som spør Entur.',
    '{app} is not affiliated with FINN.no. The extension reads the listings you look at and keeps your notes locally. Nothing is sent to any server unless you turn on travel time, which asks Entur.',
  ],

  // Added with the v1 UI
  thePurchase: ['Kjøpet', 'The purchase'],
  everyMonth: ['Hver måned', 'Every month'],
  movingIn: ['Når du flytter inn', 'When you move in'],
  sourceSettings: ['fra Økonomi', 'from Finances'],
  equityRuleExplained: [
    'Bankene krever 10 % egenkapital av prisen inkl. fellesgjeld, pluss omkostningene: {amount}.',
    'Banks require 10 % equity on the price incl. shared debt, plus purchase costs: {amount}.',
  ],
  depositTooHigh: [
    'Depositum over seks måneders husleie er ikke lov etter husleieloven.',
    'A deposit above six months of rent is not allowed under Norwegian tenancy law.',
  ],
  struckToast: ['Du valgte bort boligen', 'You ruled it out'],
  thisHome: ['Denne boligen', 'This home'],
  clickNumbers: ['Klikk et tall for å endre', 'Click a number to change it'],
  furnishing: ['Møblering', 'Furnishing'],
  pets: ['Dyr tillatt', 'Pets allowed'],
  viewing: ['Visning', 'Viewing'],
  status: ['Status', 'Status'],
  addReason: ['Hvorfor?', 'Why?'],
  kindBuy: ['Kjøpe', 'Buying'],
  kindRent: ['Leie', 'Renting'],
  struckOut: ['Du har valgt bort', 'You ruled out'],
  actions: ['Handlinger', 'Actions'],
  pickOneMore: ['Velg én til for å sammenligne', 'Pick one more to compare'],
  selectedN: ['{n} valgt', '{n} selected'],
  bedroomsShort: ['sov.', 'bed'],
  addTag: ['Merk', 'Tag'],
  emptyStep1: ['Åpne en bolig på finn.no. {app} legger seg til høyre på siden.', 'Open a home on finn.no. {app} sits on the right side of the page.'],
  emptyStep2: ['Merk den, skriv et notat, eller rett tallene i månedskostnaden.', 'Tag it, write a note or adjust the numbers in the monthly cost.'],
  emptyStep3: ['I søkeresultatene kan du merke boliger eller velge dem bort rett fra kortene.', 'In search results you can tag homes, or rule them out, straight from the cards.'],
  setUpFinancing: ['Fyll inn egenkapital og et lånetilbud først', 'Add your equity and a loan offer first'],
  backToHomes: ['Til boligene', 'Back to homes'],
  equityNeeded: ['Egenkapitalkrav', 'Equity required'],
  plotArea: ['Tomt', 'Plot'],
  bestExplained: ['Markert med grønt: beste verdi i raden.', 'Marked in green: the best value in the row.'],
  amountFromBook: ['typisk lån blant boligene dine', 'typical loan among your homes'],
  amountExample: ['et eksempel, klikk for å endre', 'an example, click to change'],
  useOffer: ['Bruk', 'Use'],
  useOfferHint: ['Bruk dette tilbudet i alle månedskostnader', 'Use this offer in every monthly cost'],
  inUse: ['I bruk', 'In use'],
  offersExplained: [
    'Kostnad over lånetiden er alle renter og gebyrer for et lån på {amount}. Effektiv rente tar med gebyrene.',
    'Cost over the loan is all interest and fees for a loan of {amount}. The effective rate includes the fees.',
  ],
  usedOn: ['på {n} boliger', 'on {n} homes'],
  tagsHint: ['Nye merkelapper lager du der du merker en bolig.', 'Create new tags where you tag a home.'],
  needsAccess: [
    '{app} trenger lov til å lese finn.no for å vise notatene og månedskostnaden på boligsidene.',
    '{app} needs permission to read finn.no to show your notes and monthly cost on listing pages.',
  ],
  grantAccess: ['Gi tilgang til finn.no', 'Allow access to finn.no'],
  newSinceLast: ['Nytt siden sist', 'New since last time'],
  markSeen: ['Merk som sett', 'Mark as seen'],
  andMore: ['og {n} til', 'and {n} more'],
  lastChecked: ['Sjekket mot Finn {date}', 'Checked against Finn {date}'],
  checkSoon: ['{app} sjekker boligene dine mot Finn i bakgrunnen', '{app} checks your homes against Finn in the background'],
  autoCheckOff: ['Automatisk sjekk er slått av', 'Automatic checks are off'],
  checkNow: ['Sjekk nå', 'Check now'],
  checking: ['Sjekker …', 'Checking…'],
  autoCheck: ['Sjekk boligene mot Finn hver 12. time', 'Check your homes against Finn every 12 hours'],
  autoCheckHint: [
    'Ser etter prisendringer og om boligen er solgt eller utleid. Henter én annonse om gangen, bare for boligene i boken.',
    'Looks for price changes and whether a home is sold or rented. Reads one listing at a time, only for homes in your book.',
  ],
  tracking: ['Følg med', 'Tracking'],
  money: ['Økonomi', 'Finances'],
  moneyIntro: [
    'Egenkapitalen, de faste utgiftene og lånetilbudet du bruker gir månedskostnaden for alle boligene.',
    'Your equity, running costs and the loan offer you use make up the monthly cost of every home.',
  ],
  livingCostsHint: ['Det som kommer i tillegg til lån eller husleie, og hva du har å rutte med.', 'What comes on top of the loan or rent, and what you have to live on.'],
  howItAddsUp: ['Slik er det regnet', 'How it adds up'],
  perMonthWord: ['i måneden', 'a month'],
  afterTaxShort: ['{amount} etter rentefradrag', '{amount} after interest deduction'],
  depositLine: ['Depositum {amount}', 'Deposit {amount}'],
  vsCheapestMonthly: ['+{amount} i mnd.', '+{amount} a month'],
  sameForAll: ['Lik for alle', 'Same for all'],
  groupCost: ['Kostnad', 'Cost'],
  groupHome: ['Boligen', 'The home'],
  groupYours: ['Ditt', 'Yours'],
  cheapestOffer: ['Billigst over lånetiden', 'Cheapest over the loan'],
  // Map
  mapLabel: ['Kart over boligene i boken', 'Map of the homes in your book'],
  mapHelp: ['Dra for å flytte kartet, rull eller bruk + og − for å zoome.', 'Drag to move the map; scroll or use + and − to zoom.'],
  mapZoomIn: ['Zoom inn', 'Zoom in'],
  mapZoomOut: ['Zoom ut', 'Zoom out'],
  mapFit: ['Vis alle boligene', 'Show all homes'],
  mapShowRuledOut: ['Vis boliger du har valgt bort', 'Show homes you ruled out'],
  mapUntagged: ['Uten merkelapp', 'No tag'],
  mapYourPlace: ['Steder du har lagt inn', 'Places you added'],
  mapEmpty: ['Ingen boliger å vise på kartet ennå.', 'No homes to show on the map yet.'],
  mapNoPositionOne: ['Én bolig mangler posisjon. Åpne den på Finn, så plasserer {app} den.', 'One home has no position yet. Open it on Finn and {app} will place it.'],
  mapNoPosition: ['{n} boliger mangler posisjon. Åpne dem på Finn, så plasserer {app} dem.', '{n} homes have no position yet. Open them on Finn and {app} will place them.'],
  mapCloseCard: ['Lukk', 'Close'],

  // Travel time (Entur)
  travelTitle: ['Reisetid med kollektivtransport', 'Travel time by public transport'],
  travelOffBody: [
    'Velg ett eller to steder du reiser til ofte, som jobben eller barnehagen. Da viser {app} hvor lang tid reisen tar fra hver bolig.',
    'Pick one or two places you travel to often, like work or kindergarten. {app} then shows how long the journey takes from each home.',
  ],
  travelPrivacy: [
    'Slår du på reisetid, sender {app} posisjonen til boligene og stedene dine, og adressene du søker etter, til Entur, som regner ut reisene. Notater, merkelapper og økonomi blir i denne nettleseren.',
    'If you turn on travel time, {app} sends the location of your homes and places, and the addresses you search for, to Entur, which works out the journeys. Notes, tags and finances stay in this browser.',
  ],
  travelPrivacyOn: [
    'Mens reisetid er på, sender {app} posisjonen til boligene og stedene dine, og adressene du søker etter, til Entur, som regner ut reisene. Notater, merkelapper og økonomi blir i denne nettleseren.',
    'While travel time is on, {app} sends the location of your homes and places, and the addresses you search for, to Entur, which works out the journeys. Notes, tags and finances stay in this browser.',
  ],
  travelTurnOn: ['Slå på reisetid', 'Turn on travel time'],
  travelTurnOff: ['Slå av reisetid', 'Turn off travel time'],
  travelOffNote: ['Når reisetid er av, sender {app} ingenting til Entur.', 'While travel time is off, {app} sends nothing to Entur.'],
  travelWhen: [
    'Tidene er den raskeste reisen med fremme kl. 08.00 en vanlig hverdag, slik Entur regner den.',
    'Times are the fastest journey arriving by 08:00 on an ordinary weekday, as Entur works it out.',
  ],
  travelPlaceName: ['Navn', 'Name'],
  travelPlaceNamePh: ['jobb', 'work'],
  travelPlaceNamePh2: ['barnehagen', 'kindergarten'],
  travelPlaceAddress: ['Adresse', 'Address'],
  travelPlaceAddressPh: ['Søk etter adresse eller sted', 'Search for an address or place'],
  travelChangeAddress: ['Endre adresse', 'Change address'],
  travelAddPlace: ['Legg til et sted', 'Add a place'],
  travelRemovePlace: ['Fjern {place}', 'Remove {place}'],
  travelNoResults: ['Entur fant ingen adresse som passer.', 'Entur found no matching address.'],
  travelSearchFailed: ['Fikk ikke kontakt med Entur. Prøv igjen om litt.', 'Couldn’t reach Entur. Try again in a moment.'],
  travelTo: ['{min} til {place}', '{min} to {place}'],
  travelNoRoute: ['Entur fant ingen reise til {place}', 'Entur found no journey to {place}'],
  travelWorking: ['Entur regner ut reisen …', 'Entur is working out the journey…'],
  travelCol: ['Reisetid', 'Travel time'],
  travelRow: ['Reise til {place}', 'Travel to {place}'],
  travelSetUpHint: ['Legg inn jobben eller et annet sted under Kart, så viser {app} reisetiden.', 'Add work or another place under Map and {app} shows the travel time.'],
  hoursShort: ['t', 'h'],
} as const satisfies Record<string, readonly [string, string]>;

export type StringKey = keyof typeof STRINGS;

let current: Locale = detectLocale();

export function detectLocale(): Locale {
  const langs = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];
  for (const l of langs) {
    const p = l.toLowerCase().slice(0, 2);
    if (p === 'nb' || p === 'no' || p === 'nn') return 'nb';
    if (p === 'en') return 'en';
  }
  return 'nb';
}

export function resolveLocale(pref: Settings['locale']): Locale {
  return pref === 'auto' ? detectLocale() : pref;
}

export function setLocale(l: Locale) {
  current = l;
}

export function getLocale(): Locale {
  return current;
}

export function t(key: StringKey, vars?: Record<string, string | number>): string {
  const entry = STRINGS[key];
  let s: string = entry ? entry[current === 'nb' ? 0 : 1] : key;
  s = s.replaceAll('{app}', BRAND.name);
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Plural helper for the few counted strings. */
export function tn(one: StringKey, many: StringKey, n: number): string {
  return n === 1 ? t(one) : t(many, { n });
}

export const ALL_STRINGS = STRINGS;
