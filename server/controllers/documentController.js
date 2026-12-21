const fs = require("fs/promises");
const mongoose = require("mongoose");
const Document = require("../models/Document");
const DocumentChunk = require("../models/DocumentChunk");

const extractTextFromPDF = require("../services/pdfService");
const cleanText = require("../services/textCleaningService");
const { chunkText, chunkPages } = require("../services/chunkingService");
const { generateEmbeddings } = require("../services/embeddingService");
const {
    isChromaAvailable,
    upsertChunksToChroma,
    deleteDocumentFromChroma,
    updateDocumentMetadataInChroma
} = require("../services/chromaService");
const { fileLooksLikePdf } = require("../utils/pdfSignature");
const crypto = require("crypto");
const { clientError, serverError } = require("../utils/safeClientError");
const { buildVisibilityFilter } = require("../utils/visibility");

const sanitizeOriginalName = (name = "document.pdf") => {
    return String(name)
        .replace(/[\x00-\x1f\x7f]/g, "")
        .replace(/[/\\?%*:|"<>]/g, "_")
        .replace(/\.\.+/g, ".")
        .trim()
        .slice(0, 180) || "document.pdf";
};

const sanitizeDocumentForClient = (doc) => {
    if (!doc) return doc;
    const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
    delete obj.filePath;
    delete obj.contentHash;
    delete obj.__v;
    return obj;
};

const isAdminUser = (req) => req.user && req.user.role === "admin";

const accessibleDocumentsQuery = (req) => buildVisibilityFilter({
    userId: req.userId,
    role: isAdminUser(req) ? "admin" : (req.user?.role || "user")
});

const removeFileQuietly = async (filePath) => {
    if (!filePath) {
        return;
    }

    try {
        await fs.unlink(filePath);
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.warn("Failed to remove file:", filePath, error.message);
        }
    }
};

const failDocument = async (document, filePath, reason) => {
    if (document) {
        document.status = "failed";
        await document.save().catch(() => {});
        await DocumentChunk.deleteMany({ documentId: document._id }).catch(() => {});
        await deleteDocumentFromChroma(document._id).catch(() => {});
    }

    await removeFileQuietly(filePath);
    return reason;
};

const uploadDocument = async (req, res) => {
    let document = null;
    const uploadedPath = req.file?.path;

    try {
        if (!req.file) {
            return clientError(res, 400, "Please upload a PDF file");
        }

        if (!fileLooksLikePdf(req.file.path)) {
            await removeFileQuietly(req.file.path);
            return clientError(res, 400, "File content is not a valid PDF");
        }

        const rawVisibility = req.body?.visibility;
        if (rawVisibility !== undefined && rawVisibility !== "" && rawVisibility !== "private" && rawVisibility !== "internal") {
            await removeFileQuietly(req.file.path);
            return clientError(res, 400, "Visibility must be either 'private' or 'internal'");
        }
        const visibility = rawVisibility === "internal" ? "internal" : "private";

        if (req.body?.collectionName !== undefined && typeof req.body.collectionName !== "string") {
            await removeFileQuietly(req.file.path);
            return clientError(res, 400, "Collection name must be a string");
        }
        const collectionName = req.body?.collectionName && req.body.collectionName.trim()
            ? req.body.collectionName.trim().slice(0, 80)
            : "General";
        const fileName = sanitizeOriginalName(req.file.originalname);

        let contentHash = "";
        try {
            contentHash = crypto.createHash("sha256").update(await fs.readFile(req.file.path)).digest("hex");
        } catch (hashError) {
            console.warn("Could not hash uploaded file:", hashError.message);
        }

        if (contentHash) {
            // Duplicate detection is best-effort: a lookup failure must never block ingestion.
            let existing = null;

            try {
                existing = await Document.findOne({
                    userId: req.userId,
                    contentHash,
                    status: "completed"
                }).select("_id fileName");
            } catch (lookupError) {
                console.warn("Duplicate check failed:", lookupError.message);
            }

            if (existing) {
                await removeFileQuietly(req.file.path);
                return res.status(409).json({
                    message: `"${existing.fileName}" is already indexed. Delete the existing document first if you want to re-upload it.`,
                    duplicate: true,
                    documentId: existing._id
                });
            }
        }

        document = await Document.create({
            userId: req.userId,
            fileName,
            filePath: req.file.path,
            fileSize: req.file.size,
            status: "processing",
            visibility,
            collectionName,
            contentHash
        });

        let pdfData;
        try {
            pdfData = await extractTextFromPDF(req.file.path);
        } catch (pdfError) {
            await failDocument(document, req.file.path, pdfError.message);
            return clientError(
                res,
                400,
                "Failed to extract text from PDF. The file may be corrupted or password-protected."
            );
        }

        let chunks = [];
        if (pdfData.pages && pdfData.pages.length > 0) {
            const cleanedPages = pdfData.pages.map((page) => ({
                pageNumber: page.pageNumber,
                text: cleanText(page.text)
            }));
            chunks = chunkPages(cleanedPages, 500, 50);
        } else {
            const cleanedText = cleanText(pdfData.text);
            chunks = chunkText(cleanedText, 500, 50).map((chunk) => ({
                ...chunk,
                pageNumber: 1
            }));
        }

        chunks = chunks.filter((chunk) => chunk.text && chunk.text.trim().length > 0);

        const maxChunks = Number.parseInt(process.env.MAX_CHUNKS_PER_DOCUMENT || "1500", 10);

        if (Number.isFinite(maxChunks) && maxChunks > 0 && chunks.length > maxChunks) {
            await failDocument(
                document,
                req.file.path,
                `Document produced ${chunks.length} chunks, above the configured limit of ${maxChunks}.`
            );
            return clientError(
                res,
                400,
                `This PDF produced ${chunks.length} chunks, which exceeds the indexing limit of ${maxChunks}. Split the document or raise MAX_CHUNKS_PER_DOCUMENT.`
            );
        }

        if (chunks.length === 0) {
            await failDocument(
                document,
                req.file.path,
                "No extractable text was found. Scanned image-only PDFs are not supported (OCR is not implemented)."
            );
            return clientError(
                res,
                400,
                "No extractable text was found. Scanned image-only PDFs are not supported (OCR is not implemented)."
            );
        }

        const embeddings = await generateEmbeddings(chunks.map((chunk) => chunk.text));

        const chunkDocuments = chunks.map((chunk, index) => ({
            documentId: document._id,
            userId: req.userId,
            chunkIndex: chunk.chunkIndex,
            text: chunk.text,
            embedding: embeddings[index],
            fileName,
            pageNumber: chunk.pageNumber || 1,
            visibility,
            collectionName
        }));

        const inserted = await DocumentChunk.insertMany(chunkDocuments);
        await upsertChunksToChroma(inserted);

        document.pageCount = pdfData.pageCount;
        document.status = "completed";
        await document.save();

        return res.status(201).json({
            message: "Document uploaded and chunks created successfully",
            document: sanitizeDocumentForClient(document),
            totalChunks: chunks.length
        });
    } catch (error) {
        console.error("Document processing error:", error.message);
        await failDocument(document, uploadedPath);
        return clientError(res, 500, "Document processing failed");
    }
};

const getUserDocuments = async (req, res) => {
    try {
        const docs = await Document.find(accessibleDocumentsQuery(req))
            .sort({ createdAt: -1 })
            .select("-__v -filePath");
        return res.status(200).json({ documents: docs });
    } catch (error) {
        return serverError(res, "Fetch documents error:", error);
    }
};

const deleteDocument = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return clientError(res, 400, "Invalid document id");
        }

        const doc = await Document.findById(id);
        if (!doc) {
            return clientError(res, 404, "Document not found");
        }

        const isOwner = doc.userId.toString() === req.userId.toString();
        if (!isOwner && !isAdminUser(req)) {
            return clientError(res, 403, "Unauthorized to delete this document");
        }

        await DocumentChunk.deleteMany({ documentId: id });
        await deleteDocumentFromChroma(id);
        await removeFileQuietly(doc.filePath);
        await Document.findByIdAndDelete(id);

        return res.status(200).json({ message: "Document and its chunks deleted" });
    } catch (error) {
        return serverError(res, "Delete document error:", error);
    }
};

const getDocumentChunks = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return clientError(res, 400, "Invalid document id");
        }

        const doc = await Document.findById(id).select("-__v -filePath");
        if (!doc) {
            return clientError(res, 404, "Document not found");
        }

        const isOwner = doc.userId.toString() === req.userId.toString();
        const isInternal = doc.visibility === "internal";

        if (!isOwner && !isAdminUser(req) && !isInternal) {
            return clientError(res, 403, "Unauthorized to view this document");
        }

        const chunks = await DocumentChunk.find({ documentId: id })
            .sort({ chunkIndex: 1 })
            .select("-embedding -__v");

        return res.status(200).json({
            document: doc,
            chunks
        });
    } catch (error) {
        return serverError(res, "Fetch chunks error:", error);
    }
};

const updateDocument = async (req, res) => {
    try {
        const { id } = req.params;
        const { collectionName, visibility } = req.body || {};

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return clientError(res, 400, "Invalid document id");
        }

        const doc = await Document.findById(id);
        if (!doc) {
            return clientError(res, 404, "Document not found");
        }

        const isOwner = doc.userId.toString() === req.userId.toString();
        if (!isOwner && !isAdminUser(req)) {
            return clientError(res, 403, "Unauthorized to edit this document");
        }

        const chunkUpdates = {};
        if (collectionName !== undefined) {
            if (typeof collectionName !== "string") {
                return clientError(res, 400, "Collection name must be a string");
            }
            doc.collectionName = collectionName.trim().slice(0, 80) || "General";
            chunkUpdates.collectionName = doc.collectionName;
        }

        if (visibility !== undefined) {
            if (visibility !== "private" && visibility !== "internal") {
                return clientError(res, 400, "Visibility must be either 'private' or 'internal'");
            }
            doc.visibility = visibility;
            chunkUpdates.visibility = visibility;
        }

        await doc.save();

        if (Object.keys(chunkUpdates).length > 0) {
            await DocumentChunk.updateMany({ documentId: id }, { $set: chunkUpdates });
            const chromaSynced = await updateDocumentMetadataInChroma(id, chunkUpdates);
            if (!chromaSynced && await isChromaAvailable()) {
                const chunks = await DocumentChunk.find({ documentId: id }).lean();
                if (chunks.length > 0) {
                    await upsertChunksToChroma(chunks);
                }
            }
        }

        return res.status(200).json({
            message: "Document updated successfully",
            document: sanitizeDocumentForClient(doc)
        });
    } catch (error) {
        return serverError(res, "Update document error:", error);
    }
};

const getCollections = async (req, res) => {
    try {
        const docs = await Document.find(accessibleDocumentsQuery(req)).select("collectionName visibility");

        const collectionMap = {};
        docs.forEach((doc) => {
            const name = doc.collectionName || "General";
            if (!collectionMap[name]) {
                collectionMap[name] = { name, count: 0, internalCount: 0, privateCount: 0 };
            }
            collectionMap[name].count += 1;
            if (doc.visibility === "internal") {
                collectionMap[name].internalCount += 1;
            } else {
                collectionMap[name].privateCount += 1;
            }
        });

        const collections = Object.values(collectionMap).sort((a, b) => b.count - a.count);
        return res.status(200).json({ collections });
    } catch (error) {
        return serverError(res, "Get collections error:", error);
    }
};

module.exports = {
    uploadDocument,
    getUserDocuments,
    deleteDocument,
    getDocumentChunks,
    updateDocument,
    getCollections
};
