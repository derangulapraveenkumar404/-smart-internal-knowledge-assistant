const { GoogleGenAI } = require("@google/genai");

let cachedClient = null;
let cachedApiKey = null;

const getAiClient = () => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is missing");
    }

    if (!cachedClient || cachedApiKey !== apiKey) {
        cachedClient = new GoogleGenAI({ apiKey });
        cachedApiKey = apiKey;
    }

    return cachedClient;
};

const MAX_EMBED_CHARS = 8000;
const BATCH_SIZE = 16;
const EMBED_TIMEOUT_MS = Number.parseInt(process.env.GEMINI_EMBED_TIMEOUT_MS || "30000", 10);
const QUERY_CACHE_MAX = 100;
const QUERY_CACHE_TTL_MS = 10 * 60 * 1000;
const queryEmbeddingCache = new Map();

const truncate = (text) => String(text || "").slice(0, MAX_EMBED_CHARS);

const withTimeout = (promise, ms) => {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`Embedding request timed out after ${ms}ms`)), ms);
        })
    ]).finally(() => clearTimeout(timer));
};

const isTransientError = (error) => {
    const msg = String(error?.message || "");
    const status = error?.status || error?.statusCode;
    return status === 429 || status === 503 || /\b(429|503|rate limit|timeout|ECONNRESET|ETIMEDOUT)\b/i.test(msg);
};

const withRetry = async (fn, retries = 2) => {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            return await fn();
        } catch (error) {
            lastError = error;
            if (attempt < retries && isTransientError(error)) {
                await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
                continue;
            }
            throw error;
        }
    }
    throw lastError;
};

const getCachedEmbedding = (key) => {
    const entry = queryEmbeddingCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > QUERY_CACHE_TTL_MS) {
        queryEmbeddingCache.delete(key);
        return null;
    }
    return entry.values;
};

const setCachedEmbedding = (key, values) => {
    if (queryEmbeddingCache.size >= QUERY_CACHE_MAX) {
        const oldestKey = queryEmbeddingCache.keys().next().value;
        if (oldestKey !== undefined) {
            queryEmbeddingCache.delete(oldestKey);
        }
    }
    queryEmbeddingCache.set(key, { values, timestamp: Date.now() });
};

const generateEmbedding = async (text) => {
    try {
        const normalized = truncate(text);
        const cacheKey = normalized.trim();
        const cached = cacheKey ? getCachedEmbedding(cacheKey) : null;
        if (cached) {
            return cached;
        }

        const ai = getAiClient();
        const response = await withRetry(() =>
            withTimeout(
                ai.models.embedContent({
                    model: "gemini-embedding-001",
                    contents: normalized
                }),
                EMBED_TIMEOUT_MS
            )
        );

        const values = response.embeddings?.[0]?.values;
        if (!Array.isArray(values) || values.length === 0) {
            throw new Error("Empty embedding");
        }

        if (cacheKey) {
            setCachedEmbedding(cacheKey, values);
        }

        return values;
    } catch (error) {
        console.error("Embedding generation error:", error.message);
        throw new Error("Failed to generate embedding");
    }
};

const generateEmbeddings = async (texts) => {
    if (!Array.isArray(texts) || texts.length === 0) {
        return [];
    }

    const ai = getAiClient();
    const results = [];

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
        const slice = texts.slice(i, i + BATCH_SIZE).map(truncate);

        try {
            const response = await withRetry(() =>
                withTimeout(
                    ai.models.embedContent({
                        model: "gemini-embedding-001",
                        contents: slice
                    }),
                    EMBED_TIMEOUT_MS
                )
            );

            const embeddings = (response.embeddings || []).map((item) => item.values);

            if (embeddings.length !== slice.length || embeddings.some((item) => !Array.isArray(item))) {
                throw new Error("Batch embedding size mismatch");
            }

            results.push(...embeddings);
        } catch (error) {
            console.warn("Batch embedding failed, falling back to sequential:", error.message);
            for (const text of slice) {
                results.push(await generateEmbedding(text));
            }
        }
    }

    return results;
};

module.exports = generateEmbedding;
module.exports.generateEmbedding = generateEmbedding;
module.exports.generateEmbeddings = generateEmbeddings;
