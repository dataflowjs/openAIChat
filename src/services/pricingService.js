/**
 * OpenAI Pricing Table (USD per 1,000,000 tokens)
 * Rates based on standard OpenAI API Pricing for flagship/mini models:
 * - gpt-4o-mini: $0.150 per 1M input tokens, $0.600 per 1M output tokens
 * - gpt-4o: $2.500 per 1M input tokens, $10.000 per 1M output tokens
 * - gpt-4-turbo: $10.000 per 1M input tokens, $30.000 per 1M output tokens
 * - gpt-3.5-turbo: $0.500 per 1M input tokens, $1.500 per 1M output tokens
 */
const MODEL_RATES_PER_1M = {
  'gpt-4o-mini': {
    inputPer1M: 0.15,
    outputPer1M: 0.60,
  },
  'gpt-4o': {
    inputPer1M: 2.50,
    outputPer1M: 10.00,
  },
  'gpt-4-turbo': {
    inputPer1M: 10.00,
    outputPer1M: 30.00,
  },
  'gpt-3.5-turbo': {
    inputPer1M: 0.50,
    outputPer1M: 1.50,
  },
};

/**
 * Default fallback rates if model is not recognized in table (uses gpt-4o-mini rates)
 */
const DEFAULT_FALLBACK_RATES = MODEL_RATES_PER_1M['gpt-4o-mini'];

/**
 * Checks if a model is supported in the pricing table
 * @param {string} model 
 * @returns {boolean}
 */
function isModelSupported(model) {
  if (!model || typeof model !== 'string') return false;
  return Object.prototype.hasOwnProperty.call(MODEL_RATES_PER_1M, model.trim());
}

/**
 * Calculates prompt cost, completion cost, and total cost based on token counts and model rates.
 *
 * @param {string} model - The model identifier (e.g., 'gpt-4o-mini')
 * @param {number} promptTokens - Number of input/prompt tokens
 * @param {number} completionTokens - Number of output/completion tokens
 * @returns {{ promptCost: number, completionCost: number, totalCost: number, rates: { inputPer1M: number, outputPer1M: number } }}
 */
function calculateCost(model, promptTokens = 0, completionTokens = 0) {
  const rates = MODEL_RATES_PER_1M[model] || DEFAULT_FALLBACK_RATES;

  const promptCost = (promptTokens / 1_000_000) * rates.inputPer1M;
  const completionCost = (completionTokens / 1_000_000) * rates.outputPer1M;
  const totalCost = promptCost + completionCost;

  return {
    promptCost: Number(promptCost.toFixed(8)),
    completionCost: Number(completionCost.toFixed(8)),
    totalCost: Number(totalCost.toFixed(8)),
    rates,
  };
}

/**
 * Returns supported model pricing info
 */
function getSupportedModels() {
  return Object.keys(MODEL_RATES_PER_1M);
}

module.exports = {
  MODEL_RATES_PER_1M,
  calculateCost,
  getSupportedModels,
  isModelSupported,
};
