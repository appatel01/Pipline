import { Router } from "express";
import { analyzeSkillGap } from "../services/skillMatchService.js";
import { analyzeAts } from "../services/atsService.js";
import { getOpportunityById } from "../services/opportunityService.js";
import { getResumeById } from "../services/resumeService.js";

const router = Router();

// POST /api/skill-gap
router.post("/skill-gap", async (req, res, next) => {
    try {
        const {
            userSkills,
            requiredSkills,
            opportunityId,
            opportunityTitle,
            opportunityDescription,
            resumeId,
            userId,
            useAi = true,
        } = req.body || {};

        let resolvedUserSkills = userSkills || [];
        let resolvedRequiredSkills = requiredSkills || [];
        let resolvedTitle = opportunityTitle || "";
        let resolvedDescription = opportunityDescription || "";

        if (resumeId && (!resolvedUserSkills || resolvedUserSkills.length === 0)) {
            const savedResume = await getResumeById(resumeId);
            if (savedResume?.extracted_skills) {
                resolvedUserSkills = savedResume.extracted_skills;
            }
        }

        if (
            opportunityId &&
            (!resolvedRequiredSkills || resolvedRequiredSkills.length === 0)
        ) {
            const savedOpp = await getOpportunityById(opportunityId);
            if (savedOpp) {
                resolvedRequiredSkills = savedOpp.requiredSkills || [];
                resolvedTitle = resolvedTitle || savedOpp.title || "";
                resolvedDescription =
                    resolvedDescription || savedOpp.description || "";
            }
        }

        if (
            (!Array.isArray(resolvedUserSkills) || resolvedUserSkills.length === 0) &&
            typeof resolvedUserSkills !== "string"
        ) {
            return res.status(400).json({
                success: false,
                error: "Please provide userSkills (array or comma-separated string) or a valid resumeId.",
            });
        }

        const result = await analyzeSkillGap({
            userSkills: resolvedUserSkills,
            requiredSkills: resolvedRequiredSkills,
            opportunityTitle: resolvedTitle,
            opportunityDescription: resolvedDescription,
            useAi: Boolean(useAi),
            userId: userId || null,
            resumeId: resumeId || null,
            opportunityId: opportunityId || null,
        });

        return res.json({
            success: true,
            ...result,
        });
    } catch (error) {
        return next(error);
    }
});

// POST /api/ats-score
router.post("/ats-score", async (req, res, next) => {
    try {
        const {
            resumeText,
            resumeId,
            jobDescription = "",
            targetRole = "",
            useAi = true,
            userId = null,
        } = req.body || {};

        let resolvedText = resumeText || "";
        if (!resolvedText && resumeId) {
            const savedResume = await getResumeById(resumeId);
            if (savedResume?.raw_text) {
                resolvedText = savedResume.raw_text;
            }
        }

        const result = await analyzeAts({
            resumeText: resolvedText,
            jobDescription,
            targetRole,
            useAi: Boolean(useAi),
            userId,
            resumeId: resumeId || null,
        });

        return res.json({
            success: true,
            ...result,
        });
    } catch (error) {
        return next(error);
    }
});

export default router;
