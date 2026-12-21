const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const protect = require("../../middleware/authMiddleware");
const User = require("../../models/User");
const Document = require("../../models/Document");
const { askQuestion } = require("../../controllers/ragController");
const { getDocumentChunks, updateDocument, deleteDocument } = require("../../controllers/documentController");
const { isFollowUpQuery } = require("../../services/ragService");
const app = require("../../server");

const createMockRes = () => {
    const res = {
        statusCode: 200,
        body: null,
        headers: {},
        setHeader(k, v) {
            this.headers[k] = v;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        }
    };
    return res;
};

describe("authMiddleware protect", () => {
    const originalSecret = process.env.JWT_SECRET;
    const originalFindById = User.findById;

    beforeEach(() => {
        process.env.JWT_SECRET = "test-secret-key-at-least-16-chars";
    });

    afterEach(() => {
        process.env.JWT_SECRET = originalSecret;
        User.findById = originalFindById;
    });

    it("rejects missing bearer token with 401", async () => {
        const req = { headers: {} };
        const res = createMockRes();
        let nextCalled = false;

        await protect(req, res, () => { nextCalled = true; });
        assert.equal(nextCalled, false);
        assert.equal(res.statusCode, 401);
    });

    it("rejects expired token with 401", async () => {
        const expired = jwt.sign(
            { userId: new mongoose.Types.ObjectId().toString() },
            process.env.JWT_SECRET,
            { expiresIn: -10 }
        );
        const req = { headers: { authorization: `Bearer ${expired}` } };
        const res = createMockRes();
        let nextCalled = false;

        await protect(req, res, () => { nextCalled = true; });
        assert.equal(nextCalled, false);
        assert.equal(res.statusCode, 401);
        assert.match(res.body.message, /expired/i);
    });

    it("attaches req.user including role on valid token", async () => {
        const userId = new mongoose.Types.ObjectId();
        const token = jwt.sign({ userId: userId.toString() }, process.env.JWT_SECRET, { expiresIn: "1h" });

        User.findById = () => ({
            select: async () => ({
                _id: userId,
                name: "Alice",
                email: "alice@example.com",
                role: "admin"
            })
        });

        const req = { headers: { authorization: `Bearer ${token}` } };
        const res = createMockRes();
        let nextCalled = false;

        await protect(req, res, () => { nextCalled = true; });
        assert.equal(nextCalled, true);
        assert.equal(req.user.role, "admin");
        assert.equal(req.userId.toString(), userId.toString());
    });
});

describe("RAG follow-up detection and controller validation", () => {
    it("does not treat standalone short questions as follow-ups", () => {
        assert.equal(isFollowUpQuery("What is RSRP in telecom?"), false);
        assert.equal(isFollowUpQuery("How does XGBoost predict signal coverage?"), false);
        assert.equal(isFollowUpQuery("Explain how it works in detail"), true);
        assert.equal(isFollowUpQuery("Tell me more"), true);
    });

    it("rejects NoSQL operator injection in collectionName and invalid documentIds", async () => {
        const res1 = createMockRes();
        await askQuestion(
            { body: { question: "Hello?", collectionName: { $ne: "" } }, userId: "u1", user: { role: "user" } },
            res1
        );
        assert.equal(res1.statusCode, 400);

        const res2 = createMockRes();
        await askQuestion(
            { body: { question: "Hello?", documentIds: ["bad-id"] }, userId: "u1", user: { role: "user" } },
            res2
        );
        assert.equal(res2.statusCode, 400);

        const res3 = createMockRes();
        await askQuestion(
            { body: { question: "Hello?", history: "not-an-array" }, userId: "u1", user: { role: "user" } },
            res3
        );
        assert.equal(res3.statusCode, 400);
    });
});

describe("Document authorization boundaries", () => {
    const originalDocFindById = Document.findById;

    afterEach(() => {
        Document.findById = originalDocFindById;
    });

    it("blocks non-owner non-admin from reading, updating, or deleting private document", async () => {
        const ownerId = new mongoose.Types.ObjectId();
        const otherUserId = new mongoose.Types.ObjectId();
        const docId = new mongoose.Types.ObjectId();

        Document.findById = () => ({
            select: async () => ({
                _id: docId,
                userId: ownerId,
                visibility: "private",
                fileName: "secret.pdf"
            }),
            _id: docId,
            userId: ownerId,
            visibility: "private",
            fileName: "secret.pdf"
        });

        // getDocumentChunks uses Document.findById(id).select(...)
        const resChunks = createMockRes();
        await getDocumentChunks(
            { params: { id: docId.toString() }, userId: otherUserId, user: { role: "user" } },
            resChunks
        );
        assert.equal(resChunks.statusCode, 403);

        // deleteDocument & updateDocument await Document.findById(id) directly
        Document.findById = async () => ({
            _id: docId,
            userId: ownerId,
            visibility: "private",
            fileName: "secret.pdf",
            save: async () => {}
        });

        const resDelete = createMockRes();
        await deleteDocument(
            { params: { id: docId.toString() }, userId: otherUserId, user: { role: "user" } },
            resDelete
        );
        assert.equal(resDelete.statusCode, 403);

        const resUpdate = createMockRes();
        await updateDocument(
            { params: { id: docId.toString() }, userId: otherUserId, user: { role: "user" }, body: { visibility: "internal" } },
            resUpdate
        );
        assert.equal(resUpdate.statusCode, 403);
    });

    it("allows admin to inspect another user's private document chunks", async () => {
        const DocumentChunk = require("../../models/DocumentChunk");
        const origChunkFind = DocumentChunk.find;
        const ownerId = new mongoose.Types.ObjectId();
        const adminId = new mongoose.Types.ObjectId();
        const docId = new mongoose.Types.ObjectId();

        Document.findById = () => ({
            select: async () => ({
                _id: docId,
                userId: ownerId,
                visibility: "private",
                fileName: "secret.pdf"
            })
        });
        DocumentChunk.find = () => ({
            sort: () => ({
                select: async () => [{ _id: "c1", chunkIndex: 0, text: "Private clause" }]
            })
        });

        try {
            const resAdmin = createMockRes();
            await getDocumentChunks(
                { params: { id: docId.toString() }, userId: adminId, user: { role: "admin" } },
                resAdmin
            );
            assert.equal(resAdmin.statusCode, 200);
            assert.equal(resAdmin.body.chunks.length, 1);
            assert.equal(resAdmin.body.document.filePath, undefined);
        } finally {
            DocumentChunk.find = origChunkFind;
        }
    });

    it("rejects invalid visibility value on updateDocument", async () => {
        const ownerId = new mongoose.Types.ObjectId();
        const docId = new mongoose.Types.ObjectId();

        Document.findById = async () => ({
            _id: docId,
            userId: ownerId,
            visibility: "private",
            fileName: "doc.pdf",
            save: async () => {}
        });

        const res = createMockRes();
        await updateDocument(
            { params: { id: docId.toString() }, userId: ownerId, user: { role: "user" }, body: { visibility: "public" } },
            res
        );
        assert.equal(res.statusCode, 400);
    });
});

describe("Express app HTTP security & routes", () => {
    it("serves health check, security headers, 404 JSON, and 401 on protected routes", async () => {
        const server = await new Promise((resolve) => {
            const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
        });

        try {
            const { port } = server.address();
            const baseUrl = `http://127.0.0.1:${port}`;

            const healthRes = await fetch(`${baseUrl}/api/test`);
            assert.equal(healthRes.status, 200);
            assert.equal(healthRes.headers.get("x-content-type-options"), "nosniff");
            assert.equal(healthRes.headers.get("x-frame-options"), "DENY");
            const healthJson = await healthRes.json();
            assert.equal(healthJson.success, true);

            const notFoundRes = await fetch(`${baseUrl}/api/nonexistent`);
            assert.equal(notFoundRes.status, 404);
            const notFoundJson = await notFoundRes.json();
            assert.equal(notFoundJson.message, "API route not found");

            const unauthRes = await fetch(`${baseUrl}/api/auth/profile`);
            assert.equal(unauthRes.status, 401);

            const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: "{bad json"
            });
            assert.equal(badJsonRes.status, 400);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
