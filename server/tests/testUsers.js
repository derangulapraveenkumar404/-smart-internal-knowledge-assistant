const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const mongoose = require("mongoose");
const User = require("../models/User");

const showUsers = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);

        const users = await User.find({}, "name email");

        console.log("Registered users:");

        users.forEach((user, index) => {
            console.log(`\nUser ${index + 1}`);
            console.log("Name:", user.name);
            console.log("Email:", user.email);
        });

    } catch (error) {
        console.error("Error:", error.message);

    } finally {
        await mongoose.disconnect();
    }
};

showUsers();