const mongoose = require("mongoose");
const answerQuestion = require("../services/ragService");
const { clientError, serverError } = require("../utils/safeClientError");

const askQuestion = async (req, res) => {
    try {
        const { question, topK, minSimilarity, mode, collectionName, documentId, documentIds, history } = req.body || {};

        if (!question || typeof question !== "string" || !question.trim()) {
            return clientError(res, 400, "Question is required");
        }

        if (collectionName !== undefined && collectionName !== null && typeof collectionName !== "string") {
            return clientError(res, 400, "collectionName must be a string");
        }

        if (documentId !== undefined && documentId !== null) {
            if (typeof documentId !== "string" || (documentId !== "All" && documentId !== "all" && !mongoose.Types.ObjectId.isValid(documentId))) {
                return clientError(res, 400, "Invalid documentId");
            }
        }

        if (documentIds !== undefined && documentIds !== null) {
            if (!Array.isArray(documentIds) || documentIds.some((id) => typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id))) {
                return clientError(res, 400, "Invalid documentIds");
            }
        }

        if (history !== undefined && !Array.isArray(history)) {
            return clientError(res, 400, "history must be an array");
        }

        const userContext = {
            _id: req.user?._id || req.userId,
            role: req.user?.role || "user"
        };

        const targetDocs = (Array.isArray(documentIds) && documentIds.length > 0)
            ? documentIds
            : (documentId || null);

        const result = await answerQuestion(
            question,
            userContext,
            { topK, minSimilarity, mode, collectionName, documentId: targetDocs, history }
        );

        return res.status(200).json({
            question,
            answer: result.answer,
            sources: result.sources,
            metrics: result.metrics
        });
    } catch (error) {
        if (error.message === "A valid question is required" || error.message === "Question is too long") {
            return clientError(res, 400, error.message);
        }

        return serverError(res, "RAG controller error:", error);
    }
};

module.exports = {
    askQuestion
};
