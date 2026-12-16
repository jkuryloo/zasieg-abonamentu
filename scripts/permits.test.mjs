import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { B39_DOUBTFUL, prepare, search, parseAddress, localPermit, areaPermit, outsideArea, distance, circle, hectares, contains } from "../site/permits.js";

const read = (n) => JSON.parse(readFileSync(new URL(`../site/data/${n}.json`, import.meta.url)));
const data = prepare(Object.fromEntries(["addresses", "areas", "zone", "b35", "b39"].map((n) => [n, read(n)])));
const sample = data.streets.filter((_, i) => i % 10 === 0); // all streets take over a minute
const first = (q) => { const r = search(data.streets, q)[0]; assert.ok(r, `no result: ${q}`); return r; };

test("splits an address into street and number", () => {
  assert.deepEqual(parseAddress("ul. Filtrowa 62 m. 5, Warszawa"), { street: ["filtrowa"], number: "62" });
  assert.deepEqual(parseAddress("11 Listopada"), { street: ["11", "listopada"], number: "" });
  assert.equal(parseAddress("Chmielna 12 a").number, "12a");
  assert.equal(parseAddress("02-057 Filtrowa 62/5").number, "62/5");
});

test("finds addresses despite diacritics, abbreviations and first names", () => {
  assert.equal(first("filtrowa 62").name, "Filtrowa 62");
  assert.equal(first("aleje jerozolimskie 60").name, "Al. Jerozolimskie 60");
  assert.equal(first("Jerozolimskie 60").name, "Al. Jerozolimskie 60");
  assert.equal(first("Adama Mickiewicza 20").name, "A. Mickiewicza 20");
  assert.equal(first("mickiewicza 20").name, "A. Mickiewicza 20");
  assert.equal(first("wloscianska 8").name, "Włościańska 8");
  assert.match(first("11 listopada 10").name, /^11 Listopada 10/);
  assert.equal(first("plac wilsona 4").name, "pl. T. W. Wilsona 4");
  assert.equal(first("Puławska 99999").missingNumber, "99999");
  assert.equal(search(data.streets, "św. Wincentego 10").length, 0);
});

test("handles two-letter numbers, flats and numbers that do not exist", () => {
  assert.equal(first("Karmelicka 3AA").name, "Karmelicka 3AA");
  assert.equal(first("Karmelicka 3AA").match, 3);
  const flat = first("Filtrowa 62/5");
  assert.deepEqual([flat.name, flat.match], ["Filtrowa 62", 1]);
  assert.equal(first("Banioska 1").match, 1);
  assert.equal(first("Jaworzyńska 1").match, 3);
  assert.equal(first("Kobielska 88").match, 2);
});

test("addresses on every street can be found by their own names", () => {
  const missing = data.streets.flatMap((s) => s.houses.slice(0, 2).map((house) => `${s.name} ${house[0]}`))
    .filter((name) => !search(data.streets, name, 50).some((x) => x.name === name));
  assert.deepEqual(missing, []);
});

test("an address on a border can choose between two areas", () => {
  assert.deepEqual(first("Al. Jerozolimskie 60").areas, ["R09", "E02"]);
});

test("an address outside its area polygon keeps the area assigned by ZDM", () => {
  const place = first("Czerniakowska 128");
  assert.deepEqual(place.areas, ["J17"]);
  assert.ok(!data.areas.features.some((f) => contains(f.geometry, place.point)));
});

test("the two Kazimierzowska 50 entries stay separate", () => {
  const r = search(data.streets, "Kazimierzowska 50").filter((x) => x.number === "50");
  assert.deepEqual(r.map((x) => x.areas[0]).sort(), ["D02", "D06"]);
});

test("the circle has a 200 m radius and about 12.57 ha", () => {
  const p = first("Filtrowa 62").point;
  for (const q of circle(p)[0]) assert.ok(Math.abs(distance(p, q) - 200) < 0.5);
  assert.ok(Math.abs(hectares([circle(p)]) - 12.57) < 0.05);
});

test("a local permit includes a B-39 zone only when the address lies in it", () => {
  let inside = 0, nearby = 0;
  for (const s of sample) {
    const [, lng, lat] = s.houses[0];
    const r = localPermit(data, [lng, lat]);
    assert.equal(r.b39.length, data.b39.features.filter((f) => contains(f.geometry, [lng, lat])).length);
    inside += r.b39.length > 0; nearby += r.b39Nearby.length > 0;
  }
  assert.ok(inside > 0 && nearby > 0);
});

test("a local permit covers the whole B-39 zone around the address", () => {
  const r = localPermit(data, first("Promyka 3").point);
  assert.deepEqual(r.b39.map((f) => f.properties.number), ["S0102"]);
  assert.ok(!r.streets.some((s) => s.name === "Tucholska"));
  assert.ok(r.b39Streets.some((s) => s.name === "Tucholska"));
  assert.ok(!r.b39Streets.some((s) => s.name === "Barszczewska"));
});

test("no B-39 zone is promised where ZDM's map and rules disagree", () => {
  for (const [zone, names] of Object.entries(B39_DOUBTFUL)) for (const name of names) {
    const place = first(name);
    assert.equal(place.name, name);
    const r = localPermit(data, place.point, place.name);
    assert.deepEqual([r.b39.length, r.b39Doubtful.map((f) => f.properties.number)], [0, [zone]], name);
  }
  const promyka = first("Promyka 3");
  assert.ok(!localPermit(data, promyka.point, promyka.name).b39Streets.some((s) => s.name === "A. Mickiewicza"));
});

test("a B-35 number counts on all its sections, also beyond 200 m", () => {
  for (const s of sample) {
    const r = localPermit(data, s.houses[0].slice(1, 3));
    const numbers = new Set(r.b35.map((f) => f.properties.number));
    assert.equal(r.b35.length, data.b35.features.filter((f) => numbers.has(f.properties.number)).length);
  }
});

test("the report does not list streets outside the zone", () => {
  const names = localPermit(data, first("Podskarbińska 7").point).streets.map((s) => s.name);
  assert.ok(names.includes("Stanisławowska"));
  assert.ok(!names.includes("Siennicka") && !names.includes("Kobielska"), names.join());
  assert.deepEqual(localPermit(data, first("Kobielska 88/92").point).streets, []);
});

test("a report can be computed for every area and a sample of streets", () => {
  for (const f of data.areas.features) {
    const area = areaPermit(data, f.properties.code);
    assert.ok(area.hectares > 5 && area.streets.length, f.properties.code);
  }
  for (const s of sample) {
    const [, lng, lat, code] = s.houses[0];
    const local = localPermit(data, [lng, lat]);
    // a few listed addresses are more than 200 m from the zone
    const inZone = contains(data.zone, [lng, lat]);
    assert.ok((local.hectares > 0 || !inZone) && local.hectares < 12.7, `${s.name} ${local.hectares}`);
    assert.ok(local.streets.length || !inZone, s.name);
    outsideArea(data, local, areaPermit(data, code));
  }
});
