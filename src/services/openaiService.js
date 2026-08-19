const OpenAI = require('openai');

let openaiClient = null;

/**
 * Gets or initializes the OpenAI SDK client instance.
 * @returns {OpenAI}
 */
function getOpenAIClient() {
  if (!openaiClient) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY environment variable is missing.');
    }
    openaiClient = new OpenAI({
      apiKey: apiKey,
    });
  }
  return openaiClient;
}

/**
 * Sends messages history to OpenAI Chat Completion API.
 * 
 * @param {string} model - e.g. 'gpt-4o-mini'
 * @param {Array<{role: string, content: string}>} messages - Chat history formatted for OpenAI
 * @returns {Promise<{ content: string, usage: { prompt_tokens: number, completion_tokens: number, total_tokens: number } }>}
 */
async function generateChatCompletion(model, messages) {
  const client = getOpenAIClient();

  try {
    const response = await client.chat.completions.create({
      model: model || 'gpt-4o-mini',
      messages: messages,
    });

    const choice = response.choices[0];
    const content = choice?.message?.content || '';
    const usage = response.usage || {
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
    };

    return {
      content,
      usage: {
        prompt_tokens: usage.prompt_tokens || 0,
        completion_tokens: usage.completion_tokens || 0,
        total_tokens: usage.total_tokens || 0,
      },
      rawUsage: usage,
    };
  } catch (error) {
    // Enhance OpenAI specific error details
    if (error instanceof OpenAI.APIError) {
      const err = new Error(`OpenAI API Error (${error.status}): ${error.message}`);
      err.status = error.status || 502;
      err.code = error.code;
      err.type = error.type;
      throw err;
    }
    throw error;
  }
}

module.exports = {
  getOpenAIClient,
  generateChatCompletion,
};
