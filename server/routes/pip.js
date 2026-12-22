import { Router } from "express";
import { askPip } from "../services/pipService.js";

const router = Router();

// POST /api/pip
router.post("/pip", async (req, res, next) => {
    try {
        const { message, profile } = req.body || {};
        const result = await askPip({ message, profile });
        return res.json(result);
    } catch (error) {
        return next(error);
    }
});

export default router;
