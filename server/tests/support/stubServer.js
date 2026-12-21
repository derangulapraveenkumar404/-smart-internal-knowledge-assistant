/*
 * Test-only helper: boots the API against an in-memory MongoDB with the Gemini
 * embedding + LLM services stubbed out, so the UI can be exercised without
 * external credentials. Never used by `npm start`.
 */
const { MongoMemoryServer } = require("mongodb-memory-server");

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

const embeddingPath = require.resolve("../../services/embeddingService");
const llmPath = require.resolve("../../services/llmService");

const embeddingStub = async (text) => embedOne(text);
embeddingStub.generateEmbedding = async (text) => embedOne(text);
embeddingStub.generateEmbeddings = async (texts) => texts.map(embedOne);

const llmStub = async (question) => ({
    text: `Stub answer (no Gemini key in this environment) for: "${question.slice(0, 60)}" [1].`,
    modelUsed: "stub"
});
llmStub.SYSTEM_INSTRUCTION = "stub";

require.cache[embeddingPath] = { id: embeddingPath, filename: embeddingPath, loaded: true, exports: embeddingStub };
require.cache[llmPath] = { id: llmPath, filename: llmPath, loaded: true, exports: llmStub };

(async () => {
    const mongo = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongo.getUri();
    process.env.JWT_SECRET = process.env.JWT_SECRET || "stub-server-secret-value-1234567890";
    process.env.NODE_ENV = process.env.NODE_ENV || "development";
    process.env.PORT = process.env.PORT || "12001";

    const mongoose = require("mongoose");
    await mongoose.connect(process.env.MONGO_URI);

    const app = require("../../server");
    app.listen(Number(process.env.PORT), () => {
        console.log(`stub API listening on ${process.env.PORT}`);
    });

    const shutdown = async () => {
        await mongoose.disconnect();
        await mongo.stop();
        process.exit(0);
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
})();
