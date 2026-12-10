export type Role = 'STUDENT' | 'INSTRUCTOR' | 'ADMIN';

export type User = { id: string; name: string; email: string; role: Role };

export type ManagedUser = User & { locked: boolean };

export type UserAccount = User & { passwordHash: string; locked: boolean };

export type NewUser = { name: string; email: string; passwordHash: string; role: Role };

export class EmailAlreadyRegisteredError extends Error {
  constructor(readonly email: string) {
    super('Email is already registered');
  }
}
