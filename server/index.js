import "dotenv/config";
import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing from .env");
}

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
});

const SYSTEM_PROMPT = `
You are Pip, the AI career assistant of Pipline.

Help college students with:
1. Internships and job opportunities.
2. Hackathons and competitions.
3. Resume building and ATS optimization.
4. Technical projects and development.
5. Interview preparation.
6. Career guidance.

Keep answers friendly, practical, structured and beginner-friendly.

Never invent live job openings, deadlines, company information or application links.
Clearly mention when information is unverified.
`;

app.get("/api/health", (req, res) => {
    res.json({ status: "success", message: "Pip is online!" });
});

app.post("/api/pip", async(req, res) => {
    try {
        const { message } = req.body;

        if (!message || !message.trim()) {
            return res.status(400).json({
                error: "Please enter a question.",
            });
        }

        console.log("Pip received:", message);

        const response = await ai.models.generateContent({
            model: "gemini-3.5-flash-lite",
            contents: message.trim(),
            config: {
                systemInstruction: SYSTEM_PROMPT,
                temperature: 0.7,
                maxOutputTokens: 1200,
            },
        });

        const reply = typeof response.text === "string" ?
            response.text.trim() :
            "";

        if (!reply) {
            throw new Error("Gemini returned an empty response.");
        }

        console.log("Pip replied successfully.");

        return res.json({ reply });

    } catch (error) {
        console.error("Pip API error:", error);

        return res.status(500).json({
            error: error.message || "Pip could not generate a response.",
        });
    }
});

app.listen(PORT, () => {
    console.log(`Pip backend running at http://localhost:${PORT}`);
});