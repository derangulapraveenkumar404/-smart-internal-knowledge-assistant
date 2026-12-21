const mongoose = require("mongoose");

const connectDB = async () => {
    const timeoutMs = Number(process.env.MONGO_CONNECT_TIMEOUT_MS || 10000);
    try {
        await mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: timeoutMs
        });
        console.log("MongoDB connected successfully");
    } catch (error) {
        console.error(`MongoDB connection failed after ${timeoutMs}ms:`, error.message);
        console.error("Check MONGO_URI, database reachability, and network access (Atlas IP allowlist).");
        process.exit(1);
    }
};

module.exports = connectDB;