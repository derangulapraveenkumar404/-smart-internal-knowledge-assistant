const generateEmbedding = require("./embeddingService");
const {
    searchSimilarChunks,
    fetchOverviewChunks,
    countAuthorizedDocuments
} = require("./vectorSearchService");
const buildContext = require("./contextService");
const generateAnswer = require("./llmService");
const { stripInvalidCitations, collectCitationIndexes } = require("../utils/citations");
const { detectQueryIntent } = require("./queryIntentService");

const INSUFFICIENT_EVIDENCE_ANSWER =
    "The retrieved documents do not contain sufficient information to answer this question. Try a more specific query, or select a different document or collection.";

const NO_DOCUMENTS_ANSWER =
    "No processed documents are available in this scope. Upload a PDF and wait for indexing to finish, or select a different document or collection.";

const isFollowUpQuery = (question) => {
    const trimmed = question.trim();
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    if (wordCount <= 3) {
        return true;
    }
    return /\b(it|its|this|that|these|those|they|them|their|above|previous|elaborate|continue|explain further|more details|what about)\b/i.test(trimmed);
};

const answerQuestion = async (question, userContext, options = {}) => {
    if (typeof question !== "string" || !question.trim()) {
        throw new Error("A valid question is required");
    }

    if (question.length > 4000) {
        throw new Error("Question is too long");
    }

    const requestedTopK = Number.parseInt(options.topK, 10);
    const topK = Number.isFinite(requestedTopK)
        ? Math.max(1, Math.min(requestedTopK, 20))
        : 6;

    const configuredThreshold = Number(process.env.RAG_MIN_SIMILARITY || 0.30);
    const requestedThreshold = options.minSimilarity !== undefined
        ? Number(options.minSimilarity)
        : configuredThreshold;

    const minSimilarity = Number.isFinite(requestedThreshold)
        ? Math.max(0, Math.min(requestedThreshold, 1))
        : 0.30;

    const mode = ["grounded", "synthesis", "brief"].includes(options.mode)
        ? options.mode
        : "grounded";

    const collectionName = typeof options.collectionName === "string" ? options.collectionName : null;
    const documentId = options.documentId || null;
    const history = Array.isArray(options.history)
        ? options.history.slice(-8).filter((item) => item && typeof item === "object")
        : [];

    const tStart = Date.now();

    let searchQuery = question.trim();

    if (history.length > 0 && isFollowUpQuery(searchQuery)) {
        const lastUser = [...history].reverse().find((item) => item.role === "user");
        const lastText = typeof lastUser?.text === "string"
            ? lastUser.text
            : (typeof lastUser?.content === "string" ? lastUser.content : "");

        if (lastText.trim()) {
            const previousQuestion = lastText.trim().slice(0, 200);
            searchQuery = `${previousQuestion} - ${searchQuery}`;
        }
    }

    const tEmbedStart = Date.now();
    const queryEmbedding = await generateEmbedding(searchQuery);
    const embeddingTimeMs = Date.now() - tEmbedStart;

    if (!Array.isArray(queryEmbedding) || queryEmbedding.length === 0) {
        throw new Error("Failed to generate a valid query embedding");
    }

    const tRetrievalStart = Date.now();
    const queryIntent = detectQueryIntent(question);
    const overviewChunkLimit = Number.parseInt(process.env.RAG_OVERVIEW_CHUNKS || "12", 10);
    const relaxedThreshold = Math.min(
        minSimilarity,
        Number.parseFloat(process.env.RAG_RELAXED_MIN_SIMILARITY || "0.20")
    );

    let results = [];
    let retrievalMode = "similarity";

    if (queryIntent === "overview") {
        results = await fetchOverviewChunks(queryEmbedding, userContext, {
            documentIds: documentId,
            collectionName,
            limit: Math.min(24, Math.max(topK, Number.isFinite(overviewChunkLimit) ? overviewChunkLimit : 12))
        });

        if (results.length > 0) {
            retrievalMode = "overview";
        }
    }

    if (results.length === 0) {
        results = await searchSimilarChunks(
            queryEmbedding,
            userContext,
            topK,
            minSimilarity,
            collectionName,
            documentId
        );
    }

    if (results.length === 0 && relaxedThreshold < minSimilarity) {
        const relaxed = await searchSimilarChunks(
            queryEmbedding,
            userContext,
            topK,
            relaxedThreshold,
            collectionName,
            documentId
        );

        if (relaxed.length > 0) {
            results = relaxed;
            retrievalMode = "relaxed";
        }
    }

    const retrievalTimeMs = Date.now() - tRetrievalStart;

    const tContextStart = Date.now();
    const overviewContextBudget = Number.parseInt(process.env.RAG_MAX_CONTEXT_CHARS_OVERVIEW || "48000", 10);
    const context = buildContext(results, {
        maxChars: retrievalMode === "overview" && Number.isFinite(overviewContextBudget)
            ? overviewContextBudget
            : undefined
    });
    const contextTimeMs = Date.now() - tContextStart;

    let answer;
    let modelUsed = null;
    let generationTimeMs = 0;

    if (!results.length || !context) {
        const documentsInScope = await countAuthorizedDocuments(userContext, {
            documentIds: documentId,
            collectionName
        });

        answer = documentsInScope > 0 ? INSUFFICIENT_EVIDENCE_ANSWER : NO_DOCUMENTS_ANSWER;
    } else {
        const tGenStart = Date.now();
        const generated = await generateAnswer(question, context, mode, history);
        generationTimeMs = Date.now() - tGenStart;
        answer = stripInvalidCitations(generated.text, results.length);
        modelUsed = generated.modelUsed;
    }

    const citedSources = collectCitationIndexes(answer, results.length);

    return {
        answer,
        sources: results,
        metrics: {
            embeddingTimeMs,
            retrievalTimeMs,
            contextTimeMs,
            generationTimeMs,
            totalTimeMs: Date.now() - tStart,
            chunksRetrieved: results.length,
            citedSources,
            topScore: results.length > 0
                ? Math.max(...results.map((result) => Number(result.score) || 0))
                : 0,
            modelUsed,
            mode,
            queryIntent,
            retrievalMode,
            contextChars: context.length,
            searchThreshold: minSimilarity
        }
    };
};

module.exports = answerQuestion;
module.exports.INSUFFICIENT_EVIDENCE_ANSWER = INSUFFICIENT_EVIDENCE_ANSWER;
module.exports.NO_DOCUMENTS_ANSWER = NO_DOCUMENTS_ANSWER;
module.exports.isFollowUpQuery = isFollowUpQuery;
