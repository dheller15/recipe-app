require('dotenv').config();
const path = require('path');
const express = require('express');
const Database = require('better-sqlite3');
const Anthropic = require('@anthropic-ai/sdk');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
if (!ANTHROPIC_API_KEY) {
  console.warn('Warning: ANTHROPIC_API_KEY is not set in .env');
}

const anthropic = new Anthropic({ apiKey: ANTHROPIC_API_KEY });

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

const recipeColumns = db.prepare('PRAGMA table_info(recipes)').all().map((c) => c.name);
if (!recipeColumns.includes('category')) {
  db.exec('ALTER TABLE recipes ADD COLUMN category TEXT');
}

app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const MODEL = 'claude-sonnet-4-6';

const RECIPE_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'The recipe title' },
    ingredients: { type: 'string', description: 'Ingredients list, one per line' },
    steps: { type: 'string', description: 'Cooking steps, one per line' },
    cuisine: { type: 'string', description: 'Cuisine type, e.g. Italian, Mexican, Chinese' },
    cook_time: { type: 'integer', description: 'Cook time in minutes' },
    notes: { type: 'string', description: 'Any additional notes' },
  },
  required: ['name', 'ingredients', 'steps'],
};

const EXTRACT_RECIPE_TOOL = {
  name: 'extract_recipe',
  description: 'Extract structured recipe fields from the provided recipe content.',
  input_schema: RECIPE_INPUT_SCHEMA,
};

const PROPOSE_RECIPE_TOOL = {
  name: 'propose_recipe',
  description: 'Call this whenever you present a specific, complete recipe suggestion the user could actually cook, so the app can offer to save it.',
  input_schema: RECIPE_INPUT_SCHEMA,
};

const CHAT_SYSTEM_PROMPT = `You are a friendly, knowledgeable home cooking assistant inside a recipe app. Help the user figure out what to cook based on what they tell you — mood, time available, ingredients on hand, cuisine preference, dietary constraints, macros, etc.

Have a natural conversation. Ask a clarifying question if their request is too vague to act on, but don't over-interrogate — a couple of reasonable suggestions with sensible assumptions is usually better than a long list of questions.

Whenever you present a specific, complete recipe (with actual ingredients and steps the user could cook right now), call the propose_recipe tool with the full structured recipe in addition to describing it conversationally in your reply, so the user has the option to save it.`;

app.get('/recipes', (req, res) => {
  const recipes = db.prepare('SELECT * FROM recipes').all();
  res.json(recipes);
});

app.get('/recipes/:id', (req, res) => {
  const recipe = db.prepare('SELECT * FROM recipes WHERE id = ?').get(req.params.id);
  if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
  res.json(recipe);
});

app.post('/extract-recipe', async (req, res) => {
  const { type, text, image, media_type } = req.body;

  let content;
  if (type === 'image') {
    if (!image || !media_type) {
      return res.status(400).json({ error: 'image and media_type are required' });
    }
    content = [
      { type: 'image', source: { type: 'base64', media_type, data: image } },
      { type: 'text', text: 'Extract the recipe from this image using the extract_recipe tool.' },
    ];
  } else if (type === 'text') {
    if (!text) {
      return res.status(400).json({ error: 'text is required' });
    }
    content = `Extract the recipe from the following text using the extract_recipe tool:\n\n${text}`;
  } else {
    return res.status(400).json({ error: 'type must be "image" or "text"' });
  }

  try {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 2048,
      tools: [EXTRACT_RECIPE_TOOL],
      tool_choice: { type: 'tool', name: 'extract_recipe' },
      messages: [{ role: 'user', content }],
    });

    const toolUse = response.content.find((block) => block.type === 'tool_use');
    if (!toolUse) {
      return res.status(502).json({ error: 'Model did not return structured recipe data' });
    }

    res.json(toolUse.input);
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'Failed to extract recipe' });
  }
});

app.post('/chat', async (req, res) => {
  const { messages } = req.body;
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required' });
  }

  try {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1536,
      system: CHAT_SYSTEM_PROMPT,
      tools: [PROPOSE_RECIPE_TOOL],
      messages,
    });

    const updatedMessages = [...messages, { role: 'assistant', content: response.content }];

    const toolUseBlocks = response.content.filter((block) => block.type === 'tool_use');
    if (toolUseBlocks.length > 0) {
      updatedMessages.push({
        role: 'user',
        content: toolUseBlocks.map((block) => ({
          type: 'tool_result',
          tool_use_id: block.id,
          content: 'Recipe noted and shown to the user.',
        })),
      });
    }

    const reply = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n\n');

    const recipes = toolUseBlocks
      .filter((block) => block.name === 'propose_recipe')
      .map((block) => block.input);

    res.json({ messages: updatedMessages, reply, recipes });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'Failed to get a response from the assistant' });
  }
});

app.post('/recipes', (req, res) => {
  const { name, ingredients, steps, cuisine, cook_time, notes, category } = req.body;
  const result = db.prepare(`
    INSERT INTO recipes (name, ingredients, steps, cuisine, cook_time, notes, category)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(name, ingredients, steps, cuisine, cook_time, notes, category);
  res.status(201).json({ id: result.lastInsertRowid });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Recipe app listening on port ${PORT}`));
