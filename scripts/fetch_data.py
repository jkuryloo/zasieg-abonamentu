"""Downloads ZDM's public ArcGIS layers into site/data."""
import collections
import datetime
import json
import pathlib
import re
import sys
import urllib.parse
import urllib.request

BASE = "https://services7.arcgis.com/gpQ1tnydOYYnGpcS/arcgis/rest/services/"
LAYERS = {
    "zone": "granica_SPPN_2026/FeatureServer/0",
    "areas": "Obszary_abonamentow_2025/FeatureServer/0",
    "b39": "B39/FeatureServer/0",
    "b35": "B35/FeatureServer/0",
    "addresses": "Adresy_2025/FeatureServer/0",
    "meters": "parkomaty/FeatureServer/0",
}
TARGET = pathlib.Path(__file__).resolve().parent.parent / "site" / "data"


def get_json(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        body = json.load(r)
    if "error" in body:
        raise RuntimeError(f"{url}: {body['error']}")
    return body


def fetch(layer):
    features = []
    while True:
        query = dict(where="1=1", outFields="*", outSR=4326, f="geojson", orderByFields="OBJECTID",
                     resultOffset=len(features), resultRecordCount=2000)
        page = get_json(f"{BASE}{layer}/query?{urllib.parse.urlencode(query)}")["features"]
        features += page
        if len(page) < 2000:
            break
    count = get_json(f"{BASE}{layer}/query?where=1%3D1&returnCountOnly=true&f=json")["count"]
    assert len(features) == count, f"{layer}: got {len(features)} of {count}"
    return [f for f in features if f["geometry"]]


def rounded(x):
    return round(x, 6) if isinstance(x, (int, float)) else [rounded(v) for v in x]


def collection(features, properties):
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": properties(f["properties"]),
         "geometry": {"type": f["geometry"]["type"], "coordinates": rounded(f["geometry"]["coordinates"])}}
        for f in features]}


def clean(s):
    return re.sub(r"\s+", " ", s or "").strip()


def natural_order(house):
    return [part.zfill(6) for part in re.findall(r"\d+|\D+", house[0])]


def main():
    raw = {name: fetch(layer) for name, layer in LAYERS.items()}
    codes = {clean(f["properties"]["nr_rejonu"]) for f in raw["areas"]}

    streets = collections.defaultdict(list)
    skipped = []
    for f in raw["addresses"]:
        p = f["properties"]
        area, second = clean(p["REJON"]), clean(p["NUMERGRANI"])
        # some addresses on border streets have only the second area filled in
        if area not in codes:
            area, second = second, ""
        if area not in codes:
            skipped.append(p["ADRES"])
            continue
        house = [clean(p["NUMER"]).upper(), *rounded(f["geometry"]["coordinates"]), area]
        if second in codes and second != area:
            house.append(second)
        streets[clean(p["ULICA"]), clean(p["DZIELNICA"])].append(house)

    addresses = [[street, district, sorted(houses, key=natural_order)]
                 for (street, district), houses in sorted(streets.items())]
    total = sum(len(houses) for houses in streets.values())

    # areaPermit() needs numbers that start with an area code
    numbers = [clean(f["properties"]["NR"]) for name in ("b35", "b39") for f in raw[name]]
    unknown = sorted({n for n in numbers if n[:3] not in codes})
    assert len(unknown) <= 5, f"B-35/B-39 numbers without a matching area: {unknown}"
    assert len(codes) >= 60 and total > 17000 and len(raw["b35"]) > 700 and len(raw["b39"]) >= 10, "suspiciously little data"
    assert len(skipped) < 50, f"addresses without an area: {len(skipped)}"

    # the other statuses are meters that are switched off or removed
    meters = [f for f in raw["meters"] if clean(f["properties"]["status"]) in ("AKTYWNY", "WIRTUALNY")]
    virtual = sum(clean(f["properties"]["status"]) == "WIRTUALNY" for f in meters)
    assert virtual > 1000 and len(meters) - virtual > 1000, f"suspiciously few meters: {len(meters)}, {virtual} virtual"

    output = {
        "addresses": addresses,
        "areas": collection(raw["areas"], lambda p: {"code": clean(p["nr_rejonu"])}),
        "zone": collection(raw["zone"], lambda p: {}),
        "b35": collection(raw["b35"], lambda p: {"number": clean(p["NR"]), "street": clean(p["Ulica"]), "spots": p["Liczba_miejsc"] or 0}),
        "b39": collection(raw["b39"], lambda p: {"number": clean(p["NR"])}),
        "meters": collection(meters, lambda p: {"number": clean(p["numer_2"]), "address": clean(p["adres"]), "virtual": clean(p["status"]) == "WIRTUALNY"}),
        "meta": {"fetched": datetime.date.today().isoformat()},
    }
    TARGET.mkdir(parents=True, exist_ok=True)
    for name, content in output.items():
        (TARGET / f"{name}.json").write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"OK: {total} addresses, {len(addresses)} streets, {len(codes)} areas, {len(raw['b35'])} B-35 sections, "
          f"{len(raw['b39'])} B-39 zones, {len(meters)} meters ({virtual} virtual). Skipped addresses: {skipped}. Unknown codes: {unknown}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
