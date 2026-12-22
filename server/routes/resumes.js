import { Router } from "express";
import multer from "multer";
import {
    processUploadedResume,
    getResumeById,
} from "../services/resumeService.js";

const router = Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024, // 10 MB max
    },
    fileFilter: (req, file, cb) => {
        const isPdfMime = file.mimetype === "application/pdf";
        const isPdfExt = String(file.originalname || "")
            .toLowerCase()
            .endsWith(".pdf");

        if (isPdfMime || isPdfExt) {
            cb(null, true);
        } else {
            const error = new Error("Only PDF files are supported.");
            error.statusCode = 400;
            cb(error);
        }
    },
});

// POST /api/resumes/analyze (multipart/form-data with field name "resume")
router.post("/resumes/analyze", upload.single("resume"), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                error: "Please upload a PDF file using the 'resume' form field.",
            });
        }

        const result = await processUploadedResume({
            buffer: req.file.buffer,
            fileName: req.file.originalname,
            fileSize: req.file.size,
            userId: req.body?.userId || null,
        });

        return res.json({
            success: true,
            resume: {
                id: result.id,
                fileName: result.fileName,
                pageCount: result.pageCount,
                wordCount: result.wordCount,
                extractedTextPreview: result.extractedTextPreview,
            },
            analysis: result.analysis,
        });
    } catch (error) {
        return next(error);
    }
});

// GET /api/resumes/:id
router.get("/resumes/:id", async (req, res, next) => {
    try {
        const resume = await getResumeById(req.params.id);
        if (!resume) {
            return res.status(404).json({
                success: false,
                error: "Resume not found.",
            });
        }
        return res.json({
            success: true,
            resume,
        });
    } catch (error) {
        return next(error);
    }
});

export default router;
