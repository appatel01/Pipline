import { GEMINI_MODEL, requireGeminiClient } from "../config/env.js";
import { supabase, isSupabaseConfigured, isMissingTableError } from "../config/supabase.js";
import { parseJsonFromModel, safeStringArray } from "../utils/json.js";
import { compareSkills, extractSkillsFromText } from "./skillMatchService.js";

const ACTION_VERBS = [
    "built",
    "developed",
    "designed",
    "implemented",
    "created",
    "led",
    "improved",
    "optimized",
    "automated",
    "deployed",
    "engineered",
    "reduced",
    "increased",
    "launched",
    "integrated",
    "architected",
    "analyzed",
    "collaborated",
    "managed",
    "delivered",
];

/**
 * Deterministic ATS checks on raw resume text.
 * Runs quickly without external API calls and forms the baseline score.
 */
export function runDeterministicAtsChecks(resumeText = "", jobDescription = "") {
    const text = String(resumeText || "");
    const lower = text.toLowerCase();
    const words = text.split(/\s+/).filter(Boolean);
    const wordCount = words.length;

    const hasEmail = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text);
    const hasPhone = /(\+?\d[\d\s\-()]{8,}\d)/.test(text);
    const hasLinkedInOrGithub = /(linkedin\.com|github\.com)/i.test(text);

    const sections = {
        summary: /\b(summary|objective|profile|about me)\b/i.test(text),
        education: /\b(education|academic|university|college|b\.?tech|b\.?e|degree)\b/i.test(text),
        experience: /\b(experience|internship|employment|work history)\b/i.test(text),
        projects: /\b(projects|academic projects|personal projects)\b/i.test(text),
        skills: /\b(skills|technical skills|technologies|tools|stack)\b/i.test(text),
    };

    const sectionCount = Object.values(sections).filter(Boolean).length;
    const sectionScore = Math.round((sectionCount / 5) * 25);

    const contactCount = [hasEmail, hasPhone, hasLinkedInOrGithub].filter(Boolean).length;
    const contactScore = Math.round((contactCount / 3) * 15);

    // Ideal student/fresher resume word count ~ 250 - 750 words
    let lengthScore = 10;
    if (wordCount >= 250 && wordCount <= 800) {
        lengthScore = 15;
    } else if (wordCount >= 150 && wordCount < 250) {
        lengthScore = 10;
    } else if (wordCount > 800 && wordCount <= 1100) {
        lengthScore = 11;
    } else if (wordCount < 150) {
        lengthScore = 4;
    } else {
        lengthScore = 7;
    }

    // Quantified impact checks (numbers, percentages, metrics)
    const metricMatches = text.match(/\b\d+(\.\d+)?(%|\+|x|k|ms|s|hrs?|hours?|users?|projects?)\b/gi) || [];
    const foundActionVerbs = ACTION_VERBS.filter(verb =>
        new RegExp(`\\b${verb}\\b`, "i").test(lower)
    );
    const impactScore = Math.min(
        15,
        Math.round(Math.min(metricMatches.length, 4) * 2 + Math.min(foundActionVerbs.length, 7))
    );

    // Keyword match against job description (if provided)
    const resumeSkills = extractSkillsFromText(text);
    const jdSkills = jobDescription ? extractSkillsFromText(jobDescription) : [];
    const keywordMatch =
        jdSkills.length > 0
            ? compareSkills(resumeSkills, jdSkills)
            : {
                  matchedSkills: resumeSkills,
                  missingSkills: [],
                  matchPercentage: resumeSkills.length >= 6 ? 80 : Math.min(75, resumeSkills.length * 12),
              };

    const keywordScore = Math.round((keywordMatch.matchPercentage / 100) * 30);
    const overallScore = Math.min(
        100,
        Math.max(0, sectionScore + contactScore + lengthScore + impactScore + keywordScore)
    );

    return {
        overallScore,
        breakdown: {
            keywordMatch: { score: keywordScore, max: 30 },
            sections: { score: sectionScore, max: 25 },
            contactInfo: { score: contactScore, max: 15 },
            formattingLength: { score: lengthScore, max: 15 },
            impactBullets: { score: impactScore, max: 15 },
        },
        checks: {
            wordCount,
            hasEmail,
            hasPhone,
            hasLinkedInOrGithub,
            sections,
            quantifiedMetricsCount: metricMatches.length,
            actionVerbsFound: foundActionVerbs,
            matchedKeywords: keywordMatch.matchedSkills,
            missingKeywords: keywordMatch.missingSkills,
            keywordMatchPercentage: keywordMatch.matchPercentage,
        },
    };
}

/**
 * Full ATS scoring + AI actionable feedback.
 */
export async function analyzeAts({
    resumeText = "",
    jobDescription = "",
    targetRole = "",
    useAi = true,
    userId = null,
    resumeId = null,
}) {
    const text = String(resumeText || "").trim();
    if (text.length < 30) {
        const error = new Error(
            "Please provide resume text (at least 30 characters) for ATS analysis."
        );
        error.statusCode = 400;
        throw error;
    }

    const deterministic = runDeterministicAtsChecks(text, jobDescription);

    let feedback = {
        summary: `Baseline ATS score is ${deterministic.overallScore}/100 based on keyword coverage, section structure, contact details, length, and quantified impact.`,
        formattingTips: [],
        keywordTips: [],
        impactBulletTips: [],
        sampleRewrites: [],
    };

    if (!deterministic.checks.sections.summary) {
        feedback.formattingTips.push("Add a concise Summary section at the top tailored to your target role.");
    }
    if (!deterministic.checks.sections.projects) {
        feedback.formattingTips.push("Include a dedicated Projects section highlighting tools and outcomes.");
    }
    if (!deterministic.checks.hasLinkedInOrGithub) {
        feedback.formattingTips.push("Add links to your GitHub and LinkedIn profiles in the header.");
    }
    if (deterministic.checks.missingKeywords.length > 0) {
        feedback.keywordTips.push(
            `Naturally incorporate missing target keywords where accurate: ${deterministic.checks.missingKeywords.slice(0, 6).join(", ")}.`
        );
    }
    if (deterministic.checks.quantifiedMetricsCount < 2) {
        feedback.impactBulletTips.push(
            "Quantify your bullets with concrete numbers (e.g., latency reduced by 30%, 500+ users, 4 REST APIs built)."
        );
    }

    let aiAssisted = false;

    if (useAi) {
        try {
            const ai = requireGeminiClient();
            const prompt = `
You are an ATS (Applicant Tracking System) optimization expert.
Review the resume below for the target role "${targetRole || "Software / Tech Internship or Fresher Role"}".

Baseline deterministic score: ${deterministic.overallScore}/100
Detected sections: ${JSON.stringify(deterministic.checks.sections)}
Matched keywords: ${JSON.stringify(deterministic.checks.matchedKeywords)}
Missing keywords: ${JSON.stringify(deterministic.checks.missingKeywords)}
Quantified metrics found: ${deterministic.checks.quantifiedMetricsCount}

${jobDescription ? `TARGET JOB DESCRIPTION:\n${jobDescription.slice(0, 4000)}\n` : ""}
RESUME TEXT:
${text.slice(0, 12000)}

Return ONLY valid JSON with this exact shape:
{
  "summary": "2-sentence overview of ATS readiness",
  "formattingTips": ["actionable formatting/section tips"],
  "keywordTips": ["specific keyword placement tips"],
  "impactBulletTips": ["tips to strengthen bullet points with metrics and action verbs"],
  "sampleRewrites": [
    {
      "before": "weak phrase or bullet from resume (or realistic example)",
      "after": "stronger ATS-friendly quantified rewrite"
    }
  ]
}
`;
            const response = await ai.models.generateContent({
                model: GEMINI_MODEL,
                contents: prompt,
                config: {
                    temperature: 0.3,
                    maxOutputTokens: 1200,
                    responseMimeType: "application/json",
                },
            });

            const parsed = parseJsonFromModel(response.text);
            feedback = {
                summary: String(parsed.summary || feedback.summary).trim(),
                formattingTips: safeStringArray(parsed.formattingTips),
                keywordTips: safeStringArray(parsed.keywordTips),
                impactBulletTips: safeStringArray(parsed.impactBulletTips),
                sampleRewrites: Array.isArray(parsed.sampleRewrites)
                    ? parsed.sampleRewrites.slice(0, 3).map(item => ({
                          before: String(item.before || "").trim(),
                          after: String(item.after || "").trim(),
                      }))
                    : [],
            };
            aiAssisted = true;
        } catch (error) {
            console.warn(
                "ATS AI feedback failed; returning deterministic feedback:",
                error.message
            );
        }
    }

    let savedId = null;
    if (isSupabaseConfigured) {
        const { data, error } = await supabase
            .from("ats_analyses")
            .insert({
                user_id: userId || null,
                resume_id: resumeId || null,
                target_role: targetRole || null,
                overall_score: deterministic.overallScore,
                breakdown: deterministic.breakdown,
                checks: deterministic.checks,
                feedback,
            })
            .select("id")
            .single();

        if (error) {
            if (!isMissingTableError(error)) {
                console.warn("Could not save ATS analysis:", error.message);
            }
        } else {
            savedId = data?.id || null;
        }
    }

    return {
        id: savedId,
        targetRole: targetRole || null,
        ...deterministic,
        feedback,
        aiAssisted,
    };
}
