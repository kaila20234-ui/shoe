import mongoose from 'mongoose';

let connection;

export async function connectDatabase() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured');
  if (mongoose.connection.readyState === 1) return;
  if (!connection) {
    connection = mongoose.connect(process.env.MONGODB_URI)
      .then(() => {
        console.info(`Connected to MongoDB database "${mongoose.connection.name}"`);
      })
      .catch((error) => {
        connection = undefined;
        throw error;
      });
  }
  await connection;
}
