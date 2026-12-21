require("dotenv").config();

const generateAnswer = require("../services/llmService");

const testLLM = async () => {
    try {
        const question =
            "Which algorithm is used to predict network coverage?";

        const context = `
The proposed methodology uses XGBoost Model Training.
An Extreme Gradient Boosting Regressor is trained to
predict signal strength (RSRP). The project objectives
include using XGBoost to predict network coverage.
`;

        const answer = await generateAnswer(
            question,
            context
        );

        console.log("\nGenerated Answer:\n");
        console.log(answer);

    } catch (error) {
        console.error("LLM error:", error.message);
    }
};

testLLM();