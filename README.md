# Zasięg abonamentu parkingowego w Warszawie

Wpisujesz adres zameldowania, a mapa pokazuje, gdzie zaparkujesz z abonamentem mieszkańca: rejonowym za 30 zł rocznie albo obszarowym za 600 zł.

Strona jest nieoficjalna i nie przyjmuje płatności. Abonament kupisz w serwisie Zarządu Dróg Miejskich (ZDM): [abonamentzdomu.zdm.waw.pl](https://abonamentzdomu.zdm.waw.pl/).

Stronę prowadzi prywatnie [jkuryloo](https://github.com/jkuryloo): https://jkuryloo.github.io/zasieg-abonamentu/. Błędy zgłaszaj w [Issues](https://github.com/jkuryloo/zasieg-abonamentu/issues).

## Uruchomienie

```
python -m http.server 8000 -d site
```

Strona będzie pod adresem http://localhost:8000. Otwarcie `index.html` dwuklikiem nie zadziała, bo przeglądarka blokuje wtedy skrypty i dane. To zwykłe pliki HTML, CSS i JavaScript, więc niczego nie trzeba instalować ani budować. Testy zasad i wyszukiwarki uruchamia `npm test` (wymaga Node.js).

## Publikacja na GitHub Pages

W ustawieniach repozytorium wybierz Settings → Pages → Source: GitHub Actions. Od tej pory strona publikuje się po każdym pushu do gałęzi `main` i w każdy poniedziałek.

Przed publikacją GitHub pobiera świeże dane ZDM i uruchamia testy. Jeśli coś pójdzie nie tak, bierze dane zapisane w repozytorium. Gdy testy nie przejdą także na nich, zostaje poprzednia wersja strony. Po 60 dniach bez zmian w repozytorium GitHub wyłącza harmonogram. Włączysz go z powrotem w zakładce Actions.

## Dane

`python scripts/fetch_data.py` pobiera te same publiczne warstwy, z których korzystają mapy ZDM ([rejonowy](https://zdm-warszawa.maps.arcgis.com/apps/webappviewer/index.html?id=0519d5af98484ed88416acbfeb1ff819), [obszarowy](https://zdm-warszawa.maps.arcgis.com/apps/webappviewer/index.html?id=4d58269de749400b9b4b5d53fe942226)). Są w nich adresy z przypisanym obszarem, granice strefy i obszarów oraz miejsca dla mieszkańców przy znakach B-35 (zakaz postoju) i B-39 (strefa ograniczonego postoju), a także parkomaty fizyczne i wirtualne. Te ostatnie włącza przełącznik w legendzie, a widać je dopiero po przybliżeniu. Pliki trafiają do `site/data`.

## Zasady

Zasięg według tych zasad oblicza `site/permits.js`.

| Abonament | Gdzie działa | Źródło |
|---|---|---|
| rejonowy | wyznaczone miejsca przy drogach publicznych do 200 m od adresu | [uchwała](https://zdm.waw.pl/wp-content/uploads/2026/08/tekst_ujednolicony-uch.-Nr-XXXVI-1077-2008-do-uch.-Nr-XXXVI-1488-2026_od_07.09.2026-r.pdf), zał. 2, § 5 ust. 2a |
| rejonowy | miejsca B-35 o numerach, które występują do 200 m od adresu, na wszystkich odcinkach z tym numerem | [FAQ ZDM](https://zdm.waw.pl/sprawy/parkowanie/faq/) |
| rejonowy | cała strefa B-39, także dalej niż 200 m, ale tylko wtedy, gdy leży w niej adres; przy 28 adresach mapa ZDM i spis ulic w regulaminie się różnią, więc strona odsyła z pytaniem do ZDM | [regulamin identyfikatora B-35](https://zdm.waw.pl/wp-content/uploads/2020/09/Regulamin-wyd.-uprawnien-mieszkanca-B-35.pdf), § 3 ust. 5 i 6 |
| obszarowy | jeden obszar, czyli fragment dzielnicy, i obie strony ulic granicznych; mieszkaniec z adresem na granicy wybiera jeden z dwóch obszarów | uchwała, zał. 2, § 5 ust. 2c |
| obszarowy | odcinki B-35 i strefy B-39 o numerach zaczynających się od kodu obszaru, np. E02 | [ZDM o B-35 i B-39](https://zdm.waw.pl/sprawy/parkowanie/identyfikator-b-35/) |

## Dostępność

Cel to WCAG 2.2 AA. Ulice i miejsca dla mieszkańców z mapy wymienia też raport tekstowy, a stronę da się obsłużyć samą klawiaturą. Wybrany abonament ma na mapie linię ciągłą, a ten pokazany dla porównania przerywaną, więc nie trzeba rozróżniać kolorów.

## Użyte projekty

[MapLibre GL JS](https://maplibre.org/), [OpenFreeMap](https://openfreemap.org/) z danymi [OpenStreetMap](https://www.openstreetmap.org/copyright), [polygon-clipping](https://github.com/mfogel/polygon-clipping) oraz kroje [Półtawski Nowy](https://fonts.google.com/specimen/Poltawski+Nowy) i [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/). Licencje leżą obok plików w `site/vendor` i `site/fonts`.
