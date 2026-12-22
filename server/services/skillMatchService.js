import { GEMINI_MODEL, requireGeminiClient } from "../config/env.js";
import { supabase, isSupabaseConfigured, isMissingTableError } from "../config/supabase.js";
import { parseJsonFromModel, safeStringArray } from "../utils/json.js";

/**
 * Canonical skill catalog used for extraction from job descriptions
 * and deterministic matching.
 */
export const SKILL_KEYWORDS = [
    "javascript",
    "typescript",
    "python",
    "java",
    "c",
    "c++",
    "c#",
    "go",
    "rust",
    "kotlin",
    "swift",
    "php",
    "ruby",
    "react",
    "next.js",
    "vue",
    "angular",
    "svelte",
    "html",
    "css",
    "tailwind css",
    "bootstrap",
    "node",
    "express",
    "django",
    "flask",
    "fastapi",
    "spring boot",
    "rest api",
    "graphql",
    "sql",
    "postgresql",
    "mysql",
    "sqlite",
    "mongodb",
    "redis",
    "supabase",
    "firebase",
    "git",
    "github",
    "docker",
    "kubernetes",
    "linux",
    "aws",
    "azure",
    "google cloud",
    "ci/cd",
    "machine learning",
    "deep learning",
    "artificial intelligence",
    "data science",
    "data analysis",
    "pandas",
    "numpy",
    "scikit-learn",
    "tensorflow",
    "pytorch",
    "nlp",
    "streamlit",
    "power bi",
    "tableau",
    "excel",
    "frontend",
    "backend",
    "full stack",
    "testing",
    "jest",
    "cypress",
    "figma",
];

const SKILL_ALIASES = new Map([
    ["js", "javascript"],
    ["ecmascript", "javascript"],
    ["ts", "typescript"],
    ["reactjs", "react"],
    ["react.js", "react"],
    ["nextjs", "next.js"],
    ["vuejs", "vue"],
    ["vue.js", "vue"],
    ["nodejs", "node"],
    ["node.js", "node"],
    ["expressjs", "express"],
    ["express.js", "express"],
    ["postgres", "postgresql"],
    ["psql", "postgresql"],
    ["mongo", "mongodb"],
    ["tailwind", "tailwind css"],
    ["tailwindcss", "tailwind css"],
    ["rest", "rest api"],
    ["restful", "rest api"],
    ["restful api", "rest api"],
    ["apis", "rest api"],
    ["ml", "machine learning"],
    ["ai", "artificial intelligence"],
    ["dl", "deep learning"],
    ["sklearn", "scikit-learn"],
    ["gcp", "google cloud"],
    ["amazon web services", "aws"],
    ["k8s", "kubernetes"],
    ["html5", "html"],
    ["css3", "css"],
    ["fullstack", "full stack"],
    ["full-stack", "full stack"],
    ["data analyst", "data analysis"],
    ["data analytics", "data analysis"],
    ["github actions", "ci/cd"],
    ["cicd", "ci/cd"],
    ["unit testing", "testing"],
    ["automated testing", "testing"],
]);

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsSkillTerm(text, skill) {
    const escaped = escapeRegex(skill);
    // Avoid false positives for very short tokens like "c" or "go"
    if (skill.length <= 2) {
        const pattern = new RegExp(`(^|[^a-z0-9+#.])${escaped}($|[^a-z0-9+#.])`, "i");
        return pattern.test(text);
    }
    const pattern = new RegExp(`\\b${escaped}\\b`, "i");
    return pattern.test(text);
}

/**
 * Normalizes a single skill name using lowercase trimming and alias mapping.
 */
export function normalizeSkill(skill) {
    const cleaned = String(skill || "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
    if (!cleaned) return "";
    return SKILL_ALIASES.get(cleaned) || cleaned;
}

/**
 * Deduplicates and normalizes an array (or comma-separated string) of skills.
 */
export function normalizeSkillList(input) {
    const rawList = Array.isArray(input)
        ? input
        : typeof input === "string"
        ? input.split(/[,;\n]/)
        : [];

    const seen = new Set();
    const normalized = [];

    for (const item of rawList) {
        const skill = normalizeSkill(item);
        if (skill && !seen.has(skill)) {
            seen.add(skill);
            normalized.push(skill);
        }
    }
    return normalized;
}

/**
 * Extracts known technical skills from free-form text (resume or job description).
 */
export function extractSkillsFromText(text = "") {
    const content = String(text || "");
    if (!content.trim()) return [];

    const found = new Set();

    for (const skill of SKILL_KEYWORDS) {
        if (containsSkillTerm(content, skill)) {
            found.add(skill);
        }
    }

    for (const [alias, canonical] of SKILL_ALIASES.entries()) {
        if (alias.length <= 2) continue;
        if (containsSkillTerm(content, alias)) {
            found.add(canonical);
        }
    }

    return [...found];
}

/**
 * Pure deterministic skill comparison.
 * Returns matched skills, missing skills, extra skills, and match percentage.
 */
export function compareSkills(userSkillsInput, requiredSkillsInput) {
    const userSkills = normalizeSkillList(userSkillsInput);
    const requiredSkills = normalizeSkillList(requiredSkillsInput);

    const userSet = new Set(userSkills);
    const matchedSkills = [];
    const missingSkills = [];

    for (const reqSkill of requiredSkills) {
        if (userSet.has(reqSkill)) {
            matchedSkills.push(reqSkill);
        } else {
            missingSkills.push(reqSkill);
        }
    }

    const requiredSet = new Set(requiredSkills);
    const additionalSkills = userSkills.filter(skill => !requiredSet.has(skill));

    const matchPercentage =
        requiredSkills.length === 0
            ? 0
            : Math.round((matchedSkills.length / requiredSkills.length) * 100);

    return {
        userSkills,
        requiredSkills,
        matchedSkills,
        missingSkills,
        additionalSkills,
        matchPercentage,
    };
}

/**
 * Deterministic + optional AI-assisted skill gap analysis.
 */
export async function analyzeSkillGap({
    userSkills = [],
    requiredSkills = [],
    opportunityTitle = "",
    opportunityDescription = "",
    useAi = true,
    userId = null,
    resumeId = null,
    opportunityId = null,
}) {
    const resolvedRequired =
        requiredSkills && requiredSkills.length > 0
            ? requiredSkills
            : extractSkillsFromText(`${opportunityTitle} ${opportunityDescription}`);

    const deterministic = compareSkills(userSkills, resolvedRequired);

    let summary =
        deterministic.requiredSkills.length === 0
            ? "No required skills were provided or detected for this opportunity."
            : `You match ${deterministic.matchedSkills.length} of ${deterministic.requiredSkills.length} required skills (${deterministic.matchPercentage}%).`;

    let recommendations = deterministic.missingSkills.slice(0, 5).map(skill => ({
        skill,
        priority: "Medium",
        action: `Build a small project or complete documentation exercises using ${skill}.`,
    }));

    let aiAssisted = false;

    if (useAi && deterministic.requiredSkills.length > 0) {
        try {
            const ai = requireGeminiClient();
            const prompt = `
You are a career coach analyzing a student's skill gap.

Opportunity: ${opportunityTitle || "Target Role"}
Matched skills: ${JSON.stringify(deterministic.matchedSkills)}
Missing skills: ${JSON.stringify(deterministic.missingSkills)}
Match percentage: ${deterministic.matchPercentage}%
Additional candidate skills: ${JSON.stringify(deterministic.additionalSkills.slice(0, 15))}

Return ONLY valid JSON with this exact shape:
{
  "summary": "2-sentence encouraging, realistic assessment of fit",
  "recommendations": [
    {
      "skill": "missing skill name",
      "priority": "High" | "Medium" | "Low",
      "action": "concrete next step for a student to close this gap"
    }
  ]
}
`;
            const response = await ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: prompt,
                config: {
                    temperature: 0.3,
                    maxOutputTokens: 700,
                    responseMimeType: "application/json",
                },
            });

            const parsed = parseJsonFromModel(response.text);
            if (typeof parsed.summary === "string" && parsed.summary.trim()) {
                summary = parsed.summary.trim();
            }
            if (Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0) {
                recommendations = parsed.recommendations.map(rec => ({
                    skill: String(rec.skill || "").trim(),
                    priority: ["High", "Medium", "Low"].includes(rec.priority)
                        ? rec.priority
                        : "Medium",
                    action: String(rec.action || "").trim(),
                }));
            }
            aiAssisted = true;
        } catch (error) {
            console.warn(
                "Skill gap AI enrichment failed; returning deterministic result:",
                error.message
            );
        }
    }

    const result = {
        opportunityId,
        opportunityTitle: opportunityTitle || null,
        ...deterministic,
        summary,
        recommendations,
        aiAssisted,
    };

    let savedRecordId = null;
    if (isSupabaseConfigured) {
        const { data, error } = await supabase
            .from("skill_gap_analyses")
            .insert({
                user_id: userId || null,
                resume_id: resumeId || null,
                opportunity_id: opportunityId || null,
                opportunity_title: result.opportunityTitle,
                user_skills: result.userSkills,
                required_skills: result.requiredSkills,
                matched_skills: result.matchedSkills,
                missing_skills: result.missingSkills,
                match_percentage: result.matchPercentage,
                recommendations: result.recommendations,
                summary: result.summary,
            })
            .select("id")
            .single();

        if (error) {
            if (!isMissingTableError(error)) {
                console.warn("Could not save skill gap analysis:", error.message);
            }
        } else {
            savedRecordId = data?.id || null;
        }
    }

    return {
        ...result,
        id: savedRecordId,
    };
}
