import io, json, os, re, shutil, threading, uuid
from pathlib import Path
from flask import Flask, abort, jsonify, request, send_file
from PIL import Image
import pypdfium2 as pdfium

Image.MAX_IMAGE_PIXELS = 200_000_000
DATA = Path(os.environ.get("DATA_DIR", "/data"))
DATA.mkdir(parents=True, exist_ok=True)
app = Flask(__name__, static_folder="static")
app.config["MAX_CONTENT_LENGTH"] = 200 * 1024 * 1024
lock = threading.Lock()

def folder(i):
    if not re.fullmatch(r"[0-9a-f]{32}", i) or not (DATA / i / "meta.json").exists():
        abort(404)
    return DATA / i

def load(p):
    return json.loads(p.read_text())

def save(p, obj):
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj))
    tmp.replace(p)

def add_image(img, name, raw=None, ext="png"):
    i = uuid.uuid4().hex
    d = DATA / i
    d.mkdir()
    if raw:
        (d / f"image.{ext}").write_bytes(raw)
    else:
        img.save(d / f"image.{ext}")
    thumb = img.convert("RGB")
    thumb.thumbnail((480, 320))
    thumb.save(d / "thumb.jpg")
    save(d / "markers.json", [])
    save(d / "meta.json", {"id": i, "name": name, "w": img.width, "h": img.height, "file": f"image.{ext}"})

def clean(m):
    try:
        label = re.sub(r"[\s-]", "", str(m["label"])).upper()[:30]
        x, y = float(m["x"]), float(m["y"])
    except (KeyError, TypeError, ValueError):
        abort(400, "A marker needs label, x and y")
    if not label or not (0 <= x <= 1 and 0 <= y <= 1):
        abort(400, "Invalid marker")
    return {"label": label, "x": x, "y": y}

@app.get("/")
def index():
    return app.send_static_file("index.html")

@app.get("/view")
def view():
    return app.send_static_file("view.html")

@app.get("/api/images")
def images():
    return jsonify(sorted((load(p) for p in DATA.glob("*/meta.json")), key=lambda m: m["name"].lower()))

@app.post("/api/images")
def upload():
    f = request.files.get("file") or abort(400, "No file")
    name = Path(f.filename).stem or "Schematic"
    raw = f.read()
    try:
        if raw[:5] == b"%PDF-":
            pdf = pdfium.PdfDocument(raw)
            for n, page in enumerate(pdf, 1):
                # 300 dpi, but no side longer than 9000 px (Pi memory)
                scale = min(300 / 72, 9000 / max(page.get_size()))
                add_image(page.render(scale=scale).to_pil(), f"{name} p{n}" if len(pdf) > 1 else name)
        else:
            img = Image.open(io.BytesIO(raw))
            ext = {"PNG": "png", "JPEG": "jpg", "WEBP": "webp", "GIF": "gif"}.get(img.format)
            if ext:
                add_image(img, name, raw, ext)
            else:
                add_image(img.convert("RGB"), name)
    except Exception:
        app.logger.exception("upload failed")
        abort(400, "Could not read this file")
    return "", 204

@app.route("/api/images/<i>", methods=["PATCH", "DELETE"])
def change_image(i):
    with lock:
        d = folder(i)
        if request.method == "DELETE":
            shutil.rmtree(d)
        else:
            meta = load(d / "meta.json")
            meta["name"] = str(request.get_json()["name"]).strip()[:100] or meta["name"]
            save(d / "meta.json", meta)
    return "", 204

@app.get("/img/<i>")
def image(i):
    d = folder(i)
    return send_file(d / load(d / "meta.json")["file"])

@app.get("/thumb/<i>")
def thumbnail(i):
    return send_file(folder(i) / "thumb.jpg")

@app.route("/api/images/<i>/markers", methods=["GET", "POST"])
def markers(i):
    with lock:
        p = folder(i) / "markers.json"
        items = load(p)
        if request.method == "POST":
            items.append({"id": uuid.uuid4().hex, **clean(request.get_json())})
            save(p, items)
        return jsonify(items)

@app.route("/api/images/<i>/markers/<mid>", methods=["PUT", "DELETE"])
def marker(i, mid):
    with lock:
        p = folder(i) / "markers.json"
        items = load(p)
        rest = [m for m in items if m["id"] != mid]
        if len(rest) == len(items):
            abort(404)
        if request.method == "PUT":
            rest.append({"id": mid, **clean(request.get_json())})
        save(p, rest)
    return "", 204

@app.get("/api/images/<i>/export")
def export(i):
    d = folder(i)
    data = [{k: m[k] for k in ("label", "x", "y")} for m in load(d / "markers.json")]
    out = io.BytesIO(json.dumps({"markers": data}, indent=1).encode())
    return send_file(out, as_attachment=True, download_name=load(d / "meta.json")["name"] + ".json")

@app.post("/api/images/<i>/import")
def import_markers(i):
    body = request.get_json()
    if not isinstance(body, dict) or not isinstance(body.get("markers"), list):
        abort(400, "Not a marker file")
    new = [clean(m) for m in body["markers"]]
    with lock:
        p = folder(i) / "markers.json"
        items = load(p)
        seen = {(m["label"], round(m["x"], 4), round(m["y"], 4)) for m in items}
        for m in new:
            key = (m["label"], round(m["x"], 4), round(m["y"], 4))
            if key not in seen:
                seen.add(key)
                items.append({"id": uuid.uuid4().hex, **m})
        save(p, items)
    return "", 204
