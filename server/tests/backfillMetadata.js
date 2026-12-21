require("dotenv").config();
const mongoose = require("mongoose");
const Document = require("../models/Document");
const DocumentChunk = require("../models/DocumentChunk");

const backfill = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        const chunks = await DocumentChunk.find({}).populate("documentId");
        let count = 0;
        for (const c of chunks) {
            let changed = false;
            if (!c.fileName && c.documentId && c.documentId.fileName) {
                c.fileName = c.documentId.fileName;
                changed = true;
            }
            if (!c.pageNumber) {
                c.pageNumber = (c.chunkIndex || 0) + 1;
                changed = true;
            }
            if (!c.visibility) {
                c.visibility = "private";
                changed = true;
            }
            if (changed) {
                await c.save();
                count++;
            }
        }
        console.log(`Backfilled ${count} legacy chunks successfully.`);
    } catch (err) {
        console.error("Backfill error:", err);
    } finally {
        await mongoose.disconnect();
    }
};

backfill();
