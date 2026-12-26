import app from '../src/app.js';
import { connectDatabase } from '../src/config/db.js';
import { validateEnvironment } from '../src/config/env.js';

let initialization;

async function initialize() {
  if (!initialization) {
    initialization = (async () => {
      validateEnvironment();
      await connectDatabase();
    })().catch((error) => {
      initialization = undefined;
      throw error;
    });
  }
  await initialization;
}

export default async function handler(req, res) {
  await initialize();
  return app(req, res);
}
