const buildContext = require("../services/contextService");

const results = [
    {
        text: "XGBoost is used to predict network coverage."
    },
    {
        text: "The model predicts RSRP signal strength."
    },
    {
        text: "Coverage gaps can be identified using predicted signal strength."
    }
];

const context = buildContext(results);

console.log("Generated Context:\n");
console.log(context);