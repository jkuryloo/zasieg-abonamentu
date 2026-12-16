import polygonClipping from "./vendor/polygon-clipping.js";

export const RADIUS = 200;
const EARTH = 6371008.8;
const rad = (x) => (x * Math.PI) / 180;

export function distance([lng1, lat1], [lng2, lat2]) {
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.sqrt(a));
}

export const toMetres = ([lng0, lat0]) => ([lng, lat]) => [
  rad(lng - lng0) * EARTH * Math.cos(rad(lat0)),
  rad(lat - lat0) * EARTH,
];

export function circle([lng, lat], radius = RADIUS, n = 96) {
  const points = [];
  for (let i = 0; i <= n; i++) {
    const k = (2 * Math.PI * (i % n)) / n;
    points.push([
      lng + ((radius * Math.cos(k)) / (EARTH * Math.cos(rad(lat)))) * (180 / Math.PI),
      lat + ((radius * Math.sin(k)) / EARTH) * (180 / Math.PI),
    ]);
  }
  return [points];
}

export const polygons = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const contains = (g, p) =>
  polygons(g).some(([outer, ...holes]) => inRing(p, outer) && !holes.some((hole) => inRing(p, hole)));

function distanceToLine(p, g) {
  const project = toMetres(p);
  let min = Infinity;
  for (const line of g.type === "LineString" ? [g.coordinates] : g.coordinates) {
    const q = line.map(project);
    for (let i = 1; i < q.length; i++) {
      const [x1, y1] = q[i - 1], [x2, y2] = q[i];
      const dx = x2 - x1, dy = y2 - y1;
      const t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy || 1)));
      min = Math.min(min, Math.hypot(x1 + t * dx, y1 + t * dy));
    }
  }
  return min;
}

export function hectares(multiPolygon) {
  let sum = 0;
  for (const polygon of multiPolygon) {
    const project = toMetres(polygon[0][0]);
    polygon.forEach((ring, i) => {
      const q = ring.map(project);
      let s = 0;
      for (let k = 1; k < q.length; k++) s += q[k - 1][0] * q[k][1] - q[k][0] * q[k - 1][1];
      sum += (i ? -1 : 1) * Math.abs(s / 2);
    });
  }
  return sum / 1e4;
}

export const normalize = (s) =>
  s.toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const ABBREVIATIONS = { aleje: "al", aleja: "al", plac: "pl", ulica: "", ul: "", swietego: "sw", swietej: "sw", generala: "gen", ksiedza: "ks" };
const toWords = (s) =>
  normalize(s).split(/[\s.,\-]+/).map((w) => ABBREVIATIONS[w] ?? w).filter(Boolean);

const normalizeNumber = (s) => normalize(s).replace(/\s+/g, "");

export function parseAddress(text) {
  const t = normalize(text)
    .replace(/\b\d\d-\d{3}\b/g, " ")
    .replace(/,?\s*\bwarszawa\b\s*$/, "")
    .replace(/[\s,]+(m|lok|mieszkanie|lokal)\b\.?\s*\d+\w*\s*$/, "")
    .trim();
  // "11 listopada" is a street, not a number
  const m = t.match(/^(.*\S)[\s,]+(\d+(?:[a-z]{2}|\s?[a-z])?(?:\/\d*(?:[a-z]{2}|\s?[a-z])?)*)$/);
  return m && /[a-z]/.test(m[1]) ? { street: toWords(m[1]), number: normalizeNumber(m[2]) } : { street: toWords(t), number: "" };
}

function matchScore(query, name) {
  let score = 1, realHits = 0;
  const free = [...name];
  for (const [i, q] of query.entries()) {
    const isLast = i === query.length - 1;
    let k = free.indexOf(q);
    if (k >= 0) (score += 3), realHits++;
    else if ((k = free.findIndex((w) => w.startsWith(q))) >= 0) (score += isLast ? 2 : 1), realHits++;
    // "Adama Mickiewicza" finds "A. Mickiewicza"
    else if (query.length > 1 && (k = free.findIndex((w) => w.length === 1 && q.startsWith(w))) >= 0) score += 1;
    else if (["al", "pl", "gen", "ks"].includes(q) && query.length > 1) continue;
    else return 0;
    free.splice(k, 1);
  }
  if (!realHits) return 0;
  if (name.at(-1)?.startsWith(query.at(-1))) score += 1;
  return score - free.filter((w) => w.length > 1).length * 0.5;
}

export function search(streets, text, limit = 8) {
  const { street, number } = parseAddress(text);
  if (street.join("").length < 2) return [];
  const hits = streets
    .map((s) => ({ street: s, score: matchScore(street, s.words) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.street.houses.length - a.street.houses.length);
  if (!number) {
    if (hits.length !== 1) return hits.slice(0, limit).map((x) => ({ street: x.street }));
    return hits[0].street.houses.slice(0, limit).map((house) => toPlace(hits[0].street, house));
  }
  // match: 3 same number, 2 part of it (88 in 88/92), 1 similar
  const findHouses = (compare) => hits.flatMap(({ street: s, score }) => s.houses
    .map((house) => ({ ...toPlace(s, house), match: compare(normalizeNumber(house[0])), score }))
    .filter((place) => place.match));
  let found = findHouses((n) => (n === number ? 3 : n.split("/").includes(number) ? 2 : n.startsWith(number) ? 1 : 0));
  // "62/5" is often house 62, flat 5
  const [beforeSlash, flat] = number.split("/");
  if (!found.length && flat) found = findHouses((n) => (n.split("/").includes(beforeSlash) ? 1 : 0));
  if (!found.length) return hits.slice(0, 3).map((x) => ({ street: x.street, missingNumber: number.toUpperCase() }));
  return found.sort((a, b) => b.score - a.score || b.match - a.match).slice(0, limit);
}

export const toPlace = (street, [number, lng, lat, ...areas]) =>
  ({ name: `${street.name} ${number}`, number, district: street.district, point: [lng, lat], areas });

export function nearest(streets, p, max) {
  let best = null;
  for (const s of streets)
    for (const house of s.houses) {
      const d = distance(p, [house[1], house[2]]);
      if (d <= max) (max = d), (best = toPlace(s, house));
    }
  return best;
}

const spotCount = (features) => features.reduce((sum, f) => sum + f.properties.spots, 0);

function streetRanges(data, isCovered) {
  // streets crossing two districts are listed twice in the data
  const numbers = new Map();
  for (const s of data.streets) {
    const n = s.houses.filter((house) => !data.outsideZone.has(house) && isCovered(house, s)).map((house) => house[0]);
    if (n.length) numbers.set(s.name, [...(numbers.get(s.name) ?? []), ...n]);
  }
  return [...numbers].map(([name, n]) => {
    n.sort((a, b) => a.localeCompare(b, "pl", { numeric: true }));
    return { name, from: n[0], to: n.at(-1) };
  }).sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

// ZDM's map and § 3(5) of its B-35 rules disagree here. Compared by hand with the rules of 2025-07-22.
export const B39_DOUBTFUL = {
  E0302: ["Filtrowa 51", "Filtrowa 53", "Filtrowa 55", "L. Krzywickiego 30", "Wawelska 14", "Wawelska 16", "Wawelska 22",
    "Wawelska 24", "Wawelska 26", "Wawelska 28", "Wawelska 30", "Wawelska 32"],
  E0608: ["Racławicka 125"],
  S0102: ["A. Mickiewicza 30", "K. Promyka 4"],
  S0301: ["al. Wojska Polskiego 58", "al. Wojska Polskiego 60", "ks. J. Popiełuszki 2", "ks. J. Popiełuszki 4", "ks. J. Popiełuszki 6", "ks. J. Popiełuszki 8"],
  S0501: ["Elbląska 37"],
  S0502: ["W. Broniewskiego 23"],
  F0218: ["Dąbrowiecka 4", "Dąbrowiecka 8D", "Dąbrowiecka 9A", "Obrońców 4A"],
  D0616: ["Boryszewska 4"],
};

const isDoubtful = (zone, address) => Boolean(B39_DOUBTFUL[zone.properties.number]?.includes(address));

export function localPermit(data, p, name) {
  const shape = polygonClipping.intersection(circle(p), data.zoneShape);
  // one number can cover several sections, some of them further than 200 m
  const numbers = new Set(data.b35.features.filter((f) => distanceToLine(p, f.geometry) <= RADIUS).map((f) => f.properties.number));
  const b35 = data.b35.features.filter((f) => numbers.has(f.properties.number));
  const b39Doubtful = data.b39.features.filter((f) => isDoubtful(f, name));
  const b39 = data.b39.features.filter((f) => contains(f.geometry, p) && !b39Doubtful.includes(f));
  const b39Nearby = data.b39.features.filter(
    (f) => !b39.includes(f) && !b39Doubtful.includes(f) && polygonClipping.intersection(circle(p), polygons(f.geometry)).length
  );
  return {
    shape, hectares: hectares(shape), b35, b35Spots: spotCount(b35), b39, b39Doubtful, b39Nearby,
    streets: streetRanges(data, (house) => distance(p, [house[1], house[2]]) <= RADIUS),
    b39Streets: streetRanges(data, (house, street) =>
      b39.some((f) => contains(f.geometry, [house[1], house[2]]) && !isDoubtful(f, `${street.name} ${house[0]}`))),
  };
}

export function areaPermit(data, code) {
  const shape = polygons(data.areas.features.find((f) => f.properties.code === code).geometry);
  const b35 = data.b35.features.filter((f) => f.properties.number.startsWith(code));
  return {
    code, shape, hectares: hectares(shape), b35, b35Spots: spotCount(b35), b39Doubtful: [], b39Nearby: [],
    b39: data.b39.features.filter((f) => f.properties.number.startsWith(code)),
    streets: streetRanges(data, (house) => house.includes(code, 3)),
  };
}

export function outsideArea(data, local, area) {
  const rest = polygonClipping.difference(local.shape, area.shape);
  const covered = new Set(area.streets.map((s) => s.name));
  return {
    hectares: hectares(rest),
    streets: local.streets.filter((s) => !covered.has(s.name)),
    areas: data.areas.features
      .filter((f) => f.properties.code !== area.code && hectares(polygonClipping.intersection(rest, polygons(f.geometry))) > 0.1)
      .map((f) => f.properties.code),
  };
}

export function prepare(raw) {
  const streets = raw.addresses.map(([name, district, houses]) => ({ name, district, houses, words: toWords(name) }));
  const zoneShape = raw.zone.features.flatMap((f) => polygons(f.geometry));
  const zone = { type: "MultiPolygon", coordinates: zoneShape };
  const edge = { type: "MultiLineString", coordinates: zoneShape.flat() };
  // ZDM lists some addresses outside the zone. 25 m keeps the houses along border streets.
  const outsideZone = new Set(streets.flatMap((s) => s.houses)
    .filter(([, lng, lat]) => !contains(zone, [lng, lat]) && distanceToLine([lng, lat], edge) > 25));
  return { ...raw, streets, zone, zoneShape, outsideZone };
}
