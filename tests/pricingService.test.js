const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { calculateCost, MODEL_RATES_PER_1M } = require('../src/services/pricingService');


describe('Pricing Service', () => {
  it('should correctly calculate cost for gpt-4o-mini', () => {
    // 1,000 prompt tokens and 500 completion tokens
    // Rate: input $0.15/1M, output $0.60/1M
    // promptCost = (1000 / 1000000) * 0.15 = 0.00015
    // completionCost = (500 / 1000000) * 0.60 = 0.00030
    // totalCost = 0.00045
    const result = calculateCost('gpt-4o-mini', 1000, 500);

    assert.equal(result.promptCost, 0.00015);
    assert.equal(result.completionCost, 0.0003);
    assert.equal(result.totalCost, 0.00045);
  });

  it('should correctly calculate cost for gpt-4o', () => {
    // Rate: input $2.50/1M, output $10.00/1M
    // promptTokens = 10,000 => (10000 / 1000000) * 2.50 = 0.025
    // completionTokens = 2,000 => (2000 / 1000000) * 10.00 = 0.02
    // totalCost = 0.045
    const result = calculateCost('gpt-4o', 10000, 2000);

    assert.equal(result.promptCost, 0.025);
    assert.equal(result.completionCost, 0.02);
    assert.equal(result.totalCost, 0.045);
  });

  it('should fallback to default rates for unknown models', () => {
    const result = calculateCost('unknown-model-xyz', 1000, 500);
    assert.equal(result.totalCost, 0.00045);
  });
});
