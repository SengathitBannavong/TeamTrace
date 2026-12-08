import { Router } from 'express';
import { z } from 'zod';
import type { IAuthService } from '../service/AuthService.js';

// Lengths match app_user columns; 72 is bcrypt's input limit (spec/07-api.md, POST /auth/login).
const registerBody = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email().max(255)),
  password: z.string().min(8).max(72),
});

export function authRouter(service: IAuthService): Router {
  const router = Router();
  router.post('/auth/register', async (req, res) => {
    const user = await service.register(registerBody.parse(req.body));
    res.status(201).json({ user });
  });
  return router;
}
