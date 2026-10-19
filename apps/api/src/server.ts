import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';
const port = Number(process.env.PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid port number.');
const server = createApp(() => mongoose.connection.readyState === 1)
  .listen(port, process.env.HOST ?? '127.0.0.1', () => console.log(`API listening on port ${port}`));
async function connect() {
  try {
    await mongoose.connect(process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/scholar_arena', { serverSelectionTimeoutMS: 5000 });
    console.log('MongoDB connected');
  } catch {
    console.error('MongoDB unavailable. Check MONGODB_URI and restart the API after starting MongoDB.');
  }
}
void connect();
async function shutdown() {
  server.close();
  await mongoose.disconnect();
}
process.once('SIGINT', () => { void shutdown(); });
process.once('SIGTERM', () => { void shutdown(); });
