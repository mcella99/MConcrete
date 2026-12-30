<h1><picture><source media="(prefers-color-scheme: dark)" srcset="sorgenti/launcher/logo-scuro.svg"><img src="sorgenti/launcher/logo-chiaro.svg" alt="MConcrete" width="420"></picture></h1>

Verifica di sezioni, travi e pilastri in cemento armato secondo le NTC 2018 e la Circolare 7/2019: resistenza a flessione retta, pressoflessione retta e deviata; tensioni, fessurazione, curvatura e freccia delle travi in esercizio; taglio e staffe a tratti di travi e pilastri, in 3D. È gratuito, funziona su Windows, non va installato e si usa anche senza rete.

> **Solo per confronto e predimensionamento.** MConcrete non sostituisce il calcolo strutturale né le verifiche del progettista. Può contenere errori ed è fornito senza alcuna garanzia. Leggi l'[avvertenza completa](AVVERTENZA.md) prima di usarlo.

![Finestra di MConcrete con una trave in flessione retta](sorgenti/manuale/finestra.png)

## Scaricare il programma

> **Windows o l'antivirus possono bloccare `MConcrete.exe`.** È un programma nuovo e non lo riconoscono ancora.
>
> - **Se compare «PC protetto da Windows»:** premi «Ulteriori informazioni», poi «Esegui comunque».
> - **Se l'antivirus lo ferma o chiede conferma:** scegli tu se consentirlo. Non serve disattivare l'antivirus.
> - **Se non si apre subito:** la prima volta il controllo può durare circa un minuto. Fai doppio clic una volta sola e aspetta.
> - **Se preferisci non eseguirlo:** apri `MConcrete.html` con Edge o Chrome. È lo stesso programma, senza eseguibile.
>
> Il codice è tutto pubblico in questa pagina. Scarica MConcrete solo da qui.

### [Scarica MConcrete 1.15.1](../../releases/latest/download/MConcrete-1.15.1.zip)

È un solo file zip, per Windows. Estrai tutto in una cartella e apri `MConcrete.exe` con un doppio clic: non c'è niente da installare. Serve Edge o Chrome, già presenti in quasi tutti i computer.

Dentro lo zip trovi:

| File | A che cosa serve |
|---|---|
| `MConcrete.exe` | Il programma. |
| `MConcrete.html` | Lo stesso programma in una scheda del browser, senza eseguibile. |
| `Manuale MConcrete.pdf` | Tutti i comandi, con un esempio passo per passo. |
| `Calcoli svolti MConcrete.pdf` | Tutti i conti che fa il programma, passaggio per passaggio: una trave e un pilastro rettangolari, SLU, SLE, taglio e freccia, con formule, numeri e paragrafi di norma. |
| `Esempi` | Un progetto pronto per ogni tipo di verifica, una trave con la freccia, una trave e un pilastro con le staffe a tratti. |
| `LEGGIMI.txt` | Come si usa, limiti da conoscere, novità, precisione e ipotesi di calcolo. |
| `AVVERTENZA.md` | Che cosa il programma non sostituisce e l'assenza di garanzia. |
| `LICENSE` | La licenza GNU GPL 3.0. |

Nella [pagina della versione](../../releases/latest) c'è l'impronta SHA-256 dello zip, per controllare che sia quello originale. Lì GitHub aggiunge da solo due file «Source code»: contengono il codice e non servono per usare il programma.

## Aggiornamenti

All'avvio MConcrete legge da GitHub se è uscita una versione nuova e, se c'è, mostra le novità e il pulsante per scaricarla. Non si aggiorna da solo: scaricato lo zip, chiudi MConcrete, estrai i file nella cartella di prima e scegli «Sostituisci i file». Non invia sezioni, progetti o altri dati scritti nel programma. L'avviso si spegne dal pulsante «?».

## Che cosa calcola

**Sezione SLU**

- **Flessione retta:** momento resistente con N = 0.
- **Pressoflessione retta:** momento resistente all'N di ogni combinazione e dominio N–M.
- **Pressoflessione deviata:** asse neutro inclinato, dominio Mx–My e superficie in 3D.
- **Eccentricità minima dei pilastri:** max(l₀/200; 20 mm), oppure 20 mm con un avviso se l₀ non è scritta, provata da sola nelle due direzioni. Vale il caso peggiore, mai sommato ai momenti scritti.
- **Momento-curvatura:** comportamento fino alla rottura, curvatura ultima e duttilità della sezione, come informazione.
- **Limiti normativi:** interferro, copriferro, armature minime e massime, staffe, per sezioni non sismiche. Sono segnalati a parte, con il paragrafo, e non cambiano la resistenza calcolata.
- **Progetto dell'armatura:** cerca le barre che soddisfano tutte le combinazioni ultime.

**SLE**

- **Tensioni** nel calcestruzzo e nell'acciaio.
- **Fessurazione:** momento di decompressione, momento di formazione, apertura delle fessure.
- **Deformazione della sezione:** curvatura a breve e a lungo termine, con viscosità e ritiro.
- **Freccia della trave:** scrivi lunghezza, vincoli e carichi al metro; momenti, fessure e deformata li calcola il programma, subito e a lungo termine. Limiti L/250 e, con i tramezzi, L/500. Per ora il carico è uniforme e le barre sono le stesse su tutta la lunghezza.

![Tensioni e area efficace della stessa trave in esercizio](sorgenti/manuale/esercizio.png)

![Freccia: carico, tratti fessurati, deformata e momenti](sorgenti/manuale/freccia.png)

**Elementi**

- **Trave o pilastro in 3D**, con la sua lunghezza e le staffe nella loro posizione: uguali ovunque oppure più fitte agli estremi e più larghe al centro.
- **Taglio in due passi**, tratto per tratto, con le sollecitazioni N, M e V scritte da te: prima il solo calcestruzzo; dove non basta il programma lo mette in evidenza, chiede le staffe (o le propone) e verifica con quelle.
- **Momento con il taglio:** per ogni combinazione dici se M è il massimo dell'elemento o quello di una sezione intermedia; nel secondo caso si aggiunge V·a₁ [4.1.30], senza superare, se lo scrivi, il momento massimo con lo stesso segno. In pressoflessione deviata si prova anche |M| − V·a₁, non sotto zero, perché il momento più piccolo può essere il più gravoso. Dove V·a₁ supera M si prova anche il lembo opposto: se non basta e il resto è verificato, l'esito è «Da controllare». Se V è diverso da zero e il momento non è aumentato, un avviso lo dice accanto all'esito e nella relazione.
- **Doppia staffa o ganci** quando i bracci sono più di due, disegnati nella sezione e in 3D.
- **Passo delle staffe:** il più largo che porta il taglio e, separato, quello ammesso dalle regole per travi e pilastri.

![Trave in 3D con le staffe a tratti](sorgenti/manuale/elemento.png)

Legge i propri progetti (`.mconcrete`), i disegni `.dxf`, le combinazioni da Excel o CSV e i file `.slu` di VcaSlu.

**In via di sviluppo**, chiusi con un lucchetto: torsione, snellezza e secondo ordine, verifiche di duttilità, confinamento con le staffe, zone sismiche (CD"A", CD"B" e combinazioni SLV), gerarchia delle resistenze, strutture esistenti, precompressione e pali. L'esito «Verificata» non li comprende.

**Non calcola** nodi, pareti, piastre, punzonamento, vibrazioni ed effetti del fuoco.

## Basi del calcolo

- Le sezioni restano piane, le barre sono perfettamente aderenti e il calcestruzzo teso non reagisce, salvo dove la norma chiede la sezione integra (formazione delle fessure, curvatura).
- Allo stato limite ultimo il calcestruzzo segue il legame parabola-rettangolo, l'acciaio quello elastico-plastico delle NTC 2018.
- Le risultanti del calcestruzzo sono integrate sul contorno della sezione, senza dividerla in strisce o fibre. L'asse neutro si cerca nella direzione del momento assegnato.

Ogni passaggio si può controllare in `Calcoli svolti MConcrete.pdf`, dentro lo zip da scaricare: i conti sono svolti a mano e messi accanto ai risultati del programma. Precisione, ipotesi e confronti con altri programmi sono descritti in [LEGGIMI.txt](LEGGIMI.txt). Le prove automatiche sono in [`sorgenti/test`](sorgenti/test).

## Limiti da conoscere

Casi in cui il programma non basta, o segue un'interpretazione perché la norma non precisa.

- **Sollecitazioni:** le scrivi tu, la struttura non è calcolata. Solo per la freccia i momenti si ricavano dal carico.
- **Elemento:** sezione e barre longitudinali sono le stesse su tutta la lunghezza. Le barre si considerano ancorate: ancoraggi e sovrapposizioni vanno controllati sul disegno.
- **Pilastri snelli:** il secondo ordine non è ancora verificato, quindi «Verificata» non basta.
- **Taglio:** Vy e Vx si verificano uno alla volta, non insieme. Altezza variabile e carichi appesi non sono trattati (NTC 4.1.2.3.5.3).
- **Taglio nelle sezioni circolari:** larghezza e altezza utile seguono un criterio di letteratura (Clarke e Birjandi, 1993), perché le NTC non le danno.
- **Taglio con N di trazione:** oltre una trazione media di 0,05·fctm il solo calcestruzzo non conta. È una scelta, le NTC non danno un numero.
- **Momento con il taglio:** senza staffe a₁ = 0,9·d è una scelta, le NTC non danno una formula. La verifica del lembo opposto può essere troppo severa a un appoggio di estremità.
- **Fessure con l'asse neutro inclinato:** area efficace e distanza fra le barre seguono un'interpretazione, perché la Circolare non ha una figura per questo caso.
- **Fessure nelle sezioni sottili:** riguarda pochi casi, con l'asse neutro inclinato, uno spessore fino a 3,5 volte la distanza dell'asse delle barre dal bordo e barre sfalsate sulle due facce. L'apertura può uscire più piccola del giusto. Quando succede un avviso lo dice: va controllata a mano con Δsm = 0,75·(h − x) [C4.1.10].
- **Fessure nelle sezioni circolari:** l'area efficace è un anello lungo il bordo. È un'interpretazione.
- **Freccia:** carico uniforme e vincoli perfetti. Sforzo normale e deformazione a taglio sono trascurati. In pressoflessione deviata è solo quella per Mx.
- **Limiti normativi:** dove le NTC non danno numeri (interferro, copriferro per l'aderenza) i valori sono della UNI EN 1992-1-1. I ganci non contano come staffe, per prudenza.
- **«Progetta armatura»:** guarda solo la resistenza a flessione e pressoflessione. Taglio, tensioni, fessure e freccia vanno controllati dopo.
- **Controlli:** eccentricità minima, momento con il taglio, lembo opposto e fessure con l'asse neutro inclinato sono controllati solo con un secondo calcolo che segue le stesse interpretazioni, non con un altro programma. MConcrete.exe è provato su Windows 11 con Edge.

## Problemi noti

- **Progetto dell'armatura:** con la finestra nascosta o ridotta a icona la ricerca rallenta molto, perché il browser frena i programmi in secondo piano. I dati non si perdono e i risultati non cambiano: riporta la finestra davanti e la ricerca riprende a velocità normale.

## Segnalare un errore

Apri una segnalazione nella scheda **Issues** e indica versione, dati della sezione, risultato ottenuto e risultato atteso, con il modo in cui lo hai calcolato. Se alleghi un progetto `.mconcrete`, togli prima i nomi di committenti e opere: la pagina è pubblica.

Non si danno pareri o verifiche su opere reali.

## Costruire il programma dai sorgenti

Servono Windows e Node.js. Non ci sono altre dipendenze.

```
cd sorgenti
npm test
node launcher/exe.mjs
```

Il secondo comando esegue le prove. Il terzo crea `MConcrete.exe`, `MConcrete.html` e gli esempi.

## Progetto indipendente

Codice e metodo di calcolo sono scritti da zero, sulla base delle NTC 2018 e della Circolare 7/2019. MConcrete non è collegato ad altri programmi né ai loro autori. I programmi citati appartengono ai rispettivi autori e sono nominati solo per i confronti e per la lettura dei file.

## Licenza

Copyright © 2026 Michele Cella.

MConcrete è un software libero, distribuito con la [licenza GNU GPL](LICENSE), versione 3 o successiva: si può usare, copiare e modificare, ma chi distribuisce una versione modificata deve renderne disponibile il codice con la stessa licenza. È distribuito **senza alcuna garanzia**.

L'[avvertenza](AVVERTENZA.md) è un termine aggiuntivo ai sensi dell'art. 7, lettere a) e b), della GPL 3.0 e va conservata nelle copie e nelle versioni modificate.

---

*MConcrete checks reinforced concrete sections, beams and columns according to the Italian building code (NTC 2018): bending and axial resistance, shear and stirrups, service stresses, crack width, curvature and beam deflection. The interface is in Italian. For comparison and preliminary design only.*
