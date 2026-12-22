import multer from "multer";

export function notFoundHandler(req, res) {
    res.status(404).json({
        success: false,
        error: `Route not found: ${req.method} ${req.originalUrl}`,
    });
}

// Express 5 error-handling middleware (must keep 4 arguments)
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
    if (err instanceof multer.MulterError) {
        const message =
            err.code === "LIMIT_FILE_SIZE"
                ? "Uploaded file is too large. Maximum allowed size is 10 MB."
                : err.message;
        return res.status(400).json({
            success: false,
            error: message,
        });
    }

    const statusCode = Number(err.statusCode || err.status) || 500;
    const message = err.message || "Internal server error.";

    if (statusCode >= 500) {
        console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err);
    }

    return res.status(statusCode).json({
        success: false,
        error: message,
    });
}
