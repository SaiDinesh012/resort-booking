const express = require("express");
const router = express.Router();
const { login, verifySession, logout } = require("../controllers/authController");

router.route("/").post(login).get(verifySession).delete(logout);

module.exports = router;
