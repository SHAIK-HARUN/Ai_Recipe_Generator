document.addEventListener('DOMContentLoaded', () => {
  const ingredientInput = document.getElementById('ingredient-input');
  const tagsContainer = document.getElementById('tags-container');
  const btnGenerate = document.getElementById('btn-generate');
  const btnText = btnGenerate.querySelector('.btn-text');
  const btnSpinner = btnGenerate.querySelector('.btn-spinner');
  const btnClear = document.getElementById('btn-clear');
  
  const placeholderBox = document.getElementById('placeholder-box');
  const loadingBox = document.getElementById('loading-box');
  const recipesBox = document.getElementById('recipes-box');
  
  const form = document.getElementById('recipe-form');
  const quickTags = document.querySelectorAll('.btn-quick-tag');

  // State
  let ingredients = [];

  // Functions for Tag Management
  function addIngredient(val) {
    const cleaned = val.trim().toLowerCase().replace(/[^a-zA-Z0-9\s-]/g, '');
    if (cleaned && !ingredients.includes(cleaned)) {
      ingredients.push(cleaned);
      renderTags();
      triggerQuickTagActiveState(cleaned, true);
    }
  }

  function removeIngredient(index) {
    const removed = ingredients[index];
    ingredients.splice(index, 1);
    renderTags();
    triggerQuickTagActiveState(removed, false);
  }

  function renderTags() {
    // Remove existing chips (but keep input field)
    const existingChips = tagsContainer.querySelectorAll('.tag-chip');
    existingChips.forEach(chip => chip.remove());

    // Render new chips
    ingredients.forEach((ing, index) => {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.innerHTML = `
        <span>${ing}</span>
        <button type="button" class="tag-chip-remove" aria-label="Remove ${ing}">&times;</button>
      `;

      // Remove handler
      chip.querySelector('.tag-chip-remove').addEventListener('click', (e) => {
        e.stopPropagation();
        removeIngredient(index);
      });

      // Insert before the input field
      tagsContainer.insertBefore(chip, ingredientInput);
    });
  }

  function triggerQuickTagActiveState(val, isActive) {
    quickTags.forEach(btn => {
      if (btn.dataset.val === val) {
        if (isActive) {
          btn.style.opacity = '0.5';
          btn.style.pointerEvents = 'none';
        } else {
          btn.style.opacity = '1';
          btn.style.pointerEvents = 'auto';
        }
      }
    });
  }

  // Input Listeners
  ingredientInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addIngredient(ingredientInput.value);
      ingredientInput.value = '';
    }
  });

  // Also add tag when input is blurred, if there is content
  ingredientInput.addEventListener('blur', () => {
    if (ingredientInput.value.trim()) {
      addIngredient(ingredientInput.value);
      ingredientInput.value = '';
    }
  });

  // Clicking anywhere in container focuses input
  tagsContainer.addEventListener('click', () => {
    ingredientInput.focus();
  });

  // Quick Tags listener
  quickTags.forEach(btn => {
    btn.addEventListener('click', () => {
      addIngredient(btn.dataset.val);
    });
  });

  // Form Submission
  btnGenerate.addEventListener('click', async () => {
    // Make sure we have any final tag processed
    if (ingredientInput.value.trim()) {
      addIngredient(ingredientInput.value);
      ingredientInput.value = '';
    }

    if (ingredients.length === 0) {
      alert('Please add at least one ingredient to generate recipes!');
      ingredientInput.focus();
      return;
    }

    // Get selected Cuisine and Diet
    const cuisine = document.querySelector('input[name="cuisine"]:checked')?.value || 'Indian';
    const diet = document.querySelector('input[name="diet"]:checked')?.value || 'Vegan';

    // Show Loading Spinner / Skeletons
    setLoadingState(true);

    try {
      let recipeText = '';
      try {
        // Attempt to fetch from the local FastAPI backend first
        const response = await fetch('/api/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ingredients: ingredients,
            cuisine: cuisine,
            diet: diet
          })
        });

        if (response.ok) {
          const data = await response.json();
          recipeText = data.recipe;
        } else {
          const errData = await response.json();
          throw new Error(errData.detail || 'Backend error');
        }
      } catch (backendError) {
        console.warn('Backend call failed, falling back to direct browser Gemini API integration...', backendError);
        
        // Retrieve API key from localStorage or prompt user
        let apiKey = localStorage.getItem('gemini_api_key');
        if (!apiKey) {
          apiKey = window.prompt('Enter your Google Gemini API key to generate recipes:');
          if (!apiKey || !apiKey.trim()) {
            throw new Error('A Gemini API key is required to generate recipes.');
          }
          apiKey = apiKey.trim();
          localStorage.setItem('gemini_api_key', apiKey);
        }
        const prompt = `
  Generate upto 5 food recipes using these ingredients: ${ingredients.join(',')}.
  For each recipe, present the recipe name, and lay out the cooking/preparation process in clear, step-by-step numbered points from the very starting prep to the well-made recipe.
  Each recipe must be detailed and clear, but MUST NOT exceed 200 words in total.
  Cuisine: ${cuisine}
  Diet: ${diet}
  `;

        // Direct fetch request to Gemini API with robust multi-model fallback chain
        const modelsToTry = [
          'gemini-3.5-flash',
          'gemini-2.5-flash',
          'gemini-2.5-flash-lite',
          'gemini-pro-latest'
        ];

        let directResponse;
        let success = false;
        let lastErrorMsg = 'Direct Gemini API request failed.';
        
        for (const modelName of modelsToTry) {
          try {
            console.log(`Attempting direct call to Gemini model: ${modelName}...`);
            directResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                contents: [{
                  parts: [{
                    text: prompt
                  }]
                }]
              })
            });
            if (directResponse.ok) {
              success = true;
              break;
            } else {
              const err = await directResponse.json();
              lastErrorMsg = err.error?.message || lastErrorMsg;
              console.warn(`Model ${modelName} failed:`, err);
            }
          } catch (e) {
            console.warn(`Error trying model ${modelName}:`, e);
          }
        }

        if (!success || !directResponse) {
          throw new Error(`Direct Gemini API request failed: ${lastErrorMsg} Please check your internet connection or API key.`);
        }

        const directData = await directResponse.json();
        recipeText = directData.candidates[0].content.parts[0].text;
      }

      displayRecipes(recipeText);

    } catch (err) {
      console.error(err);
      alert(err.message || 'Something went wrong while generating recipes. Please try again.');
      setLoadingState(false);
    }
  });

  // Clear Button Event Listener
  btnClear.addEventListener('click', () => {
    // Clear ingredients array
    ingredients = [];
    renderTags();
    
    // Re-enable and reset opacity on all quick tags
    quickTags.forEach(btn => {
      btn.style.opacity = '1';
      btn.style.pointerEvents = 'auto';
    });
    
    // Clear ingredient text input
    ingredientInput.value = '';
    
    // Reset cuisine selection to Indian (default)
    const defaultCuisine = document.querySelector('input[name="cuisine"][value="Indian"]');
    if (defaultCuisine) defaultCuisine.checked = true;

    // Reset diet selection to Vegan (default)
    const defaultDiet = document.querySelector('input[name="diet"][value="Vegan"]');
    if (defaultDiet) defaultDiet.checked = true;
    
    // Hide recipes container and loading state
    recipesBox.innerHTML = '';
    recipesBox.classList.add('hidden');
    loadingBox.classList.add('hidden');
    
    // Show placeholder box
    placeholderBox.classList.remove('hidden');
  });

  function setLoadingState(isLoading) {
    if (isLoading) {
      btnGenerate.disabled = true;
      btnText.classList.add('hidden');
      btnSpinner.classList.remove('hidden');
      
      placeholderBox.classList.add('hidden');
      recipesBox.classList.add('hidden');
      loadingBox.classList.remove('hidden');
    } else {
      btnGenerate.disabled = false;
      btnText.classList.remove('hidden');
      btnSpinner.classList.add('hidden');
      loadingBox.classList.add('hidden');
    }
  }

  // Markdown-like formatting helper
  function formatMarkdown(text) {
    // Replace markdown headers (### Header)
    let html = text.replace(/^###\s+(.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^##\s+(.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^#\s+(.+)$/gm, '<h4>$1</h4>');
    
    // Bold text (**text**)
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    
    // Bullet points (- item or * item)
    html = html.replace(/^\s*[-*]\s+(.+)$/gm, '<li>$1</li>');
    // Wrap lists in ul
    html = html.replace(/(<li>.*?<\/li>)+/gs, '<ul>$&</ul>');

    // Numbered lists (1. item)
    html = html.replace(/^\s*\d+\.\s+(.+)$/gm, '<li>$1</li>');
    // We replace double newlines with paragraphs
    html = html.replace(/\n\n/g, '</p><p>');
    
    // Simple single newlines as line breaks
    html = html.replace(/\n/g, '<br>');
    
    return `<p>${html}</p>`;
  }

  // Parse and display recipes from API response
  function displayRecipes(recipeText) {
    setLoadingState(false);
    recipesBox.innerHTML = '';
    
    // Split the text into separate recipes if possible.
    let recipeBlocks = [];
    
    if (recipeText.includes('###')) {
      recipeBlocks = recipeText.split(/(?=###)/).filter(b => b.trim().startsWith('###'));
    } else if (/\n\d+\.\s+\*\*/.test(recipeText) || /^\d+\.\s+\*\*/.test(recipeText)) {
      recipeBlocks = recipeText.split(/(?=\n\d+\.\s+\*\*|^\d+\.\s+\*\*)/).filter(b => {
        const clean = b.trim();
        return clean.match(/^\d+\.\s+\*\*/) || clean.startsWith('**');
      });
    } else if (/\n\d+\.\s+/.test(recipeText) || /^\d+\.\s+/.test(recipeText)) {
      recipeBlocks = recipeText.split(/(?=\n\d+\.\s+|^\d+\.\s+)/).filter(b => b.trim().match(/^\d+\./));
    } else {
      recipeBlocks = [recipeText];
    }

    const recipeData = [];

    recipeBlocks.forEach((block, index) => {
      let title = `Recipe ${index + 1}`;
      let bodyText = block.trim();

      const titleMatch = bodyText.match(/^(?:###\s*|^\d+\.\s*|^\*\d+\.\s*|^- \s*)?\*?\*?([^\*\n\:]+)\*?\*?/);
      if (titleMatch && titleMatch[1].trim().length > 2) {
        title = titleMatch[1].trim();
        bodyText = bodyText.replace(/^(?:###\s*|^\d+\.\s*|^\*\d+\.\s*|^- \s*)?(\*?\*?[^\*\n\:]+\*?\*?)\s*[\:\-\n]*/, '');
      }

      const formattedBody = formatMarkdown(bodyText);
      const fullTextToCopy = `${title}\n\n${bodyText.replace(/<[^>]*>/g, '')}`;

      recipeData.push({
        title: title,
        body: formattedBody,
        fullText: fullTextToCopy
      });
    });

    if (recipeData.length === 0) return;

    // Set mobile/desktop base style
    recipesBox.className = 'recipes-container';

    // Create layout container
    const layoutContainer = document.createElement('div');
    layoutContainer.className = 'recipes-layout';

    // Create sidebar (list of recipe names one by one)
    const sidebar = document.createElement('div');
    sidebar.className = 'recipes-sidebar-list';

    // Create detail container
    const detailPanel = document.createElement('div');
    detailPanel.className = 'recipes-detail-panel';

    recipeData.forEach((recipe, idx) => {
      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = `sidebar-recipe-item ${idx === 0 ? 'active' : ''}`;
      itemBtn.innerHTML = `
        <span class="recipe-num">${idx + 1}</span>
        <span class="recipe-name-text">${recipe.title}</span>
      `;

      itemBtn.addEventListener('click', () => {
        sidebar.querySelectorAll('.sidebar-recipe-item').forEach(btn => btn.classList.remove('active'));
        itemBtn.classList.add('active');
        renderRecipeDetail(recipe);
        
        // Smooth scroll to details on mobile screens
        if (window.innerWidth <= 900) {
          detailPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });

      sidebar.appendChild(itemBtn);
    });

    // Render detailed view function
    function renderRecipeDetail(recipe) {
      detailPanel.innerHTML = `
        <article class="recipe-card detail-view-card">
          <div class="recipe-card-header">
            <h3 class="recipe-title">${recipe.title}</h3>
            <button class="btn-copy" title="Copy to clipboard">
              <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
            </button>
          </div>
          <div class="recipe-body">${recipe.body}</div>
        </article>
      `;

      // Copy to clipboard handler
      const copyBtn = detailPanel.querySelector('.btn-copy');
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(recipe.fullText);
          copyBtn.classList.add('copied');
          copyBtn.innerHTML = `
            <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          `;
          setTimeout(() => {
            copyBtn.classList.remove('copied');
            copyBtn.innerHTML = `
              <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
            `;
          }, 2000);
        } catch (err) {
          console.error('Failed to copy text: ', err);
        }
      });
    }

    // Initialize with first recipe
    renderRecipeDetail(recipeData[0]);

    layoutContainer.appendChild(sidebar);
    layoutContainer.appendChild(detailPanel);
    recipesBox.appendChild(layoutContainer);
    recipesBox.classList.remove('hidden');
  }
});
