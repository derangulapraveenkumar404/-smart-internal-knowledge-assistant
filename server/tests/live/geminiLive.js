/*
 * LIVE Gemini verification — no mocks. Requires a real GEMINI_API_KEY.
 *
 *   cd server && GEMINI_API_KEY=... node tests/live/geminiLive.js
 *
 * Verifies: embedding dimension + latency, batch embeddings, semantic ordering
 * (related text closer than unrelated text), grounded answer generation with
 * citation markers, and refusal when the context lacks the answer.
 *
 * Without a key it prints the exact blocker and exits 0.
 */
const assert = require("node:assert");
const {
    generateEmbedding,
    generateEmbeddings
} = require("../../services/embeddingService");
const generateAnswer = require("../../services/llmService");
const { cosineSimilarity } = require("../../services/vectorSearchService");

const results = [];
const check = async (name, fn) => {
    const started = Date.now();
    try {
        const detail = await fn();
        results.push({ name, ok: true, ms: Date.now() - started, detail });
        console.log(`PASS  ${name} (${Date.now() - started} ms)${detail ? ` — ${detail}` : ""}`);
    } catch (error) {
        results.push({ name, ok: false, ms: Date.now() - started, error: error.message });
        console.log(`FAIL  ${name}: ${error.message}`);
    }
};

(async () => {
    if (!process.env.GEMINI_API_KEY) {
        console.log("BLOCKED: GEMINI_API_KEY is not set.");
        console.log("Add it to server/.env (see README) and re-run: node tests/live/geminiLive.js");
        process.exit(0);
    }

    const model = process.env.GEMINI_LLM_MODEL || "gemini-3.5-flash-lite";
    const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-latest";

    await check("configured models exist in the Gemini catalogue", async () => {
        const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
            headers: { "x-goog-api-key": process.env.GEMINI_API_KEY }
        });
        assert.equal(response.status, 200, `model listing failed with HTTP ${response.status}`);
        const payload = await response.json();
        const available = (payload.models || []).map((entry) => String(entry.name).replace(/^models\//, ""));
        for (const candidate of [model, fallbackModel, "gemini-embedding-001"]) {
            assert.ok(available.includes(candidate), `model "${candidate}" is not available to this key`);
        }
        return `${available.length} models visible`;
    });

    await check("single embedding returns a non-empty vector", async () => {
        const vector = await generateEmbedding("Antenna tilt affects reference signal received power.");
        assert.ok(Array.isArray(vector) && vector.length > 0);
        assert.ok(vector.every((value) => Number.isFinite(value)));
        return `${vector.length} dimensions`;
    });

    await check("batch embeddings keep order and dimension", async () => {
        const vectors = await generateEmbeddings([
            "Coverage planning with antenna tilt.",
            "Annual leave policy for employees.",
            "Cosine similarity retrieval over chunk embeddings."
        ]);
        assert.equal(vectors.length, 3);
        const dims = new Set(vectors.map((v) => v.length));
        assert.equal(dims.size, 1, "embedding dimensions are inconsistent");
        return `${[...dims][0]} dimensions`;
    });

    await check("semantically related text scores higher than unrelated text", async () => {
        const query = "How does antenna tilt influence coverage prediction?";
        const related = "Antenna tilt changes the vertical radiation pattern and therefore the coverage footprint.";
        const unrelated = "Employees accrue twenty days of annual leave after probation.";

        const [q, r, u] = await generateEmbeddings([query, related, unrelated]);
        const relatedScore = cosineSimilarity(q, r);
        const unrelatedScore = cosineSimilarity(q, u);
        assert.ok(
            relatedScore > unrelatedScore,
            `related (${relatedScore.toFixed(3)}) should exceed unrelated (${unrelatedScore.toFixed(3)})`
        );
        return `related ${relatedScore.toFixed(3)} > unrelated ${unrelatedScore.toFixed(3)}`;
    });

    await check("grounded answer cites the supplied excerpt", async () => {
        const context = [
            "[1] coverage_study.pdf, page 3: The study applies gradient boosting to RSRP measurements and reports lower error than linear regression."
        ].join("\n");

        const answer = await generateAnswer("Which model does the study use and how does it perform?", context, "grounded");
        assert.ok(answer.text && answer.text.trim().length > 20, "answer too short");
        assert.match(answer.text, /gradient boosting|boosting/i, "answer ignored the provided excerpt");
        assert.match(answer.text, /\[1\]/, "answer did not include a citation marker");
        return `model ${answer.modelUsed}`;
    });

    await check("asks for evidence instead of inventing an answer", async () => {
        const context = "[1] hr_handbook.pdf, page 5: Employees receive 20 days of annual leave after probation.";
        const answer = await generateAnswer("What is the capital of France?", context, "grounded");
        assert.doesNotMatch(answer.text, /\bParis\b/i, "model answered from outside knowledge");
        assert.match(
            answer.text,
            /not (available|provided|mentioned|present|contain)|insufficient|no relevant|cannot|unable|do(es)? not/i,
            `expected a refusal, got: ${answer.text.slice(0, 160)}`
        );
        return "refused to answer outside the evidence";
    });

    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} live Gemini checks passed (model: ${model}).`);
    process.exit(failed.length === 0 ? 0 : 1);
})();
