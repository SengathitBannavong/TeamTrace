export type CoInstructor = {
  id: string;
  name: string;
  email: string;
};

export type AddCoInstructorResult = 'ADDED' | 'ALREADY_ASSIGNED' | 'NOT_FOUND';
export type RemoveCoInstructorResult = 'REMOVED' | 'NOT_FOUND' | 'LAST_INSTRUCTOR';
