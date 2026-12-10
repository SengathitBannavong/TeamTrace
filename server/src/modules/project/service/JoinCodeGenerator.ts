import { randomInt } from 'node:crypto';

export interface IJoinCodeGenerator {
  next(): string;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const LENGTH = 8;

// spec/03-use-cases.md → Input limits: 8 upper-case letters / digits. A Join Code admits Students, so it must not be guessable.
export class RandomJoinCodeGenerator implements IJoinCodeGenerator {
  next(): string {
    return Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  }
}
