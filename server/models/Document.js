const mongoose = require("mongoose");

const documentSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },

        fileName: {
            type: String,
            required: true
        },

        filePath: {
            type: String,
            required: true
        },

        fileSize: {
            type: Number,
            required: true
        },

        status: {
            type: String,
            enum: ["uploaded", "processing", "completed", "failed"],
            default: "uploaded"
        },

        pageCount: {
            type: Number,
            default: 0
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
        },

        // SHA-256 of the uploaded bytes, used to reject duplicate uploads.
        contentHash: {
            type: String,
            default: "",
            index: true
        }
    },
    {
        timestamps: true
    }
);

documentSchema.index({ userId: 1, visibility: 1 });
documentSchema.index({ collectionName: 1 });

const Document = mongoose.model("Document", documentSchema);

module.exports = Document;