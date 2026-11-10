// libs
import "dotenv/config";
import mongoose from "mongoose";
// models
import Conversation from "../src/models/conversation.model.js";
import Message from "../src/models/message.model.js";
// others
import connectDB from "../src/config/db.js";

await connectDB(process.env.MONGO_URI);
await Conversation.init();

const rows = await Message.aggregate([
  { $sort: { userId: 1, createdAt: -1, _id: -1 } },
  {
    $group: {
      _id: "$userId",
      lastMessageId: { $first: "$_id" },
      lastMessageAt: { $first: "$createdAt" },
    },
  },
]);

const result = rows.length
  ? await Conversation.bulkWrite(
      rows.map((row) => ({
        updateOne: {
          filter: { userId: row._id },
          update: {
            $setOnInsert: {
              lastMessageId: row.lastMessageId,
              lastMessageAt: row.lastMessageAt,
            },
          },
          upsert: true,
        },
      })),
    )
  : null;

console.log(
  `Created ${result?.upsertedCount ?? 0} of ${rows.length} conversations`,
);

await mongoose.disconnect();
