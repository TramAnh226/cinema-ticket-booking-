import { generateKeyPairSync } from 'node:crypto';

/**
 * Sinh cặp khóa Ed25519 dùng cho Service Token (Core API -> Notification Service).
 * Sao chép đầu ra vào file .env (KHÔNG commit lên Git).
 */
const { publicKey, privateKey } = generateKeyPairSync('ed25519');

const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n');
const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).replace(/\n/g, '\\n');

process.stdout.write(`SERVICE_TOKEN_PRIVATE_KEY_PEM="${privatePem}"\n`);
process.stdout.write(`SERVICE_TOKEN_PUBLIC_KEY_PEM="${publicPem}"\n`);
