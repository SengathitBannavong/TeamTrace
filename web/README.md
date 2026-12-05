# web

React + Vite + Tailwind v4 + shadcn/ui. Theme tokens in `src/styles/theme/` (from the TeamTrace design system: `bg-primary`, `text-warning-fg`, `rounded-lg`…).

- Pages per module in `src/pages/`, routes in `src/main.tsx`, shell in `src/components/AppLayout.tsx`.
- Call the API only through `api()` in `src/api/client.ts`: it sends the JWT cookie and throws `ApiError` with `code` / `message` from `spec/07-api.md`.
- Add UI components with `npx shadcn@latest add <name>` (from `web/`); they land in `src/components/ui/`.
- Screens follow the wireframes and screen flow in the course report (Chapter 3 UI design).
