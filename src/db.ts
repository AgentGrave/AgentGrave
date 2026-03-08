import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { config } from './config.js';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';

// Initialize Firebase Admin SDK
import fs from 'fs';

if (getApps().length === 0) {
  // If we are on Render, we use the raw JSON string directly from the environment
  if (config.FIREBASE_SERVICE_ACCOUNT_JSON) {
    initializeApp({
      credential: cert(JSON.parse(config.FIREBASE_SERVICE_ACCOUNT_JSON)),
      projectId: config.FIREBASE_PROJECT_ID
    });
    // Or if we specify a credentials file AND the file actually exists (local PC)
  } else if (config.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(config.GOOGLE_APPLICATION_CREDENTIALS)) {
    initializeApp({
      credential: cert(config.GOOGLE_APPLICATION_CREDENTIALS),
      projectId: config.FIREBASE_PROJECT_ID
    });
  } else {
    // Implicit Application Default Credentials or just Project ID for some limited ops
    initializeApp({
      projectId: config.FIREBASE_PROJECT_ID
    });
  }
}

const db = getFirestore();

/**
 * Persists a message to the database
 */
export async function addMessage(userId: number, message: ChatCompletionMessageParam) {
  const userRef = db.collection('users').doc(userId.toString());
  const messagesRef = userRef.collection('messages');

  await messagesRef.add({
    message_json: JSON.stringify(message),
    timestamp: FieldValue.serverTimestamp()
  });
}

/**
 * Retrieves the message history for a specific user.
 * Limits to the latest messages to avoid context window explosion
 */
export async function getHistory(userId: number, limitCount = 50): Promise<ChatCompletionMessageParam[]> {
  const userRef = db.collection('users').doc(userId.toString());
  const messagesRef = userRef.collection('messages');

  // We need to fetch desc to get the latest, then reverse it for the LLM context
  const snapshot = await messagesRef
    .orderBy('timestamp', 'desc')
    .limit(limitCount)
    .get();

  if (snapshot.empty) {
    return [];
  }

  const rows = snapshot.docs.map(doc => doc.data() as { message_json: string });
  // Reverse the array so that the oldest is first, just strictly chronological
  return rows.reverse().map(row => JSON.parse(row.message_json) as ChatCompletionMessageParam);
}

/**
 * Clears history for a given user
 */
export async function clearHistory(userId: number) {
  const userRef = db.collection('users').doc(userId.toString());
  const messagesRef = userRef.collection('messages');

  const snapshot = await messagesRef.get();

  const batch = db.batch();
  snapshot.docs.forEach((doc) => {
    batch.delete(doc.ref);
  });

  await batch.commit();
}
