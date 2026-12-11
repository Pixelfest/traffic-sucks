# Traffic Sucks

## Idee

Bouw een verkeerspuzzel in de browser, in een bestaande miniatuurstad die zichtbaar leeft. De speler bekijkt een spits, ontdekt waar het vastloopt, past het verkeersnet aan en speelt dezelfde spits opnieuw af. De stad moet ook zonder ingrepen fijn zijn om naar te kijken.

De stijl is schattig en eenvoudig, met een schuine orthografische camera, zachte kleuren, veel kleine gebouwen en alledaagse details. Denk aan tuinen, bomen langs de weg, water, parken, remlichten bij opstoppingen, fietsers op een brug en mensen die bij een halte wachten. Maak de oorzaak en het effect van een verkeersingreep zichtbaar op straat.

## Eerste speelbare scenario

Twee woonbuurten, een winkelstraat, een klein industriegebied en een station aan de andere kant van een rivier. Auto’s, een bus en vrachtwagens delen tijdens de ochtendspits één brug. Een linksafwachtrij bij het kruispunt vóór de brug houdt ook de bus tegen.

- **Opdracht:** laat de bus op tijd bij het station aankomen en houd de vrachtwagenrit naar het industriegebied binnen een afgesproken reistijd.
- **Ingrepen:** pas de groentijd aan, verbied linksaf of reserveer een strook voor de bus.
- **Vergelijking:** speel elke poging af met dezelfde vertrektijden en bestemmingen. Toon busreistijd, vrachtwagenreistijd en waar wachtrijen ontstaan of verschuiven.
- **Geslaagd als:** iemand graag naar de stad kijkt, de oorzaak van de vertraging zelf kan herkennen en na één ingreep het effect op straat kan zien.

## Stadsontwerp en generatie

Begin met één handgemaakte kaart om de puzzel en de uitstraling te testen. Sla haar op als scenario met kaartgegevens, wegen, bestemmingen, ritten, doelen en toegestane ingrepen. Gebruik later hetzelfde formaat voor een interne generator of voor kaarten die een externe tool maakt en exporteert.

Genereer grotere steden vanuit landschap en bestemmingen. Rivieren, parken en bruggen geven structuur. Het centrum trekt winkel- en werkverkeer, woonbuurten krijgen lokale bestemmingen zoals scholen en winkels, en industrie ligt aan de rand bij een hoofdverbinding. Leg daarna hoofdwegen, wijkstraten en woonstraten aan. Geef buurten een eigen patroon en varieer gevels, daken en groen. Laat herkomst, bestemming en vertrektijd volgen uit het gebruik van de stad. Bewaar een seed en het scenario, zodat een kaart en spits reproduceerbaar zijn. Toets gegenereerde puzzels op bereikbaarheid en controleer met de simulatie of minstens één toegestane ingreep de doelen haalt.

## Wegen en verkeer

Modelleer straten als verbindingen met één of twee toegestane rijrichtingen. Bewaar per richting de lengte, snelheid, capaciteit en toegestane vervoerswijzen. Modelleer kruispunten met toegestane afslagbewegingen, voorrang en eventuele verkeerslichten. Begin met een wachtrij per rijrichting en werk uit welke bewegingen een eigen wachtrij of gereserveerde capaciteit nodig hebben voor het eerste scenario.

- **Woon- en wijkstraten:** twee richtingen of eenrichtingsverkeer, met verschillende snelheden en capaciteiten.
- **Stadsontsluitingswegen en autowegen:** snellere verbindingen met minder aansluitingen. Autowegen kunnen beperkte toegang en op- en afritten krijgen.
- **Meerdere rijstroken:** extra capaciteit, aparte afslagvakken of een busstrook. Onderzoek wanneer fysieke stroken nodig zijn voor de puzzel en animatie.
- **Fietsroutes:** eigen verbindingen en oversteekpunten. Een fietsbrug of parkroute kan een station sneller bereikbaar maken en autoritten vervangen.
- **Openbaar vervoer:** start met één buslijn met haltes en duidelijke aankomsttijden. Gebruik het treinstation als bestemming. Spoor, overstappen en lijnplanning zijn mogelijke uitbreidingen.

## Technische richting

Three.js is het vertrekpunt. Onderzoek orthografische weergave en instancing voor herhaalde gebouwen, bomen en straatmeubilair. Ontwerp de simulatie en de 3D-weergave als afzonderlijke onderdelen. Gebruik vaste simulatietijdstappen voor reproduceerbare vergelijkingen en interpoleer voertuigposities voor vloeiende animaties. Houd voetgangers en kleine omgevingsanimaties aanvankelijk eenvoudig. Test vroeg met een druk straatbeeld welke aantallen objecten en bewegende voertuigen haalbaar zijn op de beoogde apparaten.

## Opdracht voor de planningsagents

Lever een implementatieplan voor een eerste speelbare browserversie. Benoem aannames, afhankelijkheden, risico’s en beslissingen die nog openstaan. Neem op:

1. De kleinste speelbare versie, met concrete acceptatiecriteria voor de eerste kaart en puzzel.
2. De opbouw van kaart- en scenariodata, routering, kruispuntsimulatie en herhaalbare spitsen.
3. De interactiecyclus van observeren, ingrijpen, opnieuw afspelen en vergelijken.
4. De visuele aanpak en een vroege proef die laat zien hoe druk de stad kan ogen en toch soepel draait.
5. Een volgorde van mijlpalen, met per mijlpaal wat te bouwen en hoe het resultaat te verifiëren.
6. Een groeipad naar willekeurige kaarten, fietsroutes, meerbaanswegen en uitgebreider openbaar vervoer. Beoordeel waar een externe kaartgenerator tijd kan besparen.

De gevraagde oplevering voor deze stap is een plan.
