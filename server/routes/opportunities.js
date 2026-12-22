import { Router } from "express";
import {
    getOpportunities,
    getOpportunityById,
    filterOpportunities,
    rankOpportunities,
    formatOpportunities,
    fetchAllOpportunities,
    syncOpportunitiesToSupabase,
} from "../services/opportunityService.js";

const router = Router();

// GET /api/opportunities?type=&location=&remote=&source=&search=&limit=&refresh=
router.get("/opportunities", async (req, res, next) => {
    try {
        const forceRefresh = req.query.refresh === "true";
        const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);

        const jobs = await getOpportunities({ forceRefresh });
        const filtered = filterOpportunities(jobs, {
            type: req.query.type,
            location: req.query.location,
            remote: req.query.remote,
            source: req.query.source,
            search: req.query.search,
        });

        const ranked = rankOpportunities(filtered, {});

        return res.json({
            success: true,
            count: ranked.length,
            opportunities: ranked.slice(0, limit),
        });
    } catch (error) {
        return next(error);
    }
});

// GET /api/opportunities/:id
router.get("/opportunities/:id", async (req, res, next) => {
    try {
        const opportunity = await getOpportunityById(req.params.id);
        if (!opportunity) {
            return res.status(404).json({
                success: false,
                error: "Opportunity not found.",
            });
        }
        return res.json({
            success: true,
            opportunity,
        });
    } catch (error) {
        return next(error);
    }
});

// POST /api/opportunities (supports profile-ranked search & existing frontend contract)
router.post("/opportunities", async (req, res, next) => {
    try {
        const profile = req.body?.profile || {};
        const limit = Math.min(Math.max(Number(req.body?.limit) || 50, 1), 200);

        const jobs = await getOpportunities({
            forceRefresh: req.body?.refresh === true,
        });

        const filtered = filterOpportunities(jobs, {
            type: req.body?.type || "all",
            location: req.body?.location || "",
            remote: req.body?.remote,
            source: req.body?.source || "",
            search: req.body?.search || "",
        });

        const rankedJobs = rankOpportunities(filtered, profile);

        return res.json({
            success: true,
            count: rankedJobs.length,
            opportunities: rankedJobs.slice(0, limit),
            reply: formatOpportunities(rankedJobs),
        });
    } catch (error) {
        return next(error);
    }
});

// POST /api/opportunities/sync (refresh feeds and upsert into Supabase)
router.post("/opportunities/sync", async (req, res, next) => {
    try {
        const includeSeed = req.body?.includeSeed !== false;
        const jobs = await fetchAllOpportunities({
            forceRefresh: true,
            includeSeed,
        });
        const syncResult = await syncOpportunitiesToSupabase(jobs);

        return res.json({
            success: true,
            collected: jobs.length,
            sync: syncResult,
        });
    } catch (error) {
        return next(error);
    }
});

// Backward-compatible POST /api/internships
router.post("/internships", async (req, res, next) => {
    try {
        const profile = req.body?.profile || {};
        const jobs = await getOpportunities();
        const internships = filterOpportunities(jobs, { type: "internship" });
        const rankedJobs = rankOpportunities(internships, profile);

        return res.json({
            success: true,
            count: rankedJobs.length,
            internships: rankedJobs.slice(0, 10),
            reply: formatOpportunities(rankedJobs),
        });
    } catch (error) {
        return next(error);
    }
});

export default router;
