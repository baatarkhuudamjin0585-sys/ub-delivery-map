import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

COMPLEXES = [
    ("Хүннү 2222", 47.9016, 106.9065),
    ("Ривер Гарден", 47.8926, 106.9317),
    ("Кинг Тауэр", 47.8981, 106.9344),
    ("Маршал Таун", 47.8965, 106.9333),
    ("Жапан Таун", 47.8999, 106.9186),
    ("Тайм Скүэр", 47.8942, 106.9255),
    ("Нарны хороолол", 47.9073, 106.8938),
    ("Алтай хотхон", 47.9041, 106.8858),
    ("Кристал Таун", 47.9046, 106.9428),
    ("Олимпик Виллаж", 47.9049, 106.9317),
    ("Парк Вью", 47.9032, 106.9284),
    ("Эмералд Резиденс", 47.9068, 106.9445),
    ("Элизабет", 47.9041, 106.9495),
    ("Сансар 12-р хороолол", 47.9235, 106.9412),
    ("13-р хороолол", 47.9136, 106.9425),
    ("3, 4-р хороолол", 47.9265, 106.8732),
    ("10-р хороолол", 47.9145, 106.8548),
    ("Зайсан", 47.8878, 106.9125),
    ("Яармаг Гарден Сити", 47.8758, 106.8375),
    ("Вива Сити", 47.8828, 106.8479),
    ("Голден Парк", 47.9098, 106.8744),
    ("Баянмонгол", 47.9062, 106.9382),
    ("Их Монгол", 47.9047, 106.9351),
    ("1-р хороолол Өнөр", 47.9165, 106.8245),
    ("21-р хороолол", 47.9178, 106.7985),
    ("19-р хороолол", 47.9001, 106.8975),
    ("15-р хороолол Натур", 47.9125, 106.9362),
]

ENDPOINTS = [
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass-api.de/api/interpreter",
]

def extract_label(tags):
    if not tags:
        return None
    if tags.get("addr:housenumber"):
        return tags["addr:housenumber"].strip()
    name = tags.get("name") or tags.get("name:mn")
    if not name:
        return None
    btype = tags.get("building", "")
    if btype in ("apartments", "residential", "yes") and (
        "байр" in name.lower() or any(ch.isdigit() for ch in name)
    ):
        return name[:14] + ("…" if len(name) > 14 else "")
    return None

def fetch_box(lat, lng, delta=0.0045):
    bbox = f"{lat-delta:.4f},{lng-delta:.4f},{lat+delta:.4f},{lng+delta:.4f}"
    query = f"""[out:json][timeout:15];(way["building"]["addr:housenumber"]({bbox});way["building"]["name"]({bbox});node["addr:housenumber"]({bbox}););out center;"""
    for url in ENDPOINTS:
        try:
            body = urllib.parse.urlencode({"data": query}).encode("utf-8")
            req = urllib.request.Request(url, data=body, headers={"User-Agent": "UBDeliveryMap/1.0"})
            with urllib.request.urlopen(req, timeout=8) as resp:
                txt = resp.read().decode("utf-8").strip()
                if txt.startswith("{"):
                    return json.loads(txt).get("elements", [])
        except Exception as e:
            print(f"  err {url}: {e}")
            continue
    return []

def main():
    buildings = []
    seen = set()
    for name, lat, lng in COMPLEXES:
        els = fetch_box(lat, lng)
        added = 0
        for el in els:
            tags = el.get("tags", {})
            label = extract_label(tags)
            if not label:
                continue
            clat = el.get("center", {}).get("lat") if el["type"] == "way" else el.get("lat")
            clng = el.get("center", {}).get("lon") if el["type"] == "way" else el.get("lon")
            if not clat or not clng:
                continue
            coord_key = f"{clat:.5f},{clng:.5f}"
            if coord_key in seen:
                continue
            seen.add(coord_key)
            buildings.append({
                "id": f"pre-{el['type']}-{el['id']}",
                "houseNumber": label,
                "name": tags.get("name") or tags.get("name:mn"),
                "street": tags.get("addr:street"),
                "complexName": tags.get("addr:place") or name,
                "levels": tags.get("building:levels"),
                "lat": round(clat, 6),
                "lng": round(clng, 6),
            })
            added += 1
        print(f"{name}: +{added} buildings (total {len(buildings)})")
        time.sleep(0.4)

    out_path = Path("public/ub_buildings.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(buildings, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"DONE: Saved {len(buildings)} buildings to {out_path}")

if __name__ == "__main__":
    main()
