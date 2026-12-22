import express from "express";
import cors from "cors";
import { CORS_ORIGIN, GEMINI_MODEL } from "./config/env.js";
import { isSupabaseConfigured } from "./config/supabase.js";
import opportunitiesRouter from "./routes/opportunities.js";
import resumesRouter from "./routes/resumes.js";
import analysisRouter from "./routes/analysis.js";
import pipRouter from "./routes/pip.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

const app = express();

app.use(
    cors({
        origin: CORS_ORIGIN === "*" ? true : CORS_ORIGIN.split(",").map(s => s.trim()),
        credentials: true,
    })
);
app.use(express.json({ limit: "2mb" }));

// Health check
app.get("/api/health", (req, res) => {
    res.json({
        status: "success",
        message: "Pip is online!",
        opportunitiesEnabled: true,
        supabaseConfigured: isSupabaseConfigured,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        model: GEMINI_MODEL,
        sources: ["Remotive", "Arbeitnow", "Remote OK", "Seed"],
    });
});

// Mount API routes
app.use("/api", opportunitiesRouter);
app.use("/api", resumesRouter);
app.use("/api", analysisRouter);
app.use("/api", pipRouter);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
