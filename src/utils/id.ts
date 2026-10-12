import { randomUUID } from 'expo-crypto';

/** RFC 4122 v4 UUID generated from the platform's cryptographically secure RNG. */
export const newId = (): string => randomUUID();
