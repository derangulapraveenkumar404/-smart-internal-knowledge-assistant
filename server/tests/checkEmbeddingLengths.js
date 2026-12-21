require("dotenv").config();

const mongoose = require("mongoose");
const DocumentChunk = require("../models/DocumentChunk");

const checkEmbeddingLengths = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected\n");

        const chunks = await DocumentChunk.find({});

        chunks.forEach((chunk, index) => {
            console.log(`Chunk ${index + 1}`);
            console.log("Document ID:", chunk.documentId);
            console.log("Chunk Index:", chunk.chunkIndex);
            console.log("Embedding length:", chunk.embedding.length);
            console.log("-------------------------");
        });

    } catch (error) {
        console.error("Error:", error.message);

    } finally {
        await mongoose.disconnect();
    }
};

checkEmbeddingLengths();