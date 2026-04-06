import os
import sqlite3
import base64
import json
import re
import io
from flask import Flask, request, jsonify, render_template, g, send_file
from anthropic import Anthropic
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
DATABASE = "wine_cellar.db"

client = Anthropic()

# ── Database ──────────────────────────────────────────────────────────────────

def get_db():
    db = getattr(g, "_database", None)
    if db is None:
        db = g._database = sqlite3.connect(DATABASE)
        db.row_factory = sqlite3.Row
    return db


@app.teardown_appcontext
def close_connection(exception):
    db = getattr(g, "_database", None)
    if db is not None:
        db.close()


def init_db():
    with app.app_context():
        db = get_db()
        db.execute("""
            CREATE TABLE IF NOT EXISTS wines (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                appellation TEXT,
                color TEXT,
                vintage INTEGER,
                vigneron TEXT,
                region TEXT,
                country TEXT,
                grape_variety TEXT,
                notes TEXT,
                rating INTEGER,
                quantity INTEGER DEFAULT 1,
                price REAL,
                image_data TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        db.commit()


# ── Routes ────────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/wines", methods=["GET"])
def get_wines():
    db = get_db()
    color = request.args.get("color")
    search = request.args.get("search", "")
    sort = request.args.get("sort", "created_at")
    order = request.args.get("order", "DESC")

    allowed_sorts = {"created_at", "vintage", "name", "rating", "appellation"}
    if sort not in allowed_sorts:
        sort = "created_at"
    if order not in {"ASC", "DESC"}:
        order = "DESC"

    query = "SELECT * FROM wines WHERE 1=1"
    params = []

    if color:
        query += " AND color = ?"
        params.append(color)

    if search:
        query += " AND (name LIKE ? OR appellation LIKE ? OR vigneron LIKE ? OR region LIKE ?)"
        like = f"%{search}%"
        params.extend([like, like, like, like])

    query += f" ORDER BY {sort} {order}"
    wines = db.execute(query, params).fetchall()
    return jsonify([dict(w) for w in wines])


@app.route("/api/wines", methods=["POST"])
def add_wine():
    data = request.get_json()
    if not data.get("name"):
        return jsonify({"error": "Le champ 'name' est requis"}), 400

    db = get_db()
    cursor = db.execute(
        """INSERT INTO wines (name, appellation, color, vintage, vigneron, region,
           country, grape_variety, notes, rating, quantity, price, image_data)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        _wine_tuple(data),
    )
    db.commit()
    wine = db.execute("SELECT * FROM wines WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return jsonify(dict(wine)), 201


@app.route("/api/wines/<int:wine_id>", methods=["GET"])
def get_wine(wine_id):
    wine = get_db().execute("SELECT * FROM wines WHERE id = ?", (wine_id,)).fetchone()
    if not wine:
        return jsonify({"error": "Vin non trouvé"}), 404
    return jsonify(dict(wine))


@app.route("/api/wines/<int:wine_id>", methods=["PUT"])
def update_wine(wine_id):
    data = request.get_json()
    db = get_db()
    wine = db.execute("SELECT * FROM wines WHERE id = ?", (wine_id,)).fetchone()
    if not wine:
        return jsonify({"error": "Vin non trouvé"}), 404

    db.execute(
        """UPDATE wines SET name=?, appellation=?, color=?, vintage=?, vigneron=?,
           region=?, country=?, grape_variety=?, notes=?, rating=?, quantity=?, price=?,
           image_data=COALESCE(?, image_data) WHERE id=?""",
        _wine_tuple(data, wine) + (wine_id,),
    )
    db.commit()
    updated = db.execute("SELECT * FROM wines WHERE id = ?", (wine_id,)).fetchone()
    return jsonify(dict(updated))


@app.route("/api/wines/<int:wine_id>", methods=["DELETE"])
def delete_wine(wine_id):
    db = get_db()
    if not db.execute("SELECT id FROM wines WHERE id = ?", (wine_id,)).fetchone():
        return jsonify({"error": "Vin non trouvé"}), 404
    db.execute("DELETE FROM wines WHERE id = ?", (wine_id,))
    db.commit()
    return jsonify({"message": "Vin supprimé avec succès"})


def _wine_tuple(data, existing=None):
    def val(key, default=None):
        return data.get(key, existing[key] if existing else default)

    return (
        val("name"), val("appellation"), val("color"),
        int(val("vintage")) if val("vintage") else None,
        val("vigneron"), val("region"), val("country"), val("grape_variety"),
        val("notes"),
        int(val("rating")) if val("rating") else None,
        int(val("quantity", 1)) if val("quantity", 1) is not None else 1,
        float(val("price")) if val("price") else None,
        data.get("image_data"),
    )


# ── AI Image Analysis ─────────────────────────────────────────────────────────

@app.route("/api/analyze-image", methods=["POST"])
def analyze_image():
    data = request.get_json()
    image_data = data.get("image_data", "")

    if not image_data:
        return jsonify({"error": "Aucune image fournie"}), 400

    match = re.match(r"data:([^;]+);base64,(.+)", image_data)
    if not match:
        return jsonify({"error": "Format d'image invalide"}), 400

    media_type, base64_data = match.group(1), match.group(2)
    if media_type not in {"image/jpeg", "image/png", "image/gif", "image/webp"}:
        return jsonify({"error": f"Type non supporté: {media_type}"}), 400

    try:
        response = client.messages.create(
            model="claude-opus-4-6",
            max_tokens=1024,
            messages=[{
                "role": "user",
                "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": media_type, "data": base64_data}},
                    {"type": "text", "text": (
                        "Analyse cette image d'une bouteille de vin et extrait les informations en JSON.\n"
                        "Retourne UNIQUEMENT un objet JSON valide avec ces champs:\n"
                        '{"name":"nom du vin","appellation":"appellation","color":"rouge|blanc|rosé|pétillant|autre",'
                        '"vintage":annee_entiere_ou_null,"vigneron":"vigneron","region":"région","country":"pays","grape_variety":"cépage"}\n'
                        "Si une info est invisible, utilise null. Réponds UNIQUEMENT avec le JSON."
                    )},
                ],
            }],
        )
        text = response.content[0].text.strip()
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if not m:
            return jsonify({"error": "Impossible d'analyser l'image"}), 422
        info = json.loads(m.group())
        if info.get("color") not in {"rouge", "blanc", "rosé", "pétillant", "autre"}:
            info["color"] = None
        return jsonify(info)
    except json.JSONDecodeError:
        return jsonify({"error": "Réponse invalide du modèle"}), 422
    except Exception as e:
        app.logger.error(f"Erreur analyse image: {e}")
        return jsonify({"error": "Erreur lors de l'analyse"}), 500


# ── Stats ─────────────────────────────────────────────────────────────────────

@app.route("/api/stats", methods=["GET"])
def get_stats():
    db = get_db()
    total = db.execute("SELECT COUNT(*) as count, SUM(quantity) as bottles FROM wines").fetchone()
    by_color = db.execute(
        "SELECT color, COUNT(*) as count, SUM(quantity) as bottles FROM wines GROUP BY color"
    ).fetchall()
    by_country = db.execute(
        "SELECT country, COUNT(*) as count FROM wines WHERE country IS NOT NULL GROUP BY country ORDER BY count DESC LIMIT 5"
    ).fetchall()
    avg_rating = db.execute("SELECT AVG(rating) as avg FROM wines WHERE rating IS NOT NULL").fetchone()

    return jsonify({
        "total_wines": total["count"],
        "total_bottles": total["bottles"] or 0,
        "by_color": [dict(r) for r in by_color],
        "by_country": [dict(r) for r in by_country],
        "avg_rating": round(avg_rating["avg"], 1) if avg_rating["avg"] else None,
    })


# ── Excel Import ──────────────────────────────────────────────────────────────

EXCEL_COLUMNS = [
    ("name",         "Nom *"),
    ("appellation",  "Appellation"),
    ("color",        "Couleur"),
    ("vintage",      "Millésime"),
    ("vigneron",     "Vigneron"),
    ("region",       "Région"),
    ("country",      "Pays"),
    ("grape_variety","Cépage"),
    ("quantity",     "Quantité"),
    ("price",        "Prix (€)"),
    ("rating",       "Note (1-5)"),
    ("notes",        "Notes de dégustation"),
]

VALID_COLORS = {"rouge", "blanc", "rosé", "pétillant", "autre"}


@app.route("/api/import-template", methods=["GET"])
def download_template():
    """Generate and return a .xlsx template file."""
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
        from openpyxl.utils import get_column_letter
    except ImportError:
        return jsonify({"error": "openpyxl non installé"}), 500

    wb = Workbook()
    ws = wb.active
    ws.title = "Cave à Vin"

    # Header style — Chess.com green
    header_fill = PatternFill("solid", fgColor="769656")
    header_font = Font(bold=True, color="FFFFFF", name="Calibri", size=11)
    thin_border = Border(
        left=Side(style="thin", color="4A4744"),
        right=Side(style="thin", color="4A4744"),
        top=Side(style="thin", color="4A4744"),
        bottom=Side(style="thin", color="4A4744"),
    )
    alt_fill = PatternFill("solid", fgColor="F5F0E8")

    # Write headers
    for col_idx, (field, label) in enumerate(EXCEL_COLUMNS, start=1):
        cell = ws.cell(row=1, column=col_idx, value=label)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = thin_border

    # Example rows
    examples = [
        ["Château Margaux", "Margaux", "rouge", 2018, "Château Margaux", "Bordeaux", "France", "Cabernet Sauvignon", 3, 250.0, 5, "Tannins fins, bouquet floral"],
        ["Puligny-Montrachet", "Puligny-Montrachet", "blanc", 2020, "Domaine Leflaive", "Bourgogne", "France", "Chardonnay", 6, 80.0, 4, "Minéral, beurré, long en bouche"],
        ["Barolo Cannubi", "Barolo", "rouge", 2016, "Bartolo Mascarello", "Piémont", "Italie", "Nebbiolo", 2, 120.0, 5, "Complexe, truffe, cerise"],
        ["Sancerre", "Sancerre", "blanc", 2022, "Henri Bourgeois", "Loire", "France", "Sauvignon Blanc", 12, 22.0, 3, "Frais, agrumes, minéral"],
    ]
    for row_idx, row_data in enumerate(examples, start=2):
        fill = alt_fill if row_idx % 2 == 0 else PatternFill("solid", fgColor="FFFFFF")
        for col_idx, val in enumerate(row_data, start=1):
            cell = ws.cell(row=row_idx, column=col_idx, value=val)
            cell.border = thin_border
            cell.fill = fill
            cell.alignment = Alignment(vertical="center")

    # Column widths
    widths = [28, 22, 12, 10, 26, 18, 14, 24, 10, 10, 10, 36]
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

    ws.row_dimensions[1].height = 30
    ws.freeze_panes = "A2"

    # Helper sheet
    ws2 = wb.create_sheet("Instructions")
    instructions = [
        ("Colonne", "Description", "Valeurs acceptées"),
        ("Nom *", "Nom du vin ou domaine (obligatoire)", "Texte libre"),
        ("Appellation", "Appellation d'origine", "Texte libre"),
        ("Couleur", "Couleur du vin", "rouge / blanc / rosé / pétillant / autre"),
        ("Millésime", "Année de production", "Nombre entier (ex: 2018)"),
        ("Vigneron", "Nom du vigneron ou château", "Texte libre"),
        ("Région", "Région viticole", "Texte libre"),
        ("Pays", "Pays de production", "Texte libre"),
        ("Cépage", "Cépage(s) utilisé(s)", "Texte libre"),
        ("Quantité", "Nombre de bouteilles", "Nombre entier (défaut: 1)"),
        ("Prix (€)", "Prix unitaire", "Nombre décimal (ex: 25.50)"),
        ("Note (1-5)", "Votre note personnelle", "Entier de 1 à 5"),
        ("Notes de dégustation", "Commentaires libres", "Texte libre"),
    ]
    hdr_fill2 = PatternFill("solid", fgColor="312E2B")
    hdr_font2 = Font(bold=True, color="FFFFFF", name="Calibri")
    for r, row in enumerate(instructions, start=1):
        for c, val in enumerate(row, start=1):
            cell = ws2.cell(row=r, column=c, value=val)
            cell.border = thin_border
            if r == 1:
                cell.fill = hdr_fill2
                cell.font = hdr_font2
                cell.alignment = Alignment(horizontal="center")

    for col, w in zip(["A", "B", "C"], [22, 36, 40]):
        ws2.column_dimensions[col].width = w

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(
        buf,
        as_attachment=True,
        download_name="template_cave_vin.xlsx",
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )


@app.route("/api/import-excel", methods=["POST"])
def import_excel():
    """Parse uploaded .xlsx and bulk-insert wines."""
    if "file" not in request.files:
        return jsonify({"error": "Aucun fichier fourni"}), 400

    f = request.files["file"]
    if not f.filename.lower().endswith((".xlsx", ".xls")):
        return jsonify({"error": "Format invalide. Utilisez un fichier .xlsx"}), 400

    try:
        from openpyxl import load_workbook
    except ImportError:
        return jsonify({"error": "openpyxl non installé"}), 500

    try:
        wb = load_workbook(filename=io.BytesIO(f.read()), read_only=True, data_only=True)
    except Exception:
        return jsonify({"error": "Impossible de lire le fichier Excel"}), 400

    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    if len(rows) < 2:
        return jsonify({"error": "Le fichier ne contient aucune donnée"}), 400

    # Map header row → column index
    header_row = [str(h).strip() if h else "" for h in rows[0]]
    label_to_field = {label: field for field, label in EXCEL_COLUMNS}
    col_map = {}
    for idx, h in enumerate(header_row):
        # match by label or by field name (flexible)
        key = label_to_field.get(h) or next((f for f, l in EXCEL_COLUMNS if f == h.lower()), None)
        if key:
            col_map[key] = idx

    if "name" not in col_map:
        return jsonify({"error": "Colonne 'Nom *' introuvable dans le fichier"}), 400

    def cell_str(row, field):
        idx = col_map.get(field)
        if idx is None or idx >= len(row):
            return None
        v = row[idx]
        return str(v).strip() if v is not None else None

    def cell_int(row, field, min_val=None, max_val=None):
        s = cell_str(row, field)
        if not s:
            return None
        try:
            v = int(float(s))
            if min_val is not None and v < min_val:
                return None
            if max_val is not None and v > max_val:
                return None
            return v
        except (ValueError, TypeError):
            return None

    def cell_float(row, field):
        s = cell_str(row, field)
        if not s:
            return None
        try:
            return float(s)
        except (ValueError, TypeError):
            return None

    db = get_db()
    imported, skipped, errors = 0, 0, []

    for line_num, row in enumerate(rows[1:], start=2):
        if all(v is None or str(v).strip() == "" for v in row):
            skipped += 1
            continue

        name = cell_str(row, "name")
        if not name:
            errors.append({"ligne": line_num, "raison": "Nom manquant"})
            continue

        color = cell_str(row, "color")
        if color and color.lower() not in VALID_COLORS:
            color = None

        vintage = cell_int(row, "vintage", 1800, 2099)
        rating = cell_int(row, "rating", 1, 5)
        quantity = cell_int(row, "quantity", 0) or 1
        price = cell_float(row, "price")

        try:
            db.execute(
                """INSERT INTO wines (name, appellation, color, vintage, vigneron, region,
                   country, grape_variety, notes, rating, quantity, price)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    name,
                    cell_str(row, "appellation"),
                    color,
                    vintage,
                    cell_str(row, "vigneron"),
                    cell_str(row, "region"),
                    cell_str(row, "country"),
                    cell_str(row, "grape_variety"),
                    cell_str(row, "notes"),
                    rating,
                    quantity,
                    price,
                ),
            )
            imported += 1
        except Exception as e:
            errors.append({"ligne": line_num, "raison": str(e)})

    db.commit()

    return jsonify({
        "imported": imported,
        "skipped": skipped,
        "errors": errors,
        "message": f"{imported} vin(s) importé(s) avec succès" + (f", {len(errors)} erreur(s)" if errors else ""),
    })


if __name__ == "__main__":
    init_db()
    app.run(debug=True, host="0.0.0.0", port=5000)
