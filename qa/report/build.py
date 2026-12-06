"""Build the one-file visual report: template.html + data.json + WebP screenshots -> report.html.

    python3 qa/report/build.py <folder of .webp>   # e.g. made with: cwebp -q 70 -resize 1100 0 shot.png
"""
import base64, json, pathlib, sys

here = pathlib.Path(__file__).parent
art = pathlib.Path(sys.argv[1])
data = json.loads((here / "data.json").read_text())
wanted = {s for f in data["findings"] for s in f["shots"]}
images = {p.stem: "data:image/webp;base64," + base64.b64encode(p.read_bytes()).decode() for p in sorted(art.glob("*.webp")) if p.stem in wanted}
missing = wanted - images.keys()
if missing:
    sys.exit(f"missing screenshots: {sorted(missing)}")
page = (here / "template.html").read_text()
page = page.replace("__DATA__", json.dumps(data, ensure_ascii=False)).replace("__IMAGES__", json.dumps(images))
(here / "report.html").write_text(page)
print(f"report.html: {len(page) // 1024} KB, {len(images)} images")
