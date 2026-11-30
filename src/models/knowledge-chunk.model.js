// libs
import mongoose from "mongoose";

const { Schema } = mongoose;

const knowledgeChunkSchema = new Schema(
  {
    source: {
      type: String,
      required: true,
    },
    section: {
      type: String,
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    hash: {
      type: String,
      required: true,
      unique: true,
    },
    embedding: {
      type: [Number],
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

const KnowledgeChunk = mongoose.model("KnowledgeChunk", knowledgeChunkSchema);

export default KnowledgeChunk;
