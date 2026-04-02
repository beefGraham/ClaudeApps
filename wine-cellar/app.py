import os
import sqlite3
import base64
import json
import re
from flask import Flask, request, jsonify, render_template, g
from anthropic import Anthropic
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
DATABASE = "wine_cellar.db"

client = Anthropic()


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
    required = ["name"]
    for field in required:
        if not data.get(field):
            return jsonify({"error": f"Le champ '{field}' est requis"}), 400

    db = get_db()
    cursor = db.execute(
        """INSERT INTO wines (name, appellation, color, vintage, vigneron, region,
           country, grape_variety, notes, rating, quantity, price, image_data)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            data.get("name"),
            data.get("appellation"),
            data.get("color"),
            data.get("vintage"),
            data.get("vigneron"),
            data.get("region"),
            data.get("country"),
            data.get("grape_variety"),
            data.get("notes"),
            data.get("rating"),
            data.get("quantity", 1),
            data.get("price"),
            data.get("image_data"),
        ),
    )
    db.commit()
    wine = db.execute("SELECT * FROM wines WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return jsonify(dict(wine)), 201


@app.route("/api/wines/<int:wine_id>", methods=["GET"])
def get_wine(wine_id):
    db = get_db()
    wine = db.execute("SELECT * FROM wines WHERE id = ?", (wine_id,)).fetchone()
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
           image_data=COALESCE(?, image_data)
           WHERE id=?""",
        (
            data.get("name", wine["name"]),
            data.get("appellation", wine["appellation"]),
            data.get("color", wine["color"]),
            data.get("vintage", wine["vintage"]),
            data.get("vigneron", wine["vigneron"]),
            data.get("region", wine["region"]),
            data.get("country", wine["country"]),
            data.get("grape_variety", wine["grape_variety"]),
            data.get("notes", wine["notes"]),
            data.get("rating", wine["rating"]),
            data.get("quantity", wine["quantity"]),
            data.get("price", wine["price"]),
            data.get("image_data"),
            wine_id,
        ),
    )
    db.commit()
    updated = db.execute("SELECT * FROM wines WHERE id = ?", (wine_id,)).fetchone()
    return jsonify(dict(updated))


@app.route("/api/wines/<int:wine_id>", methods=["DELETE"])
def delete_wine(wine_id):
    db = get_db()
    wine = db.execute("SELECT * FROM wines WHERE id = ?", (wine_id,)).fetchone()
    if not wine:
        return jsonify({"error": "Vin non trouvé"}), 404
    db.execute("DELETE FROM wines WHERE id = ?", (wine_id,))
    db.commit()
    return jsonify({"message": "Vin supprimé avec succès"})


@app.route("/api/analyze-image", methods=["POST"])
def analyze_image():
    data = request.get_json()
    image_data = data.get("image_data")

    if not image_data:
        return jsonify({"error": "Aucune image fournie"}), 400

    if image_data.startswith("data:"):
        match = re.match(r"data:([^;]+);base64,(.+)", image_data)
        if not match:
            return jsonify({"error": "Format d'image invalide"}), 400
        media_type = match.group(1)
        base64_data = match.group(2)
    else:
        return jsonify({"error": "Format d'image invalide"}), 400

    allowed_types = {"image/jpeg", "image/png", "image/gif", "image/webp"}
    if media_type not in allowed_types:
        return jsonify({"error": f"Type de média non supporté: {media_type}"}), 400

    try:
        response = client.messages.create(
            model="claude-opus-4-6",
            max_tokens=1024,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": media_type,
                                "data": base64_data,
                            },
                        },
                        {
                            "type": "text",
                            "text": """Analyse cette image d'une bouteille de vin et extrait les informations suivantes en JSON.
Retourne UNIQUEMENT un objet JSON valide, sans texte avant ni après, avec ces champs:
{
  "name": "nom du vin ou domaine",
  "appellation": "appellation (ex: Bordeaux, Bourgogne, Champagne...)",
  "color": "rouge|blanc|rosé|pétillant|autre",
  "vintage": année en nombre entier ou null,
  "vigneron": "nom du vigneron ou château",
  "region": "région viticole",
  "country": "pays",
  "grape_variety": "cépage(s)"
}
Si une information n'est pas visible, utilise null. Réponds UNIQUEMENT avec le JSON.""",
                        },
                    ],
                }
            ],
        )

        result_text = response.content[0].text.strip()
        json_match = re.search(r"\{.*\}", result_text, re.DOTALL)
        if json_match:
            wine_info = json.loads(json_match.group())
            valid_colors = {"rouge", "blanc", "rosé", "pétillant", "autre"}
            if wine_info.get("color") not in valid_colors:
                wine_info["color"] = None
            return jsonify(wine_info)
        else:
            return jsonify({"error": "Impossible d'analyser l'image"}), 422

    except json.JSONDecodeError:
        return jsonify({"error": "Réponse invalide du modèle"}), 422
    except Exception as e:
        app.logger.error(f"Erreur analyse image: {e}")
        return jsonify({"error": "Erreur lors de l'analyse de l'image"}), 500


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
    avg_rating = db.execute(
        "SELECT AVG(rating) as avg FROM wines WHERE rating IS NOT NULL"
    ).fetchone()

    return jsonify({
        "total_wines": total["count"],
        "total_bottles": total["bottles"] or 0,
        "by_color": [dict(r) for r in by_color],
        "by_country": [dict(r) for r in by_country],
        "avg_rating": round(avg_rating["avg"], 1) if avg_rating["avg"] else None,
    })


if __name__ == "__main__":
    init_db()
    app.run(debug=True, host="0.0.0.0", port=5000)
