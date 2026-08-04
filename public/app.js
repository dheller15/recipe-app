const mainTabButtons = document.querySelectorAll('.main-tab-btn');
const mainViews = document.querySelectorAll('.main-view');

mainTabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    mainTabButtons.forEach(b => b.classList.remove('active'));
    mainViews.forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.view).classList.add('active');
  });
});

const tabButtons = document.querySelectorAll('.tab-btn');
const views = document.querySelectorAll('.view');
const recipeList = document.getElementById('recipe-list');
const emptyMessage = document.getElementById('empty-message');
const form = document.getElementById('recipe-form');

tabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    tabButtons.forEach(b => b.classList.remove('active'));
    views.forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.view).classList.add('active');
    if (btn.dataset.view === 'browse-view') loadRecipes();
  });
});

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

const categoryTabButtons = document.querySelectorAll('.category-tab-btn');
let allRecipes = [];
let activeCategory = 'all';

categoryTabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    categoryTabButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeCategory = btn.dataset.category;
    renderRecipes();
  });
});

async function loadRecipes() {
  const res = await fetch('/recipes');
  allRecipes = await res.json();
  renderRecipes();
}

function renderRecipes() {
  const recipes = activeCategory === 'all'
    ? allRecipes
    : allRecipes.filter(recipe => recipe.category === activeCategory);

  recipeList.innerHTML = '';
  emptyMessage.hidden = recipes.length > 0;

  recipes.forEach(recipe => {
    const card = document.createElement('div');
    card.className = 'recipe-card';
    card.innerHTML = `
      <span class="cuisine-badge">${escapeHtml(recipe.cuisine || 'Uncategorized')}</span>
      <h3>${escapeHtml(recipe.name)}</h3>
      ${recipe.cook_time ? `<span class="cook-time">${escapeHtml(String(recipe.cook_time))} min</span>` : ''}
      <details>
        <summary>Ingredients</summary>
        <p>${escapeHtml(recipe.ingredients)}</p>
      </details>
      <details>
        <summary>Steps</summary>
        <p>${escapeHtml(recipe.steps)}</p>
      </details>
      ${recipe.notes ? `<details><summary>Notes</summary><p>${escapeHtml(recipe.notes)}</p></details>` : ''}
    `;
    recipeList.appendChild(card);
  });
}

const extractTabButtons = document.querySelectorAll('.extract-tab-btn');
const extractModes = document.querySelectorAll('.extract-mode');
const extractImageInput = document.getElementById('extract-image-input');
const extractTextInput = document.getElementById('extract-text-input');
const extractBtn = document.getElementById('extract-btn');
const extractStatus = document.getElementById('extract-status');

let extractMode = 'image';

extractTabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    extractTabButtons.forEach(b => b.classList.remove('active'));
    extractModes.forEach(m => m.classList.remove('active'));
    btn.classList.add('active');
    extractMode = btn.dataset.mode;
    document.getElementById(`extract-${extractMode}-mode`).classList.add('active');
  });
});

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function showExtractStatus(message, isError) {
  extractStatus.textContent = message;
  extractStatus.hidden = !message;
  extractStatus.classList.toggle('error', !!isError);
}

extractBtn.addEventListener('click', async () => {
  let payload;

  if (extractMode === 'image') {
    const file = extractImageInput.files[0];
    if (!file) {
      showExtractStatus('Choose an image first.', true);
      return;
    }
    const base64 = await fileToBase64(file);
    payload = { type: 'image', image: base64, media_type: file.type };
  } else {
    const text = extractTextInput.value.trim();
    if (!text) {
      showExtractStatus('Paste some recipe text first.', true);
      return;
    }
    payload = { type: 'text', text };
  }

  extractBtn.disabled = true;
  showExtractStatus('Extracting recipe…', false);

  try {
    const res = await fetch('/extract-recipe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Extraction failed');
    }

    const recipe = await res.json();
    form.name.value = recipe.name || '';
    form.ingredients.value = recipe.ingredients || '';
    form.steps.value = recipe.steps || '';
    form.cuisine.value = recipe.cuisine || '';
    form.cook_time.value = recipe.cook_time || '';
    form.notes.value = recipe.notes || '';

    showExtractStatus('Recipe extracted — review and save below.', false);
  } catch (err) {
    showExtractStatus(err.message, true);
  } finally {
    extractBtn.disabled = false;
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  if (data.cook_time) data.cook_time = Number(data.cook_time);

  await fetch('/recipes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });

  form.reset();
  tabButtons.forEach(b => b.classList.remove('active'));
  views.forEach(v => v.classList.remove('active'));
  document.getElementById('browse-view').classList.add('active');
  loadRecipes();
});

loadRecipes();

const chatLog = document.getElementById('chat-log');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatSendBtn = chatForm.querySelector('button');

let chatMessages = [];

function addChatBubble(role, text) {
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${role}`;
  bubble.textContent = text;
  chatLog.appendChild(bubble);
  chatLog.scrollTop = chatLog.scrollHeight;
  return bubble;
}

function addSaveButton(bubble, recipe) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'save-recipe-btn';
  btn.textContent = `Save "${recipe.name}" to My Recipes`;

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      await fetch('/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recipe),
      });
      btn.textContent = 'Saved to My Recipes';
    } catch (err) {
      btn.textContent = 'Save failed — try again';
      btn.disabled = false;
    }
  });

  bubble.appendChild(btn);
}

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;

  chatMessages.push({ role: 'user', content: text });
  addChatBubble('user', text);
  chatInput.value = '';
  chatInput.disabled = true;
  chatSendBtn.disabled = true;

  const pendingBubble = addChatBubble('assistant pending', 'Thinking…');

  try {
    const res = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: chatMessages }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Chat request failed');
    }

    const data = await res.json();
    chatMessages = data.messages;

    pendingBubble.classList.remove('pending');
    pendingBubble.textContent = data.reply || '(no response)';

    (data.recipes || []).forEach((recipe) => addSaveButton(pendingBubble, recipe));
  } catch (err) {
    pendingBubble.classList.remove('pending');
    pendingBubble.textContent = `Something went wrong: ${err.message}`;
  } finally {
    chatInput.disabled = false;
    chatSendBtn.disabled = false;
    chatInput.focus();
  }
});
