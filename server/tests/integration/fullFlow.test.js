const { test, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { PDFDocument, StandardFonts } = require("pdf-lib");

const DOC_TEXT = [
    "DocuMind ingestion pipeline. The assistant chunks uploaded PDF documents into overlapping windows.",
    "Coverage planning notes mention antenna tilt and reference signal received power in the appendix.",
    "Embeddings are generated for every chunk and stored for cosine similarity retrieval."
].join(" ");

// Deterministic offline embedding: hashed bag-of-words, L2-normalised so cosine behaves sensibly.
const VECTOR_DIM = 128;

const embedOne = (text) => {
    const vector = new Array(VECTOR_DIM).fill(0);
    const tokens = String(text).toLowerCase().match(/[a-z0-9]+/g) || [];
    for (const token of tokens) {
        let hash = 0;
        for (let i = 0; i < token.length; i++) {
            hash = (hash * 31 + token.charCodeAt(i)) % 1000003;
        }
        vector[hash % VECTOR_DIM] += 1;
    }
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
    return vector.map((value) => value / norm);
};

const embeddingServicePath = require.resolve("../../services/embeddingService");
const llmServicePath = require.resolve("../../services/llmService");

const stubEmbeddingService = async (text) => embedOne(text);
stubEmbeddingService.generateEmbedding = async (text) => embedOne(text);
stubEmbeddingService.generateEmbeddings = async (texts) => texts.map(embedOne);

const stubLlmService = async (question, context, mode) => ({
    text: `Grounded answer to "${question.slice(0, 40)}" using the retrieved chunk [1] (mode: ${mode}).`,
    modelUsed: "stub-model"
});
stubLlmService.SYSTEM_INSTRUCTION = "stub";

require.cache[embeddingServicePath] = { id: embeddingServicePath, filename: embeddingServicePath, loaded: true, exports: stubEmbeddingService };
require.cache[llmServicePath] = { id: llmServicePath, filename: llmServicePath, loaded: true, exports: stubLlmService };

let mongo;
let server;
let baseUrl;
let mongoose;
let Document;
let DocumentChunk;

const api = async (route, { method = "GET", token, body, form } = {}) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    const response = await fetch(`${baseUrl}${route}`, {
        method,
        headers,
        body: form || (body !== undefined ? JSON.stringify(body) : undefined)
    });

    const payload = await response.json().catch(() => ({}));
    return { status: response.status, payload };
};

let pdfCounter = 0;

const makePdfBuffer = async (marker = `upload-${Date.now()}-${++pdfCounter}`) => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([595, 842]);
    page.drawText(DOC_TEXT.slice(0, 220), { x: 40, y: 760, size: 11, font, maxWidth: 515, lineHeight: 14 });
    page.drawText(DOC_TEXT.slice(220), { x: 40, y: 640, size: 11, font, maxWidth: 515, lineHeight: 14 });
    // Unique marker keeps every generated file byte-distinct so duplicate detection
    // does not reject unrelated fixtures.
    page.drawText(marker, { x: 40, y: 40, size: 8, font });
    return Buffer.from(await pdf.save());
};

const makeMultiPagePdfBuffer = async (pageCount = 3, marker = `multi-${Date.now()}-${++pdfCounter}`) => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
        const page = pdf.addPage([595, 842]);
        const paragraph = Array.from({ length: 40 })
            .map((_, i) => `Page ${pageIndex + 1} sentence ${i + 1}: the retrieval pipeline stores chunked text and vectors.`)
            .join(" ");
        page.drawText(paragraph.slice(0, 1500), { x: 40, y: 760, size: 8, font, maxWidth: 515, lineHeight: 10 });
        page.drawText(paragraph.slice(1500, 3000), { x: 40, y: 500, size: 8, font, maxWidth: 515, lineHeight: 10 });
    }
    return Buffer.from(await pdf.save());
};

const uploadPdf = async (token, { visibility = "private", collectionName = "General", buffer, name = "sample.pdf" } = {}) => {
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: "application/pdf" }), name);
    form.append("visibility", visibility);
    form.append("collectionName", collectionName);
    return api("/api/documents/upload", { method: "POST", token, form });
};

const registerUser = async (name, email) => {
    const { status, payload } = await api("/api/auth/register", {
        method: "POST",
        body: { name, email, password: "strong-password-1" }
    });
    assert.ok(payload.token, `registration failed (HTTP ${status}): ${payload.message}`);
    return payload.token;
};

before(async () => {
    mongo = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongo.getUri();
    process.env.JWT_SECRET = "integration-test-secret-value-1234567890";
    process.env.NODE_ENV = "test";
    process.env.RAG_MIN_SIMILARITY = "0.05";
    // The suite registers and uploads far more often than a human would; keep the
    // production defaults but raise the ceilings for this process only.
    process.env.AUTH_RATE_LIMIT_MAX = "1000";
    process.env.UPLOAD_RATE_LIMIT_MAX = "1000";
    process.env.MONGO_CONNECT_TIMEOUT_MS = "5000";

    const app = require("../../server");
    mongoose = require("mongoose");
    await mongoose.connect(process.env.MONGO_URI);
    Document = require("../../models/Document");
    DocumentChunk = require("../../models/DocumentChunk");

    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose) await mongoose.disconnect();
    if (mongo) await mongo.stop();
});

test("health endpoint reports a connected database", async () => {
    const { status, payload } = await api("/api/test");
    assert.equal(status, 200);
    assert.equal(payload.success, true);
    assert.equal(payload.database, "connected");
});

test("register, login and profile round-trip", async () => {
    const register = await api("/api/auth/register", {
        method: "POST",
        body: { name: "Ada Lovelace", email: "ada@example.com", password: "strong-password-1" }
    });
    assert.equal(register.status, 201);
    assert.ok(register.payload.token);

    const login = await api("/api/auth/login", {
        method: "POST",
        body: { email: "ada@example.com", password: "strong-password-1" }
    });
    assert.equal(login.status, 200);
    assert.ok(login.payload.token);

    const badLogin = await api("/api/auth/login", {
        method: "POST",
        body: { email: "ada@example.com", password: "wrong-password" }
    });
    assert.equal(badLogin.status, 401);

    const profile = await api("/api/auth/profile", { token: login.payload.token });
    assert.equal(profile.status, 200);
    assert.equal(profile.payload.user.email, "ada@example.com");
});

test("protected routes reject anonymous callers", async () => {
    const { status } = await api("/api/documents/my-documents");
    assert.equal(status, 401);
});

test("PDF upload extracts text, chunks and embeds it", async () => {
    const token = await registerUser("Owner", "owner@example.com");
    const { status, payload } = await uploadPdf(token, { buffer: await makePdfBuffer() });

    assert.equal(status, 201, JSON.stringify(payload));
    assert.ok(payload.totalChunks >= 1);
    assert.equal(payload.document.status, "completed");
    assert.equal(payload.document.visibility, "private");
    assert.equal(payload.document.filePath, undefined, "filePath must not leak to clients");

    const storedChunks = await DocumentChunk.find({ documentId: payload.document._id });
    assert.ok(storedChunks.length >= 1);
    assert.equal(storedChunks[0].embedding.length, VECTOR_DIM);
    assert.ok(storedChunks[0].text.includes("DocuMind"));

    const chunks = await api(`/api/documents/${payload.document._id}/chunks`, { token });
    assert.equal(chunks.status, 200);
    assert.equal(chunks.payload.chunks[0].embedding, undefined, "embeddings must not be returned");
});

test("non-PDF content is rejected and the temp file is removed", async () => {
    const token = await registerUser("Reject", "reject@example.com");
    const uploadsDir = path.resolve(__dirname, "../../uploads");
    const before = fs.readdirSync(uploadsDir).length;

    const { status, payload } = await uploadPdf(token, {
        buffer: Buffer.from("this is not a pdf at all"),
        name: "fake.pdf"
    });

    assert.equal(status, 400);
    assert.match(payload.message, /not a valid PDF/i);
    assert.equal(fs.readdirSync(uploadsDir).length, before, "rejected upload must not stay on disk");
});

test("question answering retrieves chunks and returns citations", async () => {
    const token = await registerUser("Asker", "asker@example.com");
    const uploaded = await uploadPdf(token, { buffer: await makePdfBuffer(), name: "asker.pdf" });
    assert.equal(uploaded.status, 201);

    const answer = await api("/api/rag/ask", {
        method: "POST",
        token,
        body: {
            question: "How are chunks and embeddings created during ingestion?",
            documentId: uploaded.payload.document._id,
            topK: 3
        }
    });

    assert.equal(answer.status, 200, JSON.stringify(answer.payload));
    assert.ok(answer.payload.answer.length > 0);
    assert.ok(answer.payload.sources.length >= 1);
    // The vector engine depends on whether a ChromaDB server is reachable in this environment.
    assert.equal(answer.payload.sources[0].sourceEngine, await expectedEngine());
    assert.equal(typeof answer.payload.metrics.totalTimeMs, "number");
    assert.equal(answer.payload.metrics.modelUsed, "stub-model");
});

test("internal documents are visible to other users, private ones are not", async () => {
    const owner = await registerUser("Alpha", "alpha@example.com");
    const other = await registerUser("Beta", "beta@example.com");

    const shared = await uploadPdf(owner, { buffer: await makePdfBuffer(), visibility: "internal", name: "shared.pdf" });
    const secret = await uploadPdf(owner, { buffer: await makePdfBuffer(), visibility: "private", name: "secret.pdf" });
    assert.equal(shared.status, 201);
    assert.equal(secret.status, 201);

    const listed = await api("/api/documents/my-documents", { token: other });
    const ids = listed.payload.documents.map((doc) => doc._id);
    assert.ok(ids.includes(shared.payload.document._id), "internal doc should be listed");
    assert.ok(!ids.includes(secret.payload.document._id), "private doc must not be listed");

    assert.equal((await api(`/api/documents/${shared.payload.document._id}/chunks`, { token: other })).status, 200);
    assert.equal((await api(`/api/documents/${secret.payload.document._id}/chunks`, { token: other })).status, 403);
    assert.equal((await api(`/api/documents/${shared.payload.document._id}`, { method: "DELETE", token: other })).status, 403);
    assert.equal((await api(`/api/documents/${shared.payload.document._id}`, {
        method: "PATCH",
        token: other,
        body: { visibility: "private" }
    })).status, 403);
});

test("owner can update metadata, and retrieval honours the collection filter", async () => {
    const token = await registerUser("Gamma", "gamma@example.com");

    const upload = await uploadPdf(token, { buffer: await makePdfBuffer(), collectionName: "Radio" });
    assert.equal(upload.status, 201);
    const docId = upload.payload.document._id;

    const patch = await api(`/api/documents/${docId}`, {
        method: "PATCH",
        token,
        body: { collectionName: "Planning", visibility: "internal" }
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.payload.document.collectionName, "Planning");

    const chunks = await DocumentChunk.find({ documentId: docId });
    assert.ok(chunks.length > 0);
    assert.ok(chunks.every((chunk) => chunk.collectionName === "Planning" && chunk.visibility === "internal"));

    const inScope = await api("/api/rag/ask", {
        method: "POST",
        token,
        body: { question: "What does the ingestion pipeline do?", collectionName: "Planning" }
    });
    assert.equal(inScope.status, 200);
    assert.ok(inScope.payload.sources.length >= 1);

    const outOfScope = await api("/api/rag/ask", {
        method: "POST",
        token,
        body: { question: "What does the ingestion pipeline do?", collectionName: "DoesNotExist" }
    });
    assert.equal(outOfScope.status, 200);
    assert.equal(outOfScope.payload.sources.length, 0);
});

test("deleting a document removes chunks, file and record", async () => {
    const token = await registerUser("Delta", "delta@example.com");
    const upload = await uploadPdf(token, { buffer: await makePdfBuffer(), name: "delete-me.pdf" });
    const docId = upload.payload.document._id;

    const stored = await Document.findById(docId);
    const filePath = stored.filePath;
    assert.ok(fs.existsSync(filePath));

    const deleted = await api(`/api/documents/${docId}`, { method: "DELETE", token });
    assert.equal(deleted.status, 200);
    assert.equal(await Document.findById(docId), null);
    assert.equal(await DocumentChunk.countDocuments({ documentId: docId }), 0);
    assert.equal(fs.existsSync(filePath), false, "uploaded file should be removed from disk");
});

test("validation rejects malformed identifiers and payloads", async () => {
    const token = await registerUser("Epsilon", "epsilon@example.com");

    assert.equal((await api("/api/documents/not-an-id/chunks", { token })).status, 400);
    assert.equal((await api("/api/documents/not-an-id", { method: "DELETE", token })).status, 400);

    const badAsk = await api("/api/rag/ask", {
        method: "POST",
        token,
        body: { question: "hello", documentIds: ["nope"] }
    });
    assert.equal(badAsk.status, 400);

    const emptyQuestion = await api("/api/rag/ask", { method: "POST", token, body: { question: "   " } });
    assert.equal(emptyQuestion.status, 400);

    const tooShortPassword = await api("/api/auth/register", {
        method: "POST",
        body: { name: "Zed", email: "zed@example.com", password: "short" }
    });
    assert.equal(tooShortPassword.status, 400);
});

test("documents above MAX_CHUNKS_PER_DOCUMENT are rejected without leaving artifacts", async () => {
    const token = await registerUser("Zeta", "zeta@example.com");
    const uploadsDir = path.resolve(__dirname, "../../uploads");
    const before = fs.readdirSync(uploadsDir).length;

    process.env.MAX_CHUNKS_PER_DOCUMENT = "1";

    try {
        const { status, payload } = await uploadPdf(token, { buffer: await makeMultiPagePdfBuffer(3), name: "too-big.pdf" });
        assert.equal(status, 400, JSON.stringify(payload));
        assert.match(payload.message, /exceeds the indexing limit/i);
        assert.equal(fs.readdirSync(uploadsDir).length, before, "rejected document must not leave files behind");
        assert.equal(await Document.countDocuments({ status: "failed" }), 1);
    } finally {
        delete process.env.MAX_CHUNKS_PER_DOCUMENT;
    }
});

test("CORS allows local dev origins and rejects unknown ones", async () => {
    const allowed = await fetch(`${baseUrl}/api/test`, {
        headers: { Origin: "http://localhost:5173" }
    });
    assert.equal(allowed.status, 200);

    const blocked = await fetch(`${baseUrl}/api/test`, {
        headers: { Origin: "https://evil.example.com" }
    });
    assert.equal(blocked.status, 403);
    const payload = await blocked.json();
    assert.match(payload.message, /Origin not allowed/i);
});

test("security headers are present on responses", async () => {
    const response = await fetch(`${baseUrl}/api/test`);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
});

test("unknown API routes return JSON 404", async () => {
    const { status, payload } = await api("/api/does-not-exist");
    assert.equal(status, 404);
    assert.match(payload.message, /not found/i);
});

// ---------------------------------------------------------------------------
// Live ChromaDB path. Skipped automatically when no Chroma server is reachable.
// ---------------------------------------------------------------------------
const chromaService = require("../../services/chromaService");
const { ChromaClient } = require("chromadb");

const chromaClient = () => new ChromaClient({
    host: process.env.CHROMA_HOST || "localhost",
    port: Number.parseInt(process.env.CHROMA_PORT || "8000", 10),
    ssl: process.env.CHROMA_SSL === "true"
});

const expectedEngine = async () => ((await chromaService.isChromaAvailable()) ? "ChromaDB" : "MongoDB");

const requireChroma = async (t) => {
    const available = await chromaService.isChromaAvailable();
    if (!available) {
        t.skip(`ChromaDB not reachable at ${process.env.CHROMA_HOST || "localhost"}:${process.env.CHROMA_PORT || "8000"}`);
        return false;
    }
    return true;
};

test("uploaded vectors land in ChromaDB and answers cite them", async (t) => {
    if (!(await requireChroma(t))) return;

    const token = await registerUser("Chroma User", "chroma@example.com");
    const uploaded = await uploadPdf(token, {
        collectionName: `ChromaCollection${Date.now()}`,
        buffer: await makePdfBuffer()
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.payload));
    const documentId = uploaded.payload.document._id;

    const collection = await chromaClient().getCollection({ name: "knowledge_documents", embeddingFunction: null });
    const stored = await collection.get({ where: { documentId: { $eq: documentId } }, include: ["metadatas"] });
    assert.ok(stored.ids.length >= 1, "no vectors were written to ChromaDB");

    const asked = await api("/api/rag/ask", {
        method: "POST",
        token,
        body: { question: "chunks embeddings cosine similarity retrieval" }
    });
    assert.equal(asked.status, 200, JSON.stringify(asked.payload));
    assert.ok(asked.payload.sources.length >= 1, "no sources returned");
    assert.equal(asked.payload.sources[0].sourceEngine, "ChromaDB");
});

test("retrieval falls back to MongoDB when ChromaDB holds no vectors", async (t) => {
    if (!(await requireChroma(t))) return;

    const token = await registerUser("Fallback User", "fallback@example.com");
    const uploaded = await uploadPdf(token, { buffer: await makePdfBuffer(), name: "fallback.pdf" });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.payload));

    await chromaClient().deleteCollection({ name: "knowledge_documents" });

    const asked = await api("/api/rag/ask", {
        method: "POST",
        token,
        body: { question: "chunks embeddings cosine similarity retrieval" }
    });
    assert.equal(asked.status, 200, JSON.stringify(asked.payload));
    assert.ok(asked.payload.sources.length >= 1, "fallback lost the MongoDB vectors");
    assert.equal(asked.payload.sources[0].sourceEngine, "MongoDB");
});

// ---------------------------------------------------------------------------
// Overview retrieval (the "summarize this document" failure class)
// ---------------------------------------------------------------------------
const TOPICS = [
    ["Arrays and Strings", "Topic: arrays and strings. Questions: reverse an array, maximum subarray sum, rotate a matrix, palindrome string, longest common prefix."],
    ["Linked Lists", "Topic: linked lists. Questions: reverse a linked list, detect a cycle, middle node, merge two sorted lists, remove nth node from end."],
    ["Stacks and Queues", "Topic: stacks and queues. Questions: stack with minimum, evaluate postfix expression, queue with two stacks, sliding window maximum."],
    ["Trees and Binary Search Trees", "Topic: trees and binary search trees. Questions: inorder traversal, level order traversal, lowest common ancestor, validate a binary search tree."],
    ["Graphs", "Topic: graphs. Questions: breadth first search, depth first search, cycle detection in directed graph, topological sort, Dijkstra shortest path."],
    ["Hashing", "Topic: hashing. Questions: two sum, group anagrams, longest consecutive sequence, subarray sum equals k, design a hash map."],
    ["Sorting and Searching", "Topic: sorting and searching. Questions: merge sort, quick sort, binary search, search in rotated array, kth largest element."],
    ["Dynamic Programming", "Topic: dynamic programming. Questions: climbing stairs, coin change, longest increasing subsequence, knapsack, edit distance."]
];

const makeTopicPdfBuffer = async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

    for (const [title, body] of TOPICS) {
        const page = pdf.addPage([595, 842]);
        page.drawText(title, { x: 40, y: 780, size: 16, font: bold });
        page.drawText(body, { x: 40, y: 730, size: 11, font, maxWidth: 515, lineHeight: 16 });
    }

    return Buffer.from(await pdf.save());
};

test("overview questions retrieve document-wide context instead of a single passage", async () => {
    const token = await registerUser("Overview User", "overview@example.com");
    const uploaded = await uploadPdf(token, {
        buffer: await makeTopicPdfBuffer(),
        name: "DSA_Questions_By_Topic.pdf",
        visibility: "private"
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.payload));
    assert.equal(uploaded.payload.totalChunks, TOPICS.length);

    const documentId = uploaded.payload.document._id;

    for (const question of [
        "What does this PDF tell?",
        "Which topics should I learn?",
        "Summarize this document.",
        "Explain the important topics.",
        "Give me a learning roadmap based on this PDF."
    ]) {
        const asked = await api("/api/rag/ask", {
            method: "POST",
            token,
            body: { question, topK: 4, minSimilarity: 0.35, documentId }
        });

        assert.equal(asked.status, 200, JSON.stringify(asked.payload));
        assert.equal(asked.payload.metrics.queryIntent, "overview", `intent for: ${question}`);
        assert.equal(asked.payload.metrics.retrievalMode, "overview", `mode for: ${question}`);
        assert.ok(asked.payload.sources.length >= 6, `too few sources for "${question}": ${asked.payload.sources.length}`);

        const distinctPages = new Set(asked.payload.sources.map((source) => source.pageNumber));
        assert.ok(distinctPages.size >= 6, `pages not covered for "${question}": ${[...distinctPages].join(",")}`);
    }
});

test("specific questions still resolve to the matching page", async () => {
    const token = await registerUser("Lookup User", "lookup@example.com");
    const uploaded = await uploadPdf(token, {
        buffer: await makeTopicPdfBuffer(),
        name: "DSA_Questions_By_Topic.pdf",
        visibility: "private"
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.payload));

    const asked = await api("/api/rag/ask", {
        method: "POST",
        token,
        body: {
            question: "Explain dynamic programming",
            topK: 4,
            minSimilarity: 0.25,
            documentId: uploaded.payload.document._id
        }
    });

    assert.equal(asked.status, 200, JSON.stringify(asked.payload));
    assert.equal(asked.payload.metrics.queryIntent, "lookup");
    assert.ok(asked.payload.sources.length >= 1);
    assert.equal(asked.payload.sources[0].pageNumber, 8, "dynamic programming should be on page 8");
});

test("overview retrieval never exposes another user's private document", async () => {
    const owner = await registerUser("Overview Owner", "overview-owner@example.com");
    const stranger = await registerUser("Overview Stranger", "overview-stranger@example.com");

    const uploaded = await uploadPdf(owner, {
        buffer: await makeTopicPdfBuffer(),
        name: "owner-secret-notes.pdf",
        visibility: "private"
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.payload));

    const asked = await api("/api/rag/ask", {
        method: "POST",
        token: stranger,
        body: { question: "Summarize this document.", topK: 6, minSimilarity: 0.2 }
    });

    assert.equal(asked.status, 200);
    // Other users' "internal" documents from earlier tests are legitimately visible;
    // the owner's private document must never appear.
    const leaked = asked.payload.sources.filter((source) => source.fileName === "owner-secret-notes.pdf");
    assert.equal(leaked.length, 0, "overview retrieval leaked another user's private document");
});

test("an empty scope reports that no documents are indexed", async () => {
    const token = await registerUser("Empty User", "empty@example.com");
    const asked = await api("/api/rag/ask", {
        method: "POST",
        token,
        body: { question: "Summarize this document.", collectionName: `EmptyCollection${Date.now()}` }
    });

    assert.equal(asked.status, 200);
    assert.equal(asked.payload.sources.length, 0);
    assert.match(asked.payload.answer, /No processed documents are available/i);
});

test("duplicate uploads are rejected with 409 and no extra document is stored", async () => {
    const token = await registerUser("Dup User", "duplicate@example.com");
    const buffer = await makePdfBuffer();

    const first = await uploadPdf(token, { buffer, name: "duplicate.pdf" });
    assert.equal(first.status, 201, JSON.stringify(first.payload));

    const second = await uploadPdf(token, { buffer, name: "duplicate-copy.pdf" });
    assert.equal(second.status, 409, JSON.stringify(second.payload));
    assert.equal(second.payload.duplicate, true);
    assert.equal(String(second.payload.documentId), String(first.payload.document._id));

    const docs = await Document.find({ contentHash: { $ne: "" } }).lean();
    assert.equal(docs.filter((doc) => doc.fileName.startsWith("duplicate")).length, 1);
});

test("ALLOW_INTERNAL_SHARING=false isolates every account", async () => {
    const owner = await registerUser("Iso Owner", "iso-owner@example.com");
    const other = await registerUser("Iso Other", "iso-other@example.com");

    const uploaded = await uploadPdf(owner, {
        buffer: await makePdfBuffer(),
        name: "iso-shared.pdf",
        visibility: "internal"
    });
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.payload));

    process.env.ALLOW_INTERNAL_SHARING = "false";
    try {
        const listed = await api("/api/documents/my-documents", { token: other });
        assert.equal(listed.status, 200);
        assert.equal(
            listed.payload.documents.filter((doc) => doc.fileName === "iso-shared.pdf").length,
            0,
            "internal document visible while sharing is disabled"
        );

        const asked = await api("/api/rag/ask", {
            method: "POST",
            token: other,
            body: { question: "Summarize this document.", collectionName: uploaded.payload.document.collectionName }
        });
        assert.equal(asked.status, 200);
        assert.equal(
            asked.payload.sources.filter((source) => source.fileName === "iso-shared.pdf").length,
            0,
            "internal document retrievable while sharing is disabled"
        );
    } finally {
        delete process.env.ALLOW_INTERNAL_SHARING;
    }

    const sharedAgain = await api("/api/documents/my-documents", { token: other });
    assert.ok(
        sharedAgain.payload.documents.some((doc) => doc.fileName === "iso-shared.pdf"),
        "internal document should be visible again once sharing is re-enabled"
    );
});
