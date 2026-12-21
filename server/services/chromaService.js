const { ChromaClient } = require("chromadb");

let client = null;
let chromaHealthy = false;
let lastHealthCheck = 0;

const DISTANCE_METRIC = "cosine";

const getChromaClient = () => {
    if (!client) {
        const host = process.env.CHROMA_HOST || "localhost";
        const port = parseInt(process.env.CHROMA_PORT || "8000", 10);
        const ssl = process.env.CHROMA_SSL === "true";
        client = new ChromaClient({ host, port, ssl });
    }

    return client;
};

const isChromaAvailable = async () => {
    const now = Date.now();

    if (now - lastHealthCheck < 10000) {
        return chromaHealthy;
    }

    try {
        await getChromaClient().heartbeat();
        chromaHealthy = true;
    } catch (error) {
        chromaHealthy = false;
    }

    lastHealthCheck = now;
    return chromaHealthy;
};

const getCollection = async (name = "knowledge_documents") => {
    const chroma = getChromaClient();

    return chroma.getOrCreateCollection({
        name,
        embeddingFunction: null,
        metadata: {
            "hnsw:space": DISTANCE_METRIC
        }
    });
};

const upsertChunksToChroma = async (chunks, collectionName = "knowledge_documents") => {
    try {
        if (!Array.isArray(chunks) || chunks.length === 0) {
            return true;
        }

        if (!(await isChromaAvailable())) {
            console.log("[VectorStore] ChromaDB offline. MongoDB remains the active vector store.");
            return false;
        }

        const collection = await getCollection(collectionName);
        const UPSERT_BATCH_SIZE = 100;

        for (let i = 0; i < chunks.length; i += UPSERT_BATCH_SIZE) {
            const batch = chunks.slice(i, i + UPSERT_BATCH_SIZE);

            const ids = batch.map((chunk) =>
                chunk._id ? chunk._id.toString() : `${chunk.documentId}_${chunk.chunkIndex}`
            );

            const embeddings = batch.map((chunk) => chunk.embedding);
            const documents = batch.map((chunk) => chunk.text);

            const metadatas = batch.map((chunk) => ({
                documentId: chunk.documentId ? chunk.documentId.toString() : "",
                userId: chunk.userId ? chunk.userId.toString() : "",
                fileName: chunk.fileName || "",
                pageNumber: Number(chunk.pageNumber || 1),
                chunkIndex: Number(chunk.chunkIndex || 0),
                visibility: chunk.visibility || "private",
                collectionName: chunk.collectionName || "General"
            }));

            await collection.upsert({
                ids,
                embeddings,
                documents,
                metadatas
            });
        }

        console.log(`[VectorStore] Upserted ${chunks.length} chunks into ChromaDB.`);
        return true;
    } catch (error) {
        console.warn("[VectorStore] ChromaDB upsert warning:", error.message);
        return false;
    }
};

const convertDistanceToScore = (distance, metric = DISTANCE_METRIC) => {
    if (!Number.isFinite(distance)) {
        return 0;
    }

    let score;

    if (metric === "cosine") {
        // Chroma cosine space stores 1 - cosine_similarity.
        score = 1 - distance;
    } else if (metric === "ip") {
        score = distance;
    } else {
        score = 1 / (1 + Math.max(0, distance));
    }

    return Math.max(0, Math.min(1, score));
};

const queryChroma = async (
    queryEmbedding,
    userContext,
    topK = 6,
    collectionName = "knowledge_documents",
    documentIdFilter = null,
    collectionFilter = null
) => {
    try {
        if (!(await isChromaAvailable())) {
            return null;
        }

        const collection = await getCollection(collectionName);

        const userId = userContext?._id
            ? userContext._id.toString()
            : userContext
                ? userContext.toString()
                : "";

        const role = userContext?.role || "user";
        const conditions = [];

        if (role !== "admin") {
            conditions.push({
                $or: [
                    { userId: { $eq: userId } },
                    { visibility: { $eq: "internal" } }
                ]
            });
        }

        if (documentIdFilter && documentIdFilter !== "All" && documentIdFilter !== "all") {
            const ids = Array.isArray(documentIdFilter)
                ? documentIdFilter.map((id) => id.toString())
                : [documentIdFilter.toString()];

            if (ids.length === 0) {
                return [];
            }

            conditions.push(
                ids.length === 1
                    ? { documentId: { $eq: ids[0] } }
                    : { documentId: { $in: ids } }
            );
        }

        if (typeof collectionFilter === "string" && collectionFilter.trim() && collectionFilter !== "All" && collectionFilter !== "all") {
            conditions.push({
                collectionName: { $eq: collectionFilter.trim() }
            });
        }

        let whereClause;
        if (conditions.length === 1) {
            whereClause = conditions[0];
        } else if (conditions.length > 1) {
            whereClause = { $and: conditions };
        }

        const queryParams = {
            queryEmbeddings: [queryEmbedding],
            nResults: Math.max(1, Math.min(Number(topK) || 6, 80)),
            include: ["metadatas", "documents", "distances"]
        };

        if (whereClause) {
            queryParams.where = whereClause;
        }

        const response = await collection.query(queryParams);

        if (!response?.ids?.[0] || response.ids[0].length === 0) {
            return [];
        }

        const metric = collection.configuration?.hnsw?.space || collection.metadata?.["hnsw:space"] || DISTANCE_METRIC;
        const results = [];

        for (let i = 0; i < response.ids[0].length; i++) {
            const metadata = response.metadatas?.[0]?.[i] || {};
            const distance = response.distances?.[0]?.[i];
            const score = convertDistanceToScore(distance, metric);

            results.push({
                chunkId: response.ids[0][i],
                documentId: metadata.documentId,
                fileName: metadata.fileName || "Document",
                pageNumber: metadata.pageNumber || 1,
                chunkIndex: metadata.chunkIndex || 0,
                text: response.documents?.[0]?.[i] || "",
                score,
                sourceEngine: "ChromaDB"
            });
        }

        return results;
    } catch (error) {
        console.warn("[VectorStore] ChromaDB query error:", error.message);
        return null;
    }
};

const deleteDocumentFromChroma = async (documentId, collectionName = "knowledge_documents") => {
    try {
        if (!(await isChromaAvailable())) {
            return false;
        }

        const collection = await getCollection(collectionName);

        await collection.delete({
            where: {
                documentId: { $eq: documentId.toString() }
            }
        });

        return true;
    } catch (error) {
        console.warn("[VectorStore] ChromaDB delete warning:", error.message);
        return false;
    }
};

const updateDocumentMetadataInChroma = async (
    documentId,
    metadataUpdates,
    collectionName = "knowledge_documents"
) => {
    try {
        if (!(await isChromaAvailable())) {
            return false;
        }

        const collection = await getCollection(collectionName);
        const existing = await collection.get({
            where: {
                documentId: { $eq: documentId.toString() }
            },
            include: ["metadatas"]
        });

        if (!existing?.ids?.length) {
            return false;
        }

        const metadatas = existing.metadatas.map((meta) => ({
            ...meta,
            ...metadataUpdates
        }));

        await collection.update({
            ids: existing.ids,
            metadatas
        });

        return true;
    } catch (error) {
        console.warn("[VectorStore] ChromaDB metadata update warning:", error.message);
        return false;
    }
};

module.exports = {
    isChromaAvailable,
    upsertChunksToChroma,
    queryChroma,
    deleteDocumentFromChroma,
    updateDocumentMetadataInChroma,
    convertDistanceToScore,
    DISTANCE_METRIC
};
