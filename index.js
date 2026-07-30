require('dotenv').config();
const path = require('path');
const express = require('express');
const Database = require('better-sqlite3');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
if (!ANTHROPIC_API_KEY) {
  console.warn('Warning: ANTHROPIC_API_KEY is not set in .env');
}

const app = express();
const db = new Database('recipes.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    ingredients TEXT NOT NULL,
    steps TEXT NOT NULL,
    cuisine TEXT,
    cook_time INTEGER,
    notes TEXT
  )
`);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/recipes', (req, res) => {
  const recipes = db.prepare('SELECT * FROM recipes').all();
  res.json(recipes);
});

app.get('/recipes/:id', (req, res) => {
  const recipe = db.prepare('SELECT * FROM recipes WHERE id = ?').get(req.params.id);
  if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
  res.json(recipe);
});

app.post('/recipes', (req, res) => {
  const { name, ingredients, steps, cuisine, cook_time, notes } = req.body;
  const result = db.prepare(`
    INSERT INTO recipes (name, ingredients, steps, cuisine, cook_time, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(name, ingredients, steps, cuisine, cook_time, notes);
  res.status(201).json({ id: result.lastInsertRowid });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Recipe app listening on port ${PORT}`));
