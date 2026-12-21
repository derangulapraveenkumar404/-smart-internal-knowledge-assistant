const mongoose = require("mongoose");
const Document = require("../models/Document");
const DocumentChunk = require("../models/DocumentChunk");
const { queryChroma } = require("./chromaService");
const { buildVisibilityFilter } = require("../utils/visibility");

const cosineSimilarity = (vectorA, vectorB) => {
    if (
        !Array.isArray(vectorA) ||
        !Array.isArray(vectorB) ||
        vectorA.length !== vectorB.length ||
        vectorA.length === 0
    ) {
        return 0;
    }

    let dotProduct = 0;
    let magnitudeA = 0;
    let magnitudeB = 0;

    for (let i = 0; i < vectorA.length; i++) {
        const a = Number(vectorA[i]);
        const b = Number(vectorB[i]);

        if (!Number.isFinite(a) || !Number.isFinite(b)) {
            return 0;
        }

        dotProduct += a * b;
        magnitudeA += a * a;
        magnitudeB += b * b;
    }

    if (magnitudeA === 0 || magnitudeB === 0) {
        return 0;
    }

    return dotProduct / (Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB));
};

const normalizeDocumentIds = (documentIdFilter) => {
    if (
        !documentIdFilter ||
        documentIdFilter === "All" ||
        documentIdFilter === "all" ||
        documentIdFilter === "null" ||
        documentIdFilter === "undefined"
    ) {
        return null;
    }

    const ids = Array.isArray(documentIdFilter) ? documentIdFilter : [documentIdFilter];

    if (ids.length === 0 || ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
        return [];
    }

    return ids.map((id) => new mongoose.Types.ObjectId(id));
};

const getRelevanceThreshold = (results, minSimilarity, relativeScoreRatio = 0.65) => {
    if (results.length === 0) {
        return minSimilarity;
    }

    const bestScore = results[0].score;
    return Math.max(minSimilarity, bestScore * relativeScoreRatio);
};

const dedupeAndRank = (results, safeTopK, safeMinSimilarity, { singleDocumentMode = false } = {}) => {
    const uniqueResults = [];
    const seenText = new Set();

    const sorted = [...results].sort((a, b) => b.score - a.score);

    for (const result of sorted) {
        const normalizedText = String(result.text || "")
            .trim()
            .replace(/\s+/g, " ")
            .toLowerCase();

        if (!normalizedText || seenText.has(normalizedText)) {
            continue;
        }

        seenText.add(normalizedText);
        uniqueResults.push(result);
    }

    const threshold = getRelevanceThreshold(uniqueResults, safeMinSimilarity);
    const relevantResults = uniqueResults.filter((result) => result.score >= threshold);

    const selected = [];
    const documentCounts = new Map();
    const maxChunksPerDocument = singleDocumentMode ? safeTopK : 3;

    for (const result of relevantResults) {
        if (selected.length >= safeTopK) {
            break;
        }

        const docId = result.documentId?.toString() || result.fileName;
        const count = documentCounts.get(docId) || 0;

        if (count >= maxChunksPerDocument) {
            continue;
        }

        selected.push(result);
        documentCounts.set(docId, count + 1);
    }

    return selected;
};

const MAX_OVERVIEW_DOCUMENTS = 5;
const MAX_OVERVIEW_SCAN_PER_DOCUMENT = 1200;

/**
 * Single source of truth for "which documents may this caller read".
 * Used by both similarity search and document-overview retrieval so the two
 * paths can never drift apart on permissions.
 */
const buildAuthorizedDocFilter = (userContext, { documentIds = null, collectionName = null } = {}) => {
    const userId = userContext?._id || userContext;
    const role = userContext?.role || "user";

    const filter = { status: "completed" };
    Object.assign(filter, buildVisibilityFilter({ userId, role }));

    const safeCollection = (typeof collectionName === "string" &&
        collectionName.trim() &&
        collectionName !== "All" &&
        collectionName !== "all")
        ? collectionName.trim()
        : null;

    if (safeCollection) {
        filter.collectionName = safeCollection;
    }

    const ids = normalizeDocumentIds(documentIds);

    if (ids) {
        filter._id = { $in: ids };
    }

    return { filter, ids, safeCollection, userId, role };
};

const countAuthorizedDocuments = async (userContext, options = {}) => {
    const { filter } = buildAuthorizedDocFilter(userContext, options);
    return Document.countDocuments(filter);
};

/**
 * Document-scope retrieval for overview questions ("summarize this document",
 * "which topics should I learn"). Samples chunks evenly across each authorized
 * document in scope so the answer sees the whole document instead of the few
 * passages that happen to share vocabulary with the question.
 *
 * Scores are still computed with the same cosine metric for display, but they
 * are not used as a filter here.
 */
const fetchOverviewChunks = async (
    queryEmbedding,
    userContext,
    { documentIds = null, collectionName = null, limit = 12 } = {}
) => {
    const safeLimit = Math.max(1, Math.min(Number.parseInt(limit, 10) || 12, 24));
    const { filter, ids } = buildAuthorizedDocFilter(userContext, { documentIds, collectionName });

    if (ids && ids.length === 0) {
        return [];
    }

    const documents = await Document.find(filter)
        .select("_id fileName pageCount")
        .sort({ createdAt: -1 })
        .limit(MAX_OVERVIEW_DOCUMENTS)
        .lean();

    if (documents.length === 0) {
        return [];
    }

    const perDocument = Math.max(1, Math.floor(safeLimit / documents.length));
    const collected = [];

    for (const doc of documents) {
        const chunks = await DocumentChunk.find({ documentId: doc._id })
            .select("chunkIndex pageNumber text embedding")
            .sort({ chunkIndex: 1 })
            .limit(MAX_OVERVIEW_SCAN_PER_DOCUMENT)
            .lean();

        if (chunks.length === 0) {
            continue;
        }

        const take = Math.min(perDocument, chunks.length);
        const positions = new Set();

        for (let i = 0; i < take; i++) {
            const position = take === 1
                ? 0
                : Math.round((i * (chunks.length - 1)) / (take - 1));
            positions.add(position);
        }

        const docResults = [];

        for (const position of [...positions].sort((a, b) => a - b)) {
            const chunk = chunks[position];

            if (!chunk || !String(chunk.text || "").trim()) {
                continue;
            }

            docResults.push({
                chunkId: chunk._id,
                documentId: chunk.documentId,
                fileName: doc.fileName || "Document",
                pageNumber: chunk.pageNumber || 1,
                chunkIndex: chunk.chunkIndex,
                text: chunk.text,
                score: cosineSimilarity(queryEmbedding, chunk.embedding),
                sourceEngine: "MongoDB",
                retrievalMode: "overview"
            });
        }

        docResults.sort((a, b) => (a.pageNumber - b.pageNumber) || (a.chunkIndex - b.chunkIndex));
        collected.push(...docResults);
    }

    console.log(`[VectorSearch] Overview retrieval sampled ${collected.length} chunks from ${documents.length} document(s)`);

    return collected.slice(0, safeLimit);
};

const searchSimilarChunks = async (
    queryEmbedding,
    userContext,
    topK = 6,
    minSimilarity = 0.30,
    collectionFilter = null,
    documentIdFilter = null
) => {
    const safeTopK = Math.max(1, Math.min(parseInt(topK, 10) || 6, 20));
    const safeMinSimilarity = Number.isFinite(Number(minSimilarity))
        ? Math.max(0, Math.min(Number(minSimilarity), 1))
        : 0.30;

    const documentIds = normalizeDocumentIds(documentIdFilter);

    if (documentIds && documentIds.length === 0) {
        return [];
    }

    const safeCollection = (typeof collectionFilter === "string" &&
        collectionFilter.trim() &&
        collectionFilter !== "All" &&
        collectionFilter !== "all")
        ? collectionFilter.trim()
        : null;

    const userId = userContext?._id || userContext;
    const role = userContext?.role || "user";

    // Authoritative permission & lifecycle check against MongoDB Document records.
    const { filter: docAuthFilter } = buildAuthorizedDocFilter(userContext, {
        documentIds: documentIdFilter,
        collectionName: safeCollection
    });

    const authorizedDocs = await Document.find(docAuthFilter).select("_id").lean();
    if (authorizedDocs.length === 0) {
        return [];
    }

    const allowedDocIds = authorizedDocs.map((doc) => doc._id);
    const allowedDocIdSet = new Set(allowedDocIds.map((id) => id.toString()));
    const singleDocumentMode = Boolean(documentIds && documentIds.length === 1);

    try {
        const chromaDocFilter = allowedDocIds.length <= 200 ? allowedDocIds : documentIds;
        const chromaResults = await queryChroma(
            queryEmbedding,
            userContext,
            safeTopK * 4,
            "knowledge_documents",
            chromaDocFilter,
            safeCollection
        );

        if (Array.isArray(chromaResults) && chromaResults.length > 0) {
            const validResults = chromaResults.filter((result) =>
                Number.isFinite(result.score) &&
                typeof result.text === "string" &&
                result.text.trim().length > 0 &&
                allowedDocIdSet.has(String(result.documentId || ""))
            );

            if (validResults.length > 0) {
                return dedupeAndRank(validResults, safeTopK, safeMinSimilarity, { singleDocumentMode });
            }
        }
        // An empty ChromaDB result means either "no match" or "this document was indexed
        // while ChromaDB was offline", so fall through to the MongoDB vector path.
    } catch (error) {
        console.warn("[VectorSearch] ChromaDB search failed. Using MongoDB:", error.message);
    }

    const mongoFilter = {
        embedding: { $exists: true, $ne: [] },
        documentId: { $in: allowedDocIds }
    };

    if (role !== "admin") {
        mongoFilter.$or = [
            { userId },
            { visibility: "internal" }
        ];
    }

    if (safeCollection) {
        mongoFilter.collectionName = safeCollection;
    }

    const MONGO_FALLBACK_LIMIT = Number.parseInt(process.env.MONGO_FALLBACK_CHUNK_LIMIT || "2500", 10);
    const candidateCap = Math.max(safeTopK * 6, 40);
    const topCandidates = [];
    let scannedCount = 0;

    const cursor = DocumentChunk.find(mongoFilter)
        .select("documentId chunkIndex text embedding fileName pageNumber")
        .limit(MONGO_FALLBACK_LIMIT)
        .lean()
        .cursor();

    for await (const chunk of cursor) {
        scannedCount += 1;
        const score = cosineSimilarity(queryEmbedding, chunk.embedding);

        if (!Number.isFinite(score) || score < safeMinSimilarity) {
            continue;
        }

        const entry = {
            chunkId: chunk._id,
            documentId: chunk.documentId,
            fileName: chunk.fileName || "Document",
            pageNumber: chunk.pageNumber || 1,
            chunkIndex: chunk.chunkIndex,
            text: chunk.text,
            score,
            sourceEngine: "MongoDB"
        };

        if (topCandidates.length < candidateCap) {
            topCandidates.push(entry);
            topCandidates.sort((a, b) => b.score - a.score);
        } else if (score > topCandidates[topCandidates.length - 1].score) {
            topCandidates[topCandidates.length - 1] = entry;
            topCandidates.sort((a, b) => b.score - a.score);
        }
    }

    console.log(`[VectorSearch] MongoDB candidate chunks: ${scannedCount}`);

    if (scannedCount >= MONGO_FALLBACK_LIMIT) {
        console.warn(`[VectorSearch] MongoDB fallback hit the ${MONGO_FALLBACK_LIMIT} chunk cap. Results may be incomplete.`);
    }

    const selected = dedupeAndRank(topCandidates, safeTopK, safeMinSimilarity, { singleDocumentMode });

    console.log(`[VectorSearch] Returning ${selected.length} MongoDB fallback chunks`);

    return selected;
};

module.exports = {
    cosineSimilarity,
    searchSimilarChunks,
    fetchOverviewChunks,
    countAuthorizedDocuments,
    buildAuthorizedDocFilter,
    getRelevanceThreshold,
    normalizeDocumentIds,
    dedupeAndRank
};
