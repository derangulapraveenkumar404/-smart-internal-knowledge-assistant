const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const extractTextFromPDF = require("../../services/pdfService");
const { uploadDocument } = require("../../controllers/documentController");

const buildMinimalPdfBuffer = (text = "Hello DocuMind") => {
    const safeText = text.replace(/[()\\]/g, "\\$&");
    const stream = `BT /F1 12 Tf 72 720 Td (${safeText}) Tj ET`;
    const objects = [
        "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
        `4 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`,
        "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
    ];

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    for (const obj of objects) {
        offsets.push(Buffer.byteLength(pdf, "utf8"));
        pdf += obj;
    }

    const xrefOffset = Buffer.byteLength(pdf, "utf8");
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += "0000000000 65535 f \n";
    for (let i = 1; i < offsets.length; i++) {
        pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, "utf8");
};

describe("pdfService Node extraction", () => {
    const tempFiles = [];

    afterEach(() => {
        while (tempFiles.length > 0) {
            const file = tempFiles.pop();
            if (fs.existsSync(file)) {
                fs.unlinkSync(file);
            }
        }
    });

    it("extracts text and page count from a valid PDF without DOMMatrix errors", async () => {
        const tmpFile = path.join(os.tmpdir(), `documind-test-${Date.now()}.pdf`);
        tempFiles.push(tmpFile);
        fs.writeFileSync(tmpFile, buildMinimalPdfBuffer("Hello DocuMind"));

        const result = await extractTextFromPDF(tmpFile);
        assert.equal(result.pageCount, 1);
        assert.match(result.text, /Hello DocuMind/);
    });

    it("throws cleanly on corrupted PDF bytes", async () => {
        const tmpFile = path.join(os.tmpdir(), `documind-bad-${Date.now()}.pdf`);
        tempFiles.push(tmpFile);
        fs.writeFileSync(tmpFile, Buffer.from("%PDF-1.4\ncorrupted-body"));

        await assert.rejects(() => extractTextFromPDF(tmpFile), /Failed to extract text from PDF/);
    });
});

describe("documentController upload validation", () => {
    it("rejects missing file and non-PDF signature while removing temp upload", async () => {
        const makeRes = () => ({
            statusCode: 200,
            body: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { this.body = payload; return this; }
        });

        const resMissing = makeRes();
        await uploadDocument({ body: {} }, resMissing);
        assert.equal(resMissing.statusCode, 400);

        const fakePath = path.join(os.tmpdir(), `documind-fake-${Date.now()}.pdf`);
        fs.writeFileSync(fakePath, "<html>not a pdf</html>");

        const resFake = makeRes();
        await uploadDocument(
            {
                file: { path: fakePath, originalname: "fake.pdf", size: 22 },
                body: { visibility: "private" },
                userId: "user1"
            },
            resFake
        );
        assert.equal(resFake.statusCode, 400);
        assert.equal(fs.existsSync(fakePath), false);
    });

    it("cleans up temp file, chunks, and marks status failed when PDF extraction fails", async () => {
        const Document = require("../../models/Document");
        const DocumentChunk = require("../../models/DocumentChunk");
        const origCreate = Document.create;
        const origFindOne = Document.findOne;
        const origDeleteChunks = DocumentChunk.deleteMany;

        let savedStatus = null;
        let deletedChunksFilter = null;
        const docId = "64f100000000000000000001";

        Document.findOne = async () => null;
        Document.create = async (payload) => ({
            ...payload,
            _id: docId,
            async save() {
                savedStatus = this.status;
            }
        });
        DocumentChunk.deleteMany = async (filter) => {
            deletedChunksFilter = filter;
        };

        const badPdfPath = path.join(os.tmpdir(), `documind-corrupt-${Date.now()}.pdf`);
        fs.writeFileSync(badPdfPath, Buffer.from("%PDF-1.4\ncorrupt-payload"));

        const res = {
            statusCode: 200,
            body: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { this.body = payload; return this; }
        };

        try {
            await uploadDocument(
                {
                    file: { path: badPdfPath, originalname: "corrupt.pdf", size: 24 },
                    body: { visibility: "private" },
                    userId: "64f100000000000000000099"
                },
                res
            );

            assert.equal(res.statusCode, 400);
            assert.equal(savedStatus, "failed");
            assert.deepEqual(deletedChunksFilter, { documentId: docId });
            assert.equal(fs.existsSync(badPdfPath), false);
        } finally {
            Document.create = origCreate;
        Document.findOne = origFindOne;
            DocumentChunk.deleteMany = origDeleteChunks;
            if (fs.existsSync(badPdfPath)) fs.unlinkSync(badPdfPath);
        }
    });
});

describe("ragService pipeline orchestration", () => {
    const ragServicePath = require.resolve("../../services/ragService");
    const embeddingPath = require.resolve("../../services/embeddingService");
    const vectorPath = require.resolve("../../services/vectorSearchService");
    const llmPath = require.resolve("../../services/llmService");

    let origEmbedding;
    let origVector;
    let origLlm;

    afterEach(() => {
        delete require.cache[ragServicePath];
        if (origEmbedding) require.cache[embeddingPath] = origEmbedding;
        else delete require.cache[embeddingPath];
        if (origVector) require.cache[vectorPath] = origVector;
        else delete require.cache[vectorPath];
        if (origLlm) require.cache[llmPath] = origLlm;
        else delete require.cache[llmPath];
    });

    it("returns insufficient-evidence response and skips LLM when no chunks match", async () => {
        origEmbedding = require.cache[embeddingPath];
        origVector = require.cache[vectorPath];
        origLlm = require.cache[llmPath];

        let llmCalled = false;
        require.cache[embeddingPath] = { exports: async () => [0.1, 0.2, 0.3] };
        require.cache[vectorPath] = {
            exports: {
                searchSimilarChunks: async () => [],
                fetchOverviewChunks: async () => [],
                countAuthorizedDocuments: async () => 1
            }
        };
        require.cache[llmPath] = {
            exports: async () => {
                llmCalled = true;
                return { text: "Should not run", modelUsed: "mock" };
            }
        };
        delete require.cache[ragServicePath];

        const answerQuestion = require("../../services/ragService");
        const result = await answerQuestion("What is the secret cake recipe?", { _id: "u1", role: "user" });

        assert.equal(llmCalled, false);
        assert.equal(result.answer, answerQuestion.INSUFFICIENT_EVIDENCE_ANSWER);
        assert.equal(result.sources.length, 0);
    });

    it("routes overview questions to document-scope retrieval", async () => {
        origEmbedding = require.cache[embeddingPath];
        origVector = require.cache[vectorPath];
        origLlm = require.cache[llmPath];

        let similarityCalled = false;
        let overviewArgs = null;

        require.cache[embeddingPath] = { exports: async () => [1, 0, 0] };
        require.cache[vectorPath] = {
            exports: {
                searchSimilarChunks: async () => {
                    similarityCalled = true;
                    return [];
                },
                fetchOverviewChunks: async (embedding, user, options) => {
                    overviewArgs = options;
                    return [1, 2, 3].map((page) => ({
                        chunkId: `c${page}`,
                        documentId: "d1",
                        fileName: "dsa.pdf",
                        pageNumber: page,
                        chunkIndex: page - 1,
                        text: `Topic on page ${page}.`,
                        score: 0.4
                    }));
                },
                countAuthorizedDocuments: async () => 1
            }
        };
        require.cache[llmPath] = { exports: async () => ({ text: "Summary [1].", modelUsed: "mock" }) };
        delete require.cache[ragServicePath];

        const answerQuestion = require("../../services/ragService");
        const result = await answerQuestion("Summarize this document.", { _id: "u1", role: "user" }, { documentId: "d1" });

        assert.equal(similarityCalled, false, "overview questions must not fall back to narrow similarity search");
        assert.equal(result.metrics.queryIntent, "overview");
        assert.equal(result.metrics.retrievalMode, "overview");
        assert.equal(overviewArgs.documentIds, "d1");
        assert.equal(result.sources.length, 3);
    });

    it("strips fabricated citations and records pipeline metrics when grounded", async () => {
        origEmbedding = require.cache[embeddingPath];
        origVector = require.cache[vectorPath];
        origLlm = require.cache[llmPath];

        require.cache[embeddingPath] = { exports: async () => [1, 0, 0] };
        require.cache[vectorPath] = {
            exports: {
                fetchOverviewChunks: async () => [],
                countAuthorizedDocuments: async () => 1,
                searchSimilarChunks: async () => [
                    {
                        chunkId: "c1",
                        documentId: "d1",
                        fileName: "policy.pdf",
                        pageNumber: 2,
                        chunkIndex: 0,
                        text: "Employees get 20 days of annual leave.",
                        score: 0.92
                    }
                ]
            }
        };
        require.cache[llmPath] = {
            exports: async () => ({
                text: "Employees receive 20 days of annual leave [1] and free snacks [9].",
                modelUsed: "gemini-3.5-flash-lite"
            })
        };
        delete require.cache[ragServicePath];

        const answerQuestion = require("../../services/ragService");
        const result = await answerQuestion("How much leave do employees get?", { _id: "u1", role: "user" });

        assert.match(result.answer, /\[1\]/);
        assert.doesNotMatch(result.answer, /\[9\]/);
        assert.deepEqual(result.metrics.citedSources, [1]);
        assert.equal(result.metrics.modelUsed, "gemini-3.5-flash-lite");
    });
});
