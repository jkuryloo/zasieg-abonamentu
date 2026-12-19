// local = abonament rejonowy, area = abonament obszarowy
import {
  RADIUS, areaPermit, circle, contains, hectares, localPermit, nearest, normalize, outsideArea,
  parseAddress, polygons, prepare, search, toMetres, toPlace,
} from "./permits.js";

const ZDM = "https://zdm.waw.pl/sprawy/parkowanie/";
const LINKS = {
  buy: "https://abonamentzdomu.zdm.waw.pl/",
  conditions: ZDM + "abonament-mieszkanca/",
  local: ZDM + "abonament-mieszkanca/rodzaje-abonamentow/abonament-rejonowy/",
  area: ZDM + "abonament-mieszkanca/rodzaje-abonamentow/abonament-obszarowy/",
  offices: ZDM + "abonament-mieszkanca/wydawanie-abonamentow/",
  b35: ZDM + "identyfikator-b-35/",
  rates: ZDM + "faq/",
  b35Rules: "https://zdm.waw.pl/wp-content/uploads/2020/09/Regulamin-wyd.-uprawnien-mieszkanca-B-35.pdf",
  resolution: "https://zdm.waw.pl/wp-content/uploads/2026/08/tekst_ujednolicony-uch.-Nr-XXXVI-1077-2008-do-uch.-Nr-XXXVI-1488-2026_od_07.09.2026-r.pdf",
  localMap: "https://zdm-warszawa.maps.arcgis.com/apps/webappviewer/index.html?id=0519d5af98484ed88416acbfeb1ff819",
  areaMap: "https://zdm-warszawa.maps.arcgis.com/apps/webappviewer/index.html?id=4d58269de749400b9b4b5d53fe942226",
};
const INK = "#15152b", MARKER = "#ffde2e", ULTRA = "#2a2cc4";
const TITLE = document.title;

const $ = (s) => document.querySelector(s);
const sideBySide = matchMedia("(min-width: 60em) and (min-height: 36em)"); // as in style.css
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const report = $("#report"), input = $("#address"), list = $("#suggestions"), message = $("#message");

function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attributes)) {
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, "");
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((x) => x != null && x !== false));
  return node;
}
function svg(attributes, content) {
  const template = el("template");
  template.innerHTML = `<svg ${attributes} aria-hidden="true">${content}</svg>`;
  return template.content.firstChild;
}
const link = (href, text) => el("a", { href }, text);
const section = (title, ...children) => el("section", { class: "block" }, el("h3", {}, title), ...children);
const announce = (text) => ($("#live").textContent = text);
const numbersOf = (features) => [...new Set(features.map((f) => f.properties.number))].sort().join(", ");
const houseRange = ({ from, to }) => (from === to ? from : `${from}–${to}`);

const plural = (n, one, few, many) => `${n} ${{ one, few }[new Intl.PluralRules("pl").select(n)] ?? many}`;

function formatHectares(x) {
  const n = +x.toFixed(x < 20 ? 1 : 0);
  return Number.isInteger(n) ? plural(n, "hektar", "hektary", "hektarów") : `${n.toLocaleString("pl-PL")} hektara`;
}

let data = null;
let map = null;

const METERS_ZOOM = 14;
const metersNote = el("p", { hidden: true });
const metersToggle = el("input", { type: "checkbox", onchange: () => {
  refreshLegend();
  map?.then((m) => m?.updateMeters());
} });
function refreshLegend() {
  const focused = document.activeElement === metersToggle;
  renderLegend(state && { isLocal: state.permit === "local", code: state.code, reach: state[state.permit] });
  if (focused) metersToggle.focus();
}
const metersRow = el("li", { class: "toggle" }, el("label", {}, metersToggle, "Pokaż parkomaty"), metersNote);
let state = null;

function shapeDrawings(point, shape, b39 = []) {
  const project = toMetres(point);
  const toRings = (multiPolygon) => multiPolygon.flat().map((ring) => ring.map(project).map(([x, y]) => [Math.round(x), Math.round(-y)]));
  const toPath = (rings) => rings.map((ring) => `M${ring.join("L")}Z`).join("");
  const rings = toRings(shape);
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  const left = Math.min(-RADIUS, ...xs), top = Math.min(-RADIUS, ...ys);
  const width = Math.max(RADIUS, ...xs) - left, height = Math.max(RADIUS, ...ys) - top;
  const viewBox = `viewBox="${left} ${top} ${width} ${height}"`;
  return {
    local: svg(viewBox, `<path d="${toPath(b39.flatMap((f) => toRings(polygons(f.geometry))))}" fill="${INK}" fill-opacity=".45"/><circle r="${RADIUS}" fill="${INK}"/>`),
    area: svg(viewBox,
      `<path d="${toPath(rings)}" fill="${INK}" fill-rule="evenodd"/><circle r="${RADIUS}" fill="${MARKER}" stroke="${INK}" stroke-width="${Math.max(width, height) / 70}"/>`),
  };
}

function option(permit, name, price, reach, drawing, checked) {
  const radio = checked !== undefined &&
    el("input", { type: "radio", name: "permit", value: permit, checked, onchange: () => change({ permit }) });
  return el(radio ? "label" : "div", { class: "option" },
    el("span", { class: "name" }, radio, name), drawing,
    el("span", { class: "price" }, price, el("small", {}, " za rok")), el("span", {}, reach));
}

function renderIntro() {
  const example = search(data.streets, "Filtrowa 62")[0];
  const drawings = shapeDrawings(example.point, areaPermit(data, example.areas[0]).shape);
  report.replaceChildren(
    el("p", {}, "Osoba zameldowana w strefie płatnego parkowania może kupić tylko jeden abonament, na jedno auto. Wybiera rejonowy albo obszarowy."),
    el("div", { class: "choice" },
      el("div", {},
        option("local", "Rejonowy", "30 zł", "do 200 m od adresu zameldowania", drawings.local),
        option("area", "Obszarowy", "600 zł", `jeden obszar, czyli fragment dzielnicy (w strefie jest ich ${data.areas.features.length})`, drawings.area)),
      el("p", { class: "scale" }, `Oba rysunki są w tej samej skali. Przykład: Filtrowa 62, obszar ${example.areas[0]}.`)),
    el("section", { class: "block" }, el("h2", { class: "h3" }, "Przykładowe adresy"),
      el("div", { class: "buttons" },
        ["Filtrowa 62", "Al. Jerozolimskie 60"].map((text) =>
          el("button", { type: "button", class: "secondary", onclick: () => { input.value = text; submit(); } }, text))),
      el("p", {}, "Możesz też kliknąć swój dom na mapie. Na klawiaturze przesuń mapę strzałkami i naciśnij Enter.")),
    sources());
}

function rowList(rows, restLabel) {
  const row = ([name, detail]) => el("li", {}, name, detail && [el("i", { "aria-hidden": "true" }), el("span", {}, detail)]);
  const LIMIT = 16;
  const visible = rows.length > LIMIT + 3 ? LIMIT : rows.length;
  const rest = rows.slice(visible);
  return [
    el("ul", { class: "rows" }, rows.slice(0, visible).map(row)),
    rest.length > 0 && el("details", {}, el("summary", {}, `${restLabel} (${rest.length})`), el("ul", { class: "rows" }, rest.map(row))),
  ];
}

function streetsSection({ permit, local, area }) {
  const isLocal = permit === "local";
  if (isLocal && local.hectares < 0.01) return section("Ulice w zasięgu",
    el("p", {}, "Na mapie ZDM strefa płatnego parkowania zaczyna się dalej niż 200 m od tego adresu. Abonament rejonowy nie działałby w żadnym miejscu."));
  return section("Ulice w zasięgu",
    el("p", {}, isLocal
      ? "Parkujesz na zwykłych płatnych miejscach, wyznaczonych przy drogach publicznych. Nie musi tam być znaku B-35 ani B-39. Przy nazwach ulic są numery domów, które mieszczą się w kole o promieniu 200 m od adresu."
      : `Parkujesz na wyznaczonych miejscach przy drogach publicznych w obszarze ${area.code}. Na ulicach, którymi biegnie jego granica, możesz parkować po obu stronach. W pozostałych obszarach, także w tej samej dzielnicy, ten abonament nie działa.`),
    ...rowList((isLocal ? local : area).streets.map((s) => [s.name, isLocal && houseRange(s)]), "Pozostałe ulice"),
    el("p", {}, "Lista powstała z numerów domów, więc brakuje na niej ulic bez adresów. Abonament nie działa na podwórkach, drogach wewnętrznych i prywatnych parkingach."));
}

function residentSpotsSection({ permit, local, area }) {
  const isLocal = permit === "local", reach = isLocal ? local : area;
  const spots = new Map();
  for (const { properties: p } of reach.b35) {
    const name = `${p.street}, nr ${p.number}`;
    spots.set(name, (spots.get(name) ?? 0) + p.spots);
  }
  const nearby = numbersOf(reach.b39Nearby);
  return section("Miejsca dla mieszkańców",
    ...spots.size
      ? [el("p", {}, `Możesz też parkować przy znakach B-35 (zakaz postoju), gdzie wyznaczono ${plural(reach.b35Spots, "miejsce", "miejsca", "miejsc")} dla mieszkańców. Numer z listy musi być na tabliczce pod znakiem.${isLocal ? " Według odpowiedzi ZDM dla mieszkańców uprawnienie działa na wszystkich odcinkach z tym numerem, także dalej niż 200 m od adresu." : ""}`),
         ...rowList([...spots].sort(([a], [b]) => a.localeCompare(b, "pl")).map(([name, n]) => [name, plural(n, "miejsce", "miejsca", "miejsc")]), "Pozostałe miejsca")]
      : [el("p", {}, isLocal ? "W promieniu 200 m nie ma miejsc dla mieszkańców przy znakach B-35 (zakaz postoju)." : `W obszarze ${area.code} nie ma miejsc dla mieszkańców przy znakach B-35 (zakaz postoju).`)],
    !isLocal && reach.b39.length > 0 && el("p", {}, `Zaparkujesz też poza wyznaczonymi miejscami w ${reach.b39.length === 1 ? "strefie" : "strefach"} ograniczonego postoju B-39 nr ${numbersOf(reach.b39)}.`),
    nearby && el("p", {}, `Koło zachodzi na strefę ograniczonego postoju B-39 nr ${nearby}. Abonament rejonowy nie uprawnia Cię do postoju w tej strefie, bo Twój adres leży poza nią.`),
    el("p", {}, link(LINKS.b35, "Zasady znaków B-35 i B-39 na stronie ZDM")));
}

function doubtfulZoneSection({ place, permit, local }) {
  if (permit !== "local" || !local.b39Doubtful.length) return null;
  const onMap = local.b39Doubtful.some((f) => contains(f.geometry, place.point));
  return section(`Strefa B-39 nr ${numbersOf(local.b39Doubtful)}`,
    el("p", {}, "Nie wiadomo, czy abonament rejonowy da Ci prawo do postoju w tej strefie. ", onMap
      ? "Na mapie ZDM Twój adres w niej leży, ale regulamin ZDM go nie wymienia."
      : "Regulamin ZDM wymienia Twój adres, ale na mapie ZDM leży on poza jej granicą."),
    el("p", {}, "Zapytaj ZDM przed zakupem. ", link(LINKS.b35Rules, "Spis ulic w regulaminie ZDM (PDF)"), ", § 3 ust. 5"));
}

function homeZoneSection({ permit, code, local }) {
  if (permit !== "local" || !local.b39.length) return null;
  const number = numbersOf(local.b39);
  const size = formatHectares(hectares(local.b39.flatMap((f) => polygons(f.geometry))));
  return section(`Strefa B-39 nr ${number}`,
    el("p", {}, `Twój adres leży w strefie ograniczonego postoju B-39 nr ${number}, która ma ${size}. Z abonamentem rejonowym możesz w całej tej strefie parkować poza wyznaczonymi miejscami, także dalej niż 200 m od domu. Trzeba zachować zwykłe przepisy, na przykład zostawić pieszym 1,5 m chodnika.`),
    el("p", {}, `Z wyznaczonych miejsc skorzystasz tylko do 200 m od adresu. Reszta obszaru ${code} wymaga abonamentu obszarowego.`),
    el("p", {}, "Ulice w tej strefie:"),
    ...rowList(local.b39Streets.map((s) => [s.name, houseRange(s)]), "Pozostałe ulice"),
    el("p", {}, link(LINKS.b35Rules, "Spis ulic w regulaminie ZDM (PDF)"), ", § 3 ust. 5 i 6"));
}

function outsideAreaSection({ local, area }) {
  const outside = outsideArea(data, local, area);
  if (outside.hectares <= 0.5 || !outside.areas.length) return null;
  return section(`Część koła poza obszarem ${area.code}`,
    el("p", {}, `Część koła (${formatHectares(outside.hectares)}) leży w ${outside.areas.length === 1 ? "obszarze" : "obszarach"} ${outside.areas.join(", ")}. Abonament rejonowy tam działa, a obszarowy ${area.code} tylko na ulicach, którymi biegnie granica.`),
    outside.streets.length > 0 && el("p", {}, `Tylko z rejonowym zaparkujesz na ulicach: ${outside.streets.map((s) => s.name).join(", ")}.`));
}

const costSection = () => section("Koszt postoju bez abonamentu",
  el("p", {}, "Dzień roboczy od 8:00 do 20:00 kosztuje 56,80 zł. W weekendy nie ma opłat. ", link(LINKS.rates, "Stawki na stronie ZDM")));

const conditionsSection = () => section("Warunki zakupu",
  el("ul", { class: "bullets" },
    el("li", {}, "Meldunek pod tym adresem, stały albo czasowy."),
    el("li", {}, "PIT za poprzedni rok rozliczony w Warszawie."),
    el("li", {}, "Auto, którego jesteś właścicielem lub współwłaścicielem albo którego używasz na podstawie umowy, np. leasingu lub użyczenia."),
    el("li", {}, "Jeden abonament na osobę i na jedno auto.")),
  el("p", {}, "Abonament nie rezerwuje miejsca. Jeśli wszystkie są zajęte, nie masz z tego tytułu roszczeń (", link(LINKS.resolution, "uchwała, PDF"), ")."),
  el("p", {}, link(LINKS.conditions, "Pełne warunki i dokumenty na stronie ZDM")));

const buySection = ({ permit, code }) => el("section", { class: "buy block" },
  el("h3", {}, "Zakup w serwisie ZDM"),
  el("p", {}, `Wniosek o abonament ${permit === "local" ? "rejonowy" : `obszarowy ${code}`} złożysz na stronie ZDM albo w `, link(LINKS.offices, "Punkcie Obsługi Pasażerów ZTM"), ". Tam też zapłacisz."),
  el("p", {}, el("a", { class: "button", href: LINKS.buy }, "Otwórz abonamentzdomu.zdm.waw.pl")));

function sources() {
  const date = new Date(data.meta.fetched + "T12:00").toLocaleDateString("pl-PL", { day: "numeric", month: "long", year: "numeric" });
  return el("footer", { class: "sources block" },
    el("p", {}, "Strona nieoficjalna, niezwiązana z ZDM ani z miastem. O zasięgu abonamentu rozstrzyga ZDM."),
    el("p", {}, `Adresy, obszary, miejsca dla mieszkańców i parkomaty pochodzą z publicznych map ZDM, pobranych ${date}. Adresu szuka Twoja przeglądarka i nigdzie go nie wysyła. Tło mapy pochodzi z serwera OpenFreeMap, który widzi, jaki fragment miasta oglądasz.`),
    el("ul", {}, [["Abonament rejonowy", "local"], ["Abonament obszarowy", "area"], ["Uchwała (PDF)", "resolution"], ["Mapa ZDM, rejonowy", "localMap"], ["Mapa ZDM, obszarowy", "areaMap"]]
      .map(([text, key]) => el("li", {}, link(LINKS[key], text)))));
}

function renderReport() {
  const { place, permit, code, local, area } = state;
  const isLocal = permit === "local";
  const drawings = shapeDrawings(place.point, area.shape, local.b39);
  const zones = numbersOf(local.b39);
  report.replaceChildren(...[
    el("h2", { tabindex: "-1" }, place.name),
    el("p", {}, [place.district, `obszar ${place.areas.join(" lub ")}`].filter(Boolean).join(", ")),
    !place.number && el("p", { class: "warning" }, "W pobliżu nie ma adresu z wykazu ZDM, więc obszar odczytaliśmy z mapy. Blisko granicy dwóch obszarów ZDM może przypisać ten drugi."),
    !contains(data.zone, place.point) && el("p", { class: "warning" }, `Na mapie ZDM ten adres leży poza strefą płatnego parkowania, ale w wykazie adresów ZDM ma przypisany obszar ${place.areas[0]}. Uchwała obejmuje też nieruchomości przylegające do granicy strefy. Przed zakupem zapytaj ZDM, czy Twoja do nich należy.`),
    el("fieldset", { class: "choice" }, el("legend", {}, "Rodzaj abonamentu"),
      el("div", {},
        option("local", "Rejonowy", "30 zł", zones ? `do 200 m od adresu i w całej strefie B-39 nr ${zones}` : "do 200 m od adresu", drawings.local, isLocal),
        option("area", "Obszarowy", "600 zł", `cały obszar ${code}, czyli fragment dzielnicy`, drawings.area, !isLocal))),
    el("p", { class: "scale" }, `Oba rysunki są w tej samej skali. ${local.hectares > 12.4 ? "Koło" : "Część koła w strefie"} ma ${formatHectares(local.hectares)}, obszar ${code} ma ${formatHectares(area.hectares)}.`),
    place.areas.length > 1 && el("fieldset", { class: "areas" }, el("legend", {}, "Adres leży na granicy, więc wybierasz obszar"),
      el("div", {}, place.areas.map((c) => el("label", {}, el("input", { type: "radio", name: "area", value: c, checked: c === code, onchange: () => change({ code: c }) }), c)))),
    streetsSection(state),
    homeZoneSection(state),
    doubtfulZoneSection(state),
    residentSpotsSection(state),
    outsideAreaSection(state),
    costSection(),
    conditionsSection(),
    buySection(state),
    el("div", { class: "buttons" },
      place.number && el("button", { type: "button", class: "secondary", onclick: copyLink }, COPY_LABEL),
      el("button", { type: "button", class: "secondary", onclick: () => print() }, "Wydrukuj")),
    sources(),
  ].filter(Boolean));
  announce(`${place.name}. Abonament ${isLocal ? `rejonowy, 200 m od adresu${zones && ` i strefa B-39 nr ${zones}`}` : `obszarowy, obszar ${code}`}. Ulic w zasięgu: ${(isLocal ? local : area).streets.length}.`);
}

const COPY_LABEL = "Skopiuj link do raportu";
async function copyLink({ currentTarget: button }) {
  try { await navigator.clipboard.writeText(location.href); button.textContent = "Link skopiowany"; }
  catch { button.textContent = "Skopiuj adres z paska przeglądarki"; }
  announce(button.textContent);
  setTimeout(() => (button.textContent = COPY_LABEL), 4000);
}

addEventListener("beforeprint", () => report.querySelectorAll("details").forEach((d) => (d.open = true)));

const PERMIT_PARAM = { local: "rejonowy", area: "obszarowy" };

function saveToHash(push) {
  const { place, permit, code } = state;
  const url = place.number
    ? "#" + new URLSearchParams({ adres: place.name, dzielnica: place.district, obszar: code, typ: PERMIT_PARAM[permit] })
    : location.pathname + location.search;
  history[push ? "pushState" : "replaceState"](null, "", url);
}

function show(place, { permit = state?.permit ?? "local", code, save = true } = {}) {
  if (!place.areas.includes(code)) code = place.areas[0];
  const replacesAddress = Boolean(state?.place.number);
  state = { place, permit, code, local: localPermit(data, place.point, place.name), area: areaPermit(data, code) };
  input.value = place.number ? place.name : "";
  closeList();
  say("");
  renderReport();
  report.scrollTop = 0;
  if (save) saveToHash(Boolean(place.number) || replacesAddress);
  document.title = `${place.name}, zasięg abonamentu parkingowego`;
  map?.then((m) => m?.show(state, true));
}

function change(changes) {
  const { name, value } = document.activeElement;
  Object.assign(state, changes);
  if (changes.code) state.area = areaPermit(data, changes.code);
  renderReport();
  if (name) report.querySelector(`input[name="${name}"][value="${value}"]`)?.focus();
  saveToHash(false);
  map?.then((m) => m?.show(state, false));
}

function showIntro(inputValue) {
  state = null;
  input.value = inputValue;
  document.title = TITLE;
  renderIntro();
  map?.then((m) => m?.reset());
}

function loadFromHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  const query = params.get("adres");
  if (!query) return showIntro("");
  const code = params.get("obszar"), permit = params.get("typ") === PERMIT_PARAM.area ? "area" : "local";
  const matches = search(data.streets, query, 50).filter((x) => x.number && normalize(x.name) === normalize(query));
  const place = matches.find((x) => x.district === params.get("dzielnica") && x.areas.includes(code)) ?? matches[0];
  if (place) return show(place, { permit, code, save: false });
  showIntro(query);
  submit();
}

let results = [], active = -1;

function say(content, isError = false) {
  message.replaceChildren(...[content].flat());
  message.classList.toggle("error", isError);
  input.setAttribute("aria-invalid", String(isError));
}

function closeList() {
  list.hidden = true;
  active = -1;
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
}

function openList(items, describe) {
  closeList();
  results = items;
  list.replaceChildren(...items.map((x, i) =>
    el("li", { role: "option", id: `option-${i}`, "aria-selected": "false", onclick: () => pick(i) },
      el("b", {}, x.name ?? x.street.name), el("span", {}, describe(x)))));
  list.hidden = !items.length;
  list.scrollTop = 0;
  input.setAttribute("aria-expanded", String(items.length > 0));
}

function suggest() {
  if (!data) return;
  say("");
  openList(search(data.streets, input.value), (x) =>
    x.number ? `${x.district}, obszar ${x.areas.join(" lub ")}` : x.missingNumber ? `brak numeru ${x.missingNumber}, pokaż inne` : x.street.district);
  if (input.value.trim().length > 1) announce(results.length ? `Podpowiedzi: ${results.length}. Wybierz strzałkami.` : "Brak podpowiedzi.");
}

function highlight(i) {
  active = (i + results.length) % results.length;
  [...list.children].forEach((li, k) => li.setAttribute("aria-selected", String(k === active)));
  input.setAttribute("aria-activedescendant", `option-${active}`);
  list.children[active].scrollIntoView({ block: "nearest" });
}

function pick(i) {
  const result = results[i];
  if (result.number) {
    show(result);
    report.querySelector("h2").focus({ preventScroll: true });
    if (!sideBySide.matches) $(".map").scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth" });
    return;
  }
  input.value = result.street.name + " ";
  input.focus();
  openList(result.street.houses.map((house) => toPlace(result.street, house)), (x) => `obszar ${x.areas.join(" lub ")}`);
  announce(`${plural(results.length, "numer", "numery", "numerów")} przy tej ulicy. Wybierz strzałkami albo dopisz numer.`);
}

function submit() {
  if (!data) {
    if (!message.textContent) say("Dane o strefie jeszcze się wczytują. Spróbuj za chwilę.");
    return;
  }
  input.focus();
  if (!input.value.trim()) return say("Pole adresu jest puste. Wpisz ulicę i numer domu.", true);
  suggest();
  if (!results.length) return say("Tego adresu nie ma w wykazie ZDM. Popraw pisownię albo kliknij swój dom na mapie. Poza strefą płatnego parkowania abonament nie przysługuje.", true);
  const exact = results.filter((x) => x.match === 3);
  if (exact.length ? exact.length === 1 && exact[0] === results[0] : results.length === 1 && results[0].match === 2) return pick(0);
  const { number } = parseAddress(input.value);
  say(number && !results.some((x) => x.match > 1)
    ? `ZDM nie ma w wykazie numeru ${number.toUpperCase()} przy tej ulicy. Wybierz podobny adres z listy.`
    : "Wybierz swój adres z listy.");
}

input.addEventListener("input", suggest);
input.addEventListener("focus", () => input.select());
input.addEventListener("blur", closeList);
list.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the input
input.addEventListener("keydown", (e) => {
  if (e.key === "Escape") return closeList();
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  if (list.hidden) suggest();
  if (!results.length) return;
  e.preventDefault();
  highlight(e.key === "ArrowDown" ? active + 1 : Math.max(active, 0) - 1);
});
// the hash holds the address, so no plain jump to #report
$(".skip").addEventListener("click", (e) => { e.preventDefault(); report.focus(); });
$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!list.hidden && active >= 0) pick(active);
  else submit();
});

function pickOnMap({ lng, lat }) {
  const point = [lng, lat];
  const place = nearest(data.streets, point, 40);
  if (place) return show(place);
  const areas = data.areas.features.filter((f) => contains(f.geometry, point)).map((f) => f.properties.code);
  if (!areas.length) return say("To miejsce leży poza strefą płatnego parkowania, abonament tu nie działa.", true);
  show({ name: "Punkt na mapie", point, areas });
}

const collection = (...features) => ({
  type: "FeatureCollection",
  features: features.map(([type, coordinates, properties = {}]) => ({ type: "Feature", geometry: { type, coordinates }, properties })),
});

// centroid of the largest polygon
function labelPoint(geometry) {
  let best = [0, 0, 0];
  for (const [ring] of polygons(geometry)) {
    let s = 0, x = 0, y = 0;
    const [x0, y0] = ring[0];
    for (let i = 1; i < ring.length; i++) {
      const ax = ring[i - 1][0] - x0, ay = ring[i - 1][1] - y0, bx = ring[i][0] - x0, by = ring[i][1] - y0;
      const k = ax * by - bx * ay;
      s += k; x += (ax + bx) * k; y += (ay + by) * k;
    }
    if (Math.abs(s) > best[0]) best = [Math.abs(s), x0 + x / (3 * s), y0 + y / (3 * s)];
  }
  return best.slice(1);
}

function hatching(colour, width) {
  const context = el("canvas", { width: 16, height: 16 }).getContext("2d");
  context.strokeStyle = colour;
  context.lineWidth = width;
  for (const x of width > 4 ? [-16, 0, 16] : [-8, 0, 8]) { context.moveTo(x, 16); context.lineTo(x + 16, 0); }
  context.stroke();
  return context.getImageData(0, 0, 16, 16);
}

async function createMap() {
  const { Map: MapView, Marker, Popup, NavigationControl, AttributionControl, LngLatBounds } = await import("./vendor/maplibre-gl.mjs");
  const boundsOf = (points) => points.reduce((b, p) => b.extend(p), new LngLatBounds());
  const wholeZone = boundsOf(data.zoneShape.flat(2));

  const style = await (await fetch("map-style.json")).json();
  const font = (file, ...ranges) => ({ url: new URL(`fonts/${file}-wght-normal.woff2`, document.baseURI).href, "unicode-range": ranges });
  style["font-faces"] = {
    Atkinson: [font("atkinson-hyperlegible-next-latin-ext", "U+0100-02BA", "U+1E00-1E9F"), font("atkinson-hyperlegible-next-latin", "U+0000-00FF", "U+2000-206F")],
    Poltawski: [font("poltawski-nowy-latin", "U+0000-00FF")],
  };
  const view = new MapView({
    container: "map", style, bounds: wholeZone, fitBoundsOptions: { padding: 24 },
    minZoom: 10, maxZoom: 18.5, maxBounds: [[20.6, 52.02], [21.45, 52.42]],
    dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false,
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true }, // for printing
    locale: { "NavigationControl.ZoomIn": "Przybliż", "NavigationControl.ZoomOut": "Oddal", "Map.Title": "Mapa" },
  });
  view.touchZoomRotate.disableRotation();
  view.keyboard.disableRotation();
  view.addControl(new NavigationControl({ showCompass: false }), "top-right");
  view.addControl(new AttributionControl({ compact: false, customAttribution: "Dane o strefie: ZDM Warszawa" }), "bottom-right");
  await new Promise((resolve, reject) => {
    view.once("load", resolve);
    view.once("error", (e) => { if (!view.isStyleLoaded()) reject(e.error); });
  });

  [...data.b35.features, ...data.b39.features].forEach((f, i) => (f.id = i));
  const only = (features) => ["in", ["id"], ["literal", features.map((f) => f.id)]];

  const world = [[19, 51], [23, 51], [23, 53.5], [19, 53.5], [19, 51]];
  const empty = collection();
  for (const [id, source] of Object.entries({
    outside: collection(["Polygon", [world, ...data.zoneShape.map((polygon) => polygon[0])]]),
    zone: collection(["MultiPolygon", data.zoneShape]),
    areas: data.areas, b39: data.b39, b35: data.b35,
    codes: collection(...data.areas.features.map((f) => ["Point", labelPoint(f.geometry), f.properties])),
    local: empty, area: empty, circle: empty, radius: empty, "radius-label": empty,
  })) view.addSource(id, { type: "geojson", data: source });
  view.addImage("hatching", hatching(INK, 2), { pixelRatio: 2 });
  view.addImage("stripes", hatching(MARKER, 8), { pixelRatio: 2 });

  const firstLabel = view.getStyle().layers.find((l) => l.type === "symbol")?.id;
  const addLayer = (id, source, type, paint, rest = {}) =>
    view.addLayer({ id, source, type, paint, ...rest }, type === "symbol" ? undefined : firstLabel);
  const byZoom = (...stops) => ["interpolate", ["linear"], ["zoom"], ...stops];
  const round = { layout: { "line-join": "round", "line-cap": "round" } };

  addLayer("outside", "outside", "fill", { "fill-color": "#fff", "fill-opacity": 0.55 });
  addLayer("all-areas", "areas", "fill", { "fill-color": MARKER, "fill-opacity": 0.6 });
  addLayer("area-fill", "area", "fill", { "fill-color": MARKER, "fill-opacity": 0.62 });
  addLayer("local-fill", "local", "fill", { "fill-color": MARKER, "fill-opacity": 0.62 });
  addLayer("areas", "areas", "line", { "line-color": INK, "line-width": byZoom(11, 0.7, 16, 1.2), "line-opacity": 0.6 });
  addLayer("zone", "zone", "line", { "line-color": INK, "line-width": 2.5 });
  addLayer("b39", "b39", "fill", { "fill-pattern": "stripes", "fill-opacity": 0.8 }, { filter: only([]) });
  addLayer("b39-nearby", "b39", "fill", { "fill-pattern": "hatching", "fill-opacity": 0.55 }, { filter: only([]) });
  addLayer("b39-edge", "b39", "line", { "line-color": ULTRA, "line-width": 3 }, { filter: only([]) });
  for (const [permit, source] of [["area", "area"], ["local", "circle"]]) {
    addLayer(`${permit}-solid`, source, "line", { "line-color": INK, "line-width": 4 }, round);
    addLayer(`${permit}-dashed`, source, "line", { "line-color": INK, "line-width": 2, "line-dasharray": [3, 2.5] });
  }
  addLayer("radius", "radius", "line", { "line-color": INK, "line-width": 2 });
  addLayer("b35-casing", "b35", "line", { "line-color": "#fff", "line-width": byZoom(12, 2.5, 15, 8.5, 18, 17) }, { filter: only([]), ...round });
  addLayer("b35", "b35", "line", { "line-color": ULTRA, "line-width": byZoom(12, 1.5, 15, 5, 18, 10) }, { filter: only([]), ...round });
  addLayer("codes", "codes", "symbol", { "text-color": INK, "text-halo-color": "#fff", "text-halo-width": 1.5 },
    { layout: { "text-field": ["get", "code"], "text-font": ["Poltawski"], "text-size": byZoom(11, 14, 14, 24), "text-padding": 1 } });
  addLayer("radius-label", "radius-label", "symbol", { "text-color": INK, "text-halo-color": MARKER, "text-halo-width": 2 },
    { layout: { "text-field": "200 m", "text-font": ["Poltawski"], "text-size": 20, "text-offset": [0, -0.75], "text-allow-overlap": true } });

  const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 10 });
  const meterLayers = ["meters-virtual", "meters"];
  // both leave handlers come first, so moving from one layer to the other keeps the popup
  view.on("mouseleave", "b35", () => popup.remove());
  view.on("mouseleave", meterLayers, () => popup.remove());
  view.on("mousemove", "b35", ({ features: [{ properties: p }], lngLat }) => {
    popup.setLngLat(lngLat).setText(`${p.street}, B-35 nr ${p.number}, ${plural(p.spots, "miejsce", "miejsca", "miejsc")}`).addTo(view);
  });
  view.on("mousemove", meterLayers, ({ features: [{ properties: p, geometry }] }) => {
    popup.setLngLat(geometry.coordinates).setText([`Parkomat ${p.virtual ? "wirtualny " : ""}${p.number}`, p.address].filter(Boolean).join(", ")).addTo(view);
  });
  view.on("zoomend", () => updateMetersNote());
  view.on("click", (e) => pickOnMap(e.lngLat));

  const canvas = view.getCanvas();
  canvas.style.cursor = "pointer";
  canvas.setAttribute("aria-label", "Mapa strefy. Strzałki przesuwają, plus i minus zmieniają powiększenie, Enter wybiera środek mapy. Ulice i miejsca w zasięgu wymienia raport.");
  canvas.addEventListener("keydown", (e) => { if (e.key === "Enter") pickOnMap(view.getCenter()); });

  const marker = new Marker({ element: el("div", { class: "house", "aria-hidden": "true" }) });
  const setData = (id, ...features) => view.getSource(id).setData(collection(...features));
  const setVisible = (id, visible) => view.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  let frame = 0;
  let meters = null;

  async function loadMeters() {
    const response = await fetch("data/meters.json");
    if (!response.ok) throw new Error(`meters: ${response.status}`);
    view.addSource("meters", { type: "geojson", data: await response.json() });
    const add = (id, filter, paint) => addLayer(id, "meters", "circle", paint, { filter, minzoom: METERS_ZOOM });
    add("meters-virtual", ["get", "virtual"], { "circle-radius": byZoom(14, 3.5, 18, 9), "circle-color": "#fff", "circle-stroke-color": INK, "circle-stroke-width": byZoom(14, 1.2, 18, 2.5) });
    add("meters", ["!", ["get", "virtual"]], { "circle-radius": byZoom(14, 2.8, 18, 7), "circle-color": INK, "circle-stroke-color": "#fff", "circle-stroke-width": 1 });
  }

  function updateMetersNote() {
    metersNote.textContent = "Przybliż mapę, żeby je zobaczyć.";
    metersNote.hidden = !metersToggle.checked || view.getZoom() >= METERS_ZOOM;
  }

  async function updateMeters() {
    updateMetersNote();
    if (!metersToggle.checked && !meters) return;
    try {
      await (meters ??= loadMeters());
    } catch (e) {
      console.error(e);
      meters = null;
      metersToggle.checked = false;
      refreshLegend();
      metersNote.textContent = "Parkomaty się nie wczytały. Spróbuj ponownie.";
      metersNote.hidden = false;
      return announce(metersNote.textContent);
    }
    for (const id of meterLayers) setVisible(id, metersToggle.checked);
    popup.remove();
    announce(metersToggle.checked ? `Parkomaty włączone. ${metersNote.hidden ? "" : metersNote.textContent}` : "Parkomaty wyłączone.");
  }

  function drawCircle(point, radius, covered) {
    const shape = circle(point, radius), edge = shape[0][0];
    setData("circle", ["Polygon", shape]);
    setData("local", ["MultiPolygon", covered ?? [shape]]);
    setData("radius", ["LineString", [point, edge]]);
    setData("radius-label", ["Point", [(point[0] + 2 * edge[0]) / 3, point[1]]]);
  }

  function growCircle(point, covered) {
    cancelAnimationFrame(frame);
    if (reducedMotion.matches) return drawCircle(point, RADIUS, covered);
    const start = performance.now();
    const step = (now) => {
      const t = Math.max(0, (now - start) / 900);
      if (t >= 1) return drawCircle(point, RADIUS, covered);
      drawCircle(point, Math.max(1, RADIUS * (1 - 2 ** (-10 * t))));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  return {
    updateMeters,
    show({ place, permit, code, local, area }, isNewPlace) {
      const isLocal = permit === "local", reach = isLocal ? local : area;
      marker.getElement().textContent = place.number ?? "";
      marker.setLngLat(place.point).addTo(view);
      if (isNewPlace) growCircle(place.point, local.shape);
      setData("area", ["MultiPolygon", area.shape]);
      setVisible("all-areas", false);
      for (const id of ["local-fill", "local-solid", "area-dashed", "radius", "radius-label"]) setVisible(id, isLocal);
      for (const id of ["area-fill", "area-solid", "local-dashed"]) setVisible(id, !isLocal);
      for (const id of ["b35", "b35-casing"]) view.setFilter(id, only(reach.b35));
      view.setFilter("b39", only(local.b39));
      setVisible("b39", isLocal);
      view.setFilter("b39-edge", only(reach.b39));
      view.setFilter("b39-nearby", only([...reach.b39Nearby, ...reach.b39Doubtful]));
      renderLegend({ isLocal, code, reach });
      const shapes = isLocal ? local.b39.flatMap((f) => polygons(f.geometry)) : area.shape;
      const bounds = boundsOf([...circle(place.point)[0], ...shapes.flat(2)]);
      const bottom = sideBySide.matches ? $("#legend").offsetHeight + 32 : 45;
      view.fitBounds(bounds, { padding: { top: 40, bottom, left: 45, right: 60 }, maxZoom: 16.5, duration: reducedMotion.matches ? 0 : 700 });
    },
    reset() {
      cancelAnimationFrame(frame);
      marker.remove();
      for (const id of ["local", "area", "circle", "radius", "radius-label"]) setData(id);
      for (const id of ["b35", "b35-casing", "b39", "b39-edge", "b39-nearby"]) view.setFilter(id, only([]));
      setVisible("all-areas", true);
      view.fitBounds(wholeZone, { padding: 24, duration: 0 });
      renderLegend();
    },
  };
}

function renderLegend(shown) {
  const rows = [];
  const add = (icon, text) => rows.push(el("li", {}, svg('width="30" height="20" viewBox="0 0 30 20"', icon), text));
  const box = (attributes) => `<rect x="2" y="2" width="26" height="16" stroke="${INK}" ${attributes}/>`;
  const covered = box('fill="#ffe86b" stroke-width="3"');
  const hatched = box('fill="#fff"') + `<path d="M4 18 18 2M11 18 25 2M18 18l10-11" stroke="${INK}" stroke-width="1.5"/>`;
  const zone = (fill) => `<rect x="2.5" y="2.5" width="25" height="15" fill="${fill}" stroke="${ULTRA}" stroke-width="3"/>`;

  if (!shown) {
    add(covered, `Strefa płatnego parkowania, ${plural(data.areas.features.length, "obszar", "obszary", "obszarów")}`);
  } else {
    const { isLocal, code, reach } = shown;
    add(covered, isLocal ? "Wyznaczone miejsca, do 200 m od adresu" : `Zasięg obszarowego ${code}`);
    add(box('fill="none" stroke-width="2" stroke-dasharray="5 4"'), `Dla porównania: ${isLocal ? `obszarowy ${code}` : "200 m od adresu"}`);
    if (reach.b35.length) add(`<path d="M4 10h22" stroke="${ULTRA}" stroke-width="7" stroke-linecap="round"/>`, "Miejsca dla mieszkańców, B-35");
    if (reach.b39.length && isLocal) {
      add(zone("#fff") + `<path d="M5 16 16 5M14 16 25 5" stroke="${MARKER}" stroke-width="4"/>`,
        `Strefa B-39 nr ${numbersOf(reach.b39)}, tylko poza wyznaczonymi miejscami`);
    } else if (reach.b39.length) add(zone("#ffe86b"), "Strefa B-39, w której zaparkujesz");
    if (reach.b39Doubtful.length) add(hatched, `Strefa B-39 nr ${numbersOf(reach.b39Doubtful)}, prawo do postoju niepewne`);
    if (reach.b39Nearby.length) add(hatched, `Strefa B-39 nr ${numbersOf(reach.b39Nearby)}, do której nie masz prawa`);
  }
  rows.push(metersRow);
  if (metersToggle.checked) {
    add(`<circle cx="15" cy="10" r="6" fill="${INK}"/>`, "Parkomat");
    add(`<circle cx="15" cy="10" r="6.5" fill="#fff" stroke="${INK}" stroke-width="2"/>`, "Parkomat wirtualny");
  }
  $("#legend").replaceChildren(...rows);
}

async function start() {
  const download = async (name) => {
    const response = await fetch(`data/${name}.json`);
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return [name, await response.json()];
  };
  try {
    const names = ["addresses", "areas", "zone", "b35", "b39", "meta"];
    data = prepare(Object.fromEntries(await Promise.all(names.map((name) => download(name).catch(() => download(name))))));
  } catch (e) {
    console.error(e);
    say(["Dane o strefie się nie wczytały. Odśwież stronę albo sprawdź zasięg na ", link(LINKS.localMap, "mapie ZDM"), "."], true);
    return;
  }
  renderLegend();
  map = createMap().catch((e) => {
    console.error(e);
    $("#legend").hidden = true;
    $("#map").replaceChildren(el("p", { class: "no-map" }, "Mapa się nie wczytała. Wyszukiwarka i raport działają bez niej."));
    return null;
  });
  const typed = input.value; // while the data was loading
  say("");
  loadFromHash();
  if (typed && !location.hash) {
    input.value = typed;
    suggest();
  }
  addEventListener("popstate", loadFromHash);
}
start();
