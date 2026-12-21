require("dotenv").config();

const generateEmbedding = require("../services/embeddingService");

const testEmbedding = async () => {
    try {
        const text = "XGBoost is used to predict network coverage.";

        const embedding = await generateEmbedding(text);

        console.log("Embedding generated successfully");
        console.log("Vector length:", embedding.length);
        console.log("First 5 values:", embedding.slice(0, 5));

    } catch (error) {
        console.error("Error:", error.message);
    }
};

testEmbedding();