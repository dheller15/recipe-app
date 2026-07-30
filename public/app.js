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

async function loadRecipes() {
  const res = await fetch('/recipes');
  const recipes = await res.json();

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
  document.querySelector('[data-view="browse-view"]').classList.add('active');
  document.getElementById('browse-view').classList.add('active');
  loadRecipes();
});

loadRecipes();
