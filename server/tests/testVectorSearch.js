require("dotenv").config();

const mongoose = require("mongoose");

const generateEmbedding = require("../services/embeddingService");
const { searchSimilarChunks } = require("../services/vectorSearchService");
const buildContext = require("../services/contextService");
const MONGO_URI = process.env.MONGO_URI;

const testVectorSearch = async () => {
    try {
        await mongoose.connect(MONGO_URI);

        console.log("MongoDB connected");

        const question =
            "Which algorithm is used to predict network coverage?";

        console.log("Question:", question);

        const queryEmbedding = await generateEmbedding(question);

        console.log(
            "Query embedding generated:",
            queryEmbedding.length
        );

        const userId = process.env.EVAL_USER_ID || process.env.TEST_USER_ID;
        if (!userId) {
            throw new Error("Set EVAL_USER_ID or TEST_USER_ID in server/.env before running testVectorSearch.js");
        }

       const results = await searchSimilarChunks(
                queryEmbedding,
                userId,
                3
            );

            const context = buildContext(results);

            console.log("\nGenerated Context:\n");
            console.log(context);

            console.log("\nTop matching chunks:\n");

            results.forEach((result, index) => {
            console.log(`Result ${index + 1}`);
            console.log("Chunk Index:", result.chunkIndex);
            console.log("Score:", result.score);
            console.log("Text:", result.text);
            console.log("-------------------------");
        });

    } catch (error) {
        console.error("Vector search error:", error.message);

    } finally {
        await mongoose.disconnect();
    }
};

testVectorSearch();