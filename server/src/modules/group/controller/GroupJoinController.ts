import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { JoinRequestError } from '../domain/JoinRequest.js';
import type { IGroupJoinService } from '../service/GroupJoinService.js';

const uuidParamSchema = z.string().uuid();

interface AuthenticatedRequest extends Request {
  user?: { id: string; role: string };
}

function getUserId(req: Request): string {
  const authReq = req as AuthenticatedRequest;
  if (!authReq.user?.id) {
    throw new JoinRequestError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  return authReq.user.id;
}

function handleJoinError(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof JoinRequestError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }
  next(err);
}

export function groupJoinRouter(service: IGroupJoinService): Router {
  const router = Router();

  router.post('/groups/:groupId/join-requests', async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.groupId);
      if (!parsedId.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid groupId',
            details: parsedId.error.flatten(),
          },
        });
        return;
      }
      const userId = getUserId(req);
      const created = await service.requestJoin(parsedId.data, userId);
      res.status(201).json(created);
    } catch (err) {
      handleJoinError(err, res, next);
    }
  });

  router.delete('/join-requests/:requestId', async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.requestId);
      if (!parsedId.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid requestId',
            details: parsedId.error.flatten(),
          },
        });
        return;
      }
      const userId = getUserId(req);
      const cancelled = await service.cancelJoinRequest(parsedId.data, userId);
      res.status(200).json(cancelled);
    } catch (err) {
      handleJoinError(err, res, next);
    }
  });

  router.get('/groups/:groupId/join-requests', async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.groupId);
      if (!parsedId.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid groupId',
            details: parsedId.error.flatten(),
          },
        });
        return;
      }
      const userId = getUserId(req);
      const items = await service.listJoinRequests(parsedId.data, userId);
      res.status(200).json({ items });
    } catch (err) {
      handleJoinError(err, res, next);
    }
  });

  router.post('/join-requests/:requestId/approve', async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.requestId);
      if (!parsedId.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid requestId',
            details: parsedId.error.flatten(),
          },
        });
        return;
      }
      const userId = getUserId(req);
      const approved = await service.approveJoinRequest(parsedId.data, userId);
      res.status(200).json(approved);
    } catch (err) {
      handleJoinError(err, res, next);
    }
  });

  router.post('/join-requests/:requestId/reject', async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.requestId);
      if (!parsedId.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid requestId',
            details: parsedId.error.flatten(),
          },
        });
        return;
      }
      const userId = getUserId(req);
      const rejected = await service.rejectJoinRequest(parsedId.data, userId);
      res.status(200).json(rejected);
    } catch (err) {
      handleJoinError(err, res, next);
    }
  });

  return router;
}
