const mongoose = require("mongoose");

const RedirectSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    fromPath: { type: String, required: true, unique: true, trim: true },
    toPath: { type: String, required: true, trim: true },
    statusCode: { type: Number, enum: [301, 302, 307, 308], default: 301 },
    isActive: { type: Boolean, default: true },
    source: { type: String, enum: ["manual", "auto_slug"], default: "manual" },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.models.Redirect || mongoose.model("Redirect", RedirectSchema);
