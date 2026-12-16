import {
  createDefaultAssumptions,
  runFullCalculation,
  runLocalAssistant,
  type AssistantRequest,
  type AssistantResponse,
} from '../../shared/index.ts';

export { runLocalAssistant, type AssistantRequest, type AssistantResponse };

export function getAiProviderStatus(): {
  configured: boolean;
  provider: string;
  model: string;
} {
  const pref = (process.env.AI_PROVIDER || 'auto').toLowerCase();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY?.trim());

  if ((pref === 'gemini' || pref === 'auto') && hasGemini) {
    return {
      configured: true,
      provider: 'gemini',
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    };
  }
  if ((pref === 'openai' || pref === 'auto') && hasOpenAI) {
    return {
      configured: true,
      provider: 'openai',
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    };
  }
  return {
    configured: false,
    provider: 'local_engine',
    model: 'Deterministic Party Calculation Assistant',
  };
}

/**
 * Calls a configured external LLM (Gemini or OpenAI-compatible) while grounding it
 * strictly in the deterministic calculation engine output. Falls back cleanly to
 * runLocalAssistant() if no API key is configured or if the API fails.
 */
export async function handleAssistantChat(
  req: AssistantRequest,
): Promise<AssistantResponse> {
  const status = getAiProviderStatus();
  const localResult = runLocalAssistant(req);

  if (!status.configured) {
    return localResult;
  }

  const assumptions = req.assumptions ?? createDefaultAssumptions();
  const calc = runFullCalculation(req.config, req.products, assumptions);

  const systemPrompt = `You are the AI Party Shopping Assistant inside the "Party Budget Planner" web app.
STRICT RULES:
1. NEVER fabricate real store prices. All user-entered prices in the JSON below are real; items with priceSource="missing" need the user to enter prices. If you mention a rough market ballpark, ALWAYS label it clearly as "(AI estimate, not an actual store price)".
2. NEVER override or invent different totals than the deterministic calculation JSON provided. Cite the exact numbers from the calculation engine.
3. Explain the math behind quantity recommendations (guests, adults vs children, duration, appetite, variety).
4. Never recommend a cheaper alternative if it leaves guests with insufficient food.
5. Keep your reply concise, structured in clean Markdown, and directly helpful.

CURRENT PARTY STATE & AUTHORITATIVE CALCULATIONS (JSON):
${JSON.stringify(
  {
    config: req.config,
    products: req.products,
    budget: {
      totalCost: calc.budget.totalCost,
      userPricedTotal: calc.budget.userPricedTotal,
      aiEstimatedTotal: calc.budget.aiEstimatedTotal,
      missingPriceItemsCount: calc.budget.missingPriceItemsCount,
      costPerGuest: calc.budget.costPerGuest,
      maxBudget: calc.budget.maxBudget,
      remainingBudget: calc.budget.remainingBudget,
      isOverBudget: calc.budget.isOverBudget,
    },
    recommendations: calc.recommendations,
    alternatives: calc.alternatives,
    optimization: calc.optimization,
  },
  null,
  2,
)}`;

  try {
    if (status.provider === 'gemini') {
      const apiKey = process.env.GEMINI_API_KEY!.trim();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(status.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const contents = [
        ...(req.history ?? []).slice(-6).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: req.message }] },
      ];

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.3, maxOutputTokens: 900 },
        }),
      });

      if (!res.ok) {
        throw new Error(`Gemini API HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const llmText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (llmText) {
        return {
          reply: llmText,
          mode: 'llm',
          provider: `Gemini (${status.model})`,
          actions: localResult.actions,
        };
      }
    }

    if (status.provider === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY!.trim();
      const baseUrl = (
        process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
      ).replace(/\/$/, '');

      const messages = [
        { role: 'system', content: systemPrompt },
        ...(req.history ?? []).slice(-6).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        { role: 'user', content: req.message },
      ];

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: status.model,
          messages,
          temperature: 0.3,
          max_tokens: 900,
        }),
      });

      if (!res.ok) {
        throw new Error(`OpenAI API HTTP ${res.status}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const llmText = data.choices?.[0]?.message?.content?.trim();
      if (llmText) {
        return {
          reply: llmText,
          mode: 'llm',
          provider: `OpenAI (${status.model})`,
          actions: localResult.actions,
        };
      }
    }
  } catch (err) {
    console.warn(
      '[AI Assistant] External LLM failed, falling back to local calculation engine:',
      err,
    );
    return {
      ...localResult,
      reply: `${localResult.reply}\n\n---\n*Note: External AI provider (${status.provider}) was unavailable, so this response was computed directly by the local Party Calculation Engine.*`,
    };
  }

  return localResult;
}
