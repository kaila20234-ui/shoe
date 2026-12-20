import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';
import { config } from '../config/env.js';
import { User } from '../models/index.js';

async function dropPhoneUniqueIndex() {
  if (!config.mongoUri) throw new Error('MONGODB_URI is not configured');
  await mongoose.connect(config.mongoUri, { autoIndex: false });
  try {
    const collectionExists = await mongoose.connection.db
      .listCollections({ name: User.collection.collectionName })
      .hasNext();
    if (!collectionExists) {
      console.info('Users collection does not exist; no phone index to remove');
      return;
    }

    const indexes = await User.collection.indexes();
    const phoneIndex = indexes.find((index) => (
      index.key.phone === 1
      && Object.keys(index.key).length === 1
      && index.unique === true
    ));
    if (!phoneIndex) {
      console.info('No unique phone index found');
      return;
    }

    await User.collection.dropIndex(phoneIndex.name);
    console.info(`Removed unique phone index "${phoneIndex.name}"`);
  } finally {
    await mongoose.disconnect();
  }
}

dropPhoneUniqueIndex().catch((error) => {
  logger.error('Could not remove the unique phone index.', error);
  process.exitCode = 1;
});
