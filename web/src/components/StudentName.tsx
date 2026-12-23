import { Link } from 'react-router';

/** Instructor pages: a Student's name with the MSSV, which tells apart Students of the same name. With `to`, the name opens that page. */
type Props = { name: string; code?: string | null; to?: string };

export function StudentName({ name, code, to }: Props) {
  return (
    <>
      {to ? (
        <Link to={to} className="font-medium text-primary hover:underline">
          {name}
        </Link>
      ) : (
        name
      )}
      {code && (
        <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{code}</span>
      )}
    </>
  );
}
