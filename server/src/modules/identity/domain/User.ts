export type Role = 'STUDENT' | 'INSTRUCTOR' | 'ADMIN';

export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** MSSV; the Student may leave it empty. */
  studentCode?: string | null;
};

export type ProfileEdit = { name: string; studentCode?: string | null };

export type ManagedUser = User & { locked: boolean };

export type UserAccount = User & { passwordHash: string; locked: boolean };

export type NewUser = ProfileEdit & { email: string; passwordHash: string; role: Role };

export class EmailAlreadyRegisteredError extends Error {
  constructor(readonly email: string) {
    super('Email is already registered');
  }
}

export class StudentCodeTakenError extends Error {
  constructor() {
    super('Student Code is already used by another account');
  }
}
