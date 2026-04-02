#!/bin/bash
set -e

cd "$(dirname "$0")"

if [ ! -f ".env" ]; then
    echo "⚠️  Fichier .env manquant. Créez-le depuis .env.example :"
    echo "   cp .env.example .env && nano .env"
    exit 1
fi

if [ ! -d "venv" ]; then
    echo "📦 Création de l'environnement virtuel..."
    python3 -m venv venv
fi

source venv/bin/activate

echo "📦 Installation des dépendances..."
pip install -q -r requirements.txt

echo "🍷 Démarrage de la Cave à Vin sur http://localhost:5000"
python app.py
