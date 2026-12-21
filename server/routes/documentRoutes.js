const express = require("express");

const protect = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");
const createRateLimiter = require("../utils/rateLimit");
const {
    uploadDocument,
    getUserDocuments,
    deleteDocument,
    getDocumentChunks,
    updateDocument,
    getCollections
} = require("../controllers/documentController");

const router = express.Router();

const uploadLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: Number.parseInt(process.env.UPLOAD_RATE_LIMIT_MAX || "20", 10),
    message: "Too many uploads. Please wait before uploading again."
});

router.post(
    "/upload",
    protect,
    uploadLimiter,
    upload.single("file"),
    uploadDocument
);

// Get user's documents
router.get(
    "/my-documents",
    protect,
    getUserDocuments
);

// Get aggregated collections summary
router.get(
    "/meta/collections",
    protect,
    getCollections
);

// Get document chunks and details
router.get(
    "/:id/chunks",
    protect,
    getDocumentChunks
);

// Update document metadata (collection, visibility)
router.patch(
    "/:id",
    protect,
    updateDocument
);

// Delete a document by ID
router.delete(
    "/:id",
    protect,
    deleteDocument
);

module.exports = router;