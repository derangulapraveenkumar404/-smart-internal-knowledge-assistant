/*
 * LIVE verification against a real ChromaDB server (no mocks).
 * Requires: CHROMA_HOST/CHROMA_PORT pointing at a running `chroma run`.
 *
 *   chroma run --path /tmp/chroma-data --port 8000
 *   node tests/live/chromaLive.js
 *
 * Exits non-zero if any check fails. Exits 0 with a BLOCKED line when no server is reachable.
 */
const assert = require("node:assert");
const chroma = require("../../services/chromaService");

const COLLECTION = `documind_live_${Date.now()}`;
const results = [];

const check = async (name, fn) => {
    try {
        await fn();
        results.push({ name, ok: true });
        console.log(`PASS  ${name}`);
    } catch (error) {
        results.push({ name, ok: false, error: error.message });
        console.log(`FAIL  ${name}: ${error.message}`);
    }
};

const chunk = (id, { userId, visibility, text, embedding, documentId, collectionName = "General", pageNumber = 1 }) => ({
    _id: id,
    documentId,
    userId,
    fileName: `${documentId}.pdf`,
    pageNumber,
    chunkIndex: 0,
    text,
    embedding,
    visibility,
    collectionName
});

(async () => {
    const available = await chroma.isChromaAvailable();
    if (!available) {
        console.log(`BLOCKED: no ChromaDB server reachable at ${process.env.CHROMA_HOST || "localhost"}:${process.env.CHROMA_PORT || "8000"}.`);
        process.exit(0);
    }
    console.log(`ChromaDB reachable. Collection: ${COLLECTION}\n`);

    const owner = { _id: "user-owner", role: "user" };
    const colleague = { _id: "user-colleague", role: "user" };

    const chunks = [
        chunk("c-a", { userId: "user-owner", visibility: "private", text: "Private owner note about antennas.", embedding: [1, 0, 0, 0], documentId: "doc-a" }),
        chunk("c-b", { userId: "user-colleague", visibility: "internal", text: "Internal handbook about onboarding.", embedding: [0.9, 0.1, 0, 0], documentId: "doc-b" }),
        chunk("c-c", { userId: "user-owner", visibility: "private", text: "HR policy on annual leave.", embedding: [0, 1, 0, 0], documentId: "doc-c", collectionName: "HR", pageNumber: 4 }),
        chunk("c-d", { userId: "user-colleague", visibility: "private", text: "Colleague private draft.", embedding: [0, 0, 1, 0], documentId: "doc-d" })
    ];

    await check("upsert chunks into ChromaDB", async () => {
        const ok = await chroma.upsertChunksToChroma(chunks, COLLECTION);
        assert.equal(ok, true, "upsert returned false");
    });

    await check("owner sees own private + internal, never another user's private", async () => {
        const hits = await chroma.queryChroma([1, 0, 0, 0], owner, 10, COLLECTION);
        assert.deepEqual(hits.map((h) => h.chunkId).sort(), ["c-a", "c-b", "c-c"]);
    });

    await check("colleague sees own private chunks plus internal chunks", async () => {
        const hits = await chroma.queryChroma([1, 0, 0, 0], colleague, 10, COLLECTION);
        // c-b and c-d both belong to the colleague; c-a/c-c are the other user's private chunks.
        assert.deepEqual(hits.map((h) => h.chunkId).sort(), ["c-b", "c-d"]);
    });

    await check("cosine score equals 1 - distance and results are sorted", async () => {
        const hits = await chroma.queryChroma([1, 0, 0, 0], owner, 10, COLLECTION);
        assert.ok(hits.length >= 2);
        for (let i = 1; i < hits.length; i++) {
            assert.ok(hits[i - 1].score >= hits[i].score, "results not sorted by score");
        }
        assert.ok(Math.abs(hits[0].score - 1) < 1e-5, `expected score 1, got ${hits[0].score}`);
    });

    await check("documentId filter restricts results", async () => {
        const hits = await chroma.queryChroma([1, 0, 0, 0], owner, 10, COLLECTION, ["doc-a"]);
        assert.deepEqual(hits.map((h) => h.chunkId), ["c-a"]);
    });

    await check("collection filter restricts results and keeps page numbers", async () => {
        const hits = await chroma.queryChroma([1, 0, 0, 0], owner, 10, COLLECTION, null, "HR");
        assert.deepEqual(hits.map((h) => h.chunkId), ["c-c"]);
        assert.equal(hits[0].pageNumber, 4);
    });

    await check("metadata update (internal -> private) hides the chunk from non-owners", async () => {
        const ok = await chroma.updateDocumentMetadataInChroma("doc-b", { visibility: "private" }, COLLECTION);
        assert.equal(ok, true);

        const ownerView = await chroma.queryChroma([1, 0, 0, 0], owner, 10, COLLECTION);
        assert.ok(!ownerView.some((h) => h.chunkId === "c-b"), "internal chunk still visible to a non-owner after update");

        const colleagueView = await chroma.queryChroma([1, 0, 0, 0], colleague, 10, COLLECTION);
        assert.ok(colleagueView.some((h) => h.chunkId === "c-b"), "owner lost access to their own chunk");
    });

    await check("document deletion removes its vectors", async () => {
        const ok = await chroma.deleteDocumentFromChroma("doc-a", COLLECTION);
        assert.equal(ok, true);
        const hits = await chroma.queryChroma([1, 0, 0, 0], owner, 10, COLLECTION);
        assert.ok(!hits.some((h) => h.chunkId === "c-a"), "chunk survived deletion");
    });

    await check("admin bypasses visibility filtering", async () => {
        const hits = await chroma.queryChroma([1, 0, 0, 0], { _id: "admin-1", role: "admin" }, 10, COLLECTION);
        assert.ok(hits.some((h) => h.chunkId === "c-d"), "admin should see private chunks");
    });

    try {
        const { ChromaClient } = require("chromadb");
        const client = new ChromaClient({
            host: process.env.CHROMA_HOST || "localhost",
            port: parseInt(process.env.CHROMA_PORT || "8000", 10),
            ssl: process.env.CHROMA_SSL === "true"
        });
        await client.deleteCollection({ name: COLLECTION });
    } catch (error) {
        console.log(`(cleanup warning: ${error.message})`);
    }

    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} live ChromaDB checks passed.`);
    process.exit(failed.length === 0 ? 0 : 1);
})();
