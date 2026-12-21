const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const {
    cosineSimilarity,
    getRelevanceThreshold,
    dedupeAndRank,
    normalizeDocumentIds
} = require("../../services/vectorSearchService");
const { convertDistanceToScore } = require("../../services/chromaService");

describe("cosineSimilarity", () => {
    it("returns 1 for identical vectors", () => {
        assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
    });

    it("returns 0 for orthogonal vectors", () => {
        assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
    });

    it("returns 0 for mismatched lengths", () => {
        assert.equal(cosineSimilarity([1, 0], [1, 0, 0]), 0);
    });
});

describe("convertDistanceToScore", () => {
    it("maps cosine distance 0 to similarity 1", () => {
        assert.equal(convertDistanceToScore(0, "cosine"), 1);
    });

    it("maps cosine distance 1 to similarity 0", () => {
        assert.equal(convertDistanceToScore(1, "cosine"), 0);
    });

    it("clamps invalid distances", () => {
        assert.equal(convertDistanceToScore(Number.NaN, "cosine"), 0);
    });
});

describe("getRelevanceThreshold", () => {
    it("never drops below the configured minimum", () => {
        const threshold = getRelevanceThreshold([{ score: 0.4 }], 0.35);
        assert.ok(threshold >= 0.35);
    });
});

describe("dedupeAndRank", () => {
    it("deduplicates identical text and respects multi-doc cap", () => {
        const doc1 = new mongoose.Types.ObjectId();
        const doc2 = new mongoose.Types.ObjectId();
        const results = [
            { documentId: doc1, text: "Alpha fact", score: 0.9 },
            { documentId: doc1, text: "alpha   fact ", score: 0.88 },
            { documentId: doc1, text: "Beta fact", score: 0.85 },
            { documentId: doc1, text: "Gamma fact", score: 0.82 },
            { documentId: doc1, text: "Delta fact", score: 0.80 },
            { documentId: doc2, text: "Epsilon fact", score: 0.78 }
        ];

        const ranked = dedupeAndRank(results, 5, 0.3, { singleDocumentMode: false });
        assert.equal(ranked.length, 4);
        assert.equal(ranked.filter((r) => r.documentId === doc1).length, 3);
        assert.equal(ranked.filter((r) => r.documentId === doc2).length, 1);
    });

    it("allows full topK chunks when singleDocumentMode is enabled", () => {
        const doc1 = new mongoose.Types.ObjectId();
        const results = Array.from({ length: 6 }, (_, i) => ({
            documentId: doc1,
            text: `Chunk ${i}`,
            score: 0.9 - i * 0.02
        }));

        const ranked = dedupeAndRank(results, 6, 0.3, { singleDocumentMode: true });
        assert.equal(ranked.length, 6);
    });
});

describe("normalizeDocumentIds", () => {
    it("returns null for All/null and empty array for invalid IDs", () => {
        const validId = new mongoose.Types.ObjectId().toString();
        assert.equal(normalizeDocumentIds("All"), null);
        assert.equal(normalizeDocumentIds(null), null);
        assert.deepEqual(normalizeDocumentIds(["not-an-id"]), []);
        assert.equal(normalizeDocumentIds([validId]).length, 1);
    });
});
