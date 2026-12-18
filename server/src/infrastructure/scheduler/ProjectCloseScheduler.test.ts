import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PROJECT_CLOSE_CRON, ProjectCloseScheduler } from './ProjectCloseScheduler.js';

const { schedule } = vi.hoisted(() => ({ schedule: vi.fn() }));
vi.mock('node-cron', () => ({ schedule }));

describe('ProjectCloseScheduler', () => {
  beforeEach(() => schedule.mockReset());

  it('closes once at startup, then every day in Vietnam time', async () => {
    const closeExpiredProjects = vi.fn(async () => 0);
    await new ProjectCloseScheduler({ closeExpiredProjects }).start();

    expect(closeExpiredProjects).toHaveBeenCalledOnce();
    expect(schedule).toHaveBeenCalledWith(PROJECT_CLOSE_CRON, expect.any(Function), {
      timezone: 'Asia/Ho_Chi_Minh',
    });

    const daily = schedule.mock.calls[0][1] as () => void;
    daily();
    await vi.waitFor(() => expect(closeExpiredProjects).toHaveBeenCalledTimes(2));
  });

  it('keeps the server up when a run fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const closeExpiredProjects = vi.fn(async () => {
      throw new Error('database down');
    });

    await expect(
      new ProjectCloseScheduler({ closeExpiredProjects }).start(),
    ).resolves.toBeUndefined();
    expect(schedule).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
