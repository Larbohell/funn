# Boligbok privacy policy

*Last updated 20 November 2026. Norsk versjon nedenfor.*

Boligbok is a browser extension that adds a private notebook to home listings on finn.no.

**What it stores.** The homes you save, tag, write notes on or rule out, the facts Boligbok reads from those listings (address, price, costs, area, viewing times and similar), your notes and tags, the viewings you add to your calendar, the addresses of the photos you pin or hide (never the photos themselves), the numbers you enter under Finances (income, savings, debts, a monthly budget and, if you buy or rent together with someone, their name and the same numbers for them), your loan offers, the places you save for travel time, which listings you have opened (to mark them as seen on search results; turning that mark off forgets the list), and your display preferences. All of it is stored in your browser's own extension storage (`storage.local`) on your computer.

**What it sends.** Boligbok has no server, no account, no analytics, no tracking and no ads. It never sends your data to the developer, and it does not sell data. Apart from what you send yourself by clicking a link (such as a Google Calendar or Outlook link, below), the only data that ever leaves your browser goes to Entur, and only if you turn on travel time (below).

**Map.** The map in your book shows map images from Kartverket (the Norwegian Mapping Authority), loaded from `cache.kartverket.no`. Like any web map, your browser asks Kartverket for the map squares of the area on screen, so Kartverket sees your IP address and which area you look at. No addresses, notes or other data are sent.

**Calendar.** By default the add-to-calendar button saves a calendar file (.ics) on your computer, which sends nothing anywhere. If you choose Google Calendar or Outlook in the settings instead, the button opens that service in a new tab with the viewing filled in: the home's address, the time of the viewing and the link to the listing on Finn. Google or Microsoft receive that only when you click, just as when you open any web page yourself. Your notes are never included in such a link.

**Travel time (off unless you turn it on).** If you turn on travel time in the book, Boligbok asks Entur (Norway's national public transport service, `api.entur.io`) how long the journey by public transport takes from each home you follow or open to the one or two places you save, such as work. To do that it sends Entur: the position (coordinates) of those homes and of your saved places, and the text you type when you search for a place's address. It sends nothing else: no notes, tags, prices, finances or anything that names you. Entur also sees your IP address, as with any website. The times it gets back are kept in your browser for up to 30 days. Turning travel time off stops all requests to Entur and deletes the stored times; your saved places stay in your browser until you remove them. Entur's own privacy policy: https://entur.no/kundeservice/personvern.

**What it reads.** Boligbok reads finn.no real estate pages you open, to show its panel and card controls. When you save a home straight from the search results, or open a saved home's photos in your book, it reads that one listing page so the book has its full facts and photos. When you ask for a quick look at a home in the search results, it reads that listing page, the same as opening it yourself. While the quick look stays open, it also reads the home just before and just after it in the list, so moving with J and K is instant; that is at most two pages, one at a time, and it stops as soon as you move on or close the quick look. Nothing is read on hover or while the quick look is closed. A small script on the rest of finn.no greys out the homes you ruled out wherever Finn shows them; it only reads the links on the page and sends nothing. If you say yes when Boligbok asks (the first time you save a home), it re-reads the finn.no listings you have saved in the background, at most a few an hour, to notice price changes and sold homes. Until you say yes, it does not. These requests go only to `www.finn.no`, the same as when you open the page yourself. You can change your answer in the settings. Listing photos and floor plans are shown straight from Finn's image server (`images.finncdn.no`), as on Finn's own pages. Links to an estate agent's sales prospectus, to Finansportalen (to compare mortgage offers) and to the lending rules open those websites only when you click them.

**Permissions.** `storage` (keep your notebook), `alarms` (schedule the background re-checks), and access to `https://www.finn.no/*` (read listings and show the panel). Nothing else. Map images and travel time need no extra permission; the extension's content security policy allows exactly `cache.kartverket.no` (images) and `api.entur.io` (travel time) besides finn.no. In Firefox, turning on travel time also asks for Firefox's optional consent to share location data.

**Your control.** You can download a backup, restore it, or delete everything from the settings. Removing the extension deletes all its data.

**Contact.** Questions: open an issue at https://github.com/Larbohell/finn-bedre/issues.

Boligbok is not affiliated with FINN.no AS.

---

# Personvernerklæring for Boligbok

*Sist oppdatert 20. november 2026.*

Boligbok er en nettleserutvidelse som legger en privat notatbok til boligannonser på finn.no.

**Hva den lagrer.** Boligene du lagrer, merker, skriver notat om eller velger bort, fakta Boligbok leser fra annonsene (adresse, pris, kostnader, areal, visninger og lignende), notatene og merkelappene dine, visningene du legger i kalenderen, adressene til bildene du fester eller skjuler (aldri selve bildene), tallene du legger inn under Økonomi (inntekt, sparepenger, gjeld, et månedsbudsjett og, hvis du kjøper eller leier sammen med noen, navnet deres og de samme tallene for dem), lånetilbudene dine, stedene du lagrer for reisetid, hvilke annonser du har åpnet (for å merke dem som sett i søkeresultatene; slår du av det merket, glemmes listen), og visningsvalgene dine. Alt lagres i nettleserens egen lagring for utvidelser (`storage.local`) på din datamaskin.

**Hva den sender.** Boligbok har ingen server, ingen konto, ingen analyse, ingen sporing og ingen reklame. Dataene dine sendes aldri til utvikleren, og de selges ikke. Bortsett fra det du selv sender ved å klikke på en lenke (for eksempel en lenke til Google Kalender eller Outlook, se under), går det eneste som noen gang forlater nettleseren din, til Entur, og bare hvis du slår på reisetid (se under).

**Kart.** Kartet i boken viser kartbilder fra Kartverket, hentet fra `cache.kartverket.no`. Som med alle nettkart ber nettleseren din Kartverket om kartrutene for området på skjermen, så Kartverket ser IP-adressen din og hvilket område du ser på. Ingen adresser, notater eller andre data sendes.

**Kalender.** Som standard lagrer knappen for å legge en visning i kalenderen en kalenderfil (.ics) på datamaskinen din, og da sendes ingenting noe sted. Velger du heller Google Kalender eller Outlook i innstillingene, åpner knappen den tjenesten i en ny fane med visningen fylt ut: adressen til boligen, tidspunktet for visningen og lenken til annonsen på Finn. Google eller Microsoft får dette bare når du klikker, akkurat som når du selv åpner en nettside. Notatene dine blir aldri med i en slik lenke.

**Reisetid (av, med mindre du slår den på).** Slår du på reisetid i boken, spør Boligbok Entur (den nasjonale reiseplanleggeren for kollektivtransport, `api.entur.io`) hvor lang tid reisen med kollektivtransport tar fra hver bolig du følger eller åpner, til de ett eller to stedene du har lagt inn, for eksempel jobben. Da sender Boligbok til Entur: posisjonen (koordinatene) til boligene og stedene dine, og teksten du skriver når du søker etter adressen til et sted. Ingenting annet sendes: ingen notater, merkelapper, priser, økonomi eller noe som sier hvem du er. Entur ser også IP-adressen din, som med alle nettsider. Tidene som kommer tilbake, lagres i nettleseren din i opptil 30 dager. Slår du av reisetid, stopper alle forespørsler til Entur, og de lagrede tidene slettes. Stedene dine blir liggende i nettleseren til du fjerner dem. Enturs egen personvernerklæring: https://entur.no/kundeservice/personvern.

**Hva den leser.** Boligbok leser boligsidene på finn.no som du åpner, for å vise panelet og knappene på kortene. Lagrer du en bolig rett fra søkeresultatene, eller åpner bildene til en lagret bolig i boken, leser den den ene annonsen, så boken får med alle fakta og bilder. Ber du om å forhåndsvise en bolig i søkeresultatene, leser den annonsen, akkurat som når du åpner den selv. Så lenge forhåndsvisningen er åpen, leser den også boligen rett før og rett etter i listen, så det går raskt å bla med J og K; det er høyst to annonser, én om gangen, og det stopper så snart du går videre eller lukker forhåndsvisningen. Ingenting leses når du bare holder musen over et kort, eller når forhåndsvisningen er lukket. Et lite skript på resten av finn.no gråer ut boligene du har valgt bort, der Finn viser dem; det leser bare lenkene på siden og sender ingenting. Svarer du ja når Boligbok spør (første gang du lagrer en bolig), leser den annonsene du har lagret på nytt i bakgrunnen, høyst noen få i timen, for å fange opp prisendringer og solgte boliger. Før du har svart ja, gjør den ikke det. Disse forespørslene går bare til `www.finn.no`, akkurat som når du åpner siden selv. Du kan endre svaret i innstillingene. Bilder og plantegninger vises rett fra Finns bildeserver (`images.finncdn.no`), slik som på Finns egne sider. Lenker til meglerens salgsoppgave, til Finansportalen (for å sammenligne lånetilbud) og til utlånsreglene åpner disse nettstedene bare når du klikker på dem.

**Tillatelser.** `storage` (ta vare på notatboken), `alarms` (planlegge sjekkene i bakgrunnen) og tilgang til `https://www.finn.no/*` (lese annonser og vise panelet). Ikke noe annet. Kartet og reisetid trenger ingen ekstra tillatelse; utvidelsens sikkerhetsregler (CSP) tillater nøyaktig `cache.kartverket.no` (bilder) og `api.entur.io` (reisetid) i tillegg til finn.no. I Firefox ber Firefox i tillegg om ditt samtykke til å dele posisjonsdata når du slår på reisetid.

**Du bestemmer.** Du kan laste ned en sikkerhetskopi, hente den inn igjen eller slette alt fra innstillingene. Når du fjerner utvidelsen, slettes alle dataene.

**Kontakt.** Spørsmål: opprett en sak på https://github.com/Larbohell/finn-bedre/issues.

Boligbok er ikke tilknyttet FINN.no AS.
