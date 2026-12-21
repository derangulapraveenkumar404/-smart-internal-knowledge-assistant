const validateEnv = () => {
    const missing = [];

    if (!process.env.MONGO_URI) {
        missing.push("MONGO_URI");
    }

    if (!process.env.JWT_SECRET) {
        missing.push("JWT_SECRET");
    } else if (process.env.JWT_SECRET.length < 16) {
        console.warn("JWT_SECRET is shorter than 16 characters. Use a longer random secret in production.");
    }

    if (!process.env.GEMINI_API_KEY) {
        console.warn("GEMINI_API_KEY is not set. Embedding and generation endpoints will fail until it is configured.");
    }

    if (missing.length > 0) {
        throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
    }
};

module.exports = validateEnv;
