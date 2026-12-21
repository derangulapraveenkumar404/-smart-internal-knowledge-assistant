require("dotenv").config();
const mongoose = require("mongoose");
const DocumentChunk = require("../models/DocumentChunk");

const testChunk = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected");

        const chunk = await DocumentChunk.create({
            documentId: new mongoose.Types.ObjectId(),
            userId: new mongoose.Types.ObjectId(),
            chunkIndex: 0,
            text: "Machine learning is widely used in mobile network optimization."
        });

        console.log("Chunk created:", chunk._id.toString());
        await DocumentChunk.deleteOne({ _id: chunk._id });
    } catch (error) {
        console.error("Error:", error.message);
    } finally {
        await mongoose.disconnect().catch(() => {});
    }
};

testChunk();