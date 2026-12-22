import { createRequire } from "module";
import { GEMINI_MODEL, requireGeminiClient } from "../config/env.js";
import { supabase, isSupabaseConfigured, isMissingTableError } from "../config/supabase.js";
import { parseJsonFromModel, safeStringArray } from "../utils/json.js";
import { extractSkillsFromText, normalizeSkillList } from "./skillMatchService.js";

const require = createRequire(import.meta.url);

/**
 * Extracts raw text from a PDF buffer using pdf-parse.
 * Handles both pdf-parse v1 (function export) and v2 (PDFParse class export).
 */
export async function extractTextFromPdf(buffer) {
    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
        const error = new Error("Uploaded PDF file is empty.");
        error.statusCode = 400;
        throw error;
    }

    const pdfParseModule = require("pdf-parse");

    let text = "";
    let pageCount = null;

    if (typeof pdfParseModule === "function") {
        // pdf-parse v1 API
        const data = await pdfParseModule(buffer);
        text = data?.text || "";
        pageCount = data?.numpages || null;
    } else if (typeof pdfParseModule?.PDFParse === "function") {
        // pdf-parse v2 API
        const parser = new pdfParseModule.PDFParse({ data: buffer });
        try {
            const result = await parser.getText();
            text = result?.text || "";
            pageCount = result?.total || result?.pages?.length || null;
        } finally {
            if (typeof parser.destroy === "function") {
                await parser.destroy();
            }
        }
    } else {
        throw new Error("Unsupported pdf-parse module format.");
    }

    const cleaned = text.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();

    if (cleaned.length < 30) {
        const error = new Error(
            "Could not extract enough readable text from this PDF. It may be scanned/image-only or password-protected."
        );
        error.statusCode = 422;
        throw error;
    }

    return {
        text: cleaned,
        pageCount,
        wordCount: cleaned.split(/\s+/).filter(Boolean).length,
    };
}

/**
 * Sends extracted resume text to Gemini and returns structured analysis JSON.
 */
export async function analyzeResumeTextWithGemini(rawText) {
    const ai = requireGeminiClient();

    const truncatedText = String(rawText || "").slice(0, 20000);
    const deterministicSkills = extractSkillsFromText(truncatedText);

    const prompt = `
You are an expert technical recruiter and career advisor.
Analyze the following resume text and return ONLY valid JSON with this exact schema:

{
  "name": "string or null",
  "email": "string or null",
  "summary": "2-3 sentence professional summary of the candidate",
  "skills": ["list of technical and relevant soft skills found in the resume"],
  "experience": [
    {
      "role": "string",
      "company": "string",
      "duration": "string",
      "highlights": ["key bullet or impact"]
    }
  ],
  "education": [
    {
      "degree": "string",
      "institution": "string",
      "year": "string",
      "details": "string"
    }
  ],
  "projects": [
    {
      "name": "string",
      "techStack": ["string"],
      "description": "string"
    }
  ],
  "certifications": ["string"],
  "strengths": ["3-5 concrete strengths"],
  "weaknesses": ["3-5 concrete areas to improve"]
}

Rules:
- Never invent experience, degrees, companies, or skills that are not supported by the resume text.
- If a section is missing, return an empty array (or null for name/email).

RESUME TEXT:
${truncatedText}
`;

    const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
            temperature: 0.2,
            maxOutputTokens: 2000,
            responseMimeType: "application/json",
        },
    });

    const parsed = parseJsonFromModel(response.text);

    const skills = normalizeSkillList([
        ...safeStringArray(parsed.skills),
        ...deterministicSkills,
    ]);

    return {
        name: parsed.name || null,
        email: parsed.email || null,
        summary: String(parsed.summary || "").trim(),
        skills,
        experience: Array.isArray(parsed.experience) ? parsed.experience : [],
        education: Array.isArray(parsed.education) ? parsed.education : [],
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        certifications: safeStringArray(parsed.certifications),
        strengths: safeStringArray(parsed.strengths),
        weaknesses: safeStringArray(parsed.weaknesses),
    };
}

/**
 * Full pipeline: PDF buffer -> text extraction -> Gemini analysis -> optional Supabase save.
 */
export async function processUploadedResume({
    buffer,
    fileName = "resume.pdf",
    fileSize = 0,
    userId = null,
}) {
    const extraction = await extractTextFromPdf(buffer);
    const analysis = await analyzeResumeTextWithGemini(extraction.text);

    let savedId = null;
    if (isSupabaseConfigured) {
        const { data, error } = await supabase
            .from("resumes")
            .insert({
                user_id: userId || null,
                file_name: fileName,
                file_size_bytes: fileSize || buffer.length,
                raw_text: extraction.text,
                extracted_skills: analysis.skills,
                analysis,
            })
            .select("id, created_at")
            .single();

        if (error) {
            if (!isMissingTableError(error)) {
                console.warn("Could not save resume to Supabase:", error.message);
            }
        } else {
            savedId = data?.id || null;
        }
    }

    return {
        id: savedId,
        fileName,
        pageCount: extraction.pageCount,
        wordCount: extraction.wordCount,
        extractedTextPreview: extraction.text.slice(0, 600),
        rawText: extraction.text,
        analysis,
    };
}

export async function getResumeById(id) {
    if (!isSupabaseConfigured) return null;
    const { data, error } = await supabase
        .from("resumes")
        .select("*")
        .eq("id", id)
        .single();

    if (error) {
        if (isMissingTableError(error)) return null;
        throw error;
    }
    return data;
}
