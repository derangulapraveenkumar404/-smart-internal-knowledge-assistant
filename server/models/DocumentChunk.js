const mongoose = require("mongoose");

const documentChunkSchema = new mongoose.Schema(
    {
        documentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Document",
            required: true
        },

        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        chunkIndex: {
            type: Number,
            required: true
        },

        text: {
            type: String,
            required: true
        },

        embedding: {
            type: [Number],
            default: []
        },

        fileName: {
            type: String,
            default: ""
        },

        pageNumber: {
            type: Number,
            default: 1
        },

        visibility: {
            type: String,
            enum: ["private", "internal"],
            default: "private"
        },

        collectionName: {
            type: String,
            default: "General",
            trim: true
        }
    },
    {
        timestamps: true
    }
);

documentChunkSchema.index({ userId: 1, visibility: 1 });
documentChunkSchema.index({ documentId: 1, chunkIndex: 1 });
documentChunkSchema.index({ collectionName: 1 });

module.exports = mongoose.model("DocumentChunk", documentChunkSchema);