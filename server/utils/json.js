/**
 * Extracts and parses JSON from an LLM response that may wrap output
 * in markdown code fences or include brief leading/trailing text.
 */
export function parseJsonFromModel(rawText = "") {
    if (typeof rawText !== "string") {
        throw new Error("Model returned non-text response.");
    }

    const trimmed = rawText.trim();
    if (!trimmed) {
        throw new Error("Model returned an empty response.");
    }

    // 1. Direct parse
    try {
        return JSON.parse(trimmed);
    } catch {
        // continue
    }

    // 2. Strip ```json ... ``` fences
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fenced && fenced[1]) {
        try {
            return JSON.parse(fenced[1].trim());
        } catch {
            // continue
        }
    }

    // 3. Slice between first { and last }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end > start) {
        return JSON.parse(trimmed.slice(start, end + 1));
    }

    throw new Error("Could not parse structured JSON from Gemini response.");
}

export function safeStringArray(value) {
    if (!Array.isArray(value)) return [];
    return value
        .map(item => String(item ?? "").trim())
        .filter(Boolean);
}
