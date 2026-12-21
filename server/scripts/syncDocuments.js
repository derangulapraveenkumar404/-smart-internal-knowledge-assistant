const mongoose = require("mongoose");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const Document = require("../models/Document");
const DocumentChunk = require("../models/DocumentChunk");
const User = require("../models/User");

async function sync() {
    if (!process.argv.includes("--confirm")) {
        console.log("Dry-run guard: pass --confirm to convert all documents/chunks to internal visibility.");
        process.exit(0);
    }

    await mongoose.connect(process.env.MONGO_URI || "mongodb://localhost:27017/smart_knowledge_assistant");
    console.log("Connected to MongoDB.");

    // Find all users
    const users = await User.find({});
    console.log("Users in DB:", users.map(u => ({ id: u._id, email: u.email })));

    // Update all documents with empty or null or private visibility to "internal"
    // so they are accessible to all authenticated organization members
    const docUpdateRes = await Document.updateMany(
        {},
        { $set: { visibility: "internal" } }
    );
    console.log("Updated documents to internal visibility:", docUpdateRes);

    const chunkUpdateRes = await DocumentChunk.updateMany(
        {},
        { $set: { visibility: "internal" } }
    );
    console.log("Updated document chunks to internal visibility:", chunkUpdateRes);

    // Also remove empty/broken mini_project_ppt documents that have 0 chunks
    const emptyDocs = await Document.find({ status: "uploaded" });
    for (const d of emptyDocs) {
        const count = await DocumentChunk.countDocuments({ documentId: d._id });
        if (count === 0) {
            await Document.findByIdAndDelete(d._id);
            console.log(`Deleted empty/incomplete document ${d.fileName} (${d._id})`);
        }
    }

    // Inspect chunks for network coverage
    const networkChunks = await DocumentChunk.find({
        text: { $regex: /coverage|algorithm|network/i }
    }).select("fileName pageNumber text").limit(5);

    console.log(`\nFound ${networkChunks.length} chunks referencing coverage/algorithm/network:`);
    for (const c of networkChunks) {
        console.log(`[${c.fileName} p.${c.pageNumber}]: ${c.text.slice(0, 200).replace(/\n/g, " ")}`);
    }

    process.exit(0);
}
sync();
