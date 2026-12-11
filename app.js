// URL del file JSON delle ricette.
// Funziona sia in locale/GitHub Pages con "./ricette.json" sia con un URL raw esterno.
const RECIPES_URL = "./ricette.json";

const STORAGE_KEY_SELECTED = "ricette_app_selected_v1";
const STORAGE_KEY_CHECKED = "ricette_app_checked_v1";
const STORAGE_KEY_CUSTOM = "ricette_app_custom_v1";

let allRecipes = [];
let selectedRecipes = loadJson(STORAGE_KEY_SELECTED, {}); // { [id]: porzioniScelte }
let checkedItems = loadJson(STORAGE_KEY_CHECKED, {});    // { [key]: true }
let customItems = loadJson(STORAGE_KEY_CUSTOM, []);      // [{ id, nome }]
let activeFilters = {};                                  // { [tagKey]: tagValue }

// Elementi DOM
const statusBadge = document.getElementById("connection-status");
const offlineBanner = document.getElementById("offline-banner");
const errorBanner = document.getElementById("error-banner");

const tabRicette = document.getElementById("tab-ricette");
const tabSpesa = document.getElementById("tab-spesa");
const viewRicette = document.getElementById("view-ricette");
const viewSpesa = document.getElementById("view-spesa");

const countRicette = document.getElementById("count-ricette");
const countSpesa = document.getElementById("count-spesa");

const searchInput = document.getElementById("search-input");
const dynamicFiltersEl = document.getElementById("dynamic-filters");
const ricetteListEl = document.getElementById("ricette-list");

const selectedRecipesListEl = document.getElementById("selected-recipes-list");
const shoppingListEl = document.getElementById("shopping-list");
const customItemInput = document.getElementById("custom-item-input");
const addCustomBtn = document.getElementById("add-custom-btn");
const clearSpesaBtn = document.getElementById("clear-spesa-btn");
const clearCheckedBtn = document.getElementById("clear-checked-btn");

const recipeModal = document.getElementById("recipe-modal");
const modalBody = document.getElementById("modal-body");
const closeModalBtn = document.getElementById("close-modal-btn");

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn("Impossibile salvare in localStorage:", e);
  }
}

function updateConnectionStatus() {
  const isOnline = navigator.onLine;
  statusBadge.textContent = isOnline ? "Online" : "Offline";
  statusBadge.className = `status-badge ${isOnline ? "online" : "offline"}`;
  offlineBanner.classList.toggle("hidden", isOnline);
}

window.addEventListener("online", () => {
  updateConnectionStatus();
  if (allRecipes.length === 0) fetchRecipes();
});
window.addEventListener("offline", updateConnectionStatus);

// Gestione Tab
tabRicette.addEventListener("click", () => switchTab("ricette"));
tabSpesa.addEventListener("click", () => switchTab("spesa"));

function switchTab(tab) {
  const isRicette = tab === "ricette";
  tabRicette.classList.toggle("active", isRicette);
  tabSpesa.classList.toggle("active", !isRicette);
  viewRicette.classList.toggle("hidden", !isRicette);
  viewSpesa.classList.toggle("hidden", isRicette);
  if (!isRicette) renderShoppingView();
}

// Caricamento ricette da JSON esterno (con cache-busting leggero per ricevere subito gli aggiornamenti)
async function fetchRecipes() {
  errorBanner.classList.add("hidden");
  try {
    const separator = RECIPES_URL.includes("?") ? "&" : "?";
    const response = await fetch(`${RECIPES_URL}${separator}t=${Date.now()}`, {
      cache: "no-store"
    });
    if (!response.ok) {
      throw new Error(`Errore HTTP ${response.status}`);
    }
    const data = await response.json();
    allRecipes = Array.isArray(data.ricette) ? data.ricette : [];
    buildDynamicFilters();
    renderRecipes();
    renderShoppingView();
  } catch (err) {
    errorBanner.textContent =
      "Impossibile caricare il file ricette.json. Verifica la connessione a internet o il formato del file su GitHub.";
    errorBanner.classList.remove("hidden");
    console.error(err);
  }
}

// Costruisce filtri SOLO per i tag effettivamente presenti nelle ricette
function buildDynamicFilters() {
  dynamicFiltersEl.innerHTML = "";
  const tagMap = {};

  allRecipes.forEach((r) => {
    if (!r.tag || typeof r.tag !== "object") return;
    Object.entries(r.tag).forEach(([key, val]) => {
      if (val === null || val === undefined || val === "") return;
      if (!tagMap[key]) tagMap[key] = new Set();
      tagMap[key].add(String(val));
    });
  });

  Object.entries(tagMap).forEach(([key, valuesSet]) => {
    if (valuesSet.size === 0) return;
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Filtra per ${key}`);

    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = `Tutti (${capitalize(key)})`;
    select.appendChild(defaultOpt);

    Array.from(valuesSet)
      .sort()
      .forEach((val) => {
        const opt = document.createElement("option");
        opt.value = val;
        opt.textContent = val;
        select.appendChild(opt);
      });

    select.addEventListener("change", (e) => {
      if (e.target.value) {
        activeFilters[key] = e.target.value;
      } else {
        delete activeFilters[key];
      }
      renderRecipes();
    });

    dynamicFiltersEl.appendChild(select);
  });
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1).replace(/_/g, " ");
}

searchInput.addEventListener("input", renderRecipes);

function renderRecipes() {
  const query = searchInput.value.trim().toLowerCase();

  const filtered = allRecipes.filter((r) => {
    // Filtro tag opzionali
    for (const [k, v] of Object.entries(activeFilters)) {
      if (!r.tag || String(r.tag[k]) !== v) return false;
    }
    // Filtro testo su titolo o ingredienti
    if (!query) return true;
    const inTitle = r.titolo.toLowerCase().includes(query);
    const inIng = (r.ingredienti || []).some((ing) =>
      ing.nome.toLowerCase().includes(query)
    );
    return inTitle || inIng;
  });

  countRicette.textContent = filtered.length;
  ricetteListEl.innerHTML = "";

  if (filtered.length === 0) {
    ricetteListEl.innerHTML =
      '<p class="empty-state">Nessuna ricetta trovata con questi criteri.</p>';
    return;
  }

  filtered.forEach((recipe) => {
    const isSelected = Boolean(selectedRecipes[recipe.id]);
    const card = document.createElement("article");
    card.className = "recipe-card";

    const tagsHtml = recipe.tag
      ? Object.entries(recipe.tag)
          .filter(([, v]) => v !== null && v !== undefined && v !== "")
          .map(([, v]) => `<span class="tag-pill">${escapeHtml(String(v))}</span>`)
          .join("")
      : "";

    const porzioniText = recipe.porzioni_base
      ? `Porzioni base: ${recipe.porzioni_base}`
      : "Porzioni: standard";

    card.innerHTML = `
      <div>
        <h3>${escapeHtml(recipe.titolo)}</h3>
        <div class="recipe-meta">${porzioniText} • ${(recipe.ingredienti || []).length} ingredienti</div>
        ${tagsHtml ? `<div class="tags-row">${tagsHtml}</div>` : ""}
      </div>
      <div class="card-actions">
        <button type="button" class="btn-secondary" data-action="detail">Dettagli</button>
        <button type="button" class="btn-primary ${isSelected ? "in-list" : ""}" data-action="toggle">
          ${isSelected ? "Nella spesa ✓" : "+ Lista spesa"}
        </button>
      </div>
    `;

    card.querySelector('[data-action="detail"]').addEventListener("click", () => openModal(recipe));
    card.querySelector('[data-action="toggle"]').addEventListener("click", () => toggleRecipeInList(recipe));

    ricetteListEl.appendChild(card);
  });
}

function toggleRecipeInList(recipe) {
  if (selectedRecipes[recipe.id]) {
    delete selectedRecipes[recipe.id];
  } else {
    selectedRecipes[recipe.id] = recipe.porzioni_base || 4;
  }
  saveJson(STORAGE_KEY_SELECTED, selectedRecipes);
  renderRecipes();
  renderShoppingView();
}

function openModal(recipe) {
  const porzioni = selectedRecipes[recipe.id] || recipe.porzioni_base || 4;
  const factor = recipe.porzioni_base ? porzioni / recipe.porzioni_base : 1;

  const ingredientsHtml = (recipe.ingredienti || [])
    .map((ing) => `<li>${escapeHtml(formatIngredientLine(ing, factor))}</li>`)
    .join("");

  const steps = Array.isArray(recipe.preparazione)
    ? recipe.preparazione
    : [String(recipe.preparazione || "")];

  const stepsHtml = steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("");

  modalBody.innerHTML = `
    <div class="modal-body">
      <h2>${escapeHtml(recipe.titolo)}</h2>
      <p class="recipe-meta">Dosi calcolate per ${porzioni} ${porzioni === 1 ? "persona" : "persone"}</p>
      <div class="modal-section">
        <h4>Ingredienti</h4>
        <ul>${ingredientsHtml}</ul>
      </div>
      <div class="modal-section">
        <h4>Preparazione</h4>
        <ol>${stepsHtml}</ol>
      </div>
    </div>
  `;
  recipeModal.classList.remove("hidden");
}

closeModalBtn.addEventListener("click", () => recipeModal.classList.add("hidden"));
recipeModal.addEventListener("click", (e) => {
  if (e.target === recipeModal) recipeModal.classList.add("hidden");
});

function formatIngredientLine(ing, factor = 1) {
  if (typeof ing.quantita === "number" && !Number.isNaN(ing.quantita)) {
    const scaled = roundQty(ing.quantita * factor);
    const unit = ing.unita ? ` ${ing.unita}` : "";
    const note = ing.nota ? ` (${ing.nota})` : "";
    return `${scaled}${unit} ${ing.nome}${note}`;
  }
  const note = ing.nota ? ` (${ing.nota})` : "";
  return `${ing.nome}${note}`;
}

function roundQty(num) {
  return Math.round(num * 100) / 100;
}

// Aggregazione Lista della Spesa
function renderShoppingView() {
  const selectedIds = Object.keys(selectedRecipes);
  selectedRecipesListEl.innerHTML = "";

  if (selectedIds.length === 0) {
    selectedRecipesListEl.innerHTML =
      '<p class="empty-state">Nessuna ricetta selezionata. Aggiungine una dalla scheda Ricette.</p>';
  } else {
    selectedIds.forEach((id) => {
      const recipe = allRecipes.find((r) => r.id === id);
      if (!recipe) return;
      const currentPortions = selectedRecipes[id];

      const row = document.createElement("div");
      row.className = "selected-recipe-row";
      row.innerHTML = `
        <span><strong>${escapeHtml(recipe.titolo)}</strong></span>
        <div class="portions-control">
          <button type="button" data-delta="-1" aria-label="Riduci porzioni">-</button>
          <span>${currentPortions} pers.</span>
          <button type="button" data-delta="1" aria-label="Aumenta porzioni">+</button>
          <button type="button" data-remove="1" aria-label="Rimuovi ricetta" title="Rimuovi">✕</button>
        </div>
      `;

      row.querySelector('[data-delta="-1"]').addEventListener("click", () => {
        if (selectedRecipes[id] > 1) {
          selectedRecipes[id] -= 1;
          saveJson(STORAGE_KEY_SELECTED, selectedRecipes);
          renderShoppingView();
        }
      });
      row.querySelector('[data-delta="1"]').addEventListener("click", () => {
        selectedRecipes[id] += 1;
        saveJson(STORAGE_KEY_SELECTED, selectedRecipes);
        renderShoppingView();
      });
      row.querySelector('[data-remove="1"]').addEventListener("click", () => {
        delete selectedRecipes[id];
        saveJson(STORAGE_KEY_SELECTED, selectedRecipes);
        renderRecipes();
        renderShoppingView();
      });

      selectedRecipesListEl.appendChild(row);
    });
  }

  // Somma ingredienti per (nome normalizzato + unità)
  const aggregated = new Map();

  selectedIds.forEach((id) => {
    const recipe = allRecipes.find((r) => r.id === id);
    if (!recipe) return;
    const base = recipe.porzioni_base || 4;
    const factor = selectedRecipes[id] / base;

    (recipe.ingredienti || []).forEach((ing) => {
      const normName = ing.nome.trim().toLowerCase();
      const normUnit = (ing.unita || "").trim().toLowerCase();
      const hasNumber = typeof ing.quantita === "number" && !Number.isNaN(ing.quantita);
      const key = `${normName}__${hasNumber ? normUnit : "nonum"}`;

      if (!aggregated.has(key)) {
        aggregated.set(key, {
          key,
          nome: ing.nome.trim(),
          quantita: hasNumber ? ing.quantita * factor : null,
          unita: ing.unita || "",
          note: ing.nota ? new Set([ing.nota]) : new Set()
        });
      } else {
        const existing = aggregated.get(key);
        if (hasNumber && existing.quantita !== null) {
          existing.quantita += ing.quantita * factor;
        }
        if (ing.nota) existing.note.add(ing.nota);
      }
    });
  });

  const items = Array.from(aggregated.values());
  countSpesa.textContent = items.length + customItems.length;
  shoppingListEl.innerHTML = "";

  if (items.length === 0 && customItems.length === 0) {
    shoppingListEl.innerHTML = '<li class="empty-state">La lista della spesa è vuota.</li>';
    return;
  }

  items.forEach((item) => {
    const isChecked = Boolean(checkedItems[item.key]);
    const qtyLabel =
      item.quantita !== null
        ? `${roundQty(item.quantita)} ${item.unita}`.trim()
        : Array.from(item.note).join(", ") || "q.b.";

    const li = document.createElement("li");
    li.className = `shopping-item ${isChecked ? "checked" : ""}`;
    li.innerHTML = `
      <label>
        <input type="checkbox" ${isChecked ? "checked" : ""} />
        <span class="item-name">${escapeHtml(capitalize(item.nome))}</span>
      </label>
      <span class="item-qty">${escapeHtml(qtyLabel)}</span>
    `;

    li.querySelector("input").addEventListener("change", (e) => {
      if (e.target.checked) {
        checkedItems[item.key] = true;
      } else {
        delete checkedItems[item.key];
      }
      saveJson(STORAGE_KEY_CHECKED, checkedItems);
      li.classList.toggle("checked", e.target.checked);
    });

    shoppingListEl.appendChild(li);
  });

  // Prodotti extra aggiunti manualmente dall'utente
  customItems.forEach((cItem) => {
    const key = `custom_${cItem.id}`;
    const isChecked = Boolean(checkedItems[key]);
    const li = document.createElement("li");
    li.className = `shopping-item ${isChecked ? "checked" : ""}`;
    li.innerHTML = `
      <label>
        <input type="checkbox" ${isChecked ? "checked" : ""} />
        <span class="item-name">${escapeHtml(cItem.nome)}</span>
      </label>
      <button type="button" class="btn-secondary small" aria-label="Elimina">✕</button>
    `;

    li.querySelector("input").addEventListener("change", (e) => {
      if (e.target.checked) {
        checkedItems[key] = true;
      } else {
        delete checkedItems[key];
      }
      saveJson(STORAGE_KEY_CHECKED, checkedItems);
      li.classList.toggle("checked", e.target.checked);
    });

    li.querySelector("button").addEventListener("click", () => {
      customItems = customItems.filter((x) => x.id !== cItem.id);
      delete checkedItems[key];
      saveJson(STORAGE_KEY_CUSTOM, customItems);
      saveJson(STORAGE_KEY_CHECKED, checkedItems);
      renderShoppingView();
    });

    shoppingListEl.appendChild(li);
  });
}

addCustomBtn.addEventListener("click", () => {
  const val = customItemInput.value.trim();
  if (!val) return;
  customItems.push({ id: Date.now(), nome: val });
  customItemInput.value = "";
  saveJson(STORAGE_KEY_CUSTOM, customItems);
  renderShoppingView();
});

customItemInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addCustomBtn.click();
});

clearSpesaBtn.addEventListener("click", () => {
  selectedRecipes = {};
  checkedItems = {};
  customItems = [];
  saveJson(STORAGE_KEY_SELECTED, selectedRecipes);
  saveJson(STORAGE_KEY_CHECKED, checkedItems);
  saveJson(STORAGE_KEY_CUSTOM, customItems);
  renderRecipes();
  renderShoppingView();
});

clearCheckedBtn.addEventListener("click", () => {
  customItems = customItems.filter((c) => !checkedItems[`custom_${c.id}`]);
  checkedItems = {};
  saveJson(STORAGE_KEY_CUSTOM, customItems);
  saveJson(STORAGE_KEY_CHECKED, checkedItems);
  renderShoppingView();
});

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Avvio
updateConnectionStatus();
fetchRecipes();
