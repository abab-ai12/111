const { getSettings } = require('../settingsService');
const { validateIngredients: validateIngredientsLocally } = require('../../utils/ingredientValidator');

async function validateIngredientsWithSettings(rawIngredients, settings = null) {
  const localResult = validateIngredientsLocally(rawIngredients);
  const ingredients = localResult.ingredients;
  const unknownIngredients = localResult.unknownIngredients || [];

  if (ingredients.length === 0 || unknownIngredients.length === 0) {
    return localResult;
  }

  const activeSettings = settings || await getSettings();
  const provider = activeSettings.active_ai_provider || 'mock';

  try {
    if (provider === 'openai' && activeSettings.openai_api_key) {
      return mergeAiValidationResult(localResult, await validateWithOpenAi(unknownIngredients, activeSettings));
    }

    if (provider === 'gemini' && activeSettings.gemini_api_key) {
      return mergeAiValidationResult(localResult, await validateWithGemini(unknownIngredients, activeSettings));
    }
  } catch (error) {
    console.warn('AI ingredient validation failed, using local fallback:', error.message);
  }

  return localResult;
}

function mergeAiValidationResult(localResult, aiResult) {
  const aiInvalidSet = new Set(aiResult.invalidIngredients);
  const unknownSet = new Set(localResult.unknownIngredients || []);
  const invalidIngredients = localResult.ingredients.filter((ingredient) => {
    if (!unknownSet.has(ingredient)) {
      return localResult.invalidIngredients.includes(ingredient);
    }

    return aiInvalidSet.has(ingredient);
  });

  return {
    ingredients: localResult.ingredients,
    invalidIngredients,
    unknownIngredients: [],
    isValid: localResult.ingredients.length > 0 && invalidIngredients.length === 0
  };
}

async function validateWithOpenAi(ingredients, settings) {
  const baseUrl = (settings.openai_base_url || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = settings.openai_model || 'gpt-4o-mini';

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.openai_api_key}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content: 'You validate whether user inputs are edible cooking ingredients. Return JSON only: {"validIngredients":[],"invalidIngredients":[]}. Treat vegetables, meat, seafood, grains, beans, dairy, seasonings, herbs, spices, and common regional foods as valid ingredients. Reject objects, tasks, emotions, sentences, URLs, random text, and non-food items.'
        },
        {
          role: 'user',
          content: `Classify these items: ${JSON.stringify(ingredients)}`
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`OpenAI ingredient validation failed: ${response.status}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || '';
  return normalizeValidationResult(ingredients, parseJson(content));
}

async function validateWithGemini(ingredients, settings) {
  const baseUrl = (settings.gemini_base_url || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  const model = settings.gemini_model || 'gemini-1.5-flash';

  const response = await fetch(
    `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.gemini_api_key)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `判断下面每一项是否是可用于烹饪的真实食材。蔬菜、肉类、海鲜、主食、豆制品、乳制品、调味料、香料和常见地方食材都算食材；物品、任务、句子、网址、随机文字、非食品不算。只返回 JSON，不要 Markdown：{"validIngredients":[],"invalidIngredients":[]}。待判断：${JSON.stringify(ingredients)}`
              }
            ]
          }
        ]
      })
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini ingredient validation failed: ${response.status}`);
  }

  const data = await response.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return normalizeValidationResult(ingredients, parseJson(content));
}

function parseJson(content) {
  const cleaned = String(content || '').replace(/```json|```/g, '').trim();
  return JSON.parse(cleaned);
}

function normalizeValidationResult(ingredients, result) {
  const validSet = new Set(toStringArray(result.validIngredients));
  const invalidSet = new Set(toStringArray(result.invalidIngredients));

  const invalidIngredients = ingredients.filter((ingredient) => {
    if (invalidSet.has(ingredient)) return true;
    if (validSet.has(ingredient)) return false;
    return true;
  });

  return {
    ingredients,
    invalidIngredients,
    isValid: ingredients.length > 0 && invalidIngredients.length === 0
  };
}

function toStringArray(value) {
  return Array.isArray(value)
    ? value.map((item) => String(item || '').trim()).filter(Boolean)
    : [];
}

module.exports = {
  validateIngredientsWithSettings,
  mergeAiValidationResult,
  normalizeValidationResult
};
