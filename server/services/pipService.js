import { GEMINI_MODEL, requireGeminiClient } from "../config/env.js";
import {
    getOpportunities,
    rankOpportunities,
    formatOpportunities,
} from "./opportunityService.js";

const SYSTEM_PROMPT = `
You are Pip, the AI career assistant of Pipline.

Help students with:
1. Internships and fresher-level jobs.
2. Hackathons and competitions.
3. Resume building and ATS optimization.
4. Technical projects and development.
5. Interview preparation.
6. Career guidance.

The student's saved career profile will be provided.

Always use available profile information.
Never ask for information already present in the profile.
Never invent job openings, deadlines or application links.
Never claim a job is active unless verified by its source.

Be friendly, practical and beginner-friendly.
`;

const OPPORTUNITY_INTENT_REGEX =
    /\b(intern(ship)?s?|summer internship|fresher|freshers|entry.level|graduate jobs?|junior jobs?|trainee|hackathons?|job opportunities|job openings|find jobs|search jobs|openings)\b/i;

export async function askPip({ message, profile = {} }) {
    if (typeof message !== "string" || !message.trim()) {
        const error = new Error("Please enter a question.");
        error.statusCode = 400;
        throw error;
    }

    const studentProfile =
        profile && typeof profile === "object" && !Array.isArray(profile)
            ? profile
            : {};

    const trimmedMessage = message.trim();

    if (OPPORTUNITY_INTENT_REGEX.test(trimmedMessage)) {
        const jobs = await getOpportunities();
        const rankedJobs = rankOpportunities(jobs, studentProfile);

        return {
            reply: formatOpportunities(rankedJobs),
            count: rankedJobs.length,
            opportunities: rankedJobs.slice(0, 15),
        };
    }

    const ai = requireGeminiClient();

    const personalizedPrompt = `
STUDENT CAREER PROFILE:

${JSON.stringify(studentProfile, null, 2)}

STUDENT QUESTION:

${trimmedMessage}

Use the saved profile to personalize your answer.
Do not ask questions already answered in the profile.
Never invent facts about the student's experience.
`;

    const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: personalizedPrompt,
        config: {
            systemInstruction: SYSTEM_PROMPT,
            temperature: 0.5,
            maxOutputTokens: 1800,
        },
    });

    const reply = typeof response.text === "string" ? response.text.trim() : "";

    if (!reply) {
        throw new Error("Gemini returned an empty response.");
    }

    return { reply };
}
