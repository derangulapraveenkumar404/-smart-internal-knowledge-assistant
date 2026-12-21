/*
 * LIVE full-stack RAG verification with real Gemini embeddings + real generation.
 * Uses an in-memory MongoDB and uses ChromaDB when a server is reachable.
 *
 *   cd server
 *   GEMINI_API_KEY=... node tests/live/ragLive.js
 *
 * Exercises: PDF upload -> extraction -> chunking -> real embeddings -> vector
 * storage -> retrieval -> grounded generation -> citations/page numbers ->
 * unanswerable question -> permission boundary -> deletion cleanup.
 * Writes a JSON report to ../results/live_rag_report.json.
 *
 * Without GEMINI_API_KEY it prints the blocker and exits 0.
 */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { PDFDocument, StandardFonts } = require("pdf-lib");

const DOC_A = [
    "Coverage study. Antenna tilt changes the vertical radiation pattern and therefore the coverage footprint.",
    "The study applies gradient boosting to reference signal received power measurements and reports lower error than linear regression."
].join(" ");

const DOC_B = [
    "Human resources handbook. Employees receive 20 days of paid annual leave after they complete probation.",
    "Requests must be submitted to the line manager at least two weeks in advance."
].join(" ");

const makePdf = async (text) => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([595, 842]);
    page.drawText(text.slice(0, 400), { x: 40, y: 760, size: 11, font, maxWidth: 515, lineHeight: 15 });
    if (text.length > 400) {
        page.drawText(text.slice(400), { x: 40, y: 600, size: 11, font, maxWidth: 515, lineHeight: 15 });
    }
    return Buffer.from(await pdf.save());
};

const checks = [];
const record = (name, ok, detail) => {
    checks.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

(async () => {
    if (!process.env.GEMINI_API_KEY) {
        console.log("BLOCKED: GEMINI_API_KEY is not set.");
        console.log("Add it to server/.env and run: node tests/live/ragLive.js");
        process.exit(0);
    }

    const mongo = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongo.getUri();
    process.env.JWT_SECRET = process.env.JWT_SECRET || "live-rag-secret-value-1234567890abcdef";
    process.env.NODE_ENV = "test";

    const mongoose = require("mongoose");
    await mongoose.connect(process.env.MONGO_URI);

    const Document = require("../../models/Document");
    const DocumentChunk = require("../../models/DocumentChunk");
    const app = require("../../server");
    const server = app.listen(0);
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const call = async (route, { method = "GET", token, body, form } = {}) => {
        const headers = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        if (body !== undefined) headers["Content-Type"] = "application/json";
        const response = await fetch(`${baseUrl}${route}`, {
            method,
            headers,
            body: form || (body !== undefined ? JSON.stringify(body) : undefined)
        });
        return { status: response.status, payload: await response.json().catch(() => ({})) };
    };

    const register = async (name, email) => {
        const { status, payload } = await call("/api/auth/register", {
            method: "POST",
            body: { name, email, password: "liveRagPass123" }
        });
        assert.equal(status, 201, JSON.stringify(payload));
        return payload.token;
    };

    const upload = async (token, buffer, name, visibility = "internal") => {
        const form = new FormData();
        form.append("file", new Blob([buffer], { type: "application/pdf" }), name);
        form.append("visibility", visibility);
        form.append("collectionName", "Live");
        return call("/api/documents/upload", { method: "POST", token, form });
    };

    const ask = async (token, question, extra = {}) => {
        const started = Date.now();
        const result = await call("/api/rag/ask", { method: "POST", token, body: { question, ...extra } });
        return { ...result, wallMs: Date.now() - started };
    };

    const report = { startedAt: new Date().toISOString(), model: process.env.GEMINI_LLM_MODEL || "gemini-3.5-flash-lite", questions: [] };

    try {
        const owner = await register("Live Owner", `owner_${Date.now()}@example.com`);
        const colleague = await register("Live Colleague", `colleague_${Date.now()}@example.com`);

        const upA = await upload(owner, await makePdf(DOC_A), "antennas.pdf");
        record("upload + real embedding of antennas.pdf", upA.status === 201,
            upA.status === 201 ? `chunks: ${upA.payload.totalChunks}` : `HTTP ${upA.status}: ${upA.payload.message}`);
        const upB = await upload(owner, await makePdf(DOC_B), "hr.pdf");
        record("upload + real embedding of hr.pdf", upB.status === 201,
            upB.status === 201 ? `chunks: ${upB.payload.totalChunks}` : `HTTP ${upB.status}: ${upB.payload.message}`);

        if (upA.status !== 201 || upB.status !== 201) {
            throw new Error("Upload failed, so retrieval checks are meaningless. Fix the Gemini credentials/model access and re-run.");
        }

        const docA = upA.payload.document?._id;
        const docB = upB.payload.document?._id;

        const q1 = await ask(owner, "What does the study say about antenna tilt and reference signal received power?");
        const q1sources = q1.payload.sources || [];
        report.questions.push({ id: "q1", question: q1.payload.question, wallMs: q1.wallMs, metrics: q1.payload.metrics, sources: q1sources.map(s => ({ fileName: s.fileName, pageNumber: s.pageNumber, score: s.score, engine: s.sourceEngine })) });
        record("answerable question returns a grounded answer",
            q1.status === 200 && (q1.payload.answer || "").length > 20,
            `${q1.wallMs} ms wall, ${q1.payload.metrics?.totalTimeMs ?? "?"} ms server`);
        record("retrieval returns the right document",
            q1sources.some(s => s.fileName === "antennas.pdf"),
            q1sources.map(s => s.fileName).join(", ") || "no sources");
        record("sources carry page numbers and scores",
            q1sources.length > 0 && q1sources.every(s => Number.isInteger(s.pageNumber) && s.pageNumber >= 1 && Number.isFinite(s.score)));

        const q2 = await ask(owner, "How many days of paid annual leave do employees receive?");
        const q2sources = q2.payload.sources || [];
        report.questions.push({ id: "q2", wallMs: q2.wallMs, metrics: q2.payload.metrics, sources: q2sources.map(s => ({ fileName: s.fileName, pageNumber: s.pageNumber, score: s.score, engine: s.sourceEngine })) });
        record("second document is retrievable",
            q2sources.some(s => s.fileName === "hr.pdf"),
            q2sources.map(s => s.fileName).join(", ") || "no sources");
        record("answer uses the retrieved fact", /20\s*days|twenty\s*days/i.test(q2.payload.answer || ""), (q2.payload.answer || "").slice(0, 90));

        const q3 = await ask(owner, "What is the capital of France?");
        const q3sources = q3.payload.sources || [];
        report.questions.push({ id: "q3", wallMs: q3.wallMs, sources: q3sources.length });
        const refused = /not (available|provided|mentioned|contain)|insufficient|no relevant|cannot|unable|do(es)? not/i.test(q3.payload.answer || "");
        record("unanswerable question is refused, not invented",
            q3sources.length === 0 || (refused && !/\bParis\b/i.test(q3.payload.answer || "")),
            `${q3sources.length} sources; "${(q3.payload.answer || "").slice(0, 90)}"`);

        const q4 = await ask(colleague, "What does the study say about antenna tilt?");
        record("internal document is visible to a colleague",
            (q4.payload.sources || []).some(s => s.fileName === "antennas.pdf"));

        await call(`/api/documents/${docA}`, { method: "PATCH", token: owner, body: { visibility: "private" } });
        const q5 = await ask(colleague, "What does the study say about antenna tilt?");
        record("private document is hidden from a colleague after the update",
            !(q5.payload.sources || []).some(s => s.fileName === "antennas.pdf"),
            `${(q5.payload.sources || []).length} sources`);

        const del = await call(`/api/documents/${docB}`, { method: "DELETE", token: owner });
        const chunksLeft = await DocumentChunk.countDocuments({ documentId: docB });
        const docLeft = await Document.countDocuments({ _id: docB });
        let chromaLeft = "n/a";
        try {
            const chroma = require("../../services/chromaService");
            if (await chroma.isChromaAvailable()) {
                const { ChromaClient } = require("chromadb");
                const client = new ChromaClient({
                    host: process.env.CHROMA_HOST || "localhost",
                    port: Number(process.env.CHROMA_PORT || 8000),
                    ssl: process.env.CHROMA_SSL === "true"
                });
                const collection = await client.getCollection({ name: "knowledge_documents", embeddingFunction: null });
                const stored = await collection.get({ where: { documentId: { $eq: String(docB) } }, include: [] });
                chromaLeft = stored.ids.length;
            }
        } catch (error) {
            chromaLeft = `error: ${error.message}`;
        }
        report.deletion = { httpStatus: del.status, chunksInMongo: chunksLeft, documentInMongo: docLeft, vectorsInChroma: chromaLeft };
        record("deletion removes the document and its vectors",
            del.status === 200 && chunksLeft === 0 && docLeft === 0 && (chromaLeft === "n/a" || chromaLeft === 0),
            JSON.stringify(report.deletion));
    } catch (error) {
        record("live RAG flow completed", false, error.message);
    } finally {
        server.close();
        await mongoose.disconnect();
        await mongo.stop();

        const failed = checks.filter(c => !c.ok);
        report.finishedAt = new Date().toISOString();
        report.checks = checks;
        report.summary = { total: checks.length, passed: checks.length - failed.length, failed: failed.length };
        const outDir = path.resolve(__dirname, "../../../results");
        fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(path.join(outDir, "live_rag_report.json"), JSON.stringify(report, null, 2));
        console.log(`\n${report.summary.passed}/${report.summary.total} live RAG checks passed. Report: results/live_rag_report.json`);
        process.exit(failed.length === 0 ? 0 : 1);
    }
})();
