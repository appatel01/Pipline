import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

export const PORT = Number(process.env.PORT) || 5000;
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
export const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";

export const SUPABASE_URL =
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";

export const SUPABASE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    "";

if (!process.env.GEMINI_API_KEY) {
    console.warn(
        "Warning: GEMINI_API_KEY is missing from .env. Gemini-powered endpoints will return an error until configured."
    );
}

export const ai = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    : null;

export function requireGeminiClient() {
    if (!ai) {
        const error = new Error(
            "GEMINI_API_KEY is not configured in .env."
        );
        error.statusCode = 500;
        throw error;
    }
    return ai;
}
