require("dotenv").config();

const mongoose = require("mongoose");

const answerQuestion = require("../services/ragService");

const testRAG = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected");

        const question = process.argv[2] || "Which algorithm is used to predict network coverage?";
        const userId = process.env.EVAL_USER_ID || process.env.TEST_USER_ID;

        if (!userId) {
            throw new Error("Set EVAL_USER_ID or TEST_USER_ID in server/.env before running testRAG.js");
        }

        console.log("\nQuestion:", question);
        console.log("\nRunning RAG pipeline...\n");

        const result = await answerQuestion(
            question,
            userId
        );

        console.log("Generated Answer:");
        console.log(result.answer);

        console.log("\nSources:");

        result.sources.forEach((source, index) => {
            console.log(`\nSource ${index + 1}`);
            console.log("Document Name:", source.fileName);
            console.log("Page Number:", source.pageNumber);
            console.log("Chunk Index:", source.chunkIndex);
            console.log("Similarity Score:", source.score);
        });

    } catch (error) {
        console.error("RAG error:", error.message);

    } finally {
        await mongoose.disconnect();
    }
};

testRAG();