require("dotenv").config();
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Document = require("../models/Document");
const DocumentChunk = require("../models/DocumentChunk");
const { searchSimilarChunks } = require("../services/vectorSearchService");

const testPermissions = async () => {
    const testMarker = `[PERMISSION_TEST_${Date.now()}]`;
    const createdDocIds = [];

    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("MongoDB connected for permission testing.\n");

        const userA = { _id: new mongoose.Types.ObjectId(), role: "user" };
        const userB = { _id: new mongoose.Types.ObjectId(), role: "user" };
        const adminUser = { _id: new mongoose.Types.ObjectId(), role: "admin" };

        const dummyEmbedding = new Array(3072).fill(0.01);

        const privateDoc = await Document.create({
            userId: userB._id,
            fileName: "confidential_b.pdf",
            filePath: "uploads/test-confidential-b.pdf",
            fileSize: 1024,
            status: "completed",
            pageCount: 1,
            visibility: "private",
            collectionName: "SecurityTest"
        });
        createdDocIds.push(privateDoc._id);

        const internalDoc = await Document.create({
            userId: userB._id,
            fileName: "holiday_policy.pdf",
            filePath: "uploads/test-holiday-policy.pdf",
            fileSize: 1024,
            status: "completed",
            pageCount: 2,
            visibility: "internal",
            collectionName: "SecurityTest"
        });
        createdDocIds.push(internalDoc._id);

        await DocumentChunk.create({
            documentId: privateDoc._id,
            userId: userB._id,
            chunkIndex: 0,
            text: `${testMarker} User B confidential salary report.`,
            embedding: dummyEmbedding,
            fileName: "confidential_b.pdf",
            pageNumber: 1,
            visibility: "private",
            collectionName: "SecurityTest"
        });

        await DocumentChunk.create({
            documentId: internalDoc._id,
            userId: userB._id,
            chunkIndex: 0,
            text: `${testMarker} Company-wide Holiday Policy 2026.`,
            embedding: dummyEmbedding,
            fileName: "holiday_policy.pdf",
            pageNumber: 2,
            visibility: "internal",
            collectionName: "SecurityTest"
        });

        console.log("1. Created User B private & internal test documents + chunks.");

        // Query as User A scoped to SecurityTest
        const resultsUserA = await searchSimilarChunks(dummyEmbedding, userA, 10, 0.3, "SecurityTest");
        const userAFoundPrivateB = resultsUserA.some(r => r.text.includes("confidential salary report"));
        const userAFoundInternalB = resultsUserA.some(r => r.text.includes("Holiday Policy"));

        console.log("2. Testing User A isolation:");
        console.log("   - Can User A see User B's private document? ->", userAFoundPrivateB ? "FAIL (Leaked!)" : "PASS (Blocked!)");
        console.log("   - Can User A see User B's internal/shared document? ->", userAFoundInternalB ? "PASS (Accessible!)" : "FAIL (Not found!)");

        assert.equal(userAFoundPrivateB, false, "User A must not retrieve User B private document");
        assert.equal(userAFoundInternalB, true, "User A should retrieve User B internal document");

        // Query as Admin
        const resultsAdmin = await searchSimilarChunks(dummyEmbedding, adminUser, 10, 0.3, "SecurityTest");
        const adminFoundPrivateB = resultsAdmin.some(r => r.text.includes("confidential salary report"));
        console.log("3. Testing Admin audit access:");
        console.log("   - Can Admin audit User B's private document? ->", adminFoundPrivateB ? "PASS (Auditable!)" : "FAIL");
        assert.equal(adminFoundPrivateB, true, "Admin should be able to audit private document");

        console.log("\nPermission test completed successfully.");
    } catch (err) {
        console.error("Permission test error:", err);
        process.exitCode = 1;
    } finally {
        if (createdDocIds.length > 0) {
            await DocumentChunk.deleteMany({ documentId: { $in: createdDocIds } }).catch(() => {});
            await Document.deleteMany({ _id: { $in: createdDocIds } }).catch(() => {});
        }
        await mongoose.disconnect().catch(() => {});
    }
};

testPermissions();
