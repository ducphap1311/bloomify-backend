import { MongoMemoryServer } from "mongodb-memory-server";

export default async function setup(project) {
  const mongod = await MongoMemoryServer.create();

  project.provide("mongoUri", mongod.getUri());

  return () => mongod.stop();
}
