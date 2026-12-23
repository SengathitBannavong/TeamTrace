/** Instructor pages: a Student's name with the MSSV, which tells apart Students of the same name. */
export function StudentName({ name, code }: { name: string; code?: string | null }) {
  return (
    <>
      {name}
      {code && (
        <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{code}</span>
      )}
    </>
  );
}
