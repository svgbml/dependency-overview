# Licentieoverzicht

Laat zien wat er van anderen in je GitHub-repositories zit, onder welke licentie, en wat je nog moet aanpassen.

*English: lists every package, font and copied file in your public GitHub repositories with its licence, and points out what is missing. The page has an English button.*

![Het overzicht met een verzonnen voorbeeld: links een etiket met de soorten licenties, rechts wat aandacht nodig heeft](docs/overzicht.png)

## Gebruiken

1. Download `Dependency-Overview.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser en haalt de laatste resultaten op.
3. Kies *Aandacht*, *Onderdelen* of *Repositories*.

De scan draait elke maandagochtend vanzelf op GitHub. Direct opnieuw scannen kan bij *Actions → Scan → Run workflow*.

## Wat het vindt

| Waar | Hoe |
| --- | --- |
| npm, Rust | alle pakketten uit het lockbestand, ook de indirecte |
| Java en Android, Python | de pakketten die je zelf noemt |
| GitHub Actions | de actions, en wat een workflow met pip of npm installeert |
| Lettertypen | naam, versie en maker uit het lettertypebestand zelf |
| Gekopieerde code | bestanden in `vendor/` en `*.min.js` |
| Andere websites | scripts en lettertypen die een pagina van een CDN laadt |
| Gegevens en beelden | licenties die in een tekst genoemd worden, zoals CC BY-NC |

## Wat aandacht krijgt

- **Aanpassen:** een licentietekst ontbreekt in de repository of in het HTML-bestand dat mensen downloaden, of een onderdeel onder de GPL vraagt dat het hele programma onder de GPL valt.
- **Nakijken:** een licentie is onbekend of heeft een beperking, vermeldingen van pakketten zijn niet gevonden, of een pagina laadt iets van een andere website.

Is iets bekeken en in orde? Zet het dan met een reden in `accepted.json`:

```json
[{ "repo": "mijn-project", "why": "data", "nl": "Alleen voor eigen studie.", "en": "For own study only." }]
```

`why` is de naam van de melding, zoals `scan.js` hem in de terminal toont. Met `"parts": ["naam"]` geldt het alleen voor die onderdelen.

## Op je eigen computer

Met [Node.js](https://nodejs.org/) 22 of nieuwer scan je ook privérepositories:

```
node scan.js ../mijn-project ../nog-een-project
node scan.js ../mijn-project --out resultaat.json   # open dit bestand op de pagina
```

Dat resultaat blijft op je computer. De namen van pakketten gaan wel naar de registers waar ze vandaan komen, om de licentie op te vragen. Met `--offline` gebeurt dat niet.

## Waar je op moet letten

- Dit is een hulpmiddel, geen juridisch advies.
- Privérepositories en forks doen op GitHub niet mee.
- Overgenomen code of gegevens zonder licentiebestand of vermelding vallen niet op.
- Bij Rust en npm staan ook pakketten in de lijst die alleen voor een ander besturingssysteem zijn of na het bouwen wegvallen.
- Of een download de licentietekst bevat, wordt alleen bekeken bij programma's op de branch `program`, zoals [tool-starter](https://github.com/svgbml/tool-starter) die maakt.
- De pagina is getest in Chromium, op computer- en telefoonformaat. Niet getest in Firefox en Safari.

## Internet en updates

De pagina haalt de resultaten op bij raw.githubusercontent.com en kijkt daar hoogstens één keer per dag of er een nieuwe versie is; dat laatste kan uit bij *Uitleg*. Met *Bijwerken* vervangt het programma zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

De scan vraagt licenties op bij npm, crates.io, PyPI, Maven Central, Google Maven, Gradle, Fabric en GitHub. Bij crates.io is dat één vraag per seconde, volgens [hun regels](https://crates.io/data-access). Antwoorden worden bewaard, dus alleen de eerste scan duurt lang.

## Voor ontwikkelaars

JavaScript, omdat dezelfde taal op GitHub Actions en in de browser werkt. Er zijn geen dependencies. `read.js` zoekt de onderdelen, `registry.js` vraagt licenties op, `licences.js` herkent en sorteert ze, `scan.js` maakt het resultaat en `app.js` is de pagina. `fontname.js` leest de namen uit een lettertype en `toml.js` leest TOML; beide zijn los te gebruiken. De bestanden die met `kit` beginnen komen uit [tool-starter](https://github.com/svgbml/tool-starter).

```
node --test       # tests
node build.js     # maakt dist/Dependency-Overview.html
node look.js      # maakt schermafbeeldingen (heeft Playwright nodig)
```

Voor je eigen account: maak een kopie van deze repository, pas `svgbml` aan in `tool.js`, `kit.js`, `build.js`, `app.js` en `registry.js`, en start *Scan*.

Nieuwe versie uitbrengen: verhoog `version` in `tool.js`, schrijf in `notes.md` wat er nieuw is en start bij *Actions* de workflow *Release*.

## Bronnen

[SPDX License List](https://spdx.org/licenses/), [Choose a License: No License](https://choosealicense.com/no-permission/), [OFL FAQ](https://openfontlicense.org/ofl-faq/), [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).
