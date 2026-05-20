const test = require('node:test');
const assert = require('node:assert/strict');
const {
  mergeAiValidationResult,
  normalizeValidationResult
} = require('../src/services/ai/ingredientValidationService');

test('AI validation result can accept ingredients missing from local keyword list', () => {
  const result = normalizeValidationResult(['茭白', '手机'], {
    validIngredients: ['茭白'],
    invalidIngredients: ['手机']
  });

  assert.deepEqual(result.ingredients, ['茭白', '手机']);
  assert.deepEqual(result.invalidIngredients, ['手机']);
  assert.equal(result.isValid, false);
});

test('AI validation treats unclassified items as invalid', () => {
  const result = normalizeValidationResult(['番茄', '未知内容'], {
    validIngredients: ['番茄'],
    invalidIngredients: []
  });

  assert.deepEqual(result.invalidIngredients, ['未知内容']);
  assert.equal(result.isValid, false);
});

test('AI validation merge only changes uncertain local items', () => {
  const result = mergeAiValidationResult({
    ingredients: ['鸡蛋', '茭白', '手机'],
    invalidIngredients: ['茭白', '手机'],
    unknownIngredients: ['茭白'],
    isValid: false
  }, {
    ingredients: ['茭白'],
    invalidIngredients: [],
    isValid: true
  });

  assert.deepEqual(result.invalidIngredients, ['手机']);
  assert.equal(result.isValid, false);
});
